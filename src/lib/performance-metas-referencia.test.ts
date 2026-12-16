import { describe, expect, it } from "vitest";
import {
  estadoAtualDaCategoria,
  periodoDaReferencia,
  rotuloReferencia,
  semestreDaCompetencia,
  ultimoTrimestreFechado,
} from "./performance-metas-referencia";
import { situacaoCategoria } from "./performance-categoria";

describe("referência histórica do painel de metas", () => {
  it("padrão: últimos 12 meses fechados (dez/26 → dez/25 a nov/26)", () => {
    const p = periodoDaReferencia({ tipo: "ultimos12" }, "2026-12-01");
    expect(p).toMatchObject({ tipo: "ultimos12", inicio: "2025-12-01", fim: "2026-11-01" });
    expect(rotuloReferencia({ tipo: "ultimos12" }, "2026-12-01")).toMatch(/^Média dos últimos 12/);
  });

  it("último trimestre fechado é o trimestre civil anterior ao corrente", () => {
    expect(ultimoTrimestreFechado("2026-12-01")).toMatchObject({
      inicio: "2026-07-01",
      fim: "2026-09-01",
    });
    expect(ultimoTrimestreFechado("2027-01-01")).toMatchObject({
      inicio: "2026-10-01",
      fim: "2026-12-01",
    });
    expect(ultimoTrimestreFechado("2026-04-01")).toMatchObject({
      inicio: "2026-01-01",
      fim: "2026-03-01",
    });
  });

  it("meses selecionados ignoram o mês em andamento e caem no padrão se vazios", () => {
    const p = periodoDaReferencia(
      { tipo: "meses", meses: ["2026-03-01", "2026-05-01", "2026-12-01"] },
      "2026-12-01",
    );
    expect(p).toMatchObject({ tipo: "meses", meses: ["2026-03-01", "2026-05-01"] });
    expect(periodoDaReferencia({ tipo: "meses", meses: ["2026-12-01"] }, "2026-12-01").tipo).toBe(
      "ultimos12",
    );
  });
});

describe("período da meta", () => {
  it("título fixo do semestre da competência", () => {
    expect(semestreDaCompetencia("2027-01-01")).toMatchObject({
      inicio: "2027-01-01",
      fim: "2027-06-01",
      numero: 1,
      titulo: "1º semestre de 2027",
      faixa: "jan a jun/2027",
    });
    expect(semestreDaCompetencia("2027-09-01").faixa).toBe("jul a dez/2027");
  });
});

describe("estado atual da categoria", () => {
  it("usa o faturamento real do ano: média e acumulado reais, não estimados", () => {
    const e = estadoAtualDaCategoria({ valor: 251_900, meses: 11, ano: 2026 }, null)!;
    expect(e.media.total).toBeCloseTo(22_900, 0);
    expect(e.acumulado).toEqual({ valor: 251_900, meses: 11, ano: 2026, estimado: false });
    const s = situacaoCategoria("Black", e.media, e.acumulado);
    expect(s.estado).toBe("garantida"); // 251,9k ≥ piso anual Black (20k × 12)
    expect(s.acumuladoEstimado).toBe(false);
  });

  it("não depende da meta: mesma apuração, mesma situação", () => {
    const e = estadoAtualDaCategoria({ valor: 66_000, meses: 11, ano: 2026 }, null)!;
    const s = situacaoCategoria("Gold", e.media, e.acumulado);
    expect(s.estado).toBe("mantida_ritmo"); // 6k/mês = piso Gold; faltam 6k até dezembro
    expect(s.manter?.totalNecessario).toBe(6_000);
  });

  it("sem faturamento real: sem base", () => {
    expect(estadoAtualDaCategoria({ valor: null, meses: 11, ano: 2026 }, null)).toBeNull();
    expect(estadoAtualDaCategoria(null, null)).toBeNull();
  });
});
