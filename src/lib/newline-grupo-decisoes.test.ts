import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  existente: null as Record<string, unknown> | null,
  escrita: vi.fn(),
  admin: true,
  resultado: [] as unknown[],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: [{ codigo: 22 }], error: null }),
    from: () => ({
      select: () => {
        const b = {
          eq: () => b,
          maybeSingle: async () => ({ data: mocks.existente, error: null }),
        };
        return b;
      },
      update: (payload: unknown) => {
        mocks.escrita(payload);
        const b = {
          eq: () => b,
          is: () => b,
          select: async () => ({ data: mocks.resultado, error: null }),
        };
        return b;
      },
      insert: async (payload: unknown) => {
        mocks.escrita(payload);
        return { error: null };
      },
      upsert: async (payload: unknown) => {
        mocks.escrita(payload);
        return { error: null };
      },
    }),
  },
}));
import { gravarDecisao, gravarObservacao } from "./newline-grupo-revisao.server";
const context = {
  userId: "u",
  supabase: {
    rpc: async (fn: string) => ({
      data:
        fn === "has_role"
          ? mocks.admin
          : fn === "is_external_rep"
            ? false
            : "c86498e0-be56-4ed4-a362-6cdfbf72eff7",
      error: null,
    }),
  },
};
const chamar = (fn: unknown, data: unknown) =>
  (fn as (dados: unknown, ctx: unknown) => Promise<unknown>)(data, context);
beforeEach(() => {
  mocks.existente = null;
  mocks.admin = true;
  mocks.resultado = [{ cod_cliente: 22 }];
  mocks.escrita.mockClear();
});
describe("decisão e observação de grupos", () => {
  it("recusa gravação de quem não é administrador", async () => {
    mocks.admin = false;
    await expect(
      chamar(gravarDecisao, {
        consolidador: 22,
        agrupamento: "grupo_confirmado",
        agrupamentoAnterior: "pendente",
      }),
    ).rejects.toThrow("Acesso restrito");
    expect(mocks.escrita).not.toHaveBeenCalled();
  });
  it("não substitui uma decisão alterada por outra pessoa", async () => {
    mocks.existente = { agrupamento: "individual_confirmado" };
    await expect(
      chamar(gravarDecisao, {
        consolidador: 22,
        agrupamento: "grupo_confirmado",
        agrupamentoAnterior: "pendente",
      }),
    ).rejects.toThrow("outra pessoa");
    expect(mocks.escrita).not.toHaveBeenCalled();
  });
  it("altera a decisão sem sobrescrever o vínculo ou a observação", async () => {
    mocks.existente = { agrupamento: "pendente" };
    await chamar(gravarDecisao, {
      consolidador: 22,
      agrupamento: "grupo_confirmado",
      agrupamentoAnterior: "pendente",
    });
    expect(mocks.escrita).toHaveBeenCalledTimes(1);
    expect(mocks.escrita.mock.calls[0][0]).toMatchObject({ agrupamento: "grupo_confirmado" });
    expect(mocks.escrita.mock.calls[0][0]).not.toHaveProperty("client_id");
    expect(mocks.escrita.mock.calls[0][0]).not.toHaveProperty("status");
    expect(mocks.escrita.mock.calls[0][0]).not.toHaveProperty("observacao");
  });
  it("detecta uma alteração concorrente entre leitura e gravação", async () => {
    mocks.existente = { agrupamento: "pendente" };
    mocks.resultado = [];
    await expect(
      chamar(gravarDecisao, {
        consolidador: 22,
        agrupamento: "grupo_confirmado",
        agrupamentoAnterior: "pendente",
      }),
    ).rejects.toThrow("outra pessoa");
    expect(mocks.escrita).toHaveBeenCalledTimes(1);
  });
  it("salva a observação sem alterar vínculo ou agrupamento", async () => {
    mocks.existente = { observacao: "antiga" };
    await chamar(gravarObservacao, {
      codigo: 22,
      anterior: "antiga",
      observacao: "nova",
    });
    expect(mocks.escrita).toHaveBeenCalledWith({ observacao: "nova" });
  });
  it("recusa observação alterada por outra pessoa", async () => {
    mocks.existente = { observacao: "editada" };
    await expect(
      chamar(gravarObservacao, { codigo: 22, anterior: "antiga", observacao: "nova" }),
    ).rejects.toThrow("outra pessoa");
    expect(mocks.escrita).not.toHaveBeenCalled();
  });
});
