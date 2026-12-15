// Paridade dos gráficos: o "Resultado por família" (Visão Imersão 2, Relatório Executivo, BI do
// cliente) mostra exatamente o atingimento, o farol e a meta oficial da Performance Newline, inclusive
// acima de 1000%, e nunca a meta padrão da categoria como meta do atingimento.
import { describe, expect, it } from "vitest";
import {
  calcularPerformancePeriodo,
  sanitizarResultado,
  type ResolvedorMetas,
} from "./performance-newline-periodo";
import type { LinhaNewline } from "./newline-performance";
import { linhasBI, versaoVirtual } from "./performance-newline-adaptador";
import { calculateClientBI } from "./performance-bi-engine";
import { indicadoresDaLinha } from "./indicadores-comerciais";
import { resolveClientCommercialData } from "./client-commercial-resolver";

const COMP = ["2026-10-01", "2026-11-01"];
const FAM = ["PERFIL", "PRO LAMP", "DECOR NEWLINE"];
const rova: LinhaNewline = {
  razao_social: "ROVA ILUMINACAO LTDA",
  categoria: "Black",
  ordem: 1,
  metas: {},
  total_meta: null,
  realizado: {},
  media: {},
  mensal: {
    PERFIL: { "2026-10-01": 30000, "2026-11-01": 22000 },
    // meta pequena: atingimento real de 1500%
    "PRO LAMP": { "2026-10-01": 1500, "2026-11-01": 1500 },
    "DECOR NEWLINE": { "2026-10-01": 0, "2026-11-01": 4000 },
  },
  valor_sem_familia: 0,
  vinculo: { status: "grupo_confirmado", cod_clientes: [5026, 6003, 4832], motivo: "" },
};
const metas: Record<string, number> = { PERFIL: 25000, "PRO LAMP": 100, "DECOR NEWLINE": 5000 };
const metaDe: ResolvedorMetas = (_l, f) => ({ valor: metas[f], origem: "ciclo" });
const res = calcularPerformancePeriodo({
  linhas: [rova],
  familias: FAM,
  competencias: COMP,
  metaDe,
});
const calc = {
  periodo: { tipo: "personalizado" as const, inicio: COMP[0], fim: COMP[1], rotulo: "out–nov/26" },
  competencias: COMP,
  resultado: res,
};

describe("gráficos: mesma matemática da Performance", () => {
  it("Resultado por família da ROVA = Performance (atingimento, farol e meta oficial)", () => {
    const versao = versaoVirtual("rep-basso", calc);
    const bi = calculateClientBI(versao, linhasBI(calc)[0]);
    const perf = indicadoresDaLinha(res.familias, res.linhas[0]);
    for (const f of perf.familias) {
      const g = bi.familias.find((x) => x.familia === f.familia)!;
      expect(g.atingimento_ratio).toBe(f.atingimento);
      expect(g.farol).toBe(f.farol);
      expect(g.meta_linha).toBe(f.meta);
    }
    // 1500% aparece no gráfico (antes era descartado pelo limite de plausibilidade da planilha)
    expect(bi.familias.find((x) => x.familia === "PRO LAMP")!.atingimento_ratio).toBe(15);
  });

  it("no sigilo o gráfico mantém os percentuais e sinaliza valores restritos", () => {
    const sig = { ...calc, resultado: sanitizarResultado(res) };
    const row = linhasBI(sig)[0];
    expect(row.sigiloso).toBe(true);
    const bi = calculateClientBI(versaoVirtual("rep-basso", sig), row);
    const perf = indicadoresDaLinha(res.familias, res.linhas[0]);
    for (const f of perf.familias)
      expect(bi.familias.find((x) => x.familia === f.familia)!.atingimento_ratio).toBeCloseTo(
        f.atingimento!,
        9,
      );
  });

  it("VI2/Executivo: cabeçalho e barras do cliente vêm do mesmo período e linha", async () => {
    const versao = versaoVirtual("rep-basso", calc);
    const row = linhasBI(calc)[0];
    const sb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                id: "rova",
                razao_social: "ROVA ILUMINACAO LTDA",
                nome_fantasia: "ROVA",
                categoria: "Gold",
                representative_id: "rep-basso",
                codigo_erp: "5026",
              },
              error: null,
            }),
          }),
        }),
      }),
    };
    const r = await resolveClientCommercialData("rova", {
      customSupabase: sb as never,
      newline: async () => ({
        dados: calc as never,
        linha: res.linhas[0],
        criterio: "codigo_erp" as never,
        situacao: { tipo: "ok" },
        versao,
        row,
      }),
    });
    expect(r.status).toBe("linked");
    if (r.status !== "linked") return;
    expect(r.geralPct).toBeCloseTo(res.linhas[0].total.atingimento! * 100, 9);
    const perf = indicadoresDaLinha(res.familias, res.linhas[0]);
    for (const f of perf.familias)
      expect(r.familias.find((x) => x.familia === f.familia)?.pct).toBeCloseTo(
        f.atingimento! * 100,
        9,
      );
  });
});

describe("categoria oficial no período", () => {
  it("a linha do período preserva a origem da categoria (ROVA Black pelo ERP)", () => {
    const r = calcularPerformancePeriodo({
      linhas: [{ ...rova, categoria_fonte: "cadastro_erp", categoria_planilha: "Gold" }],
      familias: FAM,
      competencias: COMP,
      metaDe,
    });
    expect(r.linhas[0].categoria).toBe("Black");
    expect(r.linhas[0].categoria_fonte).toBe("cadastro_erp");
  });

  it("categoria vinda da planilha fica marcada como não oficial", () => {
    const r = calcularPerformancePeriodo({
      linhas: [{ ...rova, categoria: "Gold", categoria_fonte: "planilha" }],
      familias: FAM,
      competencias: COMP,
      metaDe,
    });
    expect(r.linhas[0].categoria_fonte).toBe("planilha");
  });
});
