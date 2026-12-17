import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  ORCA_AUDITORIA_CHAVE_PUBLICA,
  ORCA_AUDITORIA_PATH,
  ORCA_AUDITORIA_REVISAO,
  assinaturaAuditoriaConfere,
  mensagemAssinada,
  sha256Hex,
} from "./orca-auditoria";
import { handleOrcaAuditoriaRequest } from "./orca-auditoria.server";

const par = generateKeyPairSync("ed25519");
const publica = par.publicKey
  .export({ type: "spki", format: "der" })
  .subarray(-32)
  .toString("base64");
const outra = generateKeyPairSync("ed25519");
const AGORA = 1_766_000_000_000;
const URL_BASE = "https://app.exemplo";

type Opcoes = {
  ts?: number;
  chave?: typeof par.privateKey;
  nonce?: string;
  metodoAssinado?: string;
  rotaAssinada?: string;
  rotaReal?: string;
  corpoReal?: string;
};

async function requisicao(corpo: string, o: Opcoes = {}) {
  const ts = String(o.ts ?? AGORA);
  const nonce = o.nonce ?? randomUUID();
  const msg = await mensagemAssinada({
    metodo: o.metodoAssinado ?? "POST",
    rota: o.rotaAssinada ?? ORCA_AUDITORIA_PATH,
    timestamp: ts,
    nonce,
    corpo,
  });
  const assinatura = sign(null, Buffer.from(msg), o.chave ?? par.privateKey).toString("base64");
  return new Request(URL_BASE + (o.rotaReal ?? ORCA_AUDITORIA_PATH), {
    method: "POST",
    headers: { "x-orca-timestamp": ts, "x-orca-nonce": nonce, "x-orca-signature": assinatura },
    body: o.corpoReal ?? corpo,
  });
}

/** Banco simulado: registra nonces como o SQL (repetição → false) e devolve a consulta. */
function bancoSimulado() {
  const nonces = new Set<string>();
  type Resp = { data: unknown; error: { message: string } | null };
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>): Promise<Resp> => {
    if (fn === "orca_auditoria_registrar") {
      const n = String(args.p_nonce);
      if (nonces.has(n)) return { data: false, error: null };
      nonces.add(n);
      return { data: true, error: null };
    }
    return { data: { linhas: [{ ok: 1 }], truncado: false }, error: null };
  });
  return { chavePublica: publica, agora: () => AGORA, rpc };
}

const corpo = JSON.stringify({ sql: "SELECT 1" });

// Cliente real simulado: como no supabase-js, rpc é método de classe e depende de `this`.
vi.mock("@/integrations/supabase/client.server", () => {
  class ClienteComThis {
    private registrados = new Set<string>();
    rpc(fn: string, args: Record<string, unknown>) {
      const resp =
        fn === "orca_auditoria_registrar"
          ? { data: !this.registrados.has(String(args.p_nonce)), error: null }
          : { data: { linhas: [{ via: "cliente" }], truncado: false }, error: null };
      this.registrados.add(String(args.p_nonce));
      return { abortSignal: async () => resp };
    }
  }
  const real = new ClienteComThis();
  return {
    supabaseAdmin: new Proxy({} as ClienteComThis, {
      get: (_, prop, receiver) => Reflect.get(real, prop, receiver),
    }),
  };
});

describe("canal de auditoria somente leitura do Orca", () => {
  it("aceita requisição assinada: registra o nonce com o hash do SQL e consulta", async () => {
    const d = bancoSimulado();
    const r = await handleOrcaAuditoriaRequest(await requisicao(corpo), d);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ linhas: [{ ok: 1 }], truncado: false });
    const [registro, consulta] = d.rpc.mock.calls;
    expect(registro[0]).toBe("orca_auditoria_registrar");
    expect(registro[1].p_sql_sha256).toBe(await sha256Hex("SELECT 1"));
    expect(consulta[0]).toBe("orca_auditoria_consultar");
    expect(consulta[1]).toMatchObject({
      p_sql: "SELECT 1",
      p_nonce: registro[1].p_nonce,
      p_limite: 20000,
    });
  });

  it("recusa a repetição exata de uma requisição válida dentro da janela", async () => {
    const d = bancoSimulado();
    const req = await requisicao(corpo);
    const copia = req.clone();
    expect((await handleOrcaAuditoriaRequest(req, d)).status).toBe(200);
    const r2 = await handleOrcaAuditoriaRequest(copia, d);
    expect(r2.status).toBe(409);
    expect(d.rpc.mock.calls.filter((c) => c[0] === "orca_auditoria_consultar")).toHaveLength(1);
  });

  it("a assinatura cobre método, rota, horário, nonce e corpo exato", async () => {
    const d = bancoSimulado();
    const casos = [
      await requisicao(corpo, { chave: outra.privateKey }),
      await requisicao(corpo, { metodoAssinado: "GET" }),
      await requisicao(corpo, { rotaAssinada: "/api/public/newline-worker" }),
      await requisicao(corpo, { corpoReal: JSON.stringify({ sql: "SELECT 2" }) }),
      await requisicao(corpo, { ts: AGORA - 6 * 60_000 }),
      await requisicao(corpo, { nonce: "nao-e-uuid" }),
    ];
    for (const req of casos) expect((await handleOrcaAuditoriaRequest(req, d)).status).toBe(401);
    // nonce trocado depois da assinatura
    const req = await requisicao(corpo);
    const h = new Headers(req.headers);
    h.set("x-orca-nonce", randomUUID());
    const trocado = new Request(req.url, { method: "POST", headers: h, body: corpo });
    expect((await handleOrcaAuditoriaRequest(trocado, d)).status).toBe(401);
    // rota diferente da do canal
    const outraRota = await requisicao(corpo, { rotaReal: "/api/public/outra" });
    expect((await handleOrcaAuditoriaRequest(outraRota, d)).status).toBe(405);
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it("recusa corpo fora do formato e limite acima do máximo", async () => {
    const d = bancoSimulado();
    for (const c of [
      { sql: "" },
      { sql: "SELECT 1", extra: 1 },
      { sql: "SELECT 1", limite: 50000 },
    ]) {
      expect(
        (await handleOrcaAuditoriaRequest(await requisicao(JSON.stringify(c)), d)).status,
      ).toBe(400);
    }
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it("devolve a recusa do banco (ex.: consulta fora do escopo) como 422", async () => {
    const d = bancoSimulado();
    d.rpc.mockImplementation(async (fn: string, _args: Record<string, unknown>) =>
      fn === "orca_auditoria_registrar"
        ? { data: true, error: null }
        : { data: null, error: { message: "orca_auditoria: consulta bloqueada fora do escopo" } },
    );
    const r = await handleOrcaAuditoriaRequest(await requisicao(corpo), d);
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatch(/fora do escopo/);
  });

  it("usa o cliente service_role real chamando rpc como método (this preservado)", async () => {
    const r = await handleOrcaAuditoriaRequest(await requisicao(corpo), {
      chavePublica: publica,
      agora: () => AGORA,
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("x-orca-auditoria-revisao")).toBe(ORCA_AUDITORIA_REVISAO);
    expect(await r.json()).toEqual({ linhas: [{ via: "cliente" }], truncado: false });
  });

  it("falha inesperada após a assinatura: 500 com detalhe só para o Orca", async () => {
    const r = await handleOrcaAuditoriaRequest(await requisicao(corpo), {
      ...bancoSimulado(),
      rpc: async () => {
        throw new TypeError("quebrou");
      },
    });
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({
      error: "falha ao executar a auditoria",
      detalhe: "TypeError: quebrou",
    });
    const sem = await handleOrcaAuditoriaRequest(
      await requisicao(corpo, { chave: outra.privateKey }),
      {
        ...bancoSimulado(),
        rpc: async () => {
          throw new TypeError("quebrou");
        },
      },
    );
    expect(sem.status).toBe(401);
    expect(await sem.json()).toEqual({ error: "não autorizado" });
  });

  it("a chave pública publicada no app é uma chave Ed25519 válida", async () => {
    expect(Buffer.from(ORCA_AUDITORIA_CHAVE_PUBLICA, "base64")).toHaveLength(32);
    expect(
      await assinaturaAuditoriaConfere(ORCA_AUDITORIA_CHAVE_PUBLICA, "x", "A".repeat(86) + "=="),
    ).toBe(false);
  });
});
