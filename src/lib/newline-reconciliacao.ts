// Regra definitiva de atribuição do faturamento Newline (16/12/2026):
//   - Faturamento corporativo: todas as notas do cliente somam no grupo oficial do ERP (código
//     consolidador), qualquer que seja o representante da nota.
//   - Performance comercial: cada nota pertence ao representante registrado nela; troca de carteira
//     não move notas antigas para o representante novo.
//   - Metas: ficam no representante responsável pelo ciclo; não há redistribuição automática.
// A reconciliação garante que a soma das partes por representante é exatamente o total corporativo
// do grupo (cada nota em uma única parte, sem duplicidade). Contas em centavos inteiros.

export interface NotaConsolidada {
  consolidador: number;
  cod_representante: number | null;
  corporativo?: boolean | null;
  valor: number;
}

export interface ParteRepresentante {
  /** Representante registrado na nota; null = nota sem representante. */
  cod_representante: number | null;
  valor: number;
  valor_corporativo: number;
}

export interface ReconciliacaoConsolidador {
  consolidador: number;
  /** Total corporativo: todas as notas do grupo oficial. */
  total: number;
  total_corporativo: number;
  partes: ParteRepresentante[];
  soma_partes: number;
  diferenca: number;
  reconciliado: boolean;
}

const cent = (v: number) => Math.round(Number(v || 0) * 100);

/** Total corporativo por consolidador e a parte de cada representante da nota. */
export function reconciliarPorConsolidador(
  notas: readonly NotaConsolidada[],
): Map<number, ReconciliacaoConsolidador> {
  const grupos = new Map<
    number,
    { total: number; corp: number; partes: Map<number | null, { v: number; c: number }> }
  >();
  for (const n of notas) {
    const g = grupos.get(n.consolidador) ?? { total: 0, corp: 0, partes: new Map() };
    const v = cent(n.valor);
    g.total += v;
    if (n.corporativo) g.corp += v;
    const rep = n.cod_representante ?? null;
    const p = g.partes.get(rep) ?? { v: 0, c: 0 };
    p.v += v;
    if (n.corporativo) p.c += v;
    g.partes.set(rep, p);
    grupos.set(n.consolidador, g);
  }
  const saida = new Map<number, ReconciliacaoConsolidador>();
  for (const [cs, g] of grupos) {
    const partes = [...g.partes]
      .map(([cod_representante, p]) => ({
        cod_representante,
        valor: p.v / 100,
        valor_corporativo: p.c / 100,
      }))
      .sort(
        (a, b) => b.valor - a.valor || Number(a.cod_representante) - Number(b.cod_representante),
      );
    const soma = [...g.partes.values()].reduce((t, p) => t + p.v, 0);
    saida.set(cs, {
      consolidador: cs,
      total: g.total / 100,
      total_corporativo: g.corp / 100,
      partes,
      soma_partes: soma / 100,
      diferenca: (g.total - soma) / 100,
      reconciliado: g.total === soma,
    });
  }
  return saida;
}

/**
 * Confere o total corporativo de um grupo com o realizado do grupo na Performance de cada
 * representante. Divergência = nota contada em mais de um representante, fora de todos, ou em valor
 * diferente. `realizadoPorRep` vem da Performance (linha do grupo + extras do mesmo consolidador).
 */
export function conferirPerformanceComCorporativo(
  corporativo: Pick<ReconciliacaoConsolidador, "total" | "partes">,
  realizadoPorRep: ReadonlyMap<number | null, number>,
): {
  ok: boolean;
  diferenca: number;
  divergencias: { cod_representante: number | null; corporativo: number; performance: number }[];
} {
  const reps = new Set<number | null>([
    ...corporativo.partes.map((p) => p.cod_representante),
    ...realizadoPorRep.keys(),
  ]);
  const divergencias: {
    cod_representante: number | null;
    corporativo: number;
    performance: number;
  }[] = [];
  let soma = 0;
  for (const r of reps) {
    const c = cent(corporativo.partes.find((p) => p.cod_representante === r)?.valor ?? 0);
    const p = cent(realizadoPorRep.get(r) ?? 0);
    soma += p;
    if (c !== p)
      divergencias.push({ cod_representante: r, corporativo: c / 100, performance: p / 100 });
  }
  const diferenca = (cent(corporativo.total) - soma) / 100;
  return { ok: !divergencias.length && diferenca === 0, diferenca, divergencias };
}
