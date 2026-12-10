import {
  NEWLINE_COMPANY_ID,
  SEGREDO_MINIMO,
  referenciasDaChamada,
  TAMANHO_MAXIMO_CORPO,
  assinaturaConfere,
  dentroDaJanela,
  validarChamada,
  type ChamadaWorker,
} from "./newline-gateway";

export type ExecutarRpc = (
  fn: ChamadaWorker,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;

/** Empresa dona do registro (null se não existe). */
export type EmpresaDoRegistro = (tabela: string, id: string) => Promise<string | null>;

interface Dependencias {
  segredo?: string;
  executar?: ExecutarRpc;
  empresaDoRegistro?: EmpresaDoRegistro;
  agora?: () => number;
}

const resposta = (status: number, corpo: Record<string, unknown>) =>
  Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Atende o worker Newline. Recusa (sem tocar no banco) quando o segredo não está configurado, a
 * assinatura ou o horário não conferem, o corpo é grande demais, a função não está na lista ou os
 * argumentos não têm o formato esperado. O conteúdo recebido nunca vai para log.
 */
export async function handleNewlineWorkerRequest(
  request: Request,
  deps: Dependencias = {},
): Promise<Response> {
  const segredo = deps.segredo ?? process.env.NEWLINE_WORKER_SECRET;
  if (!segredo || segredo.length < SEGREDO_MINIMO) {
    return resposta(503, { error: "integração Newline não habilitada neste ambiente" });
  }
  const declarado = Number(request.headers.get("content-length") ?? "0");
  if (declarado > TAMANHO_MAXIMO_CORPO) return resposta(413, { error: "corpo grande demais" });

  const timestamp = request.headers.get("x-newline-timestamp") ?? "";
  const assinatura = (request.headers.get("x-newline-signature") ?? "").toLowerCase();
  const corpo = await request.text();
  if (corpo.length > TAMANHO_MAXIMO_CORPO) return resposta(413, { error: "corpo grande demais" });
  if (!dentroDaJanela(timestamp, (deps.agora ?? Date.now)())) {
    return resposta(401, { error: "não autorizado" });
  }
  if (!assinaturaConfere(segredo, timestamp, corpo, assinatura)) {
    return resposta(401, { error: "não autorizado" });
  }

  let json: unknown;
  try {
    json = JSON.parse(corpo);
  } catch {
    return resposta(400, { error: "JSON inválido" });
  }
  const v = validarChamada(json);
  if (!v.ok) return resposta(400, { error: v.erro });

  const empresaDoRegistro =
    deps.empresaDoRegistro ??
    (async (tabela, id) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await (
        supabaseAdmin as unknown as {
          from: (t: string) => {
            select: (c: string) => {
              eq: (
                k: string,
                v: string,
              ) => {
                maybeSingle: () => Promise<{
                  data: { company_id: string } | null;
                  error: { message: string } | null;
                }>;
              };
            };
          };
        }
      )
        .from(tabela)
        .select("company_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.company_id ?? null;
    });
  for (const ref of referenciasDaChamada(v.fn, v.args)) {
    if ((await empresaDoRegistro(ref.tabela, ref.id)) !== NEWLINE_COMPANY_ID) {
      return resposta(403, { error: `${v.fn}: registro fora da empresa Newline` });
    }
  }

  const executar =
    deps.executar ??
    (async (fn, args) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // A tipagem gerada ainda não conhece as funções newline_svc_*.
      const r = await (
        supabaseAdmin.rpc as unknown as (
          f: string,
          a: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>
      )(fn, args);
      return { data: r.data, error: r.error };
    });

  const r = await executar(v.fn, v.args);
  if (r.error) {
    console.error("newline-worker", v.fn, r.error.code ?? "", r.error.message.slice(0, 200));
    return resposta(422, { error: `${v.fn}: ${r.error.message}`, code: r.error.code ?? null });
  }
  return resposta(200, { data: r.data ?? null });
}
