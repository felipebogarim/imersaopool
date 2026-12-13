import { describe, expect, it } from "vitest";
import { estadosDasCompetencias, type ExecucaoFinanceira } from "./newline-integridade-periodo";
import { centavosNewline, saldoDaMeta, somaNewline } from "./newline-valores";
import { agregadosParalelos } from "./performance-newline-dados";
import { realizadoBase } from "./performance-metas";
import { mediaDoPortfolio } from "./performance-media-cliente";
import { categoriaPelaMedia, PISOS_CATEGORIA } from "./performance-categoria";

const dez = "2026-12-01";
const nov = "2026-11-01";
const sucesso: ExecucaoFinanceira = {
  status: "sucesso", tipo: "manual", competencia_inicio: nov, competencia_fim: "2026-12-31",
  cod_representante: null,
  resultado: { modo: "protegido", meses: [
    { mes: "2026-11", representantes_conciliados: [4939, 4623] },
    { mes: "2026-12", representantes_conciliados: [4939, 4623] },
  ] },
};

const competenciasBloqueadas = (...args: Parameters<typeof estadosDasCompetencias>) =>
  estadosDasCompetencias(...args).filter((x) => x.estado !== "conciliado").map((x) => x.data);

describe("integridade dos cálculos Newline", () => {
  it("soma centavos com devolução e rejeita respostas financeiras inválidas", async () => {
    expect(somaNewline([0.1, 0.2, -0.05])).toBe(0.25);
    expect(() => centavosNewline(0.001)).toThrow();
    expect(() => centavosNewline(NaN)).toThrow();
    await expect(agregadosParalelos(async () => null, "empresa", 4939, [dez], "faturamento"))
      .rejects.toThrow(/indisponível/);
    await expect(agregadosParalelos(async () => [{ competencia: nov, valor: 1 }], "empresa", 4939, [dez], "faturamento"))
      .rejects.toThrow(/fora da competência/);
  });

  it("não reconstrói realizado na Newline, preservando o cálculo identificado do Excel", () => {
    expect(realizadoBase({ referencia: 100 }, 0.5, null, false)).toBeNull();
    expect(realizadoBase({ referencia: 100 }, 0.5)).toEqual({ valor: 50, fonte: "estimado" });
    expect(mediaDoPortfolio({ media: { PERFIL: -2 } }, "PERFIL", false)).toEqual({ valor: -2, fonte: "media" });
    expect(mediaDoPortfolio({ metas: { PERFIL: 100 }, familia_pct: { PERFIL: 0.5 } }, "PERFIL", false)).toBeNull();
  });

  it("distingue falta, excedente e meta inexistente", () => {
    expect(saldoDaMeta(120000, 83456.78)).toEqual({ falta: 36543.22, excedente: 0 });
    expect(saldoDaMeta(3, 3.01)).toEqual({ falta: 0, excedente: 0.01 });
    expect(saldoDaMeta(0, 42)).toBeNull();
    expect(saldoDaMeta(null, 42)).toBeNull();
  });

  it("aplica o bloqueio por competência e representante até uma nova conciliação", () => {
    const parcial: ExecucaoFinanceira = {
      ...sucesso, status: "parcial", resultado: {
        modo: "protegido",
        meses: [
          { mes: "2026-11", representantes_conciliados: [4939, 4623] },
          { mes: "2026-12", representantes_conciliados: [4623] },
        ],
        divergencias: [{ mes: "2026-12", div: [{ rep: 4939 }] }],
      },
    };
    expect(competenciasBloqueadas([nov, dez], 4939, [parcial, sucesso])).toEqual([dez]);
    expect(competenciasBloqueadas([nov, dez], 4623, [parcial, sucesso])).toEqual([]);
    expect(competenciasBloqueadas([nov, dez], 4939, [sucesso, parcial])).toEqual([]);
    expect(competenciasBloqueadas([nov, dez], 4939, [{ ...sucesso, status: "erro" }, sucesso])).toEqual([nov, dez]);
  });

  it("exige evidência persistida da carteira e não certifica snapshots ou sucesso genérico", () => {
    expect(competenciasBloqueadas([nov], 4939, [])).toEqual([nov]);
    expect(competenciasBloqueadas([nov], 4939, [{ ...sucesso, resultado: {} }])).toEqual([nov]);
    expect(competenciasBloqueadas([nov], 100, [sucesso])).toEqual([nov]);
    expect(competenciasBloqueadas([nov], 4939, [{ ...sucesso, status: "executando" }, sucesso])).toEqual([nov]);
    expect(competenciasBloqueadas([nov], 4939, [{ ...sucesso, tipo: "homologacao" }])).toEqual([nov]);
  });

  it("distingue ausência de evidência, falha e divergência", () => {
    expect(estadosDasCompetencias([nov], 4939, [])).toEqual([{ data: nov, estado: "aguardando_certificacao" }]);
    expect(estadosDasCompetencias([nov], 4939, [{ ...sucesso, status: "erro" }])[0].estado).toBe("indisponivel");
    expect(estadosDasCompetencias([nov], 4939, [{
      ...sucesso, status: "parcial", resultado: { divergencias: [{ mes: "2026-11", div: [{ rep: 4939 }] }] },
    }])[0].estado).toBe("divergente");
  });

  it.each([[2999.99, null], [3000, "Silver"], [5999.99, "Silver"], [6000, "Gold"], [19999.99, "Gold"], [20000, "Black"]] as const)(
    "classifica média mensal %s como %s nos pisos cadastrados em código",
    (media, categoria) => expect(categoriaPelaMedia(media, PISOS_CATEGORIA)).toBe(categoria),
  );
});
