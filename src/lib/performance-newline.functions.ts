// Performance Newline sem planilha: consulta por período direto do faturamento oficial já
// sincronizado e "Atualizar dados" (pedido de sincronização para o worker existente).
// Este arquivo vai para o bundle do cliente: o supabaseAdmin é importado dinamicamente no handler.
// Acesso: administradores e gestores da empresa atual (nunca representante externo), a mesma regra
// de get_newline_performance e das tabelas Newline.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Resp<T> = PromiseLike<{ data: T; error: { message: string } | null }>;
type Ctx = {
  supabase: { rpc: (fn: string, a?: Record<string, unknown>) => Resp<unknown> };
  userId: string;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function exigirEquipe(context: Ctx): Promise<string> {
  const [gestor, externo, empresa] = await Promise.all([
    context.supabase.rpc("is_admin_or_gestor", { _user_id: context.userId }),
    context.supabase.rpc("is_external_rep", { _user_id: context.userId }),
    context.supabase.rpc("current_company_id"),
  ]);
  for (const r of [gestor, externo, empresa]) if (r.error) throw new Error(r.error.message);
  if (!gestor.data || externo.data)
    throw new Error("Acesso negado: apenas administradores e gestores");
  if (!empresa.data) throw new Error("Empresa não selecionada");
  return String(empresa.data);
}

async function rpcAdmin(db: Db, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

const mes = z.string().regex(/^\d{4}-\d{2}(-01)?$/);

export const performanceNewlinePeriodoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      representativeId: z.string().uuid(),
      tipo: z.enum(["mes", "trimestre", "semestre", "ano", "personalizado"]),
      inicio: mes,
      fim: mes,
    }),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const empresa = await exigirEquipe(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {
      competenciasEfetivas,
      criarResolvedorMetas,
      calcularPerformancePeriodo,
      mesISO,
      rotuloPeriodo,
    } = await import("@/lib/performance-newline-periodo");
    const { montarPerformanceNewline } = await import("@/lib/newline-performance");
    const { agregadosParalelos } = await import("@/lib/performance-newline-dados");
    const db = supabaseAdmin as Db;

    const rep = await db
      .from("representatives")
      .select("id, company_id")
      .eq("id", data.representativeId)
      .maybeSingle();
    if (rep.error) throw new Error(rep.error.message);
    if (!rep.data || rep.data.company_id !== empresa)
      throw new Error("Representante não encontrado");

    const fonte = await db
      .from("performance_data_source")
      .select("fonte, upload_newline_id, upload_manual_id")
      .eq("representative_id", data.representativeId)
      .maybeSingle();
    if (fonte.error) throw new Error(fonte.error.message);
    if (!fonte.data || fonte.data.fonte !== "newline" || !fonte.data.upload_newline_id)
      return { fonte: "manual" as const };

    // Modalidade, regra de entrega futura e planilha-base já decididas na versão Newline ativa.
    const ativa = await ctx.supabase.rpc("get_newline_performance", {
      _upload_id: fonte.data.upload_newline_id,
    });
    if (ativa.error) throw new Error(ativa.error.message);
    const metaUp = ((ativa.data as { meta?: unknown } | null)?.meta ?? null) as {
      base_upload_id: string | null;
      modalidade: "realizado" | "media" | null;
      regra_entrega_futura: "faturamento" | "remessa" | null;
    } | null;
    const baseId = metaUp?.base_upload_id ?? fonte.data.upload_manual_id;
    if (!baseId) throw new Error("Versão Newline sem planilha-base de metas");
    const base = (await rpcAdmin(db, "newline_svc_base_upload", { _upload_id: baseId })) as {
      company_id: string;
      representative_id: string;
      periodo_label: string;
      periodo_inicio: string | null;
      periodo_fim: string | null;
      familias: string[];
      rows: {
        razao_social: string;
        categoria: string | null;
        ordem: number;
        metas: Record<string, number>;
        realizado?: Record<string, number>;
        media?: Record<string, number>;
        total_meta?: number | null;
      }[];
      id: string;
    } | null;
    if (!base || base.company_id !== empresa || base.representative_id !== data.representativeId)
      throw new Error("Planilha-base de metas não encontrada");
    if (!base.periodo_inicio || !base.periodo_fim) throw new Error("Planilha-base sem período");

    const map = await db
      .from("newline_rep_map")
      .select("cod_representante")
      .eq("representative_id", data.representativeId)
      .eq("ativo", true)
      .maybeSingle();
    if (map.error) throw new Error(map.error.message);
    if (!map.data) throw new Error("Representante sem código Newline vinculado");
    const cfg = await db
      .from("newline_config")
      .select("regra_entrega_futura")
      .eq("company_id", empresa)
      .maybeSingle();
    const regra =
      metaUp?.regra_entrega_futura ??
      (cfg.data?.regra_entrega_futura as "faturamento" | "remessa" | undefined) ??
      "faturamento";

    const hoje = new Date();
    const mesAtual = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const periodo = { tipo: data.tipo, inicio: mesISO(data.inicio), fim: mesISO(data.fim) };
    const competencias = competenciasEfetivas(periodo, mesAtual);

    const [agregados, clientesNL, clientesPF, decisoes, ciclos, ultimaRun] = await Promise.all([
      agregadosParalelos(
        (fn, a) => rpcAdmin(db, fn, a),
        empresa,
        Number(map.data.cod_representante),
        competencias,
        regra,
      ),
      rpcAdmin(db, "newline_svc_clientes", { _company: empresa }),
      rpcAdmin(db, "newline_svc_clientes_pf", {
        _representative_id: data.representativeId,
        _cod_representante: Number(map.data.cod_representante),
      }),
      rpcAdmin(db, "newline_svc_decisoes", { _company: empresa }),
      db
        .from("performance_goal_cycles")
        .select(
          "cliente_key, inicio, fim, performance_goal_items(familia, vigente_desde, meta_mensal)",
        )
        .eq("company_id", empresa)
        .eq("representative_id", data.representativeId)
        .then((r: { data: unknown[] | null; error: { message: string } | null }) => {
          if (r.error) throw new Error(r.error.message);
          return r.data ?? [];
        }),
      db
        .from("newline_sync_runs")
        .select("finalizado_em")
        .eq("company_id", empresa)
        .eq("status", "sucesso")
        .order("finalizado_em", { ascending: false })
        .limit(1)
        .then(
          (r: { data: { finalizado_em: string }[] | null }) => r.data?.[0]?.finalizado_em ?? null,
        ),
    ]);

    const modalidade = metaUp?.modalidade ?? undefined;
    const res = montarPerformanceNewline({
      base: { ...base, rows: base.rows },
      competencias,
      agregados,
      clientesPF: clientesPF ?? [],
      clientesNL: clientesNL ?? [],
      decisoes: decisoes ?? [],
      modalidade,
    });
    const metaDe = criarResolvedorMetas(
      {
        periodo_inicio: base.periodo_inicio,
        periodo_fim: base.periodo_fim,
        modalidade: res.modalidade,
        familias: base.familias,
      },
      (
        ciclos as {
          cliente_key: string;
          inicio: string;
          fim: string;
          performance_goal_items: unknown[];
        }[]
      ).map((c) => ({
        cliente_key: c.cliente_key,
        inicio: c.inicio,
        fim: c.fim,
        itens: (c.performance_goal_items ?? []) as {
          familia: string;
          vigente_desde: string;
          meta_mensal: number | null;
        }[],
      })),
      res.linhas,
    );
    const resultado = calcularPerformancePeriodo({
      linhas: res.linhas,
      familias: base.familias,
      competencias,
      metaDe,
    });
    return {
      fonte: "newline" as const,
      periodo: { ...periodo, rotulo: rotuloPeriodo(periodo) },
      competencias,
      mesAtual,
      modalidade: res.modalidade,
      base: {
        id: base.id,
        periodo_label: base.periodo_label,
        inicio: base.periodo_inicio,
        fim: base.periodo_fim,
      },
      versaoAtiva: fonte.data.upload_newline_id as string,
      codRepresentante: Number(map.data.cod_representante),
      ultimaAtualizacao: ultimaRun as string | null,
      diagnostico: res.diagnostico,
      resultado,
    };
  });

/**
 * Pede uma atualização da base Newline (mês anterior e atual, toda a empresa) ao worker existente.
 * Uma execução por vez: se já houver uma pendente ou em andamento, devolve essa e não cria outra.
 */
export const solicitarAtualizacaoNewlineFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    const empresa = await exigirEquipe(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { periodoAtualizacao } = await import("@/lib/newline-atualizacao");
    const db = supabaseAdmin as Db;

    const cfg = await db
      .from("newline_config")
      .select("ativo")
      .eq("company_id", empresa)
      .maybeSingle();
    if (cfg.error) throw new Error(cfg.error.message);
    if (!cfg.data?.ativo) throw new Error("Integração Newline inativa para esta empresa");

    const ativas = async () => {
      const r = await db
        .from("newline_sync_runs")
        .select("id, status, solicitado_em")
        .eq("company_id", empresa)
        .in("status", ["solicitada", "executando"])
        .order("solicitado_em", { ascending: true })
        .order("id", { ascending: true });
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []) as { id: string; status: string }[];
    };
    const antes = await ativas();
    if (antes.length) return { criada: false, runId: antes[0].id, status: antes[0].status };

    const p = periodoAtualizacao(new Date());
    const ins = await db
      .from("newline_sync_runs")
      .insert({
        company_id: empresa,
        tipo: "manual",
        competencia_inicio: p.inicio,
        competencia_fim: p.fim,
        solicitado_por: ctx.userId,
        resultado: { origem: "performance" },
      })
      .select("id")
      .single();
    if (ins.error) throw new Error(ins.error.message);
    const id = ins.data.id as string;
    // Dois cliques simultâneos: fica só a solicitação mais antiga; a outra é cancelada (rastreável).
    const depois = await ativas();
    if (depois.length > 1 && depois[0].id !== id) {
      await db
        .from("newline_sync_runs")
        .update({
          status: "cancelada",
          finalizado_em: new Date().toISOString(),
          erros: ["Solicitação duplicada: já havia uma atualização pendente"],
        })
        .eq("id", id)
        .eq("status", "solicitada");
      return { criada: false, runId: depois[0].id, status: depois[0].status };
    }
    return { criada: true, runId: id, status: "solicitada" };
  });
