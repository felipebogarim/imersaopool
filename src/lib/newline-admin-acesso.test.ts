import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  ACESSO_ADMIN_NEWLINE_NEGADO,
  acessoAdminNewline,
  exigirAdminNewline,
} from "./newline-admin-acesso";

const NL = "empresa-newline";
const ctx = (r: { admin?: unknown; empresa?: unknown; externo?: unknown; erro?: string }) => {
  const rpc = vi.fn(async (fn: string) => {
    if (r.erro) return { data: null, error: { message: r.erro } };
    const data = fn === "has_role" ? r.admin : fn === "current_company_id" ? r.empresa : r.externo;
    return { data, error: null };
  });
  return { supabase: { rpc }, userId: "u1" };
};

describe("autorização das operações com a conta de serviço (metas/vínculos Newline)", () => {
  it("só administrador interno com a empresa Newline ativa", () => {
    expect(acessoAdminNewline({ admin: true, externo: false, empresa: NL }, NL)).toBe(true);
    expect(acessoAdminNewline({ admin: true, externo: false, empresa: "outra" }, NL)).toBe(false);
    expect(acessoAdminNewline({ admin: false, externo: false, empresa: NL }, NL)).toBe(false);
    expect(acessoAdminNewline({ admin: true, externo: true, empresa: NL }, NL)).toBe(false);
    expect(acessoAdminNewline({ admin: true, externo: null, empresa: NL }, NL)).toBe(false);
    expect(acessoAdminNewline({ admin: "true", externo: false, empresa: NL }, NL)).toBe(false);
  });

  it("nega gestor, admin de outra empresa, representante externo e falha de verificação", async () => {
    await expect(
      exigirAdminNewline(ctx({ admin: true, externo: false, empresa: NL }), NL),
    ).resolves.toBe(NL);
    for (const c of [
      ctx({ admin: false, externo: false, empresa: NL }),
      ctx({ admin: true, externo: false, empresa: "outra" }),
      ctx({ admin: true, externo: false, empresa: null }),
      ctx({ admin: true, externo: true, empresa: NL }),
    ])
      await expect(exigirAdminNewline(c, NL)).rejects.toThrow(ACESSO_ADMIN_NEWLINE_NEGADO);
    await expect(exigirAdminNewline(ctx({ erro: "rls" }), NL)).rejects.toThrow(
      /Falha ao verificar/,
    );
    await expect(
      exigirAdminNewline({ supabase: { rpc: vi.fn() }, userId: "" }, NL),
    ).rejects.toThrow(ACESSO_ADMIN_NEWLINE_NEGADO);
  });

  it("toda função do servidor de metas/vínculos autoriza antes de carregar a conta de serviço", () => {
    const fonte = fs.readFileSync(path.join(__dirname, "metas-importacao.functions.ts"), "utf8");
    const handlers = fonte.split(".handler(").slice(1);
    expect(handlers.length).toBe(3);
    for (const h of handlers) {
      const autoriza = h.indexOf("assertAdmin(");
      const servico = h.indexOf("client.server");
      expect(autoriza).toBeGreaterThan(-1);
      expect(servico).toBeGreaterThan(autoriza);
    }
    expect(fonte).toMatch(/exigirAdminNewline\(context, NEWLINE_COMPANY_ID\)/);
  });
});
