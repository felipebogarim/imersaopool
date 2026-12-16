import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ctx } from "./performance-newline.functions";
type Decisao = {
  consolidador: number;
  agrupamento: "grupo_confirmado" | "individual_confirmado" | "pendente";
  agrupamentoAnterior?: "grupo_confirmado" | "individual_confirmado" | "pendente";
};
type Nota = { codigo: number; anterior: string | null; observacao: string };
export async function gravarDecisao(data: Decisao, context: Ctx) {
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
  // A nova tela envia a situação que foi exibida para não sobrescrever uma revisão concorrente.
  if (data.agrupamentoAnterior !== undefined) {
    const existente = await db
      .from("newline_client_links")
      .select("agrupamento")
      .eq("company_id", empresa.data)
      .eq("cod_cliente", data.consolidador)
      .maybeSingle();
    if (existente.error) throw new Error(existente.error.message);
    if ((existente.data?.agrupamento ?? "pendente") !== data.agrupamentoAnterior)
      throw new Error(
        "O agrupamento foi alterado por outra pessoa. Atualize os dados antes de salvar.",
      );
    const valores = {
      agrupamento: data.agrupamento,
      atualizado_por: context.userId,
      atualizado_em: new Date().toISOString(),
    };
    if (!existente.data) {
      const r = await db
        .from("newline_client_links")
        .insert({ company_id: empresa.data, cod_cliente: data.consolidador, ...valores });
      if (r.error)
        throw new Error("O agrupamento pode ter sido alterado. Atualize os dados antes de salvar.");
    } else {
      const r = await db
        .from("newline_client_links")
        .update(valores)
        .eq("company_id", empresa.data)
        .eq("cod_cliente", data.consolidador)
        .eq("agrupamento", data.agrupamentoAnterior)
        .select("cod_cliente");
      if (r.error) throw new Error(r.error.message);
      if (!r.data?.length)
        throw new Error(
          "O agrupamento foi alterado por outra pessoa. Atualize os dados antes de salvar.",
        );
    }
    return;
  }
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
}
export async function gravarObservacao(data: Nota, context: Ctx) {
  const [admin, empresa, externo] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("current_company_id"),
    context.supabase.rpc("is_external_rep", { _user_id: context.userId }),
  ]);
  const { NEWLINE_COMPANY_ID } = await import("./newline-gateway");
  if (admin.error || empresa.error || externo.error)
    throw new Error("Falha ao verificar permissão.");
  if (!admin.data || externo.data !== false || empresa.data !== NEWLINE_COMPANY_ID)
    throw new Error("Acesso restrito aos administradores da empresa Newline.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const { data: clientes, error: erroClientes } = await db.rpc("newline_svc_clientes", {
    _company: empresa.data,
  });
  if (erroClientes) throw new Error("Falha ao verificar o cadastro Newline.");
  if (!Array.isArray(clientes) || !clientes.some((c) => Number(c.codigo) === data.codigo))
    throw new Error("Cadastro Newline não encontrado.");
  const { data: atual, error } = await db
    .from("newline_client_links")
    .select("observacao")
    .eq("company_id", empresa.data)
    .eq("cod_cliente", data.codigo)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if ((atual?.observacao ?? null) !== data.anterior)
    throw new Error(
      "A observação foi alterada por outra pessoa. Atualize os dados antes de salvar.",
    );
  const texto = data.observacao.trim() || null;
  if (!atual) {
    if (!texto) return;
    const r = await db
      .from("newline_client_links")
      .insert({ company_id: empresa.data, cod_cliente: data.codigo, observacao: texto });
    if (r.error)
      throw new Error("Não foi possível salvar a observação. Atualize os dados e tente novamente.");
    return;
  }
  let update = db
    .from("newline_client_links")
    .update({ observacao: texto })
    .eq("company_id", empresa.data)
    .eq("cod_cliente", data.codigo);
  update =
    data.anterior === null ? update.is("observacao", null) : update.eq("observacao", data.anterior);
  const r = await update.select("cod_cliente");
  if (r.error) throw new Error(r.error.message);
  if (!r.data?.length)
    throw new Error(
      "A observação foi alterada por outra pessoa. Atualize os dados antes de salvar.",
    );
}
