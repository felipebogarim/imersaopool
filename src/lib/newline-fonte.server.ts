/** Recebe apenas representantes já autorizados pelo chamador. */
export async function representantesNewline(ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // A tabela Newline ainda está fora dos tipos gerados.
  const db = supabaseAdmin as import("@supabase/supabase-js").SupabaseClient;
  // Fonte única: a integração. Newline = representante com código Newline ativo.
  const { data, error } = await db
    .from("newline_rep_map")
    .select("representative_id")
    .eq("ativo", true)
    .in("representative_id", [...ids]);
  if (error) throw new Error("Não foi possível confirmar a fonte da carteira.");
  return new Set((data ?? []).map((r: { representative_id: string }) => r.representative_id));
}
