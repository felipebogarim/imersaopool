import { z } from "zod";

/**
 * Canal de auditoria SOMENTE LEITURA do Orca (VPS) até o banco do app. Sem segredo no servidor: a VPS
 * assina cada requisição com Ed25519 (chave privada só na VPS) e o servidor confere com a chave pública
 * abaixo, que não é secreta. A assinatura cobre versão, método, rota, horário, nonce e SHA-256 do corpo
 * exato; o nonce é registrado no banco (repetição recusada). A consulta roda em
 * public.orca_auditoria_consultar como orca_leitor (só SELECT, sem login, sem BYPASSRLS), com análise
 * da árvore da consulta, transação somente leitura e corte de tempo no próprio banco.
 * SQL: supabase/sql-pendente/20261217180000_orca_auditoria_somente_leitura.sql.
 */
export const ORCA_AUDITORIA_PATH = "/api/public/orca-auditoria";
/** Chave pública Ed25519 (32 bytes, base64). A privada correspondente fica só na VPS. */
export const ORCA_AUDITORIA_CHAVE_PUBLICA = "iS5HNVdprhfQV+yDvJPTd9GRozugQsJshbrr+ndS2LY=";
export const ORCA_AUDITORIA_VERSAO = "ORCA-AUDITORIA-V1";
/** Revisão do código da rota, devolvida no cabeçalho x-orca-auditoria-revisao (conferir o Publish). */
export const ORCA_AUDITORIA_REVISAO = "2026-12-17.3";
export const ORCA_AUDITORIA_JANELA_MS = 5 * 60 * 1000;
export const ORCA_AUDITORIA_CORPO_MAXIMO = 256 * 1024;
export const ORCA_AUDITORIA_LIMITE_LINHAS = 20_000;
export const ORCA_AUDITORIA_TEMPO_MS = 60_000;
export const NONCE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const consultaAuditoria = z
  .object({
    sql: z.string().min(1).max(200_000),
    limite: z.number().int().min(1).max(ORCA_AUDITORIA_LIMITE_LINHAS).optional(),
  })
  .strict();
export type ConsultaAuditoria = z.infer<typeof consultaAuditoria>;

export async function sha256Hex(texto: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Texto assinado: versão, método, rota, horário, nonce e SHA-256 do corpo, separados por \n. */
export async function mensagemAssinada(p: {
  metodo: string;
  rota: string;
  timestamp: string;
  nonce: string;
  corpo: string;
}): Promise<string> {
  return [
    ORCA_AUDITORIA_VERSAO,
    p.metodo.toUpperCase(),
    p.rota,
    p.timestamp,
    p.nonce,
    await sha256Hex(p.corpo),
  ].join("\n");
}

export function dentroDaJanelaAuditoria(timestamp: string, agora = Date.now()): boolean {
  if (!/^\d{13}$/.test(timestamp)) return false;
  return Math.abs(agora - Number(timestamp)) <= ORCA_AUDITORIA_JANELA_MS;
}

const deBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Confere a assinatura Ed25519 (base64) da mensagem com WebCrypto (Node 22 e Workers). */
export async function assinaturaAuditoriaConfere(
  chavePublicaB64: string,
  mensagem: string,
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
      new TextEncoder().encode(mensagem),
    );
  } catch {
    return false;
  }
}
