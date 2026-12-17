import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { assinaturaAuditoriaConfere, mensagemAssinada } from "./orca-auditoria";
import { handleOrcaAuditoriaRequest } from "./orca-auditoria.server";

const par = generateKeyPairSync("ed25519");
const publica = par.publicKey
  .export({ type: "spki", format: "der" })
  .subarray(-32)
  .toString("base64");
const outra = generateKeyPairSync("ed25519");
const AGORA = 1_766_000_000_000;

const requisicao = (corpo: string, opts: { ts?: number; chave?: typeof par.privateKey } = {}) => {
  const ts = String(opts.ts ?? AGORA);
  const assinatura = sign(
    null,
    Buffer.from(mensagemAssinada(ts, corpo)),
    opts.chave ?? par.privateKey,
  );
  return new Request("https://x/api/public/orca-auditoria", {
    method: "POST",
    headers: { "x-orca-timestamp": ts, "x-orca-signature": assinatura.toString("base64") },
    body: corpo,
  });
};
type Resultado = { data: unknown; error: { message: string } | null };
const deps = (
  executar = vi.fn(
    async (): Promise<Resultado> => ({ data: { linhas: [], truncado: false }, error: null }),
  ),
) => ({
  chavePublica: publica,
  agora: () => AGORA,
  executar,
});

describe("canal de auditoria somente leitura do Orca", () => {
  it("aceita consulta assinada e repassa só sql e limite à função do banco", async () => {
    const d = deps();
    const r = await handleOrcaAuditoriaRequest(requisicao(JSON.stringify({ sql: "SELECT 1" })), d);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ linhas: [], truncado: false });
    expect(d.executar).toHaveBeenCalledWith(
      { sql: "SELECT 1", limite: 20000 },
      expect.any(AbortSignal),
    );
  });

  it("recusa assinatura de outra chave, corpo alterado e horário fora da janela", async () => {
    const corpo = JSON.stringify({ sql: "SELECT 1" });
    const d = deps();
    expect(
      (await handleOrcaAuditoriaRequest(requisicao(corpo, { chave: outra.privateKey }), d)).status,
    ).toBe(401);
    const adulterada = requisicao(corpo);
    const r2 = new Request(adulterada, { body: JSON.stringify({ sql: "SELECT 2" }) });
    expect((await handleOrcaAuditoriaRequest(r2, d)).status).toBe(401);
    expect(
      (await handleOrcaAuditoriaRequest(requisicao(corpo, { ts: AGORA - 6 * 60_000 }), d)).status,
    ).toBe(401);
    expect(d.executar).not.toHaveBeenCalled();
  });

  it("recusa corpo fora do formato e limite acima do máximo", async () => {
    const d = deps();
    for (const c of [
      { sql: "" },
      { sql: "SELECT 1", extra: 1 },
      { sql: "SELECT 1", limite: 50000 },
    ]) {
      expect((await handleOrcaAuditoriaRequest(requisicao(JSON.stringify(c)), d)).status).toBe(400);
    }
    expect(d.executar).not.toHaveBeenCalled();
  });

  it("devolve o erro do banco (ex.: escrita recusada) sem detalhes internos adicionais", async () => {
    const d = deps(
      vi.fn(
        async (): Promise<Resultado> => ({
          data: null,
          error: { message: "cannot execute UPDATE in a read-only transaction" },
        }),
      ),
    );
    const r = await handleOrcaAuditoriaRequest(requisicao(JSON.stringify({ sql: "SELECT 1" })), d);
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatch(/read-only/);
  });

  it("a chave pública publicada no app é uma chave Ed25519 válida", async () => {
    const { ORCA_AUDITORIA_CHAVE_PUBLICA } = await import("./orca-auditoria");
    expect(Buffer.from(ORCA_AUDITORIA_CHAVE_PUBLICA, "base64")).toHaveLength(32);
    expect(
      await assinaturaAuditoriaConfere(
        ORCA_AUDITORIA_CHAVE_PUBLICA,
        "1",
        "x",
        "A".repeat(86) + "==",
      ),
    ).toBe(false);
  });
});
