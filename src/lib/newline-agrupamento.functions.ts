import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Ctx } from "./performance-newline.functions";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const salvarAgrupamentoNewline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      consolidador: z.number().int().positive().max(2_147_483_647),
      agrupamento: z.enum(["grupo_confirmado", "individual_confirmado", "pendente"]),
      agrupamentoAnterior: z
        .enum(["grupo_confirmado", "individual_confirmado", "pendente"])
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { gravarDecisao } = await import("./newline-grupo-revisao.server");
    return gravarDecisao(data, context as unknown as Ctx);
  });

/** Altera apenas a observação do cadastro, sem substituir status, vínculo ou agrupamento. */
export const salvarObservacaoGrupoCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      codigo: z.number().int().positive().max(2_147_483_647),
      anterior: z.string().nullable(),
      observacao: z.string().max(2000),
    }),
  )
  .handler(async ({ data, context }) => {
    const { gravarObservacao } = await import("./newline-grupo-revisao.server");
    return gravarObservacao(data, context as unknown as Ctx);
  });
