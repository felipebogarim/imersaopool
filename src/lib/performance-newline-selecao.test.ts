import { describe, expect, it } from "vitest";
import { periodoDoParam, periodoParaParam } from "./performance-newline-selecao";

describe("período na URL (contexto do relatório)", () => {
  it("ida e volta do parâmetro", () => {
    const p = { tipo: "personalizado", inicio: "2026-01-01", fim: "2026-10-01" } as const;
    expect(periodoParaParam(p)).toBe("personalizado:2026-01:2026-10");
    expect(periodoDoParam("personalizado:2026-01:2026-10")).toEqual(p);
    expect(periodoDoParam("mes:2026-12:2026-12")).toEqual({
      tipo: "mes",
      inicio: "2026-12-01",
      fim: "2026-12-01",
    });
  });

  it("valor inválido é ignorado (vale o período da sessão)", () => {
    for (const v of [null, "", "x:2026-01:2026-02", "mes:2026-1:2026-02", "ano:2026-10:2026-01"])
      expect(periodoDoParam(v)).toBeNull();
  });
});
