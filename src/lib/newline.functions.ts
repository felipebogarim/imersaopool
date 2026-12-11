// Integração Newline × Performance — server functions.
// Gera (em homologação, inativo) um upload de Performance com o realizado real da Newline e as metas
// de um upload manual. Só administradores; a gravação usa funções newline_svc_* (service_role) via
// supabaseAdmin, carregado dinamicamente (este arquivo também vai para o bundle do cliente).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { LinhaPct, Rpc } from "@/lib/newline-gerar";

type Ctx = {
  supabase: {
    rpc: (
      fn: string,
      a: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  userId: string;
};

async function assertAdmin(context: Ctx) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Acesso negado: apenas administradores");
}

export const gerarUploadNewlineFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      representativeId: z.string().uuid(),
      baseUploadId: z.string().uuid(),
    }),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { gerarUploadNewline } = await import("@/lib/newline-gerar");
    const { lerDecisoesDeVinculoNewline } = await import("@/lib/newline-vinculos.server");
    const db = supabaseAdmin as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (
            k: string,
            v: unknown,
          ) => {
            eq: (
              k: string,
              v: unknown,
            ) => {
              maybeSingle: () => PromiseLike<{
                data: Record<string, unknown> | null;
                error: { message: string } | null;
              }>;
            };
            maybeSingle: () => PromiseLike<{
              data: Record<string, unknown> | null;
              error: { message: string } | null;
            }>;
          };
        };
      };
      rpc: Ctx["supabase"]["rpc"];
    };
    const rep = await db
      .from("representatives")
      .select("id, company_id")
      .eq("id", data.representativeId)
      .maybeSingle();
    if (rep.error) throw new Error(rep.error.message);
    if (!rep.data) throw new Error("Representante não encontrado");
    const companyId = String(rep.data.company_id);
    const empresaAtiva = await context.supabase.rpc("current_company_id");
    if (empresaAtiva.error || empresaAtiva.data !== companyId) {
      throw new Error("Representante fora da empresa ativa.");
    }
    const map = await db
      .from("newline_rep_map")
      .select("cod_representante, ativo")
      .eq("representative_id", data.representativeId)
      .eq("ativo", true)
      .maybeSingle();
    if (map.error) throw new Error(map.error.message);
    if (!map.data)
      throw new Error(
        "Representante sem código Newline vinculado (Integração Newline → Representantes)",
      );
    const cfg = await db
      .from("newline_config")
      .select("regra_entrega_futura")
      .eq("company_id", companyId)
      .maybeSingle();

    const rpc: Rpc = async (fn, args) => {
      if (fn === "newline_svc_decisoes") {
        return lerDecisoesDeVinculoNewline(supabaseAdmin as unknown as SupabaseClient, companyId);
      }
      const { data: d, error } = await db.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return d;
    };
    const r = await gerarUploadNewline(rpc, {
      companyId,
      representativeId: data.representativeId,
      codRepresentante: Number(map.data.cod_representante),
      baseUploadId: data.baseUploadId,
      regraEntregaFutura:
        (cfg.data?.regra_entrega_futura as "faturamento" | "remessa" | undefined) ?? "faturamento",
      geradoPor: (context as unknown as Ctx).userId,
      ativar: false,
      linhasDaBase: async (uploadId) => {
        const { data: linhas, error } = await (
          db as unknown as {
            from: (t: string) => {
              select: (c: string) => {
                eq: (
                  k: string,
                  v: string,
                ) => PromiseLike<{
                  data: LinhaPct[] | null;
                  error: { message: string } | null;
                }>;
              };
            };
          }
        )
          .from("rep_performance_rows")
          .select("razao_social, ordem, familia_pct")
          .eq("upload_id", uploadId);
        if (error) throw new Error(error.message);
        return linhas ?? [];
      },
    });
    return {
      upload_id: r.upload_id,
      modalidade: r.modalidade,
      comparacao: r.comparacao,
      diagnostico: r.diagnostico,
    };
  });
