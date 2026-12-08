// Cerimônias WebAuthn do acesso por biometria (portado da Edge Function `passkeys` do GRO Hub).
// Só servidor: usa o service role. A rota /api/public/passkeys carrega este módulo por import
// dinâmico. Nunca recebe material biométrico: só IDs de credencial, chaves públicas e contadores.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransportFuture,
} from "@simplewebauthn/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  assertVerifiedUser,
  canUsePasskey,
  isAllowedPasskeyOrigin,
  normalizePasskeyEmail,
  PASSKEY_CHALLENGE_TTL_MS,
  resolvePasskeyConfig,
  sanitizeFriendlyName,
} from "./policy";

const RP_NAME = "PoolFlux";

// Tabelas novas ainda fora do `types.ts` gerado.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;

type Purpose = "registration" | "authentication";

function config() {
  return resolvePasskeyConfig({
    rpId: process.env.PASSKEY_RP_ID,
    allowedOrigins: process.env.PASSKEY_ALLOWED_ORIGINS,
  });
}

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function authenticatedUser(req: Request) {
  const header = req.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(header.slice(7));
  return error ? null : data.user;
}

async function isAllowedAccount(userId: string): Promise<boolean> {
  const [{ data: authData }, { data: profile }, { data: rep }] = await Promise.all([
    supabaseAdmin.auth.admin.getUserById(userId),
    db.from("profiles").select("status").eq("id", userId).maybeSingle(),
    db.from("representatives").select("id").eq("user_id", userId).limit(1).maybeSingle(),
  ]);
  if (!authData?.user) return false;
  const bannedUntil = (authData.user as { banned_until?: string | null }).banned_until ?? null;
  return canUsePasskey({
    profileStatus: profile?.status ?? null,
    isRepresentative: Boolean(rep?.id),
    bannedUntil,
  });
}

async function resolveUserIdByEmail(email: string): Promise<string | null> {
  if (!email) return null;
  const { data } = await db.from("profiles").select("id").ilike("email", email).limit(2);
  return Array.isArray(data) && data.length === 1 ? (data[0].id as string) : null;
}

async function saveChallenge(purpose: Purpose, challenge: string, userId: string | null) {
  await db
    .from("user_passkey_challenges")
    .delete()
    .or(`expires_at.lt.${new Date().toISOString()},consumed_at.not.is.null`);
  const expiresAt = new Date(Date.now() + PASSKEY_CHALLENGE_TTL_MS).toISOString();
  const { data, error } = await db
    .from("user_passkey_challenges")
    .insert({ purpose, challenge, user_id: userId, expires_at: expiresAt })
    .select("id")
    .single();
  if (error || !data) throw new Error("Não foi possível iniciar a autenticação segura.");
  return data.id as string;
}

async function consumeChallenge(id: string, purpose: Purpose, userId: string | null) {
  const now = new Date().toISOString();
  let query = db
    .from("user_passkey_challenges")
    .update({ consumed_at: now })
    .eq("id", id)
    .eq("purpose", purpose)
    .is("consumed_at", null)
    .gt("expires_at", now);
  query = userId ? query.eq("user_id", userId) : query.is("user_id", null);
  const { data, error } = await query.select("challenge").maybeSingle();
  if (error || !data?.challenge) {
    throw new Error("Esta solicitação expirou ou já foi usada. Tente novamente.");
  }
  await db.from("user_passkey_challenges").delete().eq("id", id).eq("consumed_at", now);
  return data.challenge as string;
}

async function authenticationOptions(body: Record<string, unknown>) {
  const { rpID } = config();
  const email = normalizePasskeyEmail(body.email);
  let challengeUserId: string | null = null;
  let allowCredentials: { id: string; transports?: AuthenticatorTransportFuture[] }[] | undefined;

  if (email) {
    const userId = await resolveUserIdByEmail(email);
    if (userId && (await isAllowedAccount(userId))) {
      const { data: keys } = await db
        .from("user_passkeys")
        .select("credential_id, transports")
        .eq("user_id", userId)
        .is("revoked_at", null);
      if (Array.isArray(keys) && keys.length > 0) {
        challengeUserId = userId;
        allowCredentials = keys.map((k: { credential_id: string; transports: string[] }) => ({
          id: k.credential_id,
          transports:
            Array.isArray(k.transports) && k.transports.length > 0
              ? (k.transports as AuthenticatorTransportFuture[])
              : ["internal"],
        }));
      }
    }
    // Sem chave para o e-mail: responde "indisponível" sem revelar se a conta existe.
    if (!allowCredentials) return json(200, { available: false, options: null, flowId: null });
  }

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    ...(allowCredentials ? { allowCredentials } : {}),
  });
  const flowId = await saveChallenge("authentication", options.challenge, challengeUserId);
  return json(200, { available: true, options, flowId });
}

async function authenticationVerify(body: Record<string, unknown>) {
  const { rpID, origins } = config();
  try {
    const flowId = String(body.flowId ?? "");
    const emailFilter = normalizePasskeyEmail(body.email);
    const response = body.response as Parameters<
      typeof verifyAuthenticationResponse
    >[0]["response"];
    if (!flowId || !response?.id) throw new Error("Credencial inválida.");
    const expectedUserId = emailFilter ? await resolveUserIdByEmail(emailFilter) : null;
    if (emailFilter && !expectedUserId) throw new Error("Credencial inválida.");
    const challenge = await consumeChallenge(flowId, "authentication", expectedUserId);

    const { data: passkey, error: lookupError } = await db
      .from("user_passkeys")
      .select("id, user_id, credential_id, public_key, sign_counter, transports")
      .eq("credential_id", response.id)
      .is("revoked_at", null)
      .maybeSingle();
    if (lookupError || !passkey) throw new Error("Credencial inválida.");
    if (expectedUserId && passkey.user_id !== expectedUserId) {
      throw new Error("Credencial não pertence ao e-mail informado.");
    }

    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origins,
      expectedRPID: rpID,
      credential: {
        id: passkey.credential_id,
        publicKey: base64UrlToBytes(passkey.public_key),
        counter: Number(passkey.sign_counter),
        transports: passkey.transports,
      },
      requireUserVerification: true,
    });
    assertVerifiedUser(verification.verified, verification.authenticationInfo.userVerified);
    if (!(await isAllowedAccount(passkey.user_id))) {
      throw new Error("Conta inativa ou sem acesso ativo.");
    }

    // Contador otimista: impede reuso concorrente da mesma assinatura.
    const previousCounter = Number(passkey.sign_counter);
    let update = db
      .from("user_passkeys")
      .update({
        last_used_at: new Date().toISOString(),
        sign_counter: verification.authenticationInfo.newCounter,
      })
      .eq("id", passkey.id)
      .is("revoked_at", null);
    if (previousCounter > 0) update = update.eq("sign_counter", previousCounter);
    const { data: updated, error: updateError } = await update.select("id").maybeSingle();
    if (updateError || !updated) {
      throw new Error("Credencial revogada ou já utilizada. Tente novamente.");
    }

    // Sessão normal do Supabase: token de magic link de uso único (não envia e-mail),
    // trocado no navegador por verifyOtp. Perfil, papéis e RLS continuam valendo.
    const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(
      passkey.user_id,
    );
    const email = userData?.user?.email;
    if (userError || !email) throw new Error("Não foi possível iniciar a sessão desta conta.");
    const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (
      linkError ||
      !link.properties?.hashed_token ||
      link.user?.id !== passkey.user_id ||
      link.properties.verification_type !== "magiclink"
    ) {
      throw new Error("Não foi possível iniciar a sessão desta conta.");
    }
    return json(200, { tokenHash: link.properties.hashed_token });
  } catch (error) {
    return json(401, {
      error: error instanceof Error ? error.message : "Não foi possível validar a biometria.",
    });
  }
}

async function registrationOptions(userId: string, userEmail: string | undefined) {
  const { rpID } = config();
  const [{ data: profile }, { data: existing, error: listError }] = await Promise.all([
    db.from("profiles").select("email, full_name").eq("id", userId).maybeSingle(),
    db
      .from("user_passkeys")
      .select("credential_id, transports")
      .eq("user_id", userId)
      .is("revoked_at", null),
  ]);
  if (listError || !(await isAllowedAccount(userId))) {
    return json(403, { error: "Sua conta não está ativa." });
  }
  const email = profile?.email || userEmail || userId;
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userID: new TextEncoder().encode(userId),
    userName: email,
    userDisplayName: profile?.full_name || email,
    attestationType: "none",
    excludeCredentials: (existing ?? []).map(
      (k: { credential_id: string; transports: AuthenticatorTransportFuture[] }) => ({
        id: k.credential_id,
        transports: k.transports,
      }),
    ),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "required",
      userVerification: "required",
    },
    supportedAlgorithmIDs: [-7, -257],
  });
  const flowId = await saveChallenge("registration", options.challenge, userId);
  return json(200, { options, flowId });
}

async function registrationVerify(userId: string, body: Record<string, unknown>) {
  const { rpID, origins } = config();
  const flowId = String(body.flowId ?? "");
  const friendlyName = sanitizeFriendlyName(body.friendlyName);
  const response = body.response as Parameters<typeof verifyRegistrationResponse>[0]["response"];
  if (!friendlyName || !response || !(await isAllowedAccount(userId))) {
    return json(400, { error: "Informe um nome para o dispositivo e tente novamente." });
  }
  const challenge = await consumeChallenge(flowId, "registration", userId);
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origins,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  const info = verification.registrationInfo;
  if (!info) return json(400, { error: "Credencial inválida." });
  assertVerifiedUser(verification.verified, info.userVerified);
  const { data: passkey, error } = await db
    .from("user_passkeys")
    .insert({
      user_id: userId,
      credential_id: info.credential.id,
      public_key: bytesToBase64Url(info.credential.publicKey),
      sign_counter: info.credential.counter,
      transports: info.credential.transports ?? [],
      device_type: info.credentialDeviceType,
      backed_up: info.credentialBackedUp,
      friendly_name: friendlyName,
    })
    .select("id")
    .single();
  if (error || !passkey) {
    return json(409, {
      error: "Não foi possível salvar esta passkey. Atualize a lista e tente novamente.",
    });
  }
  return json(200, { ok: true, id: passkey.id });
}

async function listPasskeys(userId: string) {
  const { data, error } = await db
    .from("user_passkeys")
    .select("id, friendly_name, device_type, backed_up, created_at, last_used_at, revoked_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  return error
    ? json(500, { error: "Não foi possível carregar os dispositivos." })
    : json(200, { passkeys: data ?? [] });
}

async function renamePasskey(userId: string, body: Record<string, unknown>) {
  const id = String(body.id ?? "");
  const friendlyName = sanitizeFriendlyName(body.friendlyName);
  if (!id || !friendlyName) return json(400, { error: "Informe um nome válido." });
  const { data, error } = await db
    .from("user_passkeys")
    .update({ friendly_name: friendlyName })
    .eq("id", id)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  return error || !data
    ? json(404, { error: "Dispositivo não encontrado." })
    : json(200, { ok: true });
}

async function revokePasskey(userId: string, body: Record<string, unknown>) {
  const id = String(body.id ?? "");
  if (!id) return json(400, { error: "Dispositivo inválido." });
  const { data, error } = await db
    .from("user_passkeys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  return error || !data
    ? json(404, { error: "Dispositivo não encontrado." })
    : json(200, { ok: true });
}

/** Entrada única da rota POST /api/public/passkeys (ações por `body.action`). */
export async function handlePasskeyRequest(req: Request): Promise<Response> {
  // Mesma origem obrigatória (allowlist exata): barra chamadas de outros sites.
  if (!isAllowedPasskeyOrigin(req.headers.get("Origin"), config().origins)) {
    return json(403, { error: "Origem não permitida para biometria." });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");

    if (action === "authentication-options") return await authenticationOptions(body);
    if (action === "authentication-verify") return await authenticationVerify(body);

    const user = await authenticatedUser(req);
    if (!user) return json(401, { error: "Entre novamente para administrar a biometria." });

    switch (action) {
      case "registration-options":
        return await registrationOptions(user.id, user.email);
      case "registration-verify":
        return await registrationVerify(user.id, body);
      case "list":
        return await listPasskeys(user.id);
      case "rename":
        return await renamePasskey(user.id, body);
      case "revoke":
        return await revokePasskey(user.id, body);
      default:
        return json(400, { error: "Ação desconhecida." });
    }
  } catch (error) {
    console.error("[passkeys] request failed", error instanceof Error ? error.name : "unknown");
    return json(400, {
      error:
        error instanceof Error && error.message
          ? error.message
          : "Não foi possível concluir a operação. Tente novamente.",
    });
  }
}
