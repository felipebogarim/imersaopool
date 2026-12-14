// Faturamento agregado do representante, mês a mês e em paralelo (cada mês fica bem abaixo do
// limite de linhas da API; se algum chegar nele, a consulta é recusada em vez de truncar valores).
import { centavosNewline } from "./newline-valores";
import type { Agregado } from "./newline-performance";
import type { NewlineFamilia, RegraEntregaFutura } from "./newline-fat";

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export const LIMITE_LINHAS_MES = 1000;
const PARALELO = 4;

export async function agregadosParalelos(
  rpc: Rpc,
  companyId: string,
  codRepresentante: number,
  competencias: string[],
  regra: RegraEntregaFutura,
): Promise<Agregado[]> {
  const porMes: Agregado[][] = new Array(competencias.length);
  let prox = 0;
  async function trabalhador() {
    while (prox < competencias.length) {
      const i = prox++;
      const c = competencias[i];
      const linhas =
        (await rpc("newline_svc_fat_agregado", {
          _company: companyId,
          _cod_representante: codRepresentante,
          _inicio: c,
          _fim: c,
          _regra: regra,
        })) as
          | {
              cod_cliente: number | null;
              competencia: string;
              familia: string | null;
              valor: number | string;
            }[]
          | null;
      if (!Array.isArray(linhas)) throw new Error(`Faturamento de ${c.slice(0, 7)} indisponível.`);
      if (linhas.length >= LIMITE_LINHAS_MES)
        throw new Error(
          `Faturamento de ${c.slice(0, 7)} chegou ao limite de ${LIMITE_LINHAS_MES} linhas da API: consulta recusada para não truncar valores`,
        );
      porMes[i] = linhas.map((g) => {
        const competencia = String(g.competencia).slice(0, 10);
        if (competencia !== c || (typeof g.valor !== "number" &&
          (typeof g.valor !== "string" || !g.valor.trim()))) {
          throw new Error(`Resposta Newline incompleta ou fora da competência ${c.slice(0, 7)}.`);
        }
        return {
          cod_cliente: g.cod_cliente === null ? null : Number(g.cod_cliente),
          competencia,
          familia: (g.familia as NewlineFamilia | null) ?? null,
          valor: centavosNewline(Number(g.valor)) / 100,
        };
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALELO, competencias.length) }, trabalhador));
  return porMes.flat();
}
