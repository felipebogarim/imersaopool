import { describe, expect, it } from "vitest";
import {
  competenciasEfetivas,
  competenciasSelecionadas,
  periodoDosMeses,
  rotuloPeriodo,
  ultimos12Fechados,
} from "./performance-newline-periodo";
import { periodoSugerido } from "./performance-newline-bloqueio";
import { periodoDoParam, periodoParaParam } from "./performance-newline-selecao";

describe("meses escolhidos e últimos 12 meses", () => {
  const p = periodoDosMeses(["2026-11-01", "2026-03-01", "2026-04-01", "2026-05-01"])!;

  it("ordena os meses e calcula só os escolhidos", () => {
    expect(p).toEqual({
      tipo: "meses",
      inicio: "2026-03-01",
      fim: "2026-11-01",
      meses: ["2026-03-01", "2026-04-01", "2026-05-01", "2026-11-01"],
    });
    expect(competenciasEfetivas(p, "2026-12-01")).toEqual(p.meses);
    expect(competenciasSelecionadas(p)).toHaveLength(4);
  });

  it("um único mês vira período mensal", () => {
    expect(periodoDosMeses(["2026-10-01"])).toEqual({
      tipo: "mes",
      inicio: "2026-10-01",
      fim: "2026-10-01",
    });
    expect(periodoDosMeses([])).toBeNull();
  });

  it("rótulo agrupa trechos seguidos por ano", () => {
    expect(rotuloPeriodo(p)).toBe("Março a Maio, Novembro 2026");
    const q = periodoDosMeses(["2025-12-01", "2026-01-01", "2026-06-01"])!;
    expect(rotuloPeriodo(q)).toBe("Dezembro 2025 a Janeiro, Junho 2026");
  });

  it("últimos 12 meses fechados terminam no mês anterior ao em andamento", () => {
    const u = ultimos12Fechados("2026-12-01");
    expect(u).toEqual({ tipo: "ultimos12", inicio: "2025-12-01", fim: "2026-11-01" });
    expect(competenciasEfetivas(u, "2026-12-01")).toHaveLength(12);
    expect(rotuloPeriodo(u)).toBe("Últimos 12 meses (Dezembro 2025 a Novembro 2026)");
  });

  it("vai e volta pela URL", () => {
    expect(periodoParaParam(p)).toBe("meses:2026-03,2026-04,2026-05,2026-11");
    expect(periodoDoParam(periodoParaParam(p))).toEqual(p);
    const u = ultimos12Fechados("2026-12-01");
    expect(periodoDoParam(periodoParaParam(u))).toEqual(u);
    expect(periodoDoParam("meses:2026-13")).toBeNull();
  });

  it("sugere os meses já liberados dentro da escolha", () => {
    const bloq = ["2026-03-01", "2026-04-01", "2026-05-01"].map((mes) => ({
      rotulo: "Aguardando certificação" as const,
      mes,
    }));
    expect(periodoSugerido(p, bloq, "2026-12-01")).toEqual({
      tipo: "mes",
      inicio: "2026-11-01",
      fim: "2026-11-01",
    });
    const u = ultimos12Fechados("2026-12-01");
    const bloqU = ["2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"].map(
      (mes) => ({ rotulo: "Aguardando certificação" as const, mes }),
    );
    expect(periodoSugerido(u, bloqU, "2026-12-01")?.meses).toEqual([
      "2026-05-01",
      "2026-06-01",
      "2026-07-01",
      "2026-08-01",
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
    ]);
  });
});
