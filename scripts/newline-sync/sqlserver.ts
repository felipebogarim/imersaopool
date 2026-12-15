// Conexão somente leitura ao SQL Server da Newline (BI_STAGING) com identidade do servidor validada
// por impressão digital SHA-256 do certificado, conferida DENTRO da conexão TLS, antes do LOGIN7.
// Se o certificado apresentado for outro, o socket é destruído e a credencial nunca é enviada.
// Falha fechada: se a conferência do pin não tiver rodado numa conexão, ela é encerrada com erro.
import crypto from "node:crypto";
import fs from "node:fs";
import tls from "node:tls";
import type { Connection as TConnection } from "tedious";

export interface SqlConfig {
  server: string;
  port: number;
  user: string;
  password_file: string;
  database: string;
  cert_sha256: string;
  request_timeout_ms?: number;
}

const ESCRITA =
  /\b(insert|update|delete|merge|drop|alter|create|truncate|grant|revoke|deny|exec|execute|sp_\w+|xp_\w+|into)\b/i;

let pinEsperado = "";
let pinFalhou: string | null = null;
let pinConferido = false;

// O tedious copia as funções de "tls" quando é carregado (interop do Babel). Por isso o patch é
// instalado aqui, no carregamento deste módulo, e o tedious só é importado depois (import dinâmico).
function instalarPin() {
  const original = tls.connect;
  // tedious usa tls.connect para o TLS encapsulado no TDS; o listener roda antes dos do tedious.
  (tls as { connect: typeof tls.connect }).connect = function (this: unknown, ...args: unknown[]) {
    const sock = (original as (...a: unknown[]) => tls.TLSSocket).apply(this, args);
    // O pin vale só para conexões sem validação por CA (o tedious, com trustServerCertificate).
    // As demais (ex.: fetch HTTPS ao endpoint do app) seguem a validação normal da cadeia; sem
    // este filtro, o pin do SQL Server derrubava o TLS delas e o fetch ficava pendurado.
    const semCa = args.some(
      (a) =>
        typeof a === "object" &&
        a !== null &&
        (a as tls.ConnectionOptions).rejectUnauthorized === false,
    );
    if (!semCa) return sock;
    sock.prependListener("secureConnect", () => {
      const der = sock.getPeerCertificate(false)?.raw;
      const fp = der ? crypto.createHash("sha256").update(der).digest("hex").toUpperCase() : "";
      if (fp && pinEsperado && fp === pinEsperado) pinConferido = true;
      else {
        pinFalhou = fp || "(sem certificado)";
        sock.destroy(
          new Error(
            `Certificado do SQL Server diferente do esperado (SHA-256 ${pinFalhou}). Login não enviado.`,
          ),
        );
      }
    });
    return sock;
  } as typeof tls.connect;
}
instalarPin();
const tedious = import("tedious");

export class NewlineSql {
  private conn: TConnection | null = null;
  private erroConexao: Error | null = null;
  /** leituraConfirmada: READ COMMITTED (certificação); padrão READ UNCOMMITTED (sincronização). */
  constructor(
    private cfg: SqlConfig,
    private leituraConfirmada = false,
  ) {}

  /** Executa com reconexão e novas tentativas (o servidor da Newline reseta conexões esporadicamente). */
  async comRetentativa<T>(oQue: string, fn: () => Promise<T>, tentativas = 4): Promise<T> {
    let ultimo: Error | null = null;
    for (let t = 1; t <= tentativas; t++) {
      try {
        if (!this.conn) await this.conectar();
        return await fn();
      } catch (e) {
        ultimo = e as Error;
        if (/PIN divergente/.test(ultimo.message)) throw ultimo; // identidade inválida: não insiste
        this.fechar();
        if (t < tentativas) await new Promise((r) => setTimeout(r, 3000 * t));
      }
    }
    throw new Error(`${oQue}: ${ultimo?.message ?? "falha"} (após ${tentativas} tentativas)`);
  }

  async conectar(): Promise<void> {
    const { Connection } = await tedious;
    pinEsperado = this.cfg.cert_sha256.replace(/:/g, "").toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(pinEsperado))
      throw new Error("PIN divergente: cert_sha256 inválido na configuração");
    pinFalhou = null;
    pinConferido = false;
    this.erroConexao = null;
    const password = fs.readFileSync(this.cfg.password_file, "utf8").replace(/\r?\n$/, "");
    const conn = new Connection({
      server: this.cfg.server,
      authentication: { type: "default", options: { userName: this.cfg.user, password } },
      options: {
        port: this.cfg.port,
        database: this.cfg.database,
        encrypt: true,
        // A cadeia não é validada por CA (certificado autoassinado do servidor); a identidade é
        // garantida pelo pin SHA-256 acima, que aborta a conexão antes do login.
        trustServerCertificate: true,
        readOnlyIntent: true,
        connectTimeout: 20000,
        requestTimeout: this.cfg.request_timeout_ms ?? 180000,
        appName: "poolflux-newline-sync",
      },
    });
    conn.on("error", (err) => {
      // conexão derrubada pelo servidor (ECONNRESET): a consulta em curso falha e a próxima reconecta
      this.erroConexao = err;
      this.conn = null;
    });
    await new Promise<void>((resolve, reject) => {
      conn.on("connect", (err) => {
        if (err) {
          reject(
            pinFalhou
              ? new Error(`PIN divergente: ${pinFalhou}`)
              : new Error(`Falha de conexão: ${this.ocultarHost(err.message)}`),
          );
        } else if (!pinConferido) {
          conn.close();
          reject(new Error("PIN divergente: a conferência do certificado não foi executada"));
        } else resolve();
      });
      conn.connect();
    });
    this.conn = conn;
  }

  /** Executa um SELECT e entrega as linhas em lotes (sem acumular a consulta inteira). */
  async consultar<T = Record<string, unknown>>(
    sql: string,
    porLinha: (r: T) => void,
  ): Promise<number> {
    if (!this.conn) throw new Error("Sem conexão");
    const { Request } = await tedious;
    if (ESCRITA.test(sql)) throw new Error("Consulta recusada: somente SELECT é permitido");
    const conn = this.conn;
    return new Promise((resolve, reject) => {
      let n = 0;
      const req = new Request(
        `SET LOCK_TIMEOUT 3000; SET TRANSACTION ISOLATION LEVEL ${this.leituraConfirmada ? "READ COMMITTED" : "READ UNCOMMITTED"}; ${sql}`,
        (err) =>
          err ? reject(new Error(this.ocultarHost((this.erroConexao ?? err).message))) : resolve(n),
      );
      req.on("row", (cols) => {
        const o: Record<string, unknown> = {};
        for (const c of cols) o[c.metadata.colName] = c.value;
        n++;
        porLinha(o as T);
      });
      conn.execSql(req);
    });
  }

  /** Não grava o endereço do servidor nos registros de execução (visíveis na tela de administração). */
  private ocultarHost(m: string) {
    return m.split(this.cfg.server).join("servidor Newline");
  }

  fechar() {
    try {
      this.conn?.close();
    } catch {
      /* conexão já encerrada */
    }
    this.conn = null;
  }
}

export const COLUNAS_FAT =
  "FILIAL, NUMERO_NOTA, SERIE_NOTA, ITN_IN_SEQUENCIA, PED_IN_CODIGO, TIPO_PEDIDO, TIPO_DOC, NOT_CH_SITUACAO, COD_CLIENTE, CNPJ, " +
  "CODIGO_REPRESENTANTE, NOME_REPRESENTANTE, DT_EMISSAO_NF, PORTIFOLIO, SUB_PORTIFOLIO, DESC_MARCA, VALOR_MERCADORIA, VALOR_TOTAL, DT_ALTERACAO";

export const COLUNAS_DIM =
  "CODIGO_CLIENTE, CHAVE_CLIENTE, CNPJ, NOME_CLIENTE, NOME_FANTASIA_CLIENTE, CONSOLIDADOR, CONSOLID_NOME, STATUS_CADASTRO, " +
  "NOME_REPRESENTANTE, CATEGORIA_CLIENTE, GRUPO_CLIENTE, DT_ALTERACAO";
