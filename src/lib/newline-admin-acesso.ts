// Autorização das operações administrativas da integração Newline que usam a conta de serviço
// (importação de metas e vinculação de ciclos). Deve rodar ANTES de carregar supabaseAdmin:
// administrador, não representante externo e com a empresa Newline ativa.
type Resp = PromiseLike<{ data: unknown; error: { message: string } | null }>;

export type CtxAdminNewline = {
  supabase: { rpc: (fn: string, a?: Record<string, unknown>) => Resp };
  userId: string;
};

export const ACESSO_ADMIN_NEWLINE_NEGADO =
  "Acesso restrito aos administradores da empresa Newline.";

/** Decisão pura: só administrador interno com a empresa Newline ativa. */
export function acessoAdminNewline(
  r: { admin: unknown; externo: unknown; empresa: unknown },
  empresaNewline: string,
): boolean {
  return r.admin === true && r.externo === false && r.empresa === empresaNewline;
}

/** Verifica o acesso com o cliente do próprio usuário (RLS); devolve a empresa Newline. */
export async function exigirAdminNewline(
  context: CtxAdminNewline,
  empresaNewline: string,
): Promise<string> {
  if (!context?.userId) throw new Error(ACESSO_ADMIN_NEWLINE_NEGADO);
  const [admin, empresa, externo] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("current_company_id"),
    context.supabase.rpc("is_external_rep", { _user_id: context.userId }),
  ]);
  if (admin.error || empresa.error || externo.error)
    throw new Error("Falha ao verificar a permissão de administrador da integração.");
  if (
    !acessoAdminNewline(
      { admin: admin.data, externo: externo.data, empresa: empresa.data },
      empresaNewline,
    )
  )
    throw new Error(ACESSO_ADMIN_NEWLINE_NEGADO);
  return empresaNewline;
}
