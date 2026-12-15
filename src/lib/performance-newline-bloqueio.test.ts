import { describe, expect, it } from "vitest";
import {
  competenciasBloqueadas,
  faixasBloqueadas,
  periodoSugerido,
  rotuloFaixa,
  rotuloCompetencia,
} from "./performance-newline-bloqueio";

const DEZ = "2026-12-01";

describe("competências bloqueadas pelo portão de certificação", () => {
  it("interpreta a mensagem do servidor (uma ou várias competências)", () => {
    expect(competenciasBloqueadas("Aguardando certificação · 2026-12")).toEqual([
      { rotulo: "Aguardando certificação", mes: DEZ },
    ]);
    expect(competenciasBloqueadas("Divergente · 2026-10 / Indisponível · 2026-11")).toEqual([
      { rotulo: "Divergente", mes: "2026-10-01" },
      { rotulo: "Indisponível", mes: "2026-11-01" },
    ]);
  });
  it("outros erros não são tratados como bloqueio", () => {
    expect(competenciasBloqueadas("Representante sem código Newline vinculado")).toBeNull();
    expect(competenciasBloqueadas("Aguardando certificação · 2026-12 / falha")).toBeNull();
  });
  it("mês em andamento é identificado no rótulo", () => {
    const [c] = competenciasBloqueadas("Aguardando certificação · 2026-12")!;
    expect(rotuloCompetencia(c, DEZ)).toMatch(/\(em andamento\)$/);
    expect(rotuloCompetencia(c, "2027-01-01")).not.toMatch(/andamento/);
  });
  it("sugere o mês anterior só quando o bloqueio é o mês em andamento de um período mensal", () => {
    const bloq = competenciasBloqueadas("Aguardando certificação · 2026-12")!;
    expect(periodoSugerido({ tipo: "mes", inicio: DEZ, fim: DEZ }, bloq, DEZ)).toEqual({
      tipo: "mes",
      inicio: "2026-11-01",
      fim: "2026-11-01",
    });
    expect(
      periodoSugerido({ tipo: "trimestre", inicio: "2026-10-01", fim: DEZ }, bloq, DEZ),
    ).toEqual({ tipo: "personalizado", inicio: "2026-10-01", fim: "2026-11-01" });
    const nov = competenciasBloqueadas("Divergente · 2026-11")!;
    expect(
      periodoSugerido({ tipo: "mes", inicio: "2026-11-01", fim: "2026-11-01" }, nov, DEZ),
    ).toBeNull();
  });

  it("ano com jan–out aguardando: agrupa em faixa e sugere nov–dez (certificado + prévia)", () => {
    const bloq = Array.from({ length: 10 }, (_, k) => ({
      rotulo: "Aguardando certificação" as const,
      mes: `2026-${String(k + 1).padStart(2, "0")}-01`,
    }));
    const faixas = faixasBloqueadas(bloq);
    expect(faixas).toEqual([
      { rotulo: "Aguardando certificação", inicio: "2026-01-01", fim: "2026-10-01", meses: 10 },
    ]);
    expect(rotuloFaixa(faixas[0], DEZ)).toBe("Janeiro a Outubro 2026 · 10 meses");
    expect(periodoSugerido({ tipo: "ano", inicio: "2026-01-01", fim: DEZ }, bloq, DEZ)).toEqual({
      tipo: "personalizado",
      inicio: "2026-11-01",
      fim: DEZ,
    });
  });
  it("sem nenhum mês livre não há sugestão", () => {
    const bloq = competenciasBloqueadas("Divergente · 2026-10 / Divergente · 2026-11")!;
    expect(
      periodoSugerido(
        { tipo: "personalizado", inicio: "2026-10-01", fim: "2026-11-01" },
        bloq,
        DEZ,
      ),
    ).toBeNull();
  });
});
