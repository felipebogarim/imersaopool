// Importação única das metas das planilhas-base para o módulo Metas (somente administradores).
// A prévia não grava nada; a aplicação recalcula o plano no servidor e só grava se a assinatura
// for idêntica à da prévia confirmada. supabaseAdmin é carregado dinamicamente (este arquivo vai
// para o bundle do cliente).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PlanoImportacao } from "./metas-importacao";

type Ctx = {
  supabase: {
    rpc: (
      fn: string,
      a: Record<string, unknown>,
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
}

async function assertAdmin(context: Ctx) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Acesso negado: apenas administradores");
}

async function rpcAdmin(db: Db, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

async function planejarTudo(db: Db): Promise<PlanoRepresentante[]> {
  const { NEWLINE_COMPANY_ID: empresa } = await import("./newline-gateway");
  const { planejarImportacao } = await import("./metas-importacao");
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

  const out: PlanoRepresentante[] = [];
  for (const m of mapa.data ?? []) {
    const repId = m.representative_id as string;
    const cod = Number(m.cod_representante);
    const nome = (m.representatives as { nome?: string } | null)?.nome ?? repId;
    const baseId = baseDe.get(repId) ?? null;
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
    });
    if (!baseId) {
      out.push(vazio("sem planilha-base registrada"));
      continue;
    }
    const base = await rpcAdmin(db, "newline_svc_base_upload", { _upload_id: baseId });
    if (!base || base.company_id !== empresa || base.representative_id !== repId) {
      out.push(vazio("planilha-base não encontrada"));
      continue;
    }
    const clientesPF = ((await rpcAdmin(db, "newline_svc_clientes_pf", {
      _representative_id: repId,
      _cod_representante: cod,
    })) ?? []) as { id: string; codigo_erp: string | null; categoria?: string | null }[];
    // Metas existentes por competência: ciclos do representante com os itens de cada um.
    const ciclos = await db
      .from("performance_goal_cycles")
      .select(
        "client_id, cliente_key, inicio, fim, itens:performance_goal_items(familia, vigente_desde, meta_mensal)",
      )
      .eq("company_id", empresa)
      .eq("representative_id", repId)
      .order("inicio")
      .limit(5000);
    if (ciclos.error) throw new Error(ciclos.error.message);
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
        ciclosExistentes: ciclos.data ?? [],
      }),
    });
  }
  return out.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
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
    const planos = await planejarTudo(supabaseAdmin as Db);
    return { planos, assinatura: assinatura(planos) };
  });

export const aplicarImportacaoMetasFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ assinatura: z.string().min(2) }))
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
