import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkDecisao } from "./newline-performance";

/** Chamadores devem autorizar a empresa antes de ler com a conta de serviço. */
export async function lerDecisoesDeVinculoNewline(db: SupabaseClient, companyId: string) {
  const decisoes: LinkDecisao[] = [];
  const pagina = 500;
  for (let inicio = 0; ; inicio += pagina) {
    const { data, error } = await db.from("newline_client_links")
      .select("cod_cliente,client_id,status,agrupamento")
      .eq("company_id", companyId)
      .order("cod_cliente")
      .range(inicio, inicio + pagina - 1);
    if (error) throw new Error(error.message);
    decisoes.push(...((data ?? []) as LinkDecisao[]));
    if ((data ?? []).length < pagina) return decisoes;
  }
}
