import { beforeEach, describe, expect, it, vi } from "vitest";

const fonte = vi.fn();
vi.mock("./performance-newline.functions", () => ({
  fontePerformanceFn: (a: unknown) => fonte(a),
  performanceNewlinePeriodoFn: vi.fn(),
}));

const { clienteNewlineNoPeriodo, limparCacheNewline, versaoNewlineDoBI } =
  await import("./performance-newline-cliente");

describe("falha ao identificar a fonte da Performance", () => {
  beforeEach(() => {
    limparCacheNewline();
    fonte.mockReset();
  });

  it("BI e Visão Imersão 2 mostram a causa; não caem na versão de planilha", async () => {
    fonte.mockRejectedValue(new Error("gateway indisponível"));
    await expect(versaoNewlineDoBI("rep-1")).rejects.toThrow(
      "Não foi possível verificar a fonte de dados da Performance: gateway indisponível",
    );
    await expect(clienteNewlineNoPeriodo("rep-1", { razaoSocial: "X" })).rejects.toThrow(
      /verificar a fonte/,
    );
  });

  it("representante Excel (fonte manual) segue com as versões, como antes", async () => {
    fonte.mockResolvedValue({ fonte: "manual" });
    await expect(versaoNewlineDoBI("rep-2")).resolves.toBeNull();
    await expect(clienteNewlineNoPeriodo("rep-2", { razaoSocial: "X" })).resolves.toBeNull();
  });
});
