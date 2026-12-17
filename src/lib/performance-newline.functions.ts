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

const mes = z.string().regex(/^\d{4}-\d{2}(-01)?$/);

export const performanceNewlinePeriodoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      representativeId: z.string().uuid(),
      tipo: z.enum(["mes", "meses", "ultimos12", "trimestre", "semestre", "ano", "personalizado"]),
      inicio: mes,
      fim: mes,
      meses: z.array(mes).min(1).max(12).optional(),
    }),
  )
  .handler(({ data, context }) => periodoNewlineNoServidor(context as unknown as Ctx, data));

export type EntradaPeriodoNewline = {
  representativeId: string;
  tipo: "mes" | "meses" | "ultimos12" | "trimestre" | "semestre" | "ano" | "personalizado";
  inicio: string;
  fim: string;
  meses?: string[];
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
    const { lerPerformanceNewlinePeriodo } = await import("./performance-newline-periodo.server");
    return lerPerformanceNewlinePeriodo(db, empresa, nivel, data);
  }
}

const entradaPeriodoSchema = z.object({
  representativeId: z.string().uuid(),
  tipo: z.enum(["mes", "meses", "ultimos12", "trimestre", "semestre", "ano", "personalizado"]),
  inicio: mes,
  fim: mes,
  meses: z.array(mes).min(1).max(12).optional(),
});

/**
 * Leitura em lote da Performance Newline para a carteira Metas/BI: verifica papéis e carrega os
 * dados compartilhados da empresa uma única vez, mantendo o mesmo sigilo e isolamento por rep.
 */
export const performanceNewlineCarteiraLoteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ itens: z.array(entradaPeriodoSchema).min(1).max(100) }))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { nivelDeAcesso } = await import("@/lib/performance-newline-acesso");
    const { lerPerformanceNewlineCarteiraLote } =
      await import("./performance-newline-periodo.server");
    const db = supabaseAdmin as Db;
    const p = await papeis(ctx);
    const repIds = [...new Set(data.itens.map((i) => i.representativeId))];
    const reps = await db
      .from("representatives")
      .select("id, company_id, user_id")
      .in("id", repIds);
    if (reps.error) throw new Error(reps.error.message);
    const repPorId = new Map<string, { id: string; company_id: string; user_id: string | null }>(
      (reps.data ?? []).map((r: { id: string; company_id: string; user_id: string | null }) => [
        r.id,
        r,
      ]),
    );
    let empresaComum: string | null = null;
    const acessos = data.itens.map((entrada) => {
      const rep = repPorId.get(entrada.representativeId);
      if (!rep) throw new Error("Representante não encontrado");
      const empresa = String(rep.company_id);
      if (empresaComum && empresaComum !== empresa) {
        throw new Error("Acesso negado: representantes de empresas distintas");
      }
      empresaComum = empresa;
      const nivel = nivelDeAcesso(
        { equipe: p.equipe, externo: p.externo, empresa: p.empresa },
        { company_id: empresa, user_id: rep.user_id ?? null },
        ctx.userId,
      );
      return { nivel, entrada };
    });
    if (!empresaComum) return {};
    return lerPerformanceNewlineCarteiraLote(db, empresaComum, acessos);
  });

export type EstadoMesNewline =
  | "conciliado"
  | "aguardando_certificacao"
  | "divergente"
  | "indisponivel"
  | "previa";

/**
 * Estado de certificação de cada mês para o representante (mesma regra do portão da Performance):
 * o filtro mostra quais meses já têm atingimento liberado. O mês em andamento é "previa".
 * Representante sem código Newline: lista vazia.
 */
export const estadosMesesNewlineFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      representativeId: z.string().uuid(),
      competencias: z
        .array(z.string().regex(/^\d{4}-\d{2}-01$/))
        .min(1)
        .max(48),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as Db;
    const { empresa } = await acessoAoRepresentante(
      context as unknown as Ctx,
      db,
      data.representativeId,
    );
    const map = await db
      .from("newline_rep_map")
      .select("cod_representante")
      .eq("representative_id", data.representativeId)
      .eq("ativo", true)
      .maybeSingle();
    if (map.error) throw new Error(map.error.message);
    if (!map.data) return [] as { competencia: string; estado: EstadoMesNewline }[];
    const hoje = new Date();
    const mesAtual = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const fechadas = data.competencias.filter((c) => c < mesAtual);
    const { estadosDeCertificacao } = await import("./categoria-certificacao");
    const estados = await estadosDeCertificacao(
      db,
      empresa,
      Number(map.data.cod_representante),
      fechadas,
    );
    const porMes = new Map<string, EstadoMesNewline>(estados.map((e) => [e.competencia, e.estado]));
    return data.competencias
      .filter((c) => c <= mesAtual)
      .map((competencia) => ({
        competencia,
        estado:
          competencia === mesAtual
            ? ("previa" as const)
            : (porMes.get(competencia) ?? "indisponivel"),
      }));
  });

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
    // Fonte única: a integração (representante com código Newline ativo).
    const fonte = await db
      .from("newline_rep_map")
      .select("cod_representante")
      .eq("representative_id", data.representativeId)
      .eq("ativo", true)
      .maybeSingle();
    if (fonte.error) throw new Error(fonte.error.message);
    const newline = !!fonte.data;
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
