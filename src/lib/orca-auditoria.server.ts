import {
  NONCE_RE,
  ORCA_AUDITORIA_CHAVE_PUBLICA,
  ORCA_AUDITORIA_CORPO_MAXIMO,
  ORCA_AUDITORIA_LIMITE_LINHAS,
  ORCA_AUDITORIA_PATH,
  ORCA_AUDITORIA_REVISAO,
  ORCA_AUDITORIA_TEMPO_MS,
  assinaturaAuditoriaConfere,
  consultaAuditoria,
  dentroDaJanelaAuditoria,
  mensagemAssinada,
  sha256Hex,
} from "./orca-auditoria";

type RespostaRpc = { data: unknown; error: { message: string } | null };
type Rpc = (fn: string, args: Record<string, unknown>, sinal: AbortSignal) => Promise<RespostaRpc>;

export type DependenciasAuditoria = {
  chavePublica?: string;
  agora?: () => number;
  rpc?: Rpc;
};

const resposta = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-orca-auditoria-revisao": ORCA_AUDITORIA_REVISAO,
    },
  });

const rpcPadrao: Rpc = async (fn, args, sinal) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Funções fora dos tipos gerados; só a service_role as executa (ver o SQL da auditoria).
  // Chamada como método: o rpc do supabase-js depende de `this` (desacoplado, lança TypeError).
  const cliente = supabaseAdmin as unknown as {
    rpc: (
      f: string,
      a: Record<string, unknown>,
    ) => { abortSignal: (s: AbortSignal) => Promise<RespostaRpc> };
  };
  return cliente.rpc(fn, args).abortSignal(sinal);
};

/** Executa uma consulta somente leitura assinada pelo Orca (ver orca-auditoria.ts). */
export async function handleOrcaAuditoriaRequest(
  request: Request,
  deps: DependenciasAuditoria = {},
): Promise<Response> {
  const rota = new URL(request.url).pathname;
  if (request.method !== "POST" || rota !== ORCA_AUDITORIA_PATH) {
    return resposta(405, { error: "método ou rota inválidos" });
  }
  const declarado = Number(request.headers.get("content-length") ?? "0");
  if (declarado > ORCA_AUDITORIA_CORPO_MAXIMO)
    return resposta(413, { error: "corpo grande demais" });
  const timestamp = request.headers.get("x-orca-timestamp") ?? "";
  const nonce = (request.headers.get("x-orca-nonce") ?? "").toLowerCase();
  const assinatura = request.headers.get("x-orca-signature") ?? "";
  const corpo = await request.text();
  if (corpo.length > ORCA_AUDITORIA_CORPO_MAXIMO)
    return resposta(413, { error: "corpo grande demais" });
  if (!NONCE_RE.test(nonce) || !dentroDaJanelaAuditoria(timestamp, (deps.agora ?? Date.now)())) {
    return resposta(401, { error: "não autorizado" });
  }
  const mensagem = await mensagemAssinada({
    metodo: request.method,
    rota,
    timestamp,
    nonce,
    corpo,
  });
  const chave = deps.chavePublica ?? ORCA_AUDITORIA_CHAVE_PUBLICA;
  if (!(await assinaturaAuditoriaConfere(chave, mensagem, assinatura))) {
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

  const rpc = deps.rpc ?? rpcPadrao;
  const sinal = AbortSignal.timeout(ORCA_AUDITORIA_TEMPO_MS);
  try {
    // Repetição: o nonce é registrado de forma atômica; já usado → recusado.
    const reg = await rpc(
      "orca_auditoria_registrar",
      { p_nonce: nonce, p_sql_sha256: await sha256Hex(v.data.sql) },
      sinal,
    );
    if (reg.error) return resposta(503, { error: "auditoria indisponível" });
    if (reg.data !== true) return resposta(409, { error: "requisição repetida" });
    const { data, error } = await rpc(
      "orca_auditoria_consultar",
      {
        p_sql: v.data.sql,
        p_nonce: nonce,
        p_limite: v.data.limite ?? ORCA_AUDITORIA_LIMITE_LINHAS,
      },
      sinal,
    );
    if (error) return resposta(422, { error: error.message });
    return resposta(200, data);
  } catch (e) {
    if (sinal.aborted) return resposta(504, { error: "tempo esgotado (60 s)" });
    // Só chega aqui requisição com assinatura válida: o detalhe vai apenas ao Orca e ao log.
    const detalhe = (e instanceof Error ? `${e.name}: ${e.message}` : "erro").slice(0, 300);
    console.error("[orca-auditoria]", detalhe);
    return resposta(500, { error: "falha ao executar a auditoria", detalhe });
  }
}
