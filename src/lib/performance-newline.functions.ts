// Performance Newline sem planilha: consulta por período direto do faturamento oficial já
// sincronizado, fonte/permissões do representante e "Atualizar dados" (pedido ao worker existente).
// Este arquivo vai para o bundle do cliente: o supabaseAdmin é importado dinamicamente no handler.
// Acesso: administradores e gestores da empresa (com valores); demais usuários da empresa e o
// próprio representante (só percentuais, faróis e pesos relativos de meta, nunca valores em R$).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Resp<T> = PromiseLike<{ data: T; error: { message: string } | null }>;
export type Ctx = {
  supabase: { rpc: (fn: string, a?: Record<string, unknown>) => Resp<unknown> };
  userId: string;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas e funções fora dos tipos gerados
type Db = any;

async function papeis(context: Ctx) {
  const [gestor, externo, empresa] = await Promise.all([
    context.supabase.rpc("is_admin_or_gestor", { _user_id: context.userId }),
    context.supabase.rpc("is_external_rep", { _user_id: context.userId }),
    context.supabase.rpc("current_company_id"),
  ]);
  for (const r of [gestor, externo, empresa]) if (r.error) throw new Error(r.error.message);
  return {
    equipe: !!gestor.data && !externo.data,
    externo: !!externo.data,
    empresa: (empresa.data as string | null) ?? null,
  };
}

export async function exigirEquipe(context: Ctx): Promise<string> {
  const p = await papeis(context);
  if (!p.equipe) throw new Error("Acesso negado: apenas administradores e gestores");
  if (!p.empresa) throw new Error("Empresa não selecionada");
  return p.empresa;
}

/** Nível de acesso do usuário à Performance de um representante (ou erro). */
async function acessoAoRepresentante(context: Ctx, db: Db, repId: string) {
  const p = await papeis(context);
  const rep = await db
    .from("representatives")
    .select("id, company_id, user_id")
    .eq("id", repId)
    .maybeSingle();
  if (rep.error) throw new Error(rep.error.message);
  if (!rep.data) throw new Error("Representante não encontrado");
  const empresa = String(rep.data.company_id);
  const { nivelDeAcesso } = await import("@/lib/performance-newline-acesso");
  return {
    empresa,
    nivel: nivelDeAcesso(
      { equipe: p.equipe, externo: p.externo, empresa: p.empresa },
      { company_id: empresa, user_id: (rep.data.user_id as string | null) ?? null },
      context.userId,
    ),
  };
}

async function rpcAdmin(db: Db, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

const mes = z.string().regex(/^\d{4}-\d{2}(-01)?$/);

type BaseSvc = {
  id: string;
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
};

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
  .handler(({ data, context }) => periodoNewlineNoServidor(context as unknown as Ctx, data));

export type EntradaPeriodoNewline = {
  representativeId: string;
  tipo: "mes" | "trimestre" | "semestre" | "ano" | "personalizado";
  inicio: string;
  fim: string;
};

/**
 * Performance Newline de um representante num período, com o mesmo controle de acesso e sigilo da
 * tela (quem não é equipe recebe só percentuais). Usado pela consulta da tela e pela apuração de
 * categoria (categoria-oficial.functions.ts), para que os dois leiam exatamente o mesmo cálculo.
 */
export async function periodoNewlineNoServidor(ctx: Ctx, data: EntradaPeriodoNewline) {
  {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as Db;
    const { empresa, nivel } = await acessoAoRepresentante(ctx, db, data.representativeId);
    const P = await import("@/lib/performance-newline-periodo");
    const { montarPerformanceNewline, modalidadeDaBase } =
      await import("@/lib/newline-performance");
    const { agregadosParalelos } = await import("@/lib/performance-newline-dados");
    const { lerDecisoesDeVinculoNewline } = await import("@/lib/newline-vinculos.server");

    const fonte = await db
      .from("performance_data_source")
      .select("fonte, upload_newline_id, upload_manual_id")
      .eq("representative_id", data.representativeId)
      .maybeSingle();
    if (fonte.error) throw new Error(fonte.error.message);
    if (!fonte.data || fonte.data.fonte !== "newline" || !fonte.data.upload_newline_id)
      return { fonte: "manual" as const };

    // Modalidade decidida na versão Newline ativa (as linhas trazem realizado ou média) e a
    // planilha-base de metas registrada na fonte. O acesso ao representante já foi conferido.
    const ativa = (await rpcAdmin(db, "newline_svc_base_upload", {
      _upload_id: fonte.data.upload_newline_id,
    })) as BaseSvc | null;
    if (!ativa || ativa.company_id !== empresa)
      throw new Error("Versão Newline ativa não encontrada");
    const modalidade = modalidadeDaBase(ativa);
    const baseId = fonte.data.upload_manual_id as string | null;
    if (!baseId) throw new Error("Fonte Newline sem planilha-base de metas");
    const base = (await rpcAdmin(db, "newline_svc_base_upload", {
      _upload_id: baseId,
    })) as BaseSvc | null;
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
    const cod = Number(map.data.cod_representante);
    const cfg = await db
      .from("newline_config")
      .select("regra_entrega_futura")
      .eq("company_id", empresa)
      .maybeSingle();
    const regra =
      (cfg.data?.regra_entrega_futura as "faturamento" | "remessa" | undefined) ?? "faturamento";

    const hoje = new Date();
    const mesAtual = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const periodo = { tipo: data.tipo, inicio: P.mesISO(data.inicio), fim: P.mesISO(data.fim) };
    const competencias = P.competenciasEfetivas(periodo, mesAtual);

    const [agregados, clientesNL, clientesPF, decisoes, ciclos, ultimaAtualizacao] =
      await Promise.all([
        agregadosParalelos((fn, a) => rpcAdmin(db, fn, a), empresa, cod, competencias, regra),
        rpcAdmin(db, "newline_svc_clientes", { _company: empresa }),
        rpcAdmin(db, "newline_svc_clientes_pf", {
          _representative_id: data.representativeId,
          _cod_representante: cod,
        }),
        // Decisões vigentes de vínculo e agrupamento (com client_id), lidas a cada consulta: um
        // agrupamento confirmado vale no período sem gerar nova planilha ou versão.
        lerDecisoesDeVinculoNewline(db, empresa),
        db
          .from("performance_goal_cycles")
          .select(
            "cliente_key, inicio, fim, performance_goal_items(familia, vigente_desde, meta_mensal)",
          )
          .eq("company_id", empresa)
          .eq("representative_id", data.representativeId)
          .then((r: { data: unknown[] | null; error: { message: string } | null }) => {
            if (r.error) throw new Error(r.error.message);
            return (r.data ?? []) as {
              cliente_key: string;
              inicio: string;
              fim: string;
              performance_goal_items:
                | { familia: string; vigente_desde: string; meta_mensal: number | null }[]
                | null;
            }[];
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

    const res = montarPerformanceNewline({
      base,
      competencias,
      agregados,
      clientesPF: clientesPF ?? [],
      clientesNL: clientesNL ?? [],
      decisoes: decisoes ?? [],
      modalidade,
    });
    const metaDe = P.criarResolvedorMetas(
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
          performance_goal_items:
            | { familia: string; vigente_desde: string; meta_mensal: number | null }[]
            | null;
        }[]
      ).map((c) => ({
        cliente_key: c.cliente_key,
        inicio: c.inicio,
        fim: c.fim,
        itens: c.performance_goal_items ?? [],
      })),
      res.linhas,
    );
    const resultado = P.calcularPerformancePeriodo({
      linhas: res.linhas,
      familias: base.familias,
      competencias,
      metaDe,
    });
    const sigilo = nivel !== "equipe";
    return {
      fonte: "newline" as const,
      nivel,
      periodo: { ...periodo, rotulo: P.rotuloPeriodo(periodo) },
      competencias,
      mesAtual,
      modalidade: res.modalidade,
      base: {
        periodo_label: base.periodo_label,
        inicio: base.periodo_inicio,
        fim: base.periodo_fim,
      },
      codRepresentante: sigilo ? null : cod,
      ultimaAtualizacao: ultimaAtualizacao as string | null,
      diagnostico: sigilo ? null : res.diagnostico,
      resultado: sigilo ? P.sanitizarResultado(resultado) : resultado,
    };
  }
}

const FUNCAO_AUSENTE = /could not find the function|does not exist|PGRST202/i;

/**
 * Fonte da Performance do representante e o que o usuário pode fazer nela. A atualização sob demanda
 * só fica disponível depois da implantação da atualização protegida
 * (supabase/sql-pendente/20261212_newline_atualizacao_protegida.sql).
 */
export const fontePerformanceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ representativeId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as Db;
    const { nivel } = await acessoAoRepresentante(ctx, db, data.representativeId);
    const fonte = await db
      .from("performance_data_source")
      .select("fonte, upload_newline_id")
      .eq("representative_id", data.representativeId)
      .maybeSingle();
    if (fonte.error) throw new Error(fonte.error.message);
    const newline = fonte.data?.fonte === "newline" && !!fonte.data?.upload_newline_id;
    let atualizacao: "disponivel" | "bloqueada" | "sem_permissao" = "sem_permissao";
    let motivo: string | null = null;
    if (newline && nivel === "equipe") {
      const v = await ctx.supabase.rpc("newline_solicitar_atualizacao", { _verificar: true });
      if (!v.error) atualizacao = "disponivel";
      else {
        atualizacao = "bloqueada";
        motivo = FUNCAO_AUSENTE.test(v.error.message)
          ? "Atualização sob demanda aguardando a implantação da atualização protegida"
          : v.error.message;
      }
    }
    return {
      fonte: newline ? ("newline" as const) : ("manual" as const),
      nivel,
      atualizacao,
      motivo,
    };
  });

/**
 * Pede uma atualização protegida da base Newline (mês anterior e atual, toda a empresa). A função do
 * banco serializa os pedidos e devolve a execução já existente em vez de criar outra.
 */
export const solicitarAtualizacaoNewlineFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    await exigirEquipe(ctx);
    const r = await ctx.supabase.rpc("newline_solicitar_atualizacao", { _verificar: false });
    if (r.error) {
      if (FUNCAO_AUSENTE.test(r.error.message))
        throw new Error(
          "Atualização sob demanda ainda não liberada (aguardando a atualização protegida)",
        );
      throw new Error(r.error.message);
    }
    const d = r.data as { criada: boolean; run_id: string; status: string };
    return { criada: d.criada, runId: d.run_id, status: d.status };
  });

/**
 * Representante comercial de um cadastro pelo identificador estável do ERP: o cod_representante do
 * cliente no vínculo ativo de representante aprovado na integração (newline_rep_map). Cadastros
 * importados do ERP chegam sem representative_id; sem isto o cliente nunca chega à Performance
 * Newline do seu representante. Só leitura; nunca por nome.
 */
export const representanteDoClienteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ clientId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return representanteDoCadastro(context as unknown as Ctx, supabaseAdmin as Db, data.clientId);
  });

/** Regra do representanteDoClienteFn, reutilizável no servidor (com o mesmo acesso). */
export async function representanteDoCadastro(
  ctx: Ctx,
  db: Db,
  clientId: string,
): Promise<{ representativeId: string } | null> {
  const p = await papeis(ctx);
  const cli = await db
    .from("clients")
    .select("company_id, representative_id, cod_representante")
    .eq("id", clientId)
    .maybeSingle();
  if (cli.error) throw new Error(cli.error.message);
  if (!cli.data || (!p.externo && cli.data.company_id !== p.empresa)) return null;
  if (cli.data.representative_id) {
    const representativeId = String(cli.data.representative_id);
    await acessoAoRepresentante(ctx, db, representativeId);
    return { representativeId };
  }
  const cod = Number(String(cli.data.cod_representante ?? "").trim());
  if (!Number.isInteger(cod) || cod <= 0) return null;
  const map = await db
    .from("newline_rep_map")
    .select("representative_id")
    .eq("company_id", cli.data.company_id)
    .eq("cod_representante", cod)
    .eq("ativo", true)
    .maybeSingle();
  if (map.error) throw new Error(map.error.message);
  if (!map.data?.representative_id) return null;
  const representativeId = String(map.data.representative_id);
  // Mesmo controle de acesso da Performance do representante (erro para quem não pode ver).
  await acessoAoRepresentante(ctx, db, representativeId);
  return { representativeId };
}
