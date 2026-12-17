import { beforeEach, describe, expect, it, vi } from "vitest";

const fonte = vi.fn();
const lote = vi.fn();
vi.mock("./performance-newline.functions", () => ({
  fontePerformanceFn: (a: unknown) => fonte(a),
  performanceNewlineCarteiraLoteFn: (a: unknown) => lote(a),
  performanceNewlinePeriodoFn: vi.fn(),
}));

const {
  carregarPeriodosNewlineLote,
  clienteNewlineNoPeriodo,
  limparCacheNewline,
  sincronizarContextoCacheNewline,
  versaoNewlineDoBI,
} = await import("./performance-newline-cliente");

describe("falha ao identificar a fonte da Performance", () => {
  beforeEach(() => {
    sincronizarContextoCacheNewline("");
    limparCacheNewline();
    fonte.mockReset();
    lote.mockReset();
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

  it("isola e invalida o cache de 60s ao mudar usuário, empresa ou nível de acesso", async () => {
    const periodo = { tipo: "mes" as const, inicio: "2026-10-01", fim: "2026-10-01" };
    lote
      .mockResolvedValueOnce({
        "rep-1": { ok: true, dados: { fonte: "newline", nivel: "equipe" } },
      })
      .mockResolvedValueOnce({
        "rep-1": { ok: true, dados: { fonte: "newline", nivel: "leitura" } },
      })
      .mockResolvedValueOnce({
        "rep-1": { ok: true, dados: { fonte: "newline", nivel: "equipe" } },
      });

    sincronizarContextoCacheNewline("user-1|emp-1|gestor|");
    const r1 = await carregarPeriodosNewlineLote([{ repId: "rep-1", periodo }]);
    expect(r1.get("rep-1")).toEqual({ ok: true, dados: { fonte: "newline", nivel: "equipe" } });

    // Mesmo contexto reaproveita o cache de 60s (sem nova chamada).
    await carregarPeriodosNewlineLote([{ repId: "rep-1", periodo }]);
    expect(lote).toHaveBeenCalledTimes(1);

    // Mudança de nível de acesso invalida imediatamente o cache.
    sincronizarContextoCacheNewline("user-1|emp-1|representante|rep-1");
    const r2 = await carregarPeriodosNewlineLote([{ repId: "rep-1", periodo }]);
    expect(r2.get("rep-1")).toEqual({ ok: true, dados: { fonte: "newline", nivel: "leitura" } });
    expect(lote).toHaveBeenCalledTimes(2);

    // Mudança de empresa ou usuário invalida imediatamente o cache.
    sincronizarContextoCacheNewline("user-2|emp-2|admin|");
    await carregarPeriodosNewlineLote([{ repId: "rep-1", periodo }]);
    expect(lote).toHaveBeenCalledTimes(3);
  });
});
