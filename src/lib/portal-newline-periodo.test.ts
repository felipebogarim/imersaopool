// Portal do representante com fonte Newline: atingimento do motor no período escolhido, sem
// nenhum valor financeiro (R$) no que o representante recebe.
import { describe, expect, it } from "vitest";
import type { LinhaNewline } from "./newline-performance";
import {
  calcularPerformancePeriodo,
  competenciasDoPeriodo,
  criarResolvedorMetas,
  sanitizarResultado,
} from "./performance-newline-periodo";
import {
  aplicarNewlineNosFatosDoPortal,
  atingimentoNewlineParaPortal,
} from "./performance-newline-metas";

const FAM = ["DECOR NEWLINE", "PERFIL"];
const COMPS = competenciasDoPeriodo("2026-01-01", "2026-10-01");
const mensal = (v: number) => Object.fromEntries(COMPS.map((c) => [c, v]));
const ROVA: LinhaNewline = {
  razao_social: "ROVA ILUMINACAO LTDA",
  ordem: 25,
  categoria: "Black",
  metas: { "DECOR NEWLINE": 8000, PERFIL: 7000 },
  total_meta: null,
  realizado: {},
  media: {},
  mensal: { "DECOR NEWLINE": mensal(1234.56), PERFIL: mensal(77.7) },
  valor_sem_familia: 999.99,
  vinculo: { status: "grupo_confirmado", cod_clientes: [5026, 4832, 6001, 6003], motivo: "" },
};

function resultado(sigilo: boolean) {
  const linhas = [ROVA];
  const metaDe = criarResolvedorMetas(
    { periodo_inicio: COMPS[0], periodo_fim: COMPS[9], modalidade: "realizado", familias: FAM },
    [],
    linhas,
  );
  const r = calcularPerformancePeriodo({ linhas, familias: FAM, competencias: COMPS, metaDe });
  return sigilo ? sanitizarResultado(r) : r;
}

describe("portal do representante (Newline)", () => {
  it("o resultado do representante não contém nenhum valor em R$ do faturamento", () => {
    const aberto = resultado(false);
    const sigiloso = resultado(true);
    const reais = new Set<number>();
    const l = aberto.linhas[0];
    for (const f of FAM) reais.add(Math.round(l.familias[f].realizado * 100));
    reais.add(Math.round(l.total.realizado * 100));
    reais.add(Math.round(l.valor_sem_familia * 100));
    const vazou: number[] = [];
    const procurar = (o: unknown) => {
      if (typeof o === "number" && o > 100 && reais.has(Math.round(o * 100))) vazou.push(o);
      else if (o && typeof o === "object") Object.values(o).forEach(procurar);
    };
    procurar(sigiloso.linhas);
    procurar(sigiloso.totais);
    expect(vazou).toEqual([]);
    // o atingimento é o mesmo do resultado aberto
    expect(sigiloso.linhas[0].total.atingimento).toBeCloseTo(l.total.atingimento as number, 8);
  });

  it("detalhe: atingimento por família da linha; pendente ou ausente fica vazio", () => {
    const l = resultado(true).linhas[0];
    const at = atingimentoNewlineParaPortal(l);
    expect(Object.keys(at).sort()).toEqual(FAM);
    expect(at["DECOR NEWLINE"].fonte).toBe("realizado");
    expect(atingimentoNewlineParaPortal({ ...l, pendente: true })).toEqual({});
    expect(atingimentoNewlineParaPortal(null)).toEqual({});
  });

  it("BI do portal: troca só o atingimento; meta oficial preservada; cliente sem linha fica sem", () => {
    const linhas = resultado(true).linhas;
    const facts = [
      {
        cliente: "ROVA ILUMINACAO LTDA",
        familia: "PERFIL",
        atingimento: 0.1,
        fonte: "media",
        metaOficial: 500,
      },
      {
        cliente: "OUTRO LTDA",
        familia: "PERFIL",
        atingimento: 0.9,
        fonte: "media",
        metaOficial: 300,
      },
    ];
    const out = aplicarNewlineNosFatosDoPortal(facts, linhas);
    expect(out[0].atingimento).toBeCloseTo(linhas[0].familias.PERFIL.atingimento as number, 8);
    expect(out[0]).toMatchObject({ fonte: "realizado", metaOficial: 500 });
    expect(out[1]).toMatchObject({ atingimento: null, fonte: null, metaOficial: 300 });
  });
});
