import { describe, expect, it } from "vitest";
import {
  calcularPerformancePeriodo,
  competenciasEfetivas,
  criarResolvedorMetas,
  opcoesPeriodo,
  periodoQueContem,
  rotuloPeriodo,
  type CicloMeta,
} from "./performance-newline-periodo";
import type { LinhaNewline } from "./newline-performance";
import { estadoAtualizacao, periodoAtualizacao, type RunResumo } from "./newline-atualizacao";

const FAM = ["DECOR NEWLINE", "PRO LED"];

function linha(p: Partial<LinhaNewline> & { razao_social: string }): LinhaNewline {
  return {
    categoria: null,
    ordem: 1,
    metas: {},
    total_meta: null,
    realizado: {},
    media: {},
    mensal: {},
    valor_sem_familia: 0,
    vinculo: { status: "confirmada", cod_clientes: [1], motivo: "" },
    ...p,
  };
}

describe("períodos", () => {
  it("monta mês, trimestre, semestre e ano que contêm a competência", () => {
    expect(periodoQueContem("mes", "2026-11-01")).toEqual({
      tipo: "mes",
      inicio: "2026-11-01",
      fim: "2026-11-01",
    });
    expect(periodoQueContem("trimestre", "2026-11-01")).toMatchObject({
      inicio: "2026-10-01",
      fim: "2026-12-01",
    });
    expect(periodoQueContem("semestre", "2026-05-01")).toMatchObject({
      inicio: "2026-01-01",
      fim: "2026-06-01",
    });
    expect(periodoQueContem("ano", "2026-05-01")).toMatchObject({
      inicio: "2026-01-01",
      fim: "2026-12-01",
    });
  });

  it("lista opções do mais recente para o mais antigo, sem repetir", () => {
    const tri = opcoesPeriodo("trimestre", "2025-08-01", "2026-02-01");
    expect(tri.map((p) => p.inicio)).toEqual(["2026-01-01", "2025-10-01", "2025-07-01"]);
    expect(rotuloPeriodo(tri[0])).toBe("1º trimestre 2026");
    expect(rotuloPeriodo({ tipo: "personalizado", inicio: "2025-11-01", fim: "2026-02-01" })).toBe(
      "Novembro 2025 a Fevereiro 2026",
    );
  });

  it("recorta o período à última competência disponível e limita a 12 meses", () => {
    expect(
      competenciasEfetivas({ tipo: "ano", inicio: "2026-01-01", fim: "2026-12-01" }, "2026-03-01"),
    ).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(() =>
      competenciasEfetivas(
        { tipo: "personalizado", inicio: "2025-01-01", fim: "2026-03-01" },
        "2026-03-01",
      ),
    ).toThrow(/12 meses/);
    expect(() =>
      competenciasEfetivas({ tipo: "mes", inicio: "2027-01-01", fim: "2027-01-01" }, "2026-12-01"),
    ).toThrow(/sem competências/);
  });
});

describe("metas por mês", () => {
  const base = { periodo_inicio: "2026-01-01", periodo_fim: "2026-06-30", familias: FAM };
  const ciclo = (p: Partial<CicloMeta>): CicloMeta => ({
    cliente_key: "LOJA A",
    inicio: "2026-07-01",
    fim: "2026-12-01",
    itens: [],
    ...p,
  });

  it("planilha: média é meta mensal; realizado é a meta do período distribuída pelos meses", () => {
    const l = linha({ razao_social: "Loja A", metas: { "PRO LED": 600 } });
    const media = criarResolvedorMetas({ ...base, modalidade: "media" }, [], [l]);
    const real = criarResolvedorMetas({ ...base, modalidade: "realizado" }, [], [l]);
    expect(media(l, "PRO LED", "2026-03-01")).toEqual({ valor: 600, origem: "planilha" });
    expect(real(l, "PRO LED", "2026-03-01")).toEqual({ valor: 100, origem: "planilha" });
    expect(media(l, "DECOR NEWLINE", "2026-03-01")).toBeNull();
  });

  it("não reaproveita a meta da planilha fora do período dela; usa o ciclo vigente", () => {
    const l = linha({ razao_social: "Loja A", metas: { "PRO LED": 600 } });
    const ciclos = [
      ciclo({
        itens: [
          { familia: "PRO LED", vigente_desde: "2026-07-01", meta_mensal: 500 },
          { familia: "PRO LED", vigente_desde: "2026-10-01", meta_mensal: 700 },
        ],
      }),
    ];
    const r = criarResolvedorMetas({ ...base, modalidade: "media" }, ciclos, [l]);
    expect(r(l, "PRO LED", "2026-09-01")).toEqual({ valor: 500, origem: "ciclo" });
    expect(r(l, "PRO LED", "2026-11-01")).toEqual({ valor: 700, origem: "ciclo" });
    // ciclo vencido: nada
    const vencido = criarResolvedorMetas(
      { ...base, modalidade: "media" },
      [ciclo({ fim: "2026-08-01", itens: ciclos[0].itens })],
      [l],
    );
    expect(vencido(l, "PRO LED", "2026-11-01")).toBeNull();
  });

  it("ciclos sobrepostos ou nome repetido na carteira deixam a meta pendente", () => {
    const l = linha({ razao_social: "Loja A" });
    const itens = [{ familia: "PRO LED", vigente_desde: "2026-07-01", meta_mensal: 500 }];
    const dois = criarResolvedorMetas(
      { ...base, modalidade: "media" },
      [ciclo({ itens }), ciclo({ inicio: "2026-09-01", itens })],
      [l],
    );
    expect(dois(l, "PRO LED", "2026-10-01")).toBeNull();
    const rep = criarResolvedorMetas(
      { ...base, modalidade: "media" },
      [ciclo({ itens })],
      [l, linha({ razao_social: "LOJA A " })],
    );
    expect(rep(l, "PRO LED", "2026-10-01")).toBeNull();
  });
});

describe("cálculo do período", () => {
  const base = {
    periodo_inicio: "2026-01-01",
    periodo_fim: "2026-03-31",
    familias: FAM,
    modalidade: "realizado" as const,
  };

  it("período completo da planilha reproduz o atingimento da versão (meta do período)", () => {
    const l = linha({
      razao_social: "Loja A",
      metas: { "PRO LED": 300 },
      mensal: { "PRO LED": { "2026-01-01": 100, "2026-02-01": 50, "2026-03-01": 120 } },
    });
    const comps = ["2026-01-01", "2026-02-01", "2026-03-01"];
    const r = calcularPerformancePeriodo({
      linhas: [l],
      familias: FAM,
      competencias: comps,
      metaDe: criarResolvedorMetas(base, [], [l]),
    });
    const c = r.linhas[0].familias["PRO LED"];
    expect(c.realizado).toBe(270);
    expect(c.meta).toBe(300);
    expect(c.atingimento).toBeCloseTo(0.9);
    expect(c.farol).toBe("otimo");
    // um mês: meta proporcional
    const m = calcularPerformancePeriodo({
      linhas: [l],
      familias: FAM,
      competencias: ["2026-02-01"],
      metaDe: criarResolvedorMetas(base, [], [l]),
    });
    expect(m.linhas[0].familias["PRO LED"]).toMatchObject({
      realizado: 50,
      meta: 100,
      farol: "pode_melhorar",
    });
  });

  it("meta incompleta no período: mostra o faturamento, sem atingimento nem farol", () => {
    const l = linha({
      razao_social: "Loja A",
      metas: { "PRO LED": 300 },
      mensal: { "PRO LED": { "2026-03-01": 120, "2026-04-01": 80 } },
    });
    const r = calcularPerformancePeriodo({
      linhas: [l],
      familias: FAM,
      competencias: ["2026-03-01", "2026-04-01"],
      metaDe: criarResolvedorMetas(base, [], [l]),
    });
    const c = r.linhas[0].familias["PRO LED"];
    expect(c).toMatchObject({
      realizado: 200,
      meta: null,
      meses_com_meta: 1,
      atingimento: null,
      farol: null,
    });
    expect(r.clientes_sem_meta).toBe(1);
    expect(r.totais.total.realizado).toBe(200);
    expect(r.totais.total.atingimento).toBeNull();
  });

  it("vínculo pendente fica fora dos totais; o atingimento total só compara o que tem meta", () => {
    const comps = ["2026-01-01"];
    const a = linha({
      razao_social: "A",
      ordem: 1,
      metas: { "PRO LED": 300 },
      mensal: { "PRO LED": { "2026-01-01": 100 }, "DECOR NEWLINE": { "2026-01-01": 40 } },
    });
    const p = linha({
      razao_social: "P",
      ordem: 2,
      metas: { "PRO LED": 300 },
      vinculo: { status: "grupo_pendente", cod_clientes: [], motivo: "grupo" },
    });
    const r = calcularPerformancePeriodo({
      linhas: [a, p],
      familias: FAM,
      competencias: comps,
      metaDe: criarResolvedorMetas(base, [], [a, p]),
    });
    expect(r.clientes_pendentes).toBe(1);
    expect(r.linhas[1].pendente).toBe(true);
    expect(r.totais.total.realizado).toBe(140);
    expect(r.totais.total.meta).toBe(100);
    expect(r.totais.total.atingimento).toBeCloseTo(1);
    expect(r.totais.familias["PRO LED"].meta).toBe(100);
  });
});

describe("estado de Atualizar dados", () => {
  const run = (p: Partial<RunResumo>): RunResumo => ({
    id: "r",
    tipo: "manual",
    status: "sucesso",
    solicitado_em: "2026-12-11T10:00:00Z",
    iniciado_em: null,
    finalizado_em: null,
    competencia_inicio: "2026-11-01",
    competencia_fim: "2026-12-31",
    ...p,
  });

  it("execução ativa ocupa o botão; aceita não é concluída", () => {
    const e = estadoAtualizacao([
      run({ id: "a", finalizado_em: "2026-12-11T09:00:00Z" }),
      run({ id: "b", status: "solicitada", solicitado_em: "2026-12-11T11:00:00Z" }),
    ]);
    expect(e).toMatchObject({
      fase: "solicitada",
      ocupado: true,
      ultimaAtualizacao: "2026-12-11T09:00:00Z",
    });
    expect(estadoAtualizacao([run({ status: "executando" })]).fase).toBe("executando");
  });

  it("parcial informa meses e representantes divergentes e mantém a última atualização bem-sucedida", () => {
    const e = estadoAtualizacao([
      run({ id: "ok", finalizado_em: "2026-12-10T09:00:00Z" }),
      run({
        id: "p",
        status: "parcial",
        solicitado_em: "2026-12-11T11:00:00Z",
        finalizado_em: "2026-12-11T11:05:00Z",
        erros: ["2026-12: 1 representante(s) com total gravado diferente do extraído"],
        resultado: { divergencias: [{ mes: "2026-12", div: [{ rep: 4939 }] }] },
      }),
      run({ id: "c", status: "cancelada", solicitado_em: "2026-12-11T12:00:00Z" }),
    ]);
    expect(e).toMatchObject({
      fase: "parcial",
      ocupado: false,
      ultimaAtualizacao: "2026-12-10T09:00:00Z",
      mesesDivergentes: ["2026-12"],
      representantesDivergentes: [4939],
    });
    expect(e.detalhe).toMatch(/2026-12/);
  });

  it("sem execuções: ocioso; erro: falhou com nova tentativa possível", () => {
    expect(estadoAtualizacao([]).fase).toBe("ociosa");
    expect(
      estadoAtualizacao([run({ status: "erro", finalizado_em: "2026-12-11T10:01:00Z" })]),
    ).toMatchObject({
      fase: "falhou",
      ocupado: false,
    });
  });

  it("cobre o mês anterior e o atual, inclusive na virada do ano", () => {
    expect(periodoAtualizacao(new Date("2026-12-11T12:00:00Z"))).toEqual({
      inicio: "2026-11-01",
      fim: "2026-12-31",
    });
    expect(periodoAtualizacao(new Date("2027-01-05T12:00:00Z"))).toEqual({
      inicio: "2026-12-01",
      fim: "2027-01-31",
    });
  });
});
