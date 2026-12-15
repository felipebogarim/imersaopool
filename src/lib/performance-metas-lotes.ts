// Lotes de IDs das consultas de Metas (BI e Top 10).
//
// O proxy da homologação somente leitura limita argumentos do tipo `linhas` a
// 500 IDs (e a URL GET da RPC não comporta carteiras grandes), então nenhuma
// chamada pode levar a carteira inteira de uma vez: lotes de no máximo 200,
// como já fazia a leitura de linhas em `getMetasTop10RowIds`.

/** Máximo de IDs por chamada de RPC/tabela nas consultas de Metas. */
export const TAMANHO_LOTE_IDS = 200;

/** Divide `items` em lotes sequenciais de até `tamanho`, preservando a ordem. */
export function emLotes<T>(items: readonly T[], tamanho: number = TAMANHO_LOTE_IDS): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < items.length; i += tamanho) lotes.push(items.slice(i, i + tamanho));
  return lotes;
}

export type RankLinha = { row_id: string; top10_rank: number | null };

/**
 * Top `limite` por faturamento entre `ids`, chamando `buscarRanks` só com
 * lotes de até 200 IDs. Retorna `null` se alguma chamada falhar (o chamador
 * mantém o fallback atual para a ordem da planilha).
 *
 * Concatenar os ranks de cada lote NÃO serve: `top10_rank` é relativo ao
 * conjunto consultado, então cada lote teria o seu próprio rank 1 e a
 * ordenação dos concatenados escolheria clientes errados. Em vez disso,
 * torneio: os `limite` melhores de cada lote viram candidatos e a RPC é
 * chamada de novo sobre os candidatos (repetindo enquanto passarem de 200).
 * Quem está no Top global tem no máximo `limite - 1` clientes à frente, logo
 * está entre os `limite` melhores do seu lote e sobrevive até a chamada
 * final, que ordena os candidatos pelo mesmo critério da chamada única.
 *
 * Pressupõe o contrato que o chamador já assume: a RPC ordena o subconjunto
 * recebido pelo faturamento real do cliente (critério por linha, independente
 * do subconjunto) e devolve ao menos os `limite` primeiros desse subconjunto
 * com `top10_rank` preenchido. Linha sem rank (sem faturamento) não entra no
 * Top: quem completa a lista é o fallback pela ordem da planilha, como no
 * comentário do chamador.
 */
export async function top10PorTorneio(
  ids: readonly string[],
  limite: number,
  buscarRanks: (lote: readonly string[]) => Promise<readonly RankLinha[] | null>,
): Promise<string[] | null> {
  const melhores = (ranks: readonly RankLinha[], quantos: number): string[] => {
    const ordenados = ranks
      .filter((r) => r.top10_rank != null)
      .sort((a, b) => (a.top10_rank ?? 0) - (b.top10_rank ?? 0));
    const out: string[] = [];
    for (const r of ordenados) {
      if (out.length >= quantos) break;
      if (!out.includes(r.row_id)) out.push(r.row_id);
    }
    return out;
  };

  let candidatos: readonly string[] = ids;
  while (candidatos.length > TAMANHO_LOTE_IDS) {
    const vencedores: string[] = [];
    for (const lote of emLotes(candidatos)) {
      const ranks = await buscarRanks(lote);
      if (!ranks) return null; // falha em qualquer lote: fallback integral, como hoje
      for (const id of melhores(ranks, limite))
        if (!vencedores.includes(id)) vencedores.push(id);
    }
    // Sem redução não há progresso (limite grande demais): fallback em vez de laço infinito.
    if (vencedores.length >= candidatos.length) return null;
    candidatos = vencedores;
  }
  if (candidatos.length === 0) return [];
  const ranks = await buscarRanks(candidatos);
  if (!ranks) return null;
  return melhores(ranks, limite);
}
