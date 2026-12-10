// Worker de sincronização Newline → PoolFlux (roda no VPS; nunca no navegador nem no Worker do app).
//
//   node --import tsx scripts/newline-sync/sync.ts --once            processa execuções solicitadas pela tela
//   node --import tsx scripts/newline-sync/sync.ts --once --auto     idem + execução automática (se ligada em newline_config)
//   node --import tsx scripts/newline-sync/sync.ts --carga-completa  todos os representantes e períodos da origem
//   node --import tsx scripts/newline-sync/sync.ts --homologacao --inicio 2026-01 --fim 2026-09 [--rep <codigo>]
//   node --import tsx scripts/newline-sync/sync.ts --extrair-json DIR --inicio 2026-01 --fim 2026-09 [--rep <codigo>]
//
// Configuração: ~/.config/poolflux/newline-sync.json (ou NEWLINE_SYNC_CONFIG); modelo em config.example.json.
// Segredos (senha SQL e chave service_role) ficam em arquivos 600 referenciados pela configuração e
// nunca são impressos.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  normalizarFaturamento,
  type FatItem,
  type FatLinhaOrigem,
} from "../../src/lib/newline-fat";
import { gerarUploadNewline, type Rpc } from "../../src/lib/newline-gerar";
import { SEGREDO_MINIMO, assinarChamada } from "../../src/lib/newline-gateway";
import { COLUNAS_DIM, COLUNAS_FAT, NewlineSql, type SqlConfig } from "./sqlserver";

interface Config {
  company_id: string;
  supabase_url: string;
  /** Prefixo da API REST; "/rest/v1" no Supabase (padrão). */
  rest_path?: string;
  /** Acesso direto (Supabase próprio/homologação local). */
  service_role_key_file?: string;
  /** Lovable Cloud: endpoint do app que recebe as chamadas assinadas (sem service_role no VPS). */
  gateway_url?: string;
  gateway_secret_file?: string;
  worker_name?: string;
  sql: SqlConfig;
  lote?: number;
}

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const log = (evento: string, dados: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), evento, ...dados }));

function carregarConfig(): Config {
  const p =
    process.env.NEWLINE_SYNC_CONFIG ??
    path.join(os.homedir(), ".config/poolflux/newline-sync.json");
  const c = JSON.parse(fs.readFileSync(p, "utf8")) as Config;
  const exp = (s: string) => s.replace(/^~(?=\/)/, os.homedir());
  if (c.service_role_key_file) c.service_role_key_file = exp(c.service_role_key_file);
  if (c.gateway_secret_file) c.gateway_secret_file = exp(c.gateway_secret_file);
  c.sql.password_file = exp(c.sql.password_file);
  return c;
}

/** Chamada assinada ao endpoint do app (Lovable Cloud), que executa a função com a service_role. */
function gatewayRpc(cfg: Config): Rpc {
  const segredo = fs.readFileSync(cfg.gateway_secret_file!, "utf8").trim();
  if (segredo.length < SEGREDO_MINIMO) throw new Error("gateway_secret_file: segredo curto demais");
  return async (fn, args) => {
    const corpo = JSON.stringify({ fn, args });
    // Falha de rede ou da hospedagem (não do banco): até 3 novas tentativas. As gravações são
    // idempotentes (upsert por chave do item/cliente).
    for (let tentativa = 0; ; tentativa++) {
      const ts = String(Date.now());
      let r: Response;
      try {
        r = await fetch(cfg.gateway_url!, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-newline-timestamp": ts,
            "x-newline-signature": assinarChamada(segredo, ts, corpo),
          },
          body: corpo,
          signal: AbortSignal.timeout(120_000),
        });
      } catch (e) {
        if (tentativa < 3) {
          await new Promise((ok) => setTimeout(ok, 2000 * 2 ** tentativa));
          continue;
        }
        throw new Error(`${fn}: falha de rede: ${(e as Error).message}`);
      }
      const txt = await r.text();
      const transitorio =
        r.status === 500 || r.status === 502 || r.status === 504 || r.status >= 520;
      if (transitorio && tentativa < 3) {
        await new Promise((ok) => setTimeout(ok, 2000 * 2 ** tentativa));
        continue;
      }
      if (!r.ok) throw new Error(`${fn}: HTTP ${r.status} ${txt.slice(0, 300)}`);
      return (JSON.parse(txt) as { data: unknown }).data;
    }
  };
}

function supabaseRpc(cfg: Config): Rpc {
  if (cfg.gateway_url) return gatewayRpc(cfg);
  if (!cfg.service_role_key_file) {
    throw new Error("Configure gateway_url + gateway_secret_file ou service_role_key_file");
  }
  const key = fs.readFileSync(cfg.service_role_key_file, "utf8").trim();
  return async (fn, body) => {
    const r = await fetch(
      `${cfg.supabase_url.replace(/\/$/, "")}${cfg.rest_path ?? "/rest/v1"}/rpc/${fn}`,
      {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    const txt = await r.text();
    if (!r.ok) throw new Error(`${fn}: HTTP ${r.status} ${txt.slice(0, 300)}`);
    return txt ? JSON.parse(txt) : null;
  };
}

function mesParaData(m: string, fim = false): string {
  const [y, mm] = m.split("-").map(Number);
  if (!fim) return `${y}-${String(mm).padStart(2, "0")}-01`;
  const d = new Date(Date.UTC(y, mm, 0));
  return d.toISOString().slice(0, 10);
}
function mesesEntre(inicio: string, fim: string): [string, string][] {
  const out: [string, string][] = [];
  let y = Number(inicio.slice(0, 4));
  let m = Number(inicio.slice(5, 7));
  const yf = Number(fim.slice(0, 4));
  const mf = Number(fim.slice(5, 7));
  while (y < yf || (y === yf && m <= mf)) {
    const ini = `${y}-${String(m).padStart(2, "0")}-01`;
    out.push([ini, mesParaData(ini.slice(0, 7), true)]);
    m++;
    if (m === 13) {
      y++;
      m = 1;
    }
  }
  return out;
}

/** Lock simples de processo para impedir duas execuções simultâneas no VPS. */
function travar(): () => void {
  const dir = path.join(os.homedir(), ".local/state/poolflux");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const p = path.join(dir, "newline-sync.lock");
  try {
    fs.writeFileSync(p, String(process.pid), { flag: "wx", mode: 0o600 });
  } catch {
    const pid = Number(fs.readFileSync(p, "utf8"));
    let vivo = false;
    try {
      process.kill(pid, 0);
      vivo = true;
    } catch {
      vivo = false;
    }
    if (vivo) throw new Error(`Outra sincronização em andamento (pid ${pid})`);
    fs.writeFileSync(p, String(process.pid), { mode: 0o600 });
  }
  return () => fs.rmSync(p, { force: true });
}

async function extrairMes(sql: NewlineSql, ini: string, fim: string, rep?: number) {
  const filtroRep = rep ? ` AND CODIGO_REPRESENTANTE = ${Number(rep)}` : "";
  let linhas: FatLinhaOrigem[] = [];
  const lidas = await sql.comRetentativa(`faturamento ${ini.slice(0, 7)}`, () => {
    linhas = [];
    return sql.consultar<FatLinhaOrigem>(
      `SELECT ${COLUNAS_FAT} FROM dbo.VW_COMERCIAL_FATURAMENTO WHERE DT_EMISSAO_NF >= '${ini}' AND DT_EMISSAO_NF < DATEADD(day, 1, CAST('${fim}' AS date))${filtroRep}`,
      (r) => linhas.push(r),
    );
  });
  return { lidas, ...normalizarFaturamento(linhas) };
}

/** Primeira e última data de emissão disponíveis na view de faturamento. */
async function periodoDisponivel(sql: NewlineSql): Promise<[string, string]> {
  let r: Record<string, unknown> = {};
  await sql.comRetentativa("período disponível", () =>
    sql.consultar<Record<string, unknown>>(
      "SELECT MIN(DT_EMISSAO_NF) AS INI, MAX(DT_EMISSAO_NF) AS FIM FROM dbo.VW_COMERCIAL_FATURAMENTO",
      (x) => (r = x),
    ),
  );
  const d = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
  return [d(r.INI), d(r.FIM)];
}

type Totais = Map<string, { itens: number; valor: number }>;
/** Totais por representante dos itens normalizados (o que deveria estar gravado). */
function totaisPorRep(itens: FatItem[]): Totais {
  const t: Totais = new Map();
  for (const i of itens) {
    const k = String(i.cod_representante ?? "");
    const a = t.get(k) ?? { itens: 0, valor: 0 };
    a.itens++;
    a.valor += Number(i.valor_mercadoria) || 0;
    t.set(k, a);
  }
  return t;
}

/** Compara o gravado no PoolFlux com o extraído do mês; devolve as divergências por representante. */
async function conferirMes(rpc: Rpc, company: string, ini: string, fim: string, esperado: Totais) {
  const gravado = (await rpc("newline_svc_totais", {
    _company: company,
    _inicio: ini,
    _fim: fim,
  })) as { cod_representante: number | null; itens: number; valor: number }[];
  const g: Totais = new Map();
  for (const r of gravado ?? []) {
    const k = String(r.cod_representante ?? "");
    const a = g.get(k) ?? { itens: 0, valor: 0 };
    a.itens += Number(r.itens);
    a.valor += Number(r.valor);
    g.set(k, a);
  }
  const div: { rep: string; esperado: unknown; gravado: unknown }[] = [];
  for (const k of new Set([...esperado.keys(), ...g.keys()])) {
    const e = esperado.get(k) ?? { itens: 0, valor: 0 };
    const x = g.get(k) ?? { itens: 0, valor: 0 };
    if (e.itens !== x.itens || Math.abs(e.valor - x.valor) > 0.01)
      div.push({ rep: k, esperado: e, gravado: x });
  }
  return div;
}

/** Contagem independente na origem: itens distintos (filial+nota+série+item) válidos por representante. */
async function contagemOrigem(sql: NewlineSql, ini: string, fim: string) {
  const out = new Map<string, number>();
  await sql.comRetentativa(`contagem ${ini.slice(0, 7)}`, () => {
    out.clear();
    return sql.consultar<Record<string, unknown>>(
      `SELECT CODIGO_REPRESENTANTE AS REP, COUNT(DISTINCT CONCAT(FILIAL, '|', NUMERO_NOTA, '|', SERIE_NOTA, '|', ITN_IN_SEQUENCIA)) AS N ` +
        `FROM dbo.VW_COMERCIAL_FATURAMENTO WHERE DT_EMISSAO_NF >= '${ini}' AND DT_EMISSAO_NF < DATEADD(day, 1, CAST('${fim}' AS date)) ` +
        `AND UPPER(LTRIM(RTRIM(NOT_CH_SITUACAO))) IN ('NORMAL', 'IMPRESSA') GROUP BY CODIGO_REPRESENTANTE`,
      (r) => out.set(r.REP === null || r.REP === undefined ? "" : String(r.REP), Number(r.N)),
    );
  });
  return out;
}

async function extrairClientes(sql: NewlineSql) {
  let out: Record<string, unknown>[] = [];
  await sql.comRetentativa("cadastro de clientes", () => {
    out = [];
    return sql.consultar<Record<string, unknown>>(
      `SELECT ${COLUNAS_DIM} FROM dbo.VW_DIM_CLIENTES`,
      (r) =>
        out.push({
          codigo: Number(r.CODIGO_CLIENTE),
          chave: r.CHAVE_CLIENTE,
          cnpj: r.CNPJ ? String(r.CNPJ).replace(/\D/g, "") : null,
          razao: r.NOME_CLIENTE,
          fantasia: r.NOME_FANTASIA_CLIENTE,
          consolidador: Number(r.CONSOLIDADOR),
          consolidador_nome: r.CONSOLID_NOME,
          status: r.STATUS_CADASTRO,
          nome_representante: r.NOME_REPRESENTANTE,
          categoria: r.CATEGORIA_CLIENTE,
          grupo: r.GRUPO_CLIENTE,
          origem_alterado_em:
            r.DT_ALTERACAO instanceof Date ? r.DT_ALTERACAO.toISOString() : r.DT_ALTERACAO,
        }),
    );
  });
  return out;
}

interface Run {
  id: string;
  company_id: string;
  tipo: string;
  competencia_inicio: string;
  competencia_fim: string;
  cod_representante: number | null;
  solicitado_por: string | null;
}

async function executar(cfg: Config, rpc: Rpc, run: Run) {
  const erros: string[] = [];
  const resumo = {
    linhas_lidas: 0,
    itens_gravados: 0,
    itens_alterados: 0,
    itens_ausentes: 0,
    clientes_gravados: 0,
    uploads_regenerados: 0,
  };
  const resultado: Record<string, unknown> = {
    duplicadas: 0,
    descartadas_situacao: 0,
    valor_extraido: 0,
    divergencias: [] as unknown[],
    meses: [] as unknown[],
  };
  const sql = new NewlineSql(cfg.sql);
  const lote = cfg.lote ?? 1000;
  let status = "sucesso";
  log("execucao_inicio", {
    run: run.id,
    tipo: run.tipo,
    inicio: run.competencia_inicio,
    fim: run.competencia_fim,
    rep: run.cod_representante,
  });
  try {
    const clientes = await extrairClientes(sql);
    for (let i = 0; i < clientes.length; i += lote) {
      const r = (await rpc("newline_svc_ingest_clientes", {
        _company: run.company_id,
        _clientes: clientes.slice(i, i + lote),
      })) as { clientes: number };
      resumo.clientes_gravados += r.clientes;
    }
    const meses = mesesEntre(run.competencia_inicio, run.competencia_fim);
    let leituraCompleta = true;
    for (const [ini, fim] of meses) {
      try {
        const m = await extrairMes(sql, ini, fim, run.cod_representante ?? undefined);
        resumo.linhas_lidas += m.lidas;
        (resultado.duplicadas as number) += m.duplicadas;
        (resultado.descartadas_situacao as number) += m.descartadas_situacao;
        for (let i = 0; i < m.itens.length; i += lote) {
          const r = (await rpc("newline_svc_ingest_itens", {
            _run: run.id,
            _company: run.company_id,
            _itens: m.itens.slice(i, i + lote),
          })) as {
            inseridos: number;
            alterados: number;
          };
          resumo.itens_gravados += r.inseridos;
          resumo.itens_alterados += r.alterados;
        }
        const ausentes = (await rpc("newline_svc_mark_absent", {
          _run: run.id,
          _company: run.company_id,
          _inicio: ini,
          _fim: fim,
          _cod_representante: run.cod_representante,
        })) as number;
        resumo.itens_ausentes += ausentes;
        const esperado = totaisPorRep(m.itens);
        const valorMes = [...esperado.values()].reduce((a, b) => a + b.valor, 0);
        (resultado.valor_extraido as number) += valorMes;
        // Conferência só faz sentido com leitura da base inteira (sem filtro de representante).
        const div: unknown[] = run.cod_representante
          ? []
          : await conferirMes(rpc, run.company_id, ini, fim, esperado);
        if (!run.cod_representante) {
          const origem = await contagemOrigem(sql, ini, fim);
          for (const k of new Set([...origem.keys(), ...esperado.keys()])) {
            const o = origem.get(k) ?? 0;
            const e = esperado.get(k)?.itens ?? 0;
            if (o !== e) div.push({ rep: k, fonte: "origem", itens_origem: o, itens_extraidos: e });
          }
        }
        if (div.length) {
          status = "parcial";
          (resultado.divergencias as unknown[]).push({ mes: ini.slice(0, 7), div });
          erros.push(
            `${ini.slice(0, 7)}: ${div.length} representante(s) com total gravado diferente do extraído`,
          );
        }
        (resultado.meses as unknown[]).push({
          mes: ini.slice(0, 7),
          linhas: m.lidas,
          itens: m.itens.length,
          valor: Math.round(valorMes * 100) / 100,
          ausentes,
          divergencias: div.length,
        });
        log("mes_ok", {
          run: run.id,
          mes: ini.slice(0, 7),
          linhas: m.lidas,
          itens: m.itens.length,
          ausentes,
        });
      } catch (e) {
        leituraCompleta = false;
        erros.push(`${ini.slice(0, 7)}: ${(e as Error).message}`);
        log("mes_erro", { run: run.id, mes: ini.slice(0, 7), erro: (e as Error).message });
      }
    }
    sql.fechar();
    if (!leituraCompleta) status = "parcial";

    // Vínculo automático de representantes (só inequívoco; o resto fica pendente na administração).
    resultado.representantes = await rpc("newline_svc_auto_map_reps", { _company: run.company_id });

    // Regenera os uploads de quem já usa a fonte Newline (substitui o upload Newline ativo da mesma base).
    const reps = (await rpc("newline_svc_reps_newline", { _company: run.company_id })) as {
      representative_id: string;
      cod_representante: number;
      upload_manual_id: string;
    }[];
    for (const r of reps ?? []) {
      if (run.cod_representante && r.cod_representante !== run.cod_representante) continue;
      try {
        await gerarUploadNewline(rpc, {
          companyId: run.company_id,
          representativeId: r.representative_id,
          codRepresentante: r.cod_representante,
          baseUploadId: r.upload_manual_id,
          syncRunId: run.id,
          ativar: true,
        });
        resumo.uploads_regenerados++;
      } catch (e) {
        status = "parcial";
        erros.push(`regeneração ${r.representative_id}: ${(e as Error).message}`);
      }
    }
  } catch (e) {
    status = "erro";
    erros.push((e as Error).message);
    log("execucao_erro", { run: run.id, erro: (e as Error).message });
    sql.fechar();
  }
  await rpc("newline_svc_finish_run", {
    _run: run.id,
    _status: status,
    _resumo: { ...resumo, erros, resultado },
  });
  log("execucao_fim", { run: run.id, status, ...resumo, erros: erros.length });
  return status;
}

async function main() {
  const cfg = carregarConfig();
  const worker = cfg.worker_name ?? os.hostname();

  if (opt("--extrair-json")) {
    // Extração local para homologação (não grava no banco do PoolFlux).
    const dir = opt("--extrair-json")!;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const sql = new NewlineSql(cfg.sql);
    const itens: FatItem[] = [];
    let lidas = 0;
    for (const [ini, fim] of mesesEntre(
      mesParaData(opt("--inicio")!),
      mesParaData(opt("--fim")!, true),
    )) {
      const m = await extrairMes(sql, ini, fim, opt("--rep") ? Number(opt("--rep")) : undefined);
      itens.push(...m.itens);
      lidas += m.lidas;
    }
    const clientes = await extrairClientes(sql);
    sql.fechar();
    fs.writeFileSync(path.join(dir, "itens.json"), JSON.stringify(itens), { mode: 0o600 });
    fs.writeFileSync(path.join(dir, "clientes.json"), JSON.stringify(clientes), { mode: 0o600 });
    log("extracao_local", { linhas: lidas, itens: itens.length, clientes: clientes.length, dir });
    return;
  }

  const destravar = travar();
  try {
    const rpc = supabaseRpc(cfg);
    const fila: Run[] = [];
    if (flag("--homologacao")) {
      const run = (await rpc("newline_svc_create_run", {
        _company: cfg.company_id,
        _tipo: "homologacao",
        _inicio: mesParaData(opt("--inicio")!),
        _fim: mesParaData(opt("--fim")!, true),
        _worker: worker,
        _cod_representante: opt("--rep") ? Number(opt("--rep")) : null,
      })) as Run;
      fila.push(run);
    }
    if (flag("--carga-completa")) {
      const sql = new NewlineSql(cfg.sql);
      const [ini, fim] = await periodoDisponivel(sql);
      sql.fechar();
      log("periodo_disponivel", { inicio: ini, fim });
      fila.push(
        (await rpc("newline_svc_create_run", {
          _company: cfg.company_id,
          _tipo: "carga_completa",
          _inicio: ini,
          _fim: fim,
          _worker: worker,
        })) as Run,
      );
    }
    if (flag("--once")) {
      fila.push(...(((await rpc("newline_svc_claim_runs", { _worker: worker })) as Run[]) ?? []));
    }
    if (flag("--auto")) {
      const hoje = new Date();
      const ini = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 1, 1))
        .toISOString()
        .slice(0, 10);
      const fim = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 0))
        .toISOString()
        .slice(0, 10);
      const ativa = (await rpc("newline_svc_auto_enabled", {
        _company: cfg.company_id,
      })) as boolean;
      if (ativa) {
        fila.push(
          (await rpc("newline_svc_create_run", {
            _company: cfg.company_id,
            _tipo: "automatica",
            _inicio: ini,
            _fim: fim,
            _worker: worker,
          })) as Run,
        );
      } else log("automatica_desligada", { company: cfg.company_id });
    }
    let falhas = 0;
    for (const run of fila) if ((await executar(cfg, rpc, run)) === "erro") falhas++;
    if (!fila.length) log("sem_execucoes");
    process.exitCode = falhas ? 1 : 0;
  } finally {
    destravar();
  }
}

main().catch((e) => {
  log("falha", { erro: (e as Error).message });
  process.exitCode = 2;
});
