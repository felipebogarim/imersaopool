// Acesso por biometria (Passkeys/WebAuthn) no navegador: chamadas à rota de servidor,
// detecção de suporte e marcações locais do dispositivo (portado do GRO Hub).
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { supabase } from "@/integrations/supabase/client";

export type PasskeyRecord = {
  id: string;
  friendly_name: string;
  device_type: "singleDevice" | "multiDevice" | null;
  backed_up: boolean;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

const DEVICE_LINKED_PREFIX = "poolflux:passkey-device:v1:";
const PROMPT_DISMISSED_PREFIX = "poolflux:passkey-prompt-dismissed:v1:";
const PASSWORD_LOGIN_SESSION_PREFIX = "poolflux:password-login:v1:";
const LAST_PASSKEY_EMAIL_KEY = "poolflux:last-passkey-email:v1";

/** Chama a rota /api/public/passkeys, anexando a sessão atual quando houver. */
export async function passkeyRequest<T>(body: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  let res: Response;
  try {
    res = await fetch("/api/public/passkeys", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Não foi possível falar com o serviço de acesso seguro.");
  }
  const payload = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !payload || payload.error) {
    throw new Error(
      payload?.error
        ? String(payload.error)
        : "Não foi possível falar com o serviço de acesso seguro.",
    );
  }
  return payload;
}

export async function isPlatformBiometryAvailable(): Promise<boolean> {
  if (!browserSupportsWebAuthn()) return false;
  if (
    typeof window === "undefined" ||
    typeof window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable !== "function"
  ) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function detectPasskeyDeviceName(): string {
  if (typeof navigator === "undefined") return "Este dispositivo";
  const ua = navigator.userAgent;
  const os = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "Mac"
          : /Windows/i.test(ua)
            ? "Windows"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Este dispositivo";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
      ? "Chrome"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : "";
  return (browser ? `${os} · ${browser}` : os).slice(0, 80);
}

export function translateWebAuthnError(error: unknown, context: "login" | "register"): string {
  const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
  if (name === "NotAllowedError" || name === "AbortError" || name === "TimeoutError") {
    return context === "login"
      ? "Nenhuma chave biométrica disponível neste dispositivo. Entre com sua senha e ative a biometria após o login."
      : "A confirmação biométrica no dispositivo foi cancelada ou expirou.";
  }
  if (name === "InvalidStateError") {
    return context === "register"
      ? "Este dispositivo já está habilitado para sua conta."
      : "Não foi possível validar a credencial deste dispositivo.";
  }
  if (name === "SecurityError") {
    return "A biometria só funciona no endereço oficial seguro da plataforma.";
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return context === "login"
    ? "Não foi possível entrar com a biometria deste dispositivo."
    : "Não foi possível ativar a biometria neste dispositivo.";
}

export function markPasswordLoginInSession(userId: string) {
  try {
    window.sessionStorage.setItem(`${PASSWORD_LOGIN_SESSION_PREFIX}${userId}`, "1");
  } catch {
    // armazenamento indisponível
  }
}

export function hasPasswordLoginInSession(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(`${PASSWORD_LOGIN_SESSION_PREFIX}${userId}`) === "1";
  } catch {
    return false;
  }
}

export function clearPasswordLoginInSession(userId: string) {
  try {
    window.sessionStorage.removeItem(`${PASSWORD_LOGIN_SESSION_PREFIX}${userId}`);
  } catch {
    // armazenamento indisponível
  }
}

export function markPasskeyDeviceLinked(userId: string, email?: string | null) {
  try {
    window.localStorage.setItem(`${DEVICE_LINKED_PREFIX}${userId}`, "1");
    window.localStorage.removeItem(`${PROMPT_DISMISSED_PREFIX}${userId}`);
    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (normalized) {
      window.localStorage.setItem(LAST_PASSKEY_EMAIL_KEY, normalized);
    }
  } catch {
    // armazenamento indisponível
  }
}

export function clearPasskeyDeviceLinked(userId: string) {
  try {
    window.localStorage.removeItem(`${DEVICE_LINKED_PREFIX}${userId}`);
  } catch {
    // armazenamento indisponível
  }
}

export function isPasskeyDeviceLinked(userId: string): boolean {
  try {
    return window.localStorage.getItem(`${DEVICE_LINKED_PREFIX}${userId}`) === "1";
  } catch {
    return false;
  }
}

export function getLastPasskeyEmail(): string {
  try {
    return (window.localStorage.getItem(LAST_PASSKEY_EMAIL_KEY) ?? "").trim().toLowerCase();
  } catch {
    return "";
  }
}

export function clearLastPasskeyEmail() {
  try {
    window.localStorage.removeItem(LAST_PASSKEY_EMAIL_KEY);
  } catch {
    // armazenamento indisponível
  }
}

export function dismissPasskeyPrompt(userId: string) {
  try {
    window.localStorage.setItem(`${PROMPT_DISMISSED_PREFIX}${userId}`, "1");
  } catch {
    // armazenamento indisponível
  }
}

export function isPasskeyPromptDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(`${PROMPT_DISMISSED_PREFIX}${userId}`) === "1";
  } catch {
    return false;
  }
}

export function shouldOfferBiometryEnrollment(input: {
  linkedOnDevice: boolean;
  dismissedOnDevice: boolean;
  passwordLoginInSession: boolean;
  activePasskeyCount: number;
}): boolean {
  if (input.dismissedOnDevice) return false;
  if (input.activePasskeyCount === 0) return true;
  if (input.linkedOnDevice) return false;
  return input.passwordLoginInSession;
}
