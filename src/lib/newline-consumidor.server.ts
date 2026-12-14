import { lerPerformanceNewlinePeriodo } from "./performance-newline-periodo.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const chaveCodigos = (codigos: readonly number[]) =>
  [...new Set(codigos)].sort((a, b) => a - b).join(",");

/** Usar após validar a empresa e a carteira do chamador. Devolve apenas índices. */
export async function indicesNewlineDoUpload(
  empresa: string,
  representativeId: string,
  upload: string,
  inicio: string,
  fim: string,
) {
  const db = supabaseAdmin as import("@supabase/supabase-js").SupabaseClient;
  const [periodo, ids] = await Promise.all([
    lerPerformanceNewlinePeriodo(db, empresa, "leitura", {
      representativeId, tipo: "personalizado", inicio: inicio.slice(0, 7), fim: fim.slice(0, 7),
    }),
    db.rpc("newline_svc_identidades_periodo", { _company: empresa, _rep: representativeId, _upload: upload }),
  ]);
  if (ids.error) throw new Error("Identidade Newline indisponível para consultar os índices.");
  if (periodo.fonte !== "newline") throw new Error("Fonte Newline indisponível.");
  const porCodigos = new Map<string, typeof periodo.resultado.linhas>();
  for (const l of periodo.resultado.linhas) {
    const chave = chaveCodigos(l.cod_clientes);
    if (!chave || l.pendente) continue;
    porCodigos.set(chave, [...(porCodigos.get(chave) ?? []), l]);
  }
  const clientes = new Map<string, { total: number | null; familias: Record<string, number | null> }>();
  for (const id of (ids.data ?? []) as { row_id: string; cod_clientes: number[] }[]) {
    const candidatas = porCodigos.get(chaveCodigos(id.cod_clientes));
    if (candidatas?.length !== 1) continue;
    const [linha] = candidatas;
    clientes.set(id.row_id, {
      total: linha.total.atingimento,
      familias: Object.fromEntries(Object.entries(linha.familias).map(([f, c]) => [f, c.atingimento])),
    });
  }
  return { clientes, periodo: periodo.periodo };
}
