import { describe, expect, it } from "vitest";
import {
  criarResolvedorMetas,
  metasDoCicloNaoAplicadas,
  type BaseMetas,
  type CicloMeta,
} from "./performance-newline-periodo";

// Planilha-base Jan–Out/2026 (modalidade média: R$/mês) e ciclo do 2º semestre com metas oficiais.
const BASE: BaseMetas = {
  periodo_inicio: "2026-01-01",
  periodo_fim: "2026-10-31",
  modalidade: "media",
  familias: ["DECOR NEWLINE", "PERFIL", "PRO LED"],
};
const LINHAS: { razao_social: string; metas: Record<string, number> }[] = [
  {
    razao_social: "CLIENTE A LTDA",
    metas: { "DECOR NEWLINE": 8000, PERFIL: 7000, "PRO LED": 3000 },
  },
  { razao_social: "AURUM LTDA", metas: { PERFIL: 1000 } },
  { razao_social: "AURUM LTDA", metas: {} },
];
const CICLOS: CicloMeta[] = [
  {
    cliente_key: "CLIENTE A LTDA",
    inicio: "2026-07-01",
    fim: "2026-12-31",
    itens: [
      { familia: "PERFIL", vigente_desde: "2026-07-01", meta_mensal: 7000, origem: "ia" },
      { familia: "PERFIL", vigente_desde: "2026-09-01", meta_mensal: 9000, origem: "gestor" },
      { familia: "PRO LED", vigente_desde: "2026-11-01", meta_mensal: 4000, origem: "gestor" },
      { familia: "DECOR NEWLINE", vigente_desde: "2026-07-01", meta_mensal: 8500, origem: "ia" },
    ],
  },
  {
    cliente_key: "AURUM LTDA",
    inicio: "2026-07-01",
    fim: "2026-12-31",
    itens: [
      { familia: "PERFIL", vigente_desde: "2026-08-01", meta_mensal: 5000, origem: "gestor" },
    ],
  },
];
const A = LINHAS[0];

describe("metas do gestor × planilha-base", () => {
  it("padrão (comportamento atual): nos meses da planilha vale só a planilha", () => {
    const metaDe = criarResolvedorMetas(BASE, CICLOS, LINHAS);
    expect(metaDe(A, "PERFIL", "2026-09-01")).toEqual({ valor: 7000, origem: "planilha" });
    // fora da planilha, o ciclo (qualquer origem) vale
    expect(metaDe(A, "PERFIL", "2026-11-01")).toEqual({ valor: 9000, origem: "ciclo" });
    expect(metaDe(A, "PRO LED", "2026-11-01")).toEqual({ valor: 4000, origem: "ciclo" });
  });

  it("gestor_vigente: a meta do gestor prevalece a partir da sua vigência, só ela", () => {
    const metaDe = criarResolvedorMetas(BASE, CICLOS, LINHAS, { precedencia: "gestor_vigente" });
    expect(metaDe(A, "PERFIL", "2026-08-01")).toEqual({ valor: 7000, origem: "planilha" }); // item vigente é "ia"
    expect(metaDe(A, "PERFIL", "2026-09-01")).toEqual({ valor: 9000, origem: "ciclo" });
    expect(metaDe(A, "PERFIL", "2026-06-01")).toEqual({ valor: 7000, origem: "planilha" }); // antes do ciclo
    expect(metaDe(A, "DECOR NEWLINE", "2026-09-01")).toEqual({ valor: 8000, origem: "planilha" });
    // origens configuráveis: "ia" só prevalece se a regra aprovada incluir
    const comIa = criarResolvedorMetas(BASE, CICLOS, LINHAS, {
      precedencia: "gestor_vigente",
      origensQuePrevalecem: ["gestor", "ia"],
    });
    expect(comIa(A, "DECOR NEWLINE", "2026-09-01")).toEqual({ valor: 8500, origem: "ciclo" });
  });

  it("homônimos: o ciclo não identifica a linha (nunca por semelhança)", () => {
    const metaDe = criarResolvedorMetas(BASE, CICLOS, LINHAS, { precedencia: "gestor_vigente" });
    expect(metaDe(LINHAS[1], "PERFIL", "2026-09-01")).toEqual({ valor: 1000, origem: "planilha" });
    expect(metaDe(LINHAS[1], "PERFIL", "2026-11-01")).toBeNull();
  });

  it("diagnóstico: lista as metas do gestor que a Performance atual ignora, e o motivo", () => {
    const comps = ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"];
    const r = metasDoCicloNaoAplicadas(BASE, CICLOS, LINHAS, comps);
    const resumo = r.map(
      (x) =>
        `${x.cliente_key}|${x.familia}|${x.competencia}|${x.motivo}|${x.meta_ciclo}|${x.meta_planilha}`,
    );
    expect(resumo).toEqual([
      "CLIENTE A LTDA|PERFIL|2026-09-01|planilha_prevalece|9000|7000",
      "CLIENTE A LTDA|PERFIL|2026-10-01|planilha_prevalece|9000|7000",
      "AURUM LTDA|PERFIL|2026-08-01|chave_repetida|5000|null",
      "AURUM LTDA|PERFIL|2026-09-01|chave_repetida|5000|null",
      "AURUM LTDA|PERFIL|2026-10-01|chave_repetida|5000|null",
      "AURUM LTDA|PERFIL|2026-11-01|chave_repetida|5000|null",
    ]);
    // com a regra proposta, sobram só os casos de identificação
    const depois = metasDoCicloNaoAplicadas(BASE, CICLOS, LINHAS, comps, {
      precedencia: "gestor_vigente",
    });
    expect(depois.every((x) => x.motivo === "chave_repetida")).toBe(true);
  });
});
