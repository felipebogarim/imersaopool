// Regras puras do acesso por biometria (Passkeys/WebAuthn). Sem dependências de servidor,
// para poder ser testado e reutilizado pela rota /api/public/passkeys.

export const DEFAULT_PASSKEY_ORIGINS = ["https://poolflux.app", "https://www.poolflux.app"];
export const DEFAULT_PASSKEY_RP_ID = "poolflux.app";
export const PASSKEY_CHALLENGE_TTL_MS = 5 * 60 * 1000;

/**
 * RP ID e origins vêm só de configuração do servidor (PASSKEY_RP_ID / PASSKEY_ALLOWED_ORIGINS),
 * nunca do host da requisição. As origins oficiais de produção ficam sempre incluídas.
 */
export function resolvePasskeyConfig(env: { rpId?: string; allowedOrigins?: string }): {
  rpID: string;
  origins: string[];
} {
  const extra = (env.allowedOrigins ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  return {
    rpID: env.rpId?.trim() || DEFAULT_PASSKEY_RP_ID,
    origins: [...new Set([...DEFAULT_PASSKEY_ORIGINS, ...extra])],
  };
}

export function isAllowedPasskeyOrigin(origin: string | null, allowedOrigins: string[]): boolean {
  return origin !== null && allowedOrigins.includes(origin);
}

export type PasskeyAccount = {
  /** `profiles.status`; null quando não há perfil. */
  profileStatus: string | null;
  /** Usuário vinculado a um representante (portal do rep). */
  isRepresentative: boolean;
  /** `auth.users.banned_until`. */
  bannedUntil: string | null;
};

/** Conta ativa: perfil "ativo" ou representante vinculado, e nunca banida no Auth. */
export function canUsePasskey(account: PasskeyAccount | null, now = Date.now()): boolean {
  if (!account) return false;
  if (account.bannedUntil && new Date(account.bannedUntil).getTime() > now) return false;
  return account.profileStatus === "ativo" || account.isRepresentative;
}

export function assertVerifiedUser(verified: boolean, userVerified: boolean): void {
  if (!verified || !userVerified) {
    throw new Error("A verificação local do dispositivo é obrigatória.");
  }
}

export function normalizePasskeyEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function sanitizeFriendlyName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .slice(0, 80);
}
