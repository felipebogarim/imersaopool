import { describe, expect, it } from "vitest";
import {
  PERIODO_CARTEIRA,
  definirPeriodoDaCarteira,
  lerPeriodo,
  periodoDoParam,
  periodoParaParam,
} from "./performance-newline-selecao";
import { competenciasDoPeriodo, type Periodo } from "./performance-newline-periodo";

describe("período compartilhado da carteira", () => {
  it("escolher na carteira aplica o mesmo período a cada representante da tela", () => {
    const p: Periodo = { tipo: "semestre", inicio: "2026-07-01", fim: "2026-12-01" };
    definirPeriodoDaCarteira(p, ["rep-a", "rep-b", "rep-a", ""]);
    expect(lerPeriodo(PERIODO_CARTEIRA)).toEqual(p);
    expect(lerPeriodo("rep-a")).toEqual(p);
    expect(lerPeriodo("rep-b")).toEqual(p);
  });

  it("BI Metas, Metas por Rep e Performance leem as mesmas competências do período", () => {
    const p: Periodo = { tipo: "personalizado", inicio: "2026-11-01", fim: "2027-06-01" };
    definirPeriodoDaCarteira(p, ["rep-c"]);
    const meses = competenciasDoPeriodo(
      lerPeriodo(PERIODO_CARTEIRA).inicio,
      lerPeriodo(PERIODO_CARTEIRA).fim,
    );
    expect(meses).toHaveLength(8);
    expect(competenciasDoPeriodo(lerPeriodo("rep-c").inicio, lerPeriodo("rep-c").fim)).toEqual(
      meses,
    );
  });

  it("o período viaja no link (URL) sem perder o tipo", () => {
    const p: Periodo = { tipo: "ano", inicio: "2026-01-01", fim: "2026-12-01" };
    expect(periodoDoParam(periodoParaParam(p))).toEqual(p);
  });
});
