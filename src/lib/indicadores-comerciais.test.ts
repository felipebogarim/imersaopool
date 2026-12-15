// Testes comparativos entre telas: o mesmo cliente, família e período dão os mesmos números
// oficiais na Performance (motor por período), nos indicadores compartilhados (Visão Imersão 2 e
// Relatório Executivo) e no BI Metas / Metas por Rep (fatos agregados).
import { describe, expect, it } from "vitest";
import {
  atingimentoDe,
  farolDe,
  indicadoresDaLinha,
  somarIndicadores,
} from "./indicadores-comerciais";
import { calcularPerformancePeriodo, type ResolvedorMetas } from "./performance-newline-periodo";
import { faixaFarol, type LinhaNewline } from "./newline-performance";
import { buildMetasBiFacts, totalMetasBi, aggregateMetasBi } from "./performance-metas-bi";
import {
  aplicarNewlineNoBiMetas,
  type NewlineDoRep,
} from "@/components/performance-metas/use-metas-newline";

const COMP = ["2026-07-01", "2026-08-01", "2026-09-01"];
const FAM = ["PERFIL", "PRO LAMP", "DECOR NEWLINE"];

const linha = (razao: string, mensal: Record<string, number[]>, ordem: number): LinhaNewline => ({
  razao_social: razao,
  categoria: "Black",
  ordem,
  metas: {},
  total_meta: null,
  realizado: {},
  media: {},
  mensal: Object.fromEntries(
    Object.entries(mensal).map(([f, vs]) => [
      f,
      Object.fromEntries(COMP.map((c, i) => [c, vs[i]])),
    ]),
  ),
  valor_sem_familia: 0,
  vinculo: { status: "grupo_confirmado", cod_clientes: [5026], motivo: "" },
});

// Metas oficiais mensais: PERFIL 10 mil/mês; PRO LAMP só em 2 dos 3 meses (incompleta: fora);
// DECOR NEWLINE 5 mil/mês. Cliente B: PERFIL 3 mil/mês.
const metas: Record<string, Record<string, (number | null)[]>> = {
  "ROVA ILUMINACAO LTDA": {
    PERFIL: [10000, 10000, 10000],
    "PRO LAMP": [2000, 2000, null],
    "DECOR NEWLINE": [5000, 5000, 5000],
  },
  "CLIENTE B": { PERFIL: [3000, 3000, 3000] },
};
const metaDe: ResolvedorMetas = (l, f, c) => {
  const v = metas[l.razao_social]?.[f]?.[COMP.indexOf(c)];
  return v ? { valor: v, origem: "ciclo" as never } : null;
};

const res = calcularPerformancePeriodo({
  linhas: [
    linha(
      "ROVA ILUMINACAO LTDA",
      {
        PERFIL: [12000, 8000, 9500.55],
        "PRO LAMP": [4000, 0, 1000],
        "DECOR NEWLINE": [0, 2500, 1200],
      },
      1,
    ),
    linha("CLIENTE B", { PERFIL: [1000, 2000, 4000] }, 2),
  ],
  familias: FAM,
  competencias: COMP,
  metaDe,
});

describe("indicadores comerciais: mesma base, mesmos números em todas as telas", () => {
  it("fórmula única: Σ realizado com meta ÷ Σ meta; família sem meta em algum mês fica fora", () => {
    const rova = res.linhas[0];
    expect(rova.familias["PRO LAMP"].meta).toBeNull();
    expect(rova.total.meta).toBe(45000);
    expect(rova.total.atingimento).toBeCloseTo((12000 + 8000 + 9500.55 + 2500 + 1200) / 45000, 10);
    expect(atingimentoDe(1, 0)).toBeNull();
  });

  it("farol: a faixa do motor é a mesma da régua oficial", () => {
    for (const r of [0, 0.3, 0.5, 0.69, 0.7, 0.9, 1, 1.01, 12])
      expect(faixaFarol(r)).toBe(farolDe(r));
  });

  it("Performance × Visão Imersão 2 / Relatório Executivo: indicadores da linha idênticos", () => {
    for (const l of res.linhas) {
      const ind = indicadoresDaLinha(res.familias, l);
      expect(ind.total.atingimento).toBe(l.total.atingimento);
      expect(ind.total.meta).toBe(l.total.meta);
      for (const f of ind.familias) {
        expect(f.atingimento).toBe(l.familias[f.familia].atingimento);
        expect(f.farol).toBe(l.familias[f.familia].farol);
      }
      // a soma das famílias reproduz o total da linha
      expect(somarIndicadores(ind.familias).atingimento).toBeCloseTo(l.total.atingimento!, 12);
    }
  });

  it("Performance × BI Metas / Metas por Rep: total, por cliente e por portfólio idênticos", () => {
    const clientes = res.linhas.map((l, i) => ({
      id: `row-${i}`,
      razao_social: l.razao_social,
      categoria: "Black",
      repId: "rep-1",
      repName: "Rep",
    }));
    const backend = clientes.map((c) => ({
      row_id: c.id,
      representative_id: "rep-1",
      rep_regiao: null,
      cliente_regiao: null,
      cliente_uf: null,
      cliente_cidade: null,
      ciclo_inicio: null,
      ciclo_fim: null,
      metas: {},
      realizado: {},
      media: {},
      familia_pct: {},
      // metas salvas (inclui IA/mínimo não revisado) que NÃO podem entrar no BI de rep Newline
      items: [{ familia: "PRO LAMP", meta_mensal: 99999, origem: "ia" }],
    }));
    const porRep = new Map<string, NewlineDoRep>([
      [
        "rep-1",
        {
          repId: "rep-1",
          rotulo: "3º tri",
          dados: [
            {
              periodo: { tipo: "trimestre", inicio: COMP[0], fim: COMP[2], rotulo: "3º tri" },
              competencias: COMP,
              resultado: res,
            } as never,
          ],
        },
      ],
    ]);
    const facts = buildMetasBiFacts(
      clientes,
      aplicarNewlineNoBiMetas(backend as never, clientes, porRep, COMP.length),
      COMP,
    );
    const somaTot = somarIndicadores(
      res.linhas.map((l) => ({
        ...l.total,
        realizadoComMeta: l.total.realizado_com_meta,
        farol: null,
      })),
    );
    expect(totalMetasBi(facts).atingimento).toBeCloseTo(somaTot.atingimento!, 12);
    expect(totalMetasBi(facts).metaComBase).toBeCloseTo(res.totais.total.meta!, 6);
    expect(totalMetasBi(facts).atingimento).toBeCloseTo(res.totais.total.atingimento!, 12);
    for (const [i, l] of res.linhas.entries()) {
      const doCliente = totalMetasBi(facts.filter((f) => f.rowId === `row-${i}`));
      expect(doCliente.atingimento).toBeCloseTo(l.total.atingimento!, 12);
    }
    const porFamilia = aggregateMetasBi(facts, "familia");
    expect(porFamilia.filter((a) => a.atingimento !== null).length).toBe(2);
    for (const agg of porFamilia) {
      const t = res.totais.familias[agg.key];
      if (!t || t.meta === null) expect(agg.atingimento).toBeNull();
      else expect(agg.atingimento).toBeCloseTo(t.atingimento!, 12);
    }
  });
});
