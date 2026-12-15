import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";


export const salvarAgrupamentoNewline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      consolidador: z.number().int().positive().max(2_147_483_647),
      agrupamento: z.enum(["grupo_confirmado", "individual_confirmado", "pendente"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const [admin, empresa, externo] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("current_company_id"),
      context.supabase.rpc("is_external_rep", { _user_id: context.userId }),
    ]);
    if (admin.error || empresa.error || externo.error) {
      throw new Error("Falha ao verificar a permissão de agrupamento.");
    }
    const { NEWLINE_COMPANY_ID } = await import("./newline-gateway");
    if (!admin.data || externo.data !== false || empresa.data !== NEWLINE_COMPANY_ID) {
      throw new Error("Acesso restrito aos administradores da empresa Newline.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    // Atualiza só a decisão de agrupamento. Em conflito, PostgREST escreve somente as
    // colunas enviadas; client_id, status e observação do vínculo ficam independentes.
    const { error } = await db.from("newline_client_links").upsert(
      {
        company_id: empresa.data,
        cod_cliente: data.consolidador,
        agrupamento: data.agrupamento,
        atualizado_por: context.userId,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: "company_id,cod_cliente", defaultToNull: false },
    );
    if (error) throw new Error(error.message);
  });
