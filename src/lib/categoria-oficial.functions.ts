// Categoria comercial oficial: leitura da vigência, histórico, prévia de revisão, registro formal e
// reversão. Este arquivo vai para o bundle do cliente: o supabaseAdmin é importado dinamicamente.
//
// Regras de segurança:
// - leitura da categoria e da vigência: usuários internos da empresa (a RPC bloqueia o portal);
// - histórico com faturamento, prévia, registro e reversão: só administradores e gestores;
// - o registro RECALCULA a prévia no servidor (mesmo motor da Performance) e só grava se a
//   assinatura for idêntica à confirmada; revisão bloqueada (período incompleto, divergente, não
//   certificado) nunca é gravada; a RPC de gravação só é executável pelo servidor (service_role);
// - a decisão vale para o cadastro do CONSOLIDADOR da linha comercial (agrupamento Newline).
// Funções do banco ausentes (SQL do histórico ainda não aplicado): `disponivel: false`, sem erro.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Ctx } from "./performance-newline.functions";
import type { PreviaCategoria, RegistroDecisao, TipoRevisao } from "./categoria-oficial";
import type { CompetenciaCertificada } from "./categoria-certificacao";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas e funções fora dos tipos gerados
type Db = any;

const FUNCAO_AUSENTE = /could not find the function|does not exist|PGRST202|42P01|42883/i;
const ausente = (e: { message?: string; code?: string } | null) =>
  !!e && FUNCAO_AUSENTE.test(`${e.code ?? ""} ${e.message ?? ""}`);

async function admin(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as Db;
}

/**
 * Cadastro oficial da linha comercial: o do código consolidador Newline do cadastro (ou o próprio
 * cadastro, quando não há código ou consolidador). Nunca por nome.
 */
async function cadastroOficial(db: Db, empresa: string, clientId: string) {
  const c = await db
    .from("clients")
    .select("id, company_id, categoria, codigo_erp")
    .eq("id", clientId)
    .maybeSingle();
  if (c.error) throw new Error(c.error.message);
  if (!c.data || c.data.company_id !== empresa) return null;
  const cod = Number(String(c.data.codigo_erp ?? "").trim());
  if (!Number.isInteger(cod) || cod <= 0)
    return { ...c.data, codigo: null as number | null, categoriaErp: null as string | null };
  const nl = await db.rpc("newline_svc_clientes", { _company: empresa });
  if (nl.error) throw new Error(nl.error.message);
  const lista = (nl.data ?? []) as {
    codigo: number;
    consolidador: number | null;
    categoria: string | null;
  }[];
  const { categoriaErpDosCodigos } = await import("./categoria-oficial-fonte");
  const categoriaErp = categoriaErpDosCodigos(lista, [cod]);
  const consolidador = Number(lista.find((x) => Number(x.codigo) === cod)?.consolidador ?? cod);
  if (consolidador === cod) return { ...c.data, codigo: cod, categoriaErp };
  const o = await db
    .from("clients")
    .select("id, company_id, categoria, codigo_erp")
    .eq("company_id", empresa)
    .eq("codigo_erp", String(consolidador));
  if (o.error) throw new Error(o.error.message);
  // Sem cadastro único do consolidador: decisão fica no próprio cadastro (nunca um palpite).
  if ((o.data ?? []).length !== 1) return { ...c.data, codigo: cod, categoriaErp };
  return { ...o.data[0], codigo: consolidador, categoriaErp };
}

async function contexto(context: unknown, equipe: boolean) {
  const ctx = context as Ctx;
  const { exigirEquipe } = await import("./performance-newline.functions");
  const db = await admin();
  if (equipe) return { ctx, db, empresa: await exigirEquipe(ctx) };
  const [emp, ext] = await Promise.all([
    ctx.supabase.rpc("current_company_id"),
    ctx.supabase.rpc("is_external_rep", { _user_id: ctx.userId }),
  ]);
  if (emp.error || ext.error) throw new Error((emp.error ?? ext.error)!.message);
  if (ext.data) throw new Error("Acesso negado");
  if (!emp.data) throw new Error("Empresa não selecionada");
  return { ctx, db, empresa: String(emp.data) };
}

const alvo = z.object({ clientId: z.string().uuid() });

/** Categoria oficial e início da vigência (sem valores financeiros). */
export const categoriaOficialFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(alvo)
  .handler(async ({ data, context }) => {
    const { ctx, db, empresa } = await contexto(context, false);
    const cad = await cadastroOficial(db, empresa, data.clientId);
    if (!cad) return null;
    const { resolverCategoriaOficial } = await import("./categoria-oficial-fonte");
    const r = await ctx.supabase.rpc("categoria_oficial_vigente", { _client_id: cad.id });
    const semHistorico = !!r.error && ausente(r.error);
    if (r.error && !semHistorico) throw new Error(r.error.message);
    const v = (semHistorico ? {} : (r.data ?? {})) as {
      categoria?: string | null;
      vigente_desde?: string | null;
    };
    const oficial = resolverCategoriaOficial({
      historico: v.categoria ?? null,
      erp: cad.categoriaErp,
      cadastro: (cad.categoria as string | null) ?? null,
    });
    return {
      clientIdOficial: String(cad.id),
      categoria: oficial.categoria,
      fonte: oficial.fonte,
      divergencias: oficial.divergencias,
      vigenteDesde: v.vigente_desde ?? null,
      historico: semHistorico ? ("indisponivel" as const) : ("disponivel" as const),
    };
  });

/** Cadastro oficial de uma linha Newline pelos códigos do vínculo (tela de Metas). */
export const clienteOficialDaLinhaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ codigos: z.array(z.number().int().positive()).min(1).max(50) }))
  .handler(async ({ data, context }) => {
    const { db, empresa } = await contexto(context, false);
    const c = await db
      .from("clients")
      .select("id")
      .eq("company_id", empresa)
      .in(
        "codigo_erp",
        data.codigos.map((x) => String(x)),
      );
    if (c.error) throw new Error(c.error.message);
    const ids = ((c.data ?? []) as { id: string }[]).map((x) => x.id);
    if (!ids.length) return null;
    const cad = await cadastroOficial(db, empresa, ids[0]);
    return cad ? { clientIdOficial: String(cad.id) } : null;
  });

async function lerHistorico(db: Db, clientId: string) {
  const h = await db
    .from("client_category_decisions")
    .select(
      "id, categoria_anterior, categoria_nova, tipo_revisao, resultado, revoga_decisao, vigente_desde, periodo_inicio, periodo_fim, faturamento_apurado, origem, justificativa, decidido_por, decidido_em",
    )
    .eq("client_id", clientId)
    .order("decidido_em", { ascending: false });
  if (h.error && ausente(h.error)) return null;
  if (h.error) throw new Error(h.error.message);
  return (h.data ?? []) as (RegistroDecisao & {
    periodo_inicio: string | null;
    periodo_fim: string | null;
    faturamento_apurado: number | null;
    origem: string;
    justificativa: string | null;
    decidido_por: string;
  })[];
}

/** Histórico completo (com faturamento apurado): administradores e gestores. */
export const historicoCategoriaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(alvo)
  .handler(async ({ data, context }) => {
    const { db, empresa } = await contexto(context, true);
    const cad = await cadastroOficial(db, empresa, data.clientId);
    if (!cad) return null;
    const historico = await lerHistorico(db, String(cad.id));
    return {
      clientIdOficial: String(cad.id),
      disponivel: historico !== null,
      historico: historico ?? [],
    };
  });

const revisao = alvo.extend({
  tipo: z.enum(["anual", "semestral"]),
  ano: z.number().int().min(2024).max(2100),
  semestre: z.union([z.literal(1), z.literal(2)]).optional(),
});

type Previa = PreviaCategoria & {
  clientIdOficial: string;
  certificacao: CompetenciaCertificada[];
  fonte: "newline" | "indisponivel";
  observacao: string | null;
};

/** Recalcula a revisão no servidor: faturamento real da linha comercial + certificação. */
async function calcularPrevia(
  ctx: Ctx,
  db: Db,
  empresa: string,
  input: { clientId: string; tipo: TipoRevisao; ano: number; semestre?: 1 | 2 },
): Promise<Previa> {
  const C = await import("./categoria-oficial");
  const Cert = await import("./categoria-certificacao");
  const cad = await cadastroOficial(db, empresa, input.clientId);
  if (!cad) throw new Error("Cliente não encontrado");
  // Categoria vigente = a oficial (histórico → ERP → cadastro), nunca a de planilha.
  const vig = await ctx.supabase.rpc("categoria_oficial_vigente", { _client_id: cad.id });
  if (vig.error && !ausente(vig.error)) throw new Error(vig.error.message);
  const { resolverCategoriaOficial } = await import("./categoria-oficial-fonte");
  const categoriaVigente = resolverCategoriaOficial({
    historico: vig.error ? null : ((vig.data ?? {}) as { categoria?: string | null }).categoria,
    erp: cad.categoriaErp,
    cadastro: (cad.categoria as string | null) ?? null,
  }).categoria;
  const hoje = new Date();
  const mesAtual = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;

  type Apurado = {
    d: ReturnType<typeof C.avaliarRevisaoCategoria>;
    certificacao: CompetenciaCertificada[];
    observacao: string | null;
  };
  const { representanteDoCadastro, periodoNewlineNoServidor } =
    await import("./performance-newline.functions");
  const rep = await representanteDoCadastro(ctx, db, String(cad.id));

  /** Apura uma revisão (janela fechada e certificada) e devolve a decisão proposta. */
  async function apurar(tipo: TipoRevisao, semestre?: 1 | 2): Promise<Apurado> {
    const j = C.janelaRevisao(tipo, input.ano, semestre);
    const fechadas = C.competenciasFechadas(j.competencias, mesAtual);
    const semFonte = (observacao: string): Apurado => ({
      d: C.avaliarRevisaoCategoria({
        tipo,
        ano: input.ano,
        semestre,
        categoriaVigente,
        faturamento: { valor: 0, competencias: [], certificado: false },
      }),
      certificacao: [],
      observacao,
    });
    if (!rep) return semFonte("Cliente sem representante vinculado pelo código ERP");
    if (!fechadas.length) return semFonte("Nenhuma competência da apuração fechou ainda");
    const dados = await periodoNewlineNoServidor(ctx, {
      representativeId: rep.representativeId,
      tipo: "personalizado",
      inicio: fechadas[0],
      fim: fechadas[fechadas.length - 1],
    });
    if (dados.fonte !== "newline")
      return semFonte("Representante sem vínculo com a integração Newline");
    const { casarCliente } = await import("./performance-newline-metas");
    const achado = cad.codigo
      ? casarCliente(dados.resultado.linhas, { codigoErp: cad.codigo })
      : null;
    const linha = achado && achado.linha ? achado.linha : null;
    if (!linha) return semFonte("Cliente sem linha comercial única na Performance Newline");
    if (linha.pendente) return semFonte(`Vínculo Newline pendente: ${linha.motivo_vinculo}`);
    const apuradas = C.competenciasFechadas(dados.competencias, mesAtual);
    const certificacao = await Cert.estadosDeCertificacao(
      db,
      empresa,
      dados.codRepresentante ?? null,
      apuradas,
    );
    const resumo = Cert.resumoCertificacao(certificacao);
    return {
      d: C.avaliarRevisaoCategoria({
        tipo,
        ano: input.ano,
        semestre,
        categoriaVigente,
        faturamento: {
          // Todo o faturamento oficial conciliado da linha, inclusive famílias sem meta.
          valor: Math.round((linha.total.realizado + linha.valor_sem_familia) * 100) / 100,
          competencias: apuradas,
          certificado: resumo.certificado,
          divergente: resumo.divergente,
        },
      }),
      certificacao,
      observacao: null,
    };
  }

  let a: Apurado;
  if (input.tipo === "anual") {
    // Fechamento do ano: a subida pelo 2º semestre prevalece sobre a revisão anual (que só rebaixa).
    const anual = await apurar("anual");
    const s2 = await apurar("semestral", 2);
    a = C.combinarFechamentoAnual(anual.d, s2.d) === s2.d ? s2 : anual;
  } else a = await apurar("semestral", input.semestre ?? 1);
  return {
    ...C.previaDaDecisao(a.d),
    clientIdOficial: String(cad.id),
    certificacao: a.certificacao,
    fonte: a.observacao ? "indisponivel" : "newline",
    observacao: a.observacao,
  };
}

export const previaCategoriaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(revisao)
  .handler(async ({ data, context }) => {
    const { ctx, db, empresa } = await contexto(context, true);
    return calcularPrevia(ctx, db, empresa, data);
  });

async function gravar(db: Db, args: Record<string, unknown>) {
  const r = await db.rpc("registrar_decisao_categoria", args);
  if (r.error && ausente(r.error))
    throw new Error("Histórico de categorias ainda não implantado (SQL pendente de autorização)");
  if (r.error) throw new Error(r.error.message);
  return String(r.data);
}

/** Registro formal da revisão oficial confirmada na prévia (recalculada aqui). */
export const registrarCategoriaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    revisao.extend({
      assinatura: z.string().min(2).max(2000),
      // Abaixo do piso Silver: decisão administrativa com a categoria escolhida e justificativa.
      administrativa: z
        .object({
          categoria: z.enum(["Silver", "Gold", "Black"]),
          justificativa: z.string().trim().min(10).max(2000),
        })
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { ctx, db, empresa } = await contexto(context, true);
    const p = await calcularPrevia(ctx, db, empresa, data);
    if (p.assinatura !== data.assinatura)
      throw new Error("Os dados mudaram desde a prévia: gere uma nova prévia antes de confirmar");
    const d = p.decisao;
    const adm = data.administrativa;
    if (adm ? !p.exigeDecisaoAdministrativa : !p.registravel)
      throw new Error(
        `Revisão bloqueada: ${d.motivo ?? "sem autorização"}. Nenhuma categoria foi alterada.`,
      );
    const criterios = {
      pisos_periodo: d.pisosPeriodo,
      competencias: p.certificacao.map((c) => c.competencia),
      certificacao: p.certificacao,
      regra:
        d.tipo === "semestral"
          ? `semestral (${d.semestre}º semestre): só promove`
          : "anual (jan–dez): mantém ou rebaixa; subida pelo 2º semestre prevalece",
    };
    const id = await gravar(db, {
      _company: empresa,
      _client_id: p.clientIdOficial,
      _categoria_nova: adm ? adm.categoria : d.categoriaNova,
      _tipo_revisao: adm ? "manual" : d.tipo,
      _resultado: adm ? "ajuste" : d.resultado,
      _vigente_desde: d.vigenteDesde,
      _periodo_inicio: d.periodo.inicio,
      _periodo_fim: d.periodo.fim,
      _faturamento: d.faturamento,
      _fonte: "newline",
      _criterios: criterios,
      _origem: adm ? "decisao_gestor" : "revisao_oficial",
      _justificativa: adm?.justificativa ?? null,
      _revoga: null,
      _decidido_por: ctx.userId,
    });
    return { id };
  });

/** Reversão da última decisão: nova linha que restaura a categoria anterior (nada é apagado). */
export const reverterCategoriaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    alvo.extend({
      decisaoId: z.string().uuid(),
      justificativa: z.string().trim().min(10).max(2000),
    }),
  )
  .handler(async ({ data, context }) => {
    const { ctx, db, empresa } = await contexto(context, true);
    const cad = await cadastroOficial(db, empresa, data.clientId);
    if (!cad) throw new Error("Cliente não encontrado");
    const historico = await lerHistorico(db, String(cad.id));
    if (!historico) throw new Error("Histórico de categorias ainda não implantado");
    const { reversaoPermitida } = await import("./categoria-oficial");
    const r = reversaoPermitida(historico, data.decisaoId);
    if (!r.ok) throw new Error(r.motivo);
    const hoje = new Date().toISOString().slice(0, 10);
    const id = await gravar(db, {
      _company: empresa,
      _client_id: String(cad.id),
      _categoria_nova: r.restaura,
      _tipo_revisao: "manual",
      _resultado: "reversao",
      _vigente_desde: hoje,
      _periodo_inicio: null,
      _periodo_fim: null,
      _faturamento: null,
      _fonte: "manual",
      _criterios: { reverte: data.decisaoId },
      _origem: "decisao_gestor",
      _justificativa: data.justificativa,
      _revoga: data.decisaoId,
      _decidido_por: ctx.userId,
    });
    return { id };
  });
