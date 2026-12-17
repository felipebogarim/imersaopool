import {
  ORCA_AUDITORIA_CHAVE_PUBLICA,
  ORCA_AUDITORIA_CORPO_MAXIMO,
  ORCA_AUDITORIA_LIMITE_LINHAS,
  ORCA_AUDITORIA_TEMPO_MS,
  assinaturaAuditoriaConfere,
  consultaAuditoria,
  dentroDaJanelaAuditoria,
  type ConsultaAuditoria,
} from "./orca-auditoria";

type Executar = (
  c: Required<ConsultaAuditoria>,
  sinal: AbortSignal,
) => Promise<{ data: unknown; error: { message: string } | null }>;

export type DependenciasAuditoria = {
  chavePublica?: string;
  agora?: () => number;
  executar?: Executar;
};

const resposta = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** Executa uma consulta somente leitura assinada pelo Orca (ver orca-auditoria.ts). */
export async function handleOrcaAuditoriaRequest(
  request: Request,
  deps: DependenciasAuditoria = {},
): Promise<Response> {
  const declarado = Number(request.headers.get("content-length") ?? "0");
  if (declarado > ORCA_AUDITORIA_CORPO_MAXIMO)
    return resposta(413, { error: "corpo grande demais" });
  const timestamp = request.headers.get("x-orca-timestamp") ?? "";
  const assinatura = request.headers.get("x-orca-signature") ?? "";
  const corpo = await request.text();
  if (corpo.length > ORCA_AUDITORIA_CORPO_MAXIMO)
    return resposta(413, { error: "corpo grande demais" });
  if (!dentroDaJanelaAuditoria(timestamp, (deps.agora ?? Date.now)())) {
    return resposta(401, { error: "não autorizado" });
  }
  const chave = deps.chavePublica ?? ORCA_AUDITORIA_CHAVE_PUBLICA;
  if (!(await assinaturaAuditoriaConfere(chave, timestamp, corpo, assinatura))) {
    return resposta(401, { error: "não autorizado" });
  }
  let json: unknown;
  try {
    json = JSON.parse(corpo);
  } catch {
    return resposta(400, { error: "JSON inválido" });
  }
  const v = consultaAuditoria.safeParse(json);
  if (!v.success) return resposta(400, { error: "corpo inválido: esperado { sql, limite? }" });

  const executar: Executar =
    deps.executar ??
    (async (c, sinal) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // A função não está nos tipos gerados; ela roda como orca_leitor, travada em somente leitura.
      const rpc = supabaseAdmin.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => { abortSignal: (s: AbortSignal) => ReturnType<Executar> };
      return rpc("orca_auditoria_consultar", { p_sql: c.sql, p_limite: c.limite }).abortSignal(
        sinal,
      );
    });
  const sinal = AbortSignal.timeout(ORCA_AUDITORIA_TEMPO_MS);
  try {
    const { data, error } = await executar(
      { sql: v.data.sql, limite: v.data.limite ?? ORCA_AUDITORIA_LIMITE_LINHAS },
      sinal,
    );
    if (error) return resposta(422, { error: error.message });
    return resposta(200, data);
  } catch (e) {
    if (sinal.aborted) return resposta(504, { error: "tempo esgotado (60 s)" });
    return resposta(500, { error: e instanceof Error ? e.message : "falha" });
  }
}
