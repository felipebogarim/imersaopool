import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  montarGruposClientes,
  type ClientePool,
  type DecisaoGrupo,
  type RepresentanteCadastro,
  type RepresentanteCodigo,
} from "./newline-grupo-clientes";
import { exigirEquipe, type Ctx } from "./performance-newline.functions";

export const listarGruposClientes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    const empresa = await exigirEquipe(ctx);
    const { NEWLINE_COMPANY_ID } = await import("./newline-gateway");
    if (empresa !== NEWLINE_COMPANY_ID) throw new Error("Acesso restrito à empresa Newline.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Tabelas e RPCs da integração ainda não constam nos tipos gerados.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    async function todas<T>(tabela: string, campos: string, ordem = "id") {
      const linhas: T[] = [];
      for (let inicio = 0; ; inicio += 1000) {
        const r = await db
          .from(tabela)
          .select(campos)
          .eq("company_id", empresa)
          .order(ordem)
          .range(inicio, inicio + 999);
        if (r.error) throw new Error(`Falha ao consultar ${tabela}: ${r.error.message}`);
        linhas.push(...(r.data ?? []));
        if ((r.data ?? []).length < 1000) return linhas;
      }
    }
    const [clientesNl, decisoes, clientes, reps, codigos, grupos] = await Promise.all([
      db.rpc("newline_svc_clientes", { _company: empresa }),
      todas<DecisaoGrupo>(
        "newline_client_links",
        "cod_cliente,agrupamento,observacao",
        "cod_cliente",
      ),
      todas<ClientePool>("clients", "id,codigo_erp,cod_representante,representative_id"),
      todas<RepresentanteCadastro>("representatives", "id,nome"),
      todas<RepresentanteCodigo>(
        "newline_rep_codigos",
        "cod_representante,nome",
        "cod_representante",
      ),
      ctx.supabase.rpc("newline_consolidadores", {
        _cod_representante: null,
        _somente_pendentes: false,
      }),
    ]);
    if (clientesNl.error)
      throw new Error("Falha ao consultar os cadastros ou as decisões de agrupamento.");
    return {
      linhas: montarGruposClientes(
        clientesNl.data ?? [],
        decisoes,
        clientes,
        codigos,
        reps,
        Array.isArray(grupos.data) ? grupos.data : [],
      ),
      aviso: grupos.error
        ? "Não foi possível consultar os representantes informados no cadastro Newline; exibimos os disponíveis no PoolFlux."
        : null,
    };
  });
