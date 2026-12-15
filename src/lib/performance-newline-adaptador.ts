// Uma fonte só para Performance, BI e exportações de representantes Newline: o resultado do período
// (performance-newline-periodo) vira uma "versão virtual" com as mesmas linhas que o motor do BI e
// as exportações já consomem. Assim todos usam o mesmo período, faturamento, metas e regras.
import type { PerformanceRow, PerformanceVersion } from "./performance-bi-engine";
import type { FarolStatus } from "./performance-farol";
import type { Periodo, ResultadoPeriodo } from "./performance-newline-periodo";

export const PREFIXO_VERSAO_NEWLINE = "newline-periodo:";

export function idVersaoNewline(repId: string, p: Pick<Periodo, "tipo" | "inicio" | "fim">) {
  return `${PREFIXO_VERSAO_NEWLINE}${repId}:${p.tipo}:${p.inicio}:${p.fim}`;
}
export const ehVersaoNewline = (id: string | null | undefined) =>
  !!id && id.startsWith(PREFIXO_VERSAO_NEWLINE);

export interface PeriodoCalculado {
  periodo: Periodo & { rotulo: string };
  competencias: string[];
  resultado: ResultadoPeriodo & { sigiloso?: boolean };
}

export function versaoVirtual(repId: string, d: PeriodoCalculado): PerformanceVersion {
  const ult = d.competencias[d.competencias.length - 1];
  const fim = ult
    ? new Date(Date.UTC(+ult.slice(0, 4), +ult.slice(5, 7), 0)).toISOString().slice(0, 10)
    : null;
  return {
    id: idVersaoNewline(repId, d.periodo),
    representative_id: repId,
    periodo_label: d.periodo.rotulo,
    periodo_inicio: d.competencias[0] ?? d.periodo.inicio,
    periodo_fim: fim,
    created_at: null,
    familias: d.resultado.familias,
    familia_participacao_categoria: null,
    categoria_participacao: null,
  };
}

/** Linhas no formato do motor do BI. Com valores (equipe), o atingimento geral é Σrealizado/Σmeta. */
export function linhasBI(d: PeriodoCalculado): PerformanceRow[] {
  const r = d.resultado;
  return r.linhas.map((l) => {
    const metas: Record<string, number> = {};
    const realizado: Record<string, number> = {};
    const pct: Record<string, number | null> = {};
    const status: Record<string, string | null> = {};
    for (const f of r.familias) {
      const c = l.familias[f];
      if (c.meta !== null && c.meta > 0) {
        metas[f] = c.meta;
        realizado[f] = c.realizado_com_meta;
      }
      pct[f] = c.atingimento;
      status[f] = c.farol;
    }
    return {
      razao_social: l.razao_social,
      categoria: l.categoria,
      ordem: l.ordem,
      metas,
      // Sem valores (sigilo): metas e realizado já vêm em pontos relativos (sanitizarResultado), não
      // em R$; Σrealizado / Σmeta dá o mesmo atingimento, inclusive com percentuais acima de 1000%.
      realizado,
      familia_pct: pct,
      metas_status: status,
      total_pct: l.total.atingimento,
      total_pct_status: l.total.farol,
      observacao: l.pendente ? `Newline: vínculo pendente (${l.status_vinculo})` : null,
      cod_clientes: [...(l.cod_clientes ?? [])],
      sigiloso: !!r.sigiloso,
    };
  });
}

/**
 * Linhas e totais no formato das exportações. `rows` vai para o Excel (sem metas nem realizado quando
 * sigiloso); `rowsRelatorio` alimenta o relatório, cujas métricas ponderam pela meta (em pontos
 * relativos no sigilo, que o relatório não exibe); `atingimento` é o oficial do período (Σ/Σ).
 */
export function linhasExportacao(d: PeriodoCalculado) {
  const r = d.resultado;
  const sig = !!r.sigiloso;
  const ativas = r.linhas.filter((l) => !l.pendente);
  const montar = (comValores: boolean, comparavel: boolean) =>
    ativas.map((l) => {
      const metas: Record<string, number> = {};
      const realizado: Record<string, number> = {};
      const familia_pct: Record<string, number> = {};
      const metas_status: Record<string, FarolStatus> = {};
      for (const f of r.familias) {
        const c = l.familias[f];
        if (comValores && c.meta !== null && c.meta > 0) metas[f] = c.meta;
        if (comValores && (!comparavel || (c.meta !== null && c.meta > 0))) {
          realizado[f] = comparavel ? c.realizado_com_meta : c.realizado;
        }
        if (c.atingimento !== null) familia_pct[f] = c.atingimento;
        if (c.farol) metas_status[f] = c.farol as FarolStatus;
      }
      return {
        razao_social: l.razao_social,
        categoria: l.categoria,
        metas,
        realizado: comValores ? realizado : null,
        familia_pct,
        metas_status,
        total_meta: comValores ? l.total.meta : null,
        total_pct: l.total.atingimento,
        total_pct_status: (l.total.farol as FarolStatus | null) ?? null,
      };
    });
  const perFamilia: Record<string, number> = {};
  let grand = 0;
  const atingimento: { __total__: number | null } & Record<string, number | null> = {
    __total__: r.totais.total.atingimento,
  };
  for (const f of r.familias) {
    perFamilia[f] = sig ? 0 : (r.totais.familias[f].meta ?? 0);
    grand += perFamilia[f];
    atingimento[f] = r.totais.familias[f].atingimento;
  }
  return {
    rows: montar(!sig, false),
    rowsRelatorio: montar(true, true),
    totals: { perFamilia, grand },
    atingimento,
  };
}
