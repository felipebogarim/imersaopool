import { z } from "zod";

/**
 * Canal de auditoria SOMENTE LEITURA do Orca (VPS) até o banco do app. Sem segredo no servidor: a VPS
 * assina cada consulta com Ed25519 (chave privada só na VPS) e o servidor confere com a chave pública
 * abaixo, que não é secreta. A consulta roda em public.orca_auditoria_consultar, que executa como o
 * papel orca_leitor (só SELECT, sem login, sem BYPASSRLS) numa transação travada em somente leitura.
 * SQL do banco: supabase/sql-pendente/20261217180000_orca_auditoria_somente_leitura.sql.
 */
export const ORCA_AUDITORIA_PATH = "/api/public/orca-auditoria";
/** Chave pública Ed25519 (32 bytes, base64). A privada correspondente fica só na VPS. */
export const ORCA_AUDITORIA_CHAVE_PUBLICA = "iS5HNVdprhfQV+yDvJPTd9GRozugQsJshbrr+ndS2LY=";
export const ORCA_AUDITORIA_JANELA_MS = 5 * 60 * 1000;
export const ORCA_AUDITORIA_CORPO_MAXIMO = 256 * 1024;
export const ORCA_AUDITORIA_LIMITE_LINHAS = 20_000;
export const ORCA_AUDITORIA_TEMPO_MS = 60_000;

export const consultaAuditoria = z
  .object({
    sql: z.string().min(1).max(200_000),
    limite: z.number().int().min(1).max(ORCA_AUDITORIA_LIMITE_LINHAS).optional(),
  })
  .strict();
export type ConsultaAuditoria = z.infer<typeof consultaAuditoria>;

/** Texto assinado: `${timestamp}.${corpo}`. */
export const mensagemAssinada = (timestamp: string, corpo: string) => `${timestamp}.${corpo}`;

export function dentroDaJanelaAuditoria(timestamp: string, agora = Date.now()): boolean {
  if (!/^\d{13}$/.test(timestamp)) return false;
  return Math.abs(agora - Number(timestamp)) <= ORCA_AUDITORIA_JANELA_MS;
}

const deBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Confere a assinatura Ed25519 (base64) com WebCrypto (Node 22 e Workers). */
export async function assinaturaAuditoriaConfere(
  chavePublicaB64: string,
  timestamp: string,
  corpo: string,
  assinaturaB64: string,
): Promise<boolean> {
  try {
    if (!/^[A-Za-z0-9+/]{86}==$/.test(assinaturaB64)) return false;
    const chave = await crypto.subtle.importKey(
      "raw",
      deBase64(chavePublicaB64),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      { name: "Ed25519" },
      chave,
      deBase64(assinaturaB64),
      new TextEncoder().encode(mensagemAssinada(timestamp, corpo)),
    );
  } catch {
    return false;
  }
}
