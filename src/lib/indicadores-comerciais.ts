// Fonte compartilhada dos indicadores comerciais oficiais (faturamento, meta, atingimento, farol).
// Performance, Metas (lista, BI Metas, Metas por Rep), Visão Imersão 2, Relatório Executivo e o
// portal leem daqui, então o mesmo cliente, família e período dão os mesmos números em qualquer tela.
//
// Regras:
// - meta oficial = soma das metas mensais oficiais das competências efetivas do período (motor por
//   período: vigência, histórico, aceite e precedência); família/cliente sem meta em todos os meses
//   do período fica sem meta (não entra no atingimento);
// - faturamento realizado = faturamento oficial conciliado (Newline) das mesmas competências;
// - atingimento = Σ realizado com meta ÷ Σ meta (nunca média de percentuais); null sem meta;
// - farol = faixas únicas de performance-farol (statusFromRatio).
// Exceções legítimas (apresentação, não cálculo): sigilo (metas viram pesos relativos, atingimento
// idêntico); índice ponderado por farol do BI do cliente (métrica própria, rotulada); representantes
// Excel (planilha importada, sem faturamento mês a mês); "meta padrão da categoria" (planejamento,
// nunca meta oficial).
import { statusFromRatio, type FarolStatus } from "./performance-farol";

export function atingimentoDe(realizadoComMeta: number, meta: number | null): number | null {
  return meta !== null && meta > 0 ? realizadoComMeta / meta : null;
}

export function farolDe(atingimento: number | null | undefined): FarolStatus | null {
  return statusFromRatio(atingimento);
}

export interface Indicador {
  meta: number | null;
  realizado: number;
  realizadoComMeta: number;
  atingimento: number | null;
  farol: FarolStatus | null;
}

type Celula = { meta: number | null; realizado: number; realizado_com_meta: number };

export function indicadorDaCelula(c: Celula): Indicador {
  const atingimento = atingimentoDe(c.realizado_com_meta, c.meta);
  return {
    meta: c.meta,
    realizado: c.realizado,
    realizadoComMeta: c.meta === null ? 0 : c.realizado_com_meta,
    atingimento,
    farol: farolDe(atingimento),
  };
}

/** Soma de indicadores: Σ realizado com meta ÷ Σ meta (só células com meta). */
export function somarIndicadores(cs: readonly Indicador[]): Indicador {
  let meta = 0;
  let temMeta = false;
  let real = 0;
  let realComMeta = 0;
  for (const c of cs) {
    real += c.realizado;
    if (c.meta !== null) {
      temMeta = true;
      meta += c.meta;
      realComMeta += c.realizadoComMeta;
    }
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const m = temMeta ? r2(meta) : null;
  const atingimento = atingimentoDe(r2(realComMeta), m);
  return {
    meta: m,
    realizado: r2(real),
    realizadoComMeta: r2(realComMeta),
    atingimento,
    farol: farolDe(atingimento),
  };
}

export interface IndicadoresDoCliente {
  total: Indicador;
  familias: ({ familia: string } & Indicador)[];
  /** Vínculo pendente: sem indicadores oficiais (fora dos totais). */
  pendente: boolean;
}

/** Indicadores oficiais de uma linha do motor por período (Performance Newline). */
export function indicadoresDaLinha(
  familias: readonly string[],
  linha: {
    pendente: boolean;
    familias: Record<string, Celula>;
    total: Celula;
  },
): IndicadoresDoCliente {
  return {
    pendente: linha.pendente,
    total: indicadorDaCelula(linha.total),
    familias: familias
      .filter((f) => linha.familias[f])
      .map((f) => ({ familia: f, ...indicadorDaCelula(linha.familias[f]) })),
  };
}
