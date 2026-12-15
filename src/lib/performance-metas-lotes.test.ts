// Lotes de IDs de Metas (dados fictícios): nenhuma chamada passa de 200 IDs e
// o Top 10 de uma carteira grande é o mesmo da chamada única.
import { describe, expect, it } from "vitest";
import { emLotes, top10PorTorneio, type RankLinha } from "./performance-metas-lotes";

const ids734 = Array.from({ length: 734 }, (_, i) => `linha-${i}`);

describe("emLotes", () => {
  it("734 IDs viram lotes de até 200 cuja concatenação é a lista original", () => {
    const lotes = emLotes(ids734);
    expect(lotes.map((l) => l.length)).toEqual([200, 200, 200, 134]);
    expect(lotes.flat()).toEqual(ids734);
  });
  it("lista vazia e lista dentro do lote", () => {
    expect(emLotes([])).toEqual([]);
    expect(emLotes(ids734.slice(0, 200))).toEqual([ids734.slice(0, 200)]);
  });
});

describe("top10PorTorneio", () => {
  // Faturamento fictício por linha; a RPC simulada ranqueia o subconjunto
  // recebido (rank relativo ao lote, como a função real) e devolve todos.
  const faturamento = new Map(ids734.map((id, i) => [id, (i * 37) % 734]));
  const chamadas: number[] = [];
  const buscarRanks = async (lote: readonly string[]): Promise<RankLinha[]> => {
    chamadas.push(lote.length);
    return [...lote]
      .sort((a, b) => (faturamento.get(b) ?? 0) - (faturamento.get(a) ?? 0))
      .map((row_id, i) => ({ row_id, top10_rank: i + 1 }));
  };
  const topGlobal = [...ids734]
    .sort((a, b) => (faturamento.get(b) ?? 0) - (faturamento.get(a) ?? 0))
    .slice(0, 10);

  it("734 IDs: só lotes ≤200 e o Top 10 é o global (não o de cada lote)", async () => {
    chamadas.length = 0;
    expect(await top10PorTorneio(ids734, 10, buscarRanks)).toEqual(topGlobal);
    expect(Math.max(...chamadas)).toBeLessThanOrEqual(200);
    expect(chamadas).toEqual([200, 200, 200, 134, 40]); // lotes + final sobre os candidatos
  });

  it("dentro do lote é uma chamada só, com o mesmo resultado", async () => {
    chamadas.length = 0;
    const poucos = ids734.slice(0, 150);
    const esperado = [...poucos]
      .sort((a, b) => (faturamento.get(b) ?? 0) - (faturamento.get(a) ?? 0))
      .slice(0, 10);
    expect(await top10PorTorneio(poucos, 10, buscarRanks)).toEqual(esperado);
    expect(chamadas).toEqual([150]);
  });

  it("falha em qualquer lote devolve null (fallback integral do chamador)", async () => {
    let n = 0;
    const falhaNoSegundo = async (lote: readonly string[]) =>
      ++n === 2 ? null : buscarRanks(lote);
    expect(await top10PorTorneio(ids734, 10, falhaNoSegundo)).toBeNull();
  });

  it("linha sem rank não entra no Top (o fallback completa)", async () => {
    const semRank = async (lote: readonly string[]): Promise<RankLinha[]> =>
      lote.map((row_id, i) => ({ row_id, top10_rank: i < 3 ? i + 1 : null }));
    expect(await top10PorTorneio(ids734.slice(0, 50), 10, semRank)).toEqual(
      ids734.slice(0, 3),
    );
  });
});
