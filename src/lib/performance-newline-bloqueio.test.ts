import { describe, expect, it } from "vitest";
import {
  competenciasBloqueadas,
  periodoSugerido,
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
    ).toBeNull();
    const nov = competenciasBloqueadas("Divergente · 2026-11")!;
    expect(
      periodoSugerido({ tipo: "mes", inicio: "2026-11-01", fim: "2026-11-01" }, nov, DEZ),
    ).toBeNull();
  });
});
