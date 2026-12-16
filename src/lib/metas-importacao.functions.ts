// Importação única das metas das planilhas-base para o módulo Metas (somente administradores).
// A prévia não grava nada; a aplicação recalcula o plano no servidor e só grava se a assinatura
// for idêntica à da prévia confirmada. supabaseAdmin é carregado dinamicamente (este arquivo vai
// para o bundle do cliente).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type {
  CicloSemVinculo,
  DecisaoLida,
  PlanoImportacao,
  PlanoVinculos,
} from "./metas-importacao";

type Ctx = {
  supabase: {
    rpc: (
      fn: string,
      a?: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  userId: string;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface PlanoRepresentante {
  representativeId: string;
  nome: string;
  codRepresentante: number;
  planilha: string | null;
  plano: PlanoImportacao;
  /** Ciclos existentes a vincular ao cadastro (sem vínculo, a Performance ignora suas metas). */
  vinculos: PlanoVinculos;
  /** Itens com meta que a Performance não usa (IA sem aceite ou mínimo em massa): salvar no Metas. */
  itensSemAceite: number;
}

type CicloLido = {
  id: string;
  client_id: string | null;
  vinculo_confirmado_em: string | null;
  renovado_de: string | null;
  cliente_key: string;
  razao_social: string | null;
  inicio: string;
  fim: string;
  itens:
    | {
        id: string;
        familia: string;
        vigente_desde: string;
        meta_mensal: number | null;
        origem: string;
        comentario_gestor: string | null;
      }[]
    | null;
};

/**
 * Administrador interno com a empresa Newline ativa, verificado com o cliente do próprio usuário.
 * Chamado antes de qualquer acesso com a conta de serviço (supabaseAdmin).
 */
async function assertAdmin(context: Ctx) {
  const { NEWLINE_COMPANY_ID } = await import("./newline-gateway");
  const { exigirAdminNewline } = await import("./newline-admin-acesso");
  return exigirAdminNewline(context, NEWLINE_COMPANY_ID);
}

async function rpcAdmin(db: Db, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

async function planejarTudo(db: Db): Promise<PlanoRepresentante[]> {
  return (await planejarTudoComDecisoes(db)).planos;
}

async function planejarTudoComDecisoes(
  db: Db,
): Promise<{ planos: PlanoRepresentante[]; decisoes: DecisaoLida[] }> {
  const { NEWLINE_COMPANY_ID: empresa } = await import("./newline-gateway");
  const { planejarImportacao, planejarVinculosDeCiclos, bloquearCadastrosDisputados } =
    await import("./metas-importacao");
  const { montarPerformanceNewline, modalidadeDaBase } = await import("./newline-performance");
  const { lerDecisoesDeVinculoNewline } = await import("./newline-vinculos.server");
  const mapa = await db
    .from("newline_rep_map")
    .select("representative_id, cod_representante, representatives(nome)")
    .eq("company_id", empresa)
    .eq("ativo", true);
  if (mapa.error) throw new Error(mapa.error.message);
  const fontes = await db
    .from("performance_data_source")
    .select("representative_id, upload_manual_id")
    .eq("company_id", empresa);
  if (fontes.error) throw new Error(fontes.error.message);
  const baseDe = new Map<string, string | null>(
    (fontes.data ?? []).map((f: { representative_id: string; upload_manual_id: string | null }) => [
      f.representative_id,
      f.upload_manual_id,
    ]),
  );
  const clientesNL = ((await rpcAdmin(db, "newline_svc_clientes", { _company: empresa })) ??
    []) as { codigo: number; consolidador: number }[];
  const consolidadorDe = new Map(clientesNL.map((c) => [Number(c.codigo), Number(c.consolidador)]));
  const decisoes = await lerDecisoesDeVinculoNewline(db, empresa);

  const { baseDaCarteira } = await import("./performance-newline-carteira");
  const { normTexto } = await import("./newline-fat");
  const { evidenciasDosCiclos, EVIDENCIA_APLICAVEL } =
    await import("./performance-newline-metas-oficiais");
  const { temAceiteHistorico } = await import("./performance-metas-aceite-historico.server");

  const out: PlanoRepresentante[] = [];
  /** Cadastro → nomes de ciclo já confirmados (todos os representantes). */
  const confirmados = new Map<string, Set<string>>();
  for (const m of mapa.data ?? []) {
    const repId = m.representative_id as string;
    const cod = Number(m.cod_representante);
    const nome = (m.representatives as { nome?: string } | null)?.nome ?? repId;
    const clientesPF = ((await rpcAdmin(db, "newline_svc_clientes_pf", {
      _representative_id: repId,
      _cod_representante: cod,
    })) ?? []) as {
      id: string;
      codigo_erp: string | null;
      razao_social: string | null;
      categoria?: string | null;
    }[];
    // Ciclos do representante com os itens: metas existentes por competência e vínculo do cadastro.
    const lidos = await db
      .from("performance_goal_cycles")
      .select(
        "id, client_id, vinculo_confirmado_em, renovado_de, cliente_key, razao_social, inicio, fim, " +
          "itens:performance_goal_items(id, familia, vigente_desde, meta_mensal, origem, comentario_gestor)",
      )
      .eq("company_id", empresa)
      .eq("representative_id", repId)
      .order("inicio")
      .limit(5000);
    if (lidos.error) throw new Error(lidos.error.message);
    const ciclos = (lidos.data ?? []) as CicloLido[];
    // Linhas da carteira como a Performance as monta (uma por nome de ciclo) e o vínculo de cada uma.
    const carteira = baseDaCarteira(ciclos, clientesPF);
    const linhasCarteira = montarPerformanceNewline({
      base: carteira,
      competencias: ["2026-01-01"],
      agregados: [],
      clientesPF: clientesPF as never,
      clientesNL: clientesNL as never,
      decisoes,
      modalidade: "realizado",
    }).linhas;
    const nomeDoCadastro = new Map(clientesPF.map((c) => [c.id, c.razao_social]));
    // Mesmo nome de linha de baseDaCarteira.
    const nomeDoCiclo = (c: CicloLido | CicloSemVinculo) =>
      (
        (c.client_id ? nomeDoCadastro.get(c.client_id) : null) ??
        c.razao_social ??
        c.cliente_key
      ).trim();
    for (const c of ciclos)
      if (c.client_id && c.vinculo_confirmado_em)
        confirmados.set(
          c.client_id,
          (confirmados.get(c.client_id) ?? new Set()).add(normTexto(nomeDoCiclo(c))),
        );
    const vinculos = planejarVinculosDeCiclos({
      ciclos,
      nomeDoCiclo,
      linhaPorNome: new Map(linhasCarteira.map((l) => [normTexto(l.razao_social), l])),
      normalizar: normTexto,
      clientesPF,
      consolidadorDe,
    });
    // Itens que a Performance não usa mesmo com o ciclo vinculado (IA sem aceite, mínimo em massa).
    const ev = evidenciasDosCiclos(
      ciclos.map((c) => ({ ...c, itens: c.itens ?? [] })),
      (i) => temAceiteHistorico(empresa, i),
    );
    const itensSemAceite = ciclos
      .flatMap((c) => c.itens ?? [])
      .filter(
        (i) => i.meta_mensal !== null && !EVIDENCIA_APLICAVEL.has(ev.get(i.id) ?? "sem_aceite"),
      ).length;
    const vazio = (motivo: string): PlanoRepresentante => ({
      representativeId: repId,
      nome,
      codRepresentante: cod,
      planilha: null,
      plano: {
        periodo: null,
        importar: [],
        pendentes: [{ razao_social: "(representante)", motivo }],
        divergencias: [],
        semMeta: 0,
      },
      vinculos,
      itensSemAceite,
    });
    const baseId = baseDe.get(repId) ?? null;
    if (!baseId) {
      out.push(vazio("sem planilha-base registrada"));
      continue;
    }
    const base = await rpcAdmin(db, "newline_svc_base_upload", { _upload_id: baseId });
    if (!base || base.company_id !== empresa || base.representative_id !== repId) {
      out.push(vazio("planilha-base não encontrada"));
      continue;
    }
    const modalidade = modalidadeDaBase(base);
    const res = montarPerformanceNewline({
      base,
      competencias: [base.periodo_inicio ?? "2026-01-01"],
      agregados: [],
      clientesPF: clientesPF as never,
      clientesNL: clientesNL as never,
      decisoes,
      modalidade,
    });
    out.push({
      representativeId: repId,
      nome,
      codRepresentante: cod,
      planilha: base.periodo_label ?? null,
      plano: planejarImportacao({
        base,
        modalidade,
        linhas: res.linhas,
        clientesPF,
        consolidadorDe,
        ciclosExistentes: ciclos,
      }),
      vinculos,
      itensSemAceite,
    });
  }
  const planos = bloquearCadastrosDisputados(out, normTexto, confirmados).sort((a, b) =>
    a.nome.localeCompare(b.nome, "pt-BR"),
  );
  return { planos, decisoes };
}

function assinatura(planos: PlanoRepresentante[]): string {
  return JSON.stringify(
    planos.map((p) => [
      p.representativeId,
      p.plano.importar.map((c) => [c.client_id, c.inicio, c.fim, c.itens]),
    ]),
  );
}

export const previaImportacaoMetasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { planos, decisoes } = await planejarTudoComDecisoes(supabaseAdmin as Db);
    return {
      planos,
      assinatura: assinatura(planos),
      assinaturaVinculos: await assinaturaVinculos(planos, decisoes),
    };
  });

export const aplicarImportacaoMetasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      assinatura: z.string().min(2),
    }),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    await assertAdmin(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { NEWLINE_COMPANY_ID: empresa } = await import("./newline-gateway");
    const db = supabaseAdmin as Db;
    const planos = await planejarTudo(db);
    if (assinatura(planos) !== data.assinatura)
      throw new Error("Os dados mudaram desde a prévia: gere uma nova prévia antes de importar.");
    const hoje = new Date().toLocaleDateString("pt-BR");
    let ciclos = 0;
    let itens = 0;
    const falhas: string[] = [];
    // A importação não vincula ciclos existentes: isso é feito por "Vincular automaticamente os
    // seguros" (vincularCiclosSegurosFn).
    for (const p of planos) {
      for (const c of p.plano.importar) {
        const ins = await db
          .from("performance_goal_cycles")
          .insert({
            company_id: empresa,
            representative_id: p.representativeId,
            cliente_key: c.cliente_key,
            razao_social: c.razao_social,
            categoria: c.categoria,
            client_id: c.client_id,
            vinculo_confirmado_por: ctx.userId,
            vinculo_confirmado_em: new Date().toISOString(),
            inicio: c.inicio,
            fim: c.fim,
            created_by: ctx.userId,
            updated_by: ctx.userId,
          })
          .select("id")
          .single();
        if (ins.error) {
          falhas.push(`${p.nome} · ${c.razao_social}: ${ins.error.message}`);
          continue;
        }
        const it = await db.from("performance_goal_items").insert(
          c.itens.map((i) => ({
            company_id: empresa,
            cycle_id: ins.data.id,
            familia: i.familia,
            vigente_desde: c.inicio,
            meta_mensal: i.meta_mensal,
            origem: "gestor",
            comentario_gestor: `Importada da planilha-base (${p.planilha ?? "sem rótulo"}) em ${hoje}`,
            updated_by: ctx.userId,
          })),
        );
        if (it.error) {
          // Ciclo sem itens não fica: desfaz para a próxima importação poder tentar de novo.
          await db.from("performance_goal_cycles").delete().eq("id", ins.data.id);
          falhas.push(`${p.nome} · ${c.razao_social}: ${it.error.message}`);
          continue;
        }
        ciclos++;
        itens += c.itens.length;
      }
    }
    return { ciclos, itens, falhas };
  });

/** Assinatura dos vínculos seguros e das decisões de agrupamento usadas (a importação não entra). */
async function assinaturaVinculos(
  planos: PlanoRepresentante[],
  decisoes: DecisaoLida[],
): Promise<string> {
  const { conteudoAssinaturaVinculos, sha256 } = await import("./metas-importacao");
  return sha256(conteudoAssinaturaVinculos(planos, decisoes));
}

export const AUDITORIA_VINCULO_AUTOMATICO = "metas_vinculo_ciclo_automatico";
export const RPC_VINCULO_LOTE = "metas_vincular_ciclos_lote";

/**
 * "Vincular automaticamente os seguros": aplica, numa confirmação única, todos os vínculos seguros
 * da prévia. Ordem: (1) administrador da empresa Newline, antes de qualquer acesso com a conta de
 * serviço; (2) prévia recalculada e assinatura conferida (vínculos + todas as decisões de
 * agrupamento); (3) uma única transação no banco (metas_vincular_ciclos_lote) que congela as
 * decisões, confere que são as da prévia, vincula os ciclos e registra a auditoria — qualquer
 * divergência desfaz o lote inteiro. Sem essa função instalada, nada é gravado.
 */
export const vincularCiclosSegurosFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ assinaturaVinculos: z.string().regex(/^[0-9a-f]{64}$/) }))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const empresa = await assertAdmin(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as Db;
    const { planos, decisoes } = await planejarTudoComDecisoes(db);
    if ((await assinaturaVinculos(planos, decisoes)) !== data.assinaturaVinculos)
      throw new Error(
        "Os vínculos ou as decisões de agrupamento mudaram desde a prévia: nada foi gravado. Gere uma nova prévia.",
      );
    const { itensDoLote, decisoesCanonicas } = await import("./metas-importacao");
    const itens = itensDoLote(planos);
    if (!itens.length) return { vinculados: 0, falhas: [] as string[] };
    const r = await db.rpc(RPC_VINCULO_LOTE, {
      _company: empresa,
      _ator: ctx.userId,
      _vinculos: itens,
      _decisoes: decisoesCanonicas(decisoes),
    });
    if (r.error) {
      const ausente = /could not find the function|does not exist/i.test(r.error.message);
      throw new Error(
        ausente
          ? "A vinculação transacional ainda não está instalada no banco (SQL pendente 20261216150000_metas_vincular_ciclos_lote). Nenhum vínculo foi gravado."
          : `${r.error.message} Nenhum vínculo foi gravado.`,
      );
    }
    return { vinculados: Number(r.data?.vinculados ?? 0), falhas: [] as string[] };
  });
