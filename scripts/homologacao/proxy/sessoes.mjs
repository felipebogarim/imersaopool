// Troca de tokens: os tokens reais do Supabase nunca saem do proxy.
//
// O navegador, a app e os agentes recebem um token LOCAL (JWT HS256 assinado com uma chave que só
// existe na memória do proxy) com as mesmas claims do token real, e um refresh token local opaco.
// O proxy guarda o par real por sessão e o usa só nas chamadas que ele mesmo encaminha. Assim, quem
// obtém um token local não consegue usá-lo direto no Supabase: só pelo proxy, que é somente leitura.
// O cliente da app valida tokens HS256 chamando GET /auth/v1/user, que também passa pelo proxy.
import crypto from "node:crypto";

const EMISSOR = "imersao-homolog-proxy";
const CLAIMS = [
  "sub",
  "email",
  "phone",
  "role",
  "aal",
  "amr",
  "session_id",
  "app_metadata",
  "user_metadata",
  "is_anonymous",
  "aud",
  "iat",
  "exp",
];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

function payloadDe(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function criarSessoes({ limite = 500 } = {}) {
  const chave = crypto.randomBytes(32);
  /** sid -> { real: { access_token, refresh_token, expires_at }, refreshLocal } */
  const porSid = new Map();
  const porRefresh = new Map();

  const assinar = (payload) => {
    const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
    return `${corpo}.${crypto.createHmac("sha256", chave).update(corpo).digest("base64url")}`;
  };

  function limpar() {
    const agora = Date.now() / 1000;
    for (const [sid, s] of porSid)
      if (s.criada_em + 12 * 3600 < agora) {
        porSid.delete(sid);
        porRefresh.delete(s.refreshLocal);
      }
    while (porSid.size > limite) {
      const [sid, s] = porSid.entries().next().value;
      porSid.delete(sid);
      porRefresh.delete(s.refreshLocal);
    }
  }

  function local(sid, real) {
    const p = payloadDe(real.access_token) ?? {};
    const claims = Object.fromEntries(CLAIMS.filter((k) => k in p).map((k) => [k, p[k]]));
    const expires_at =
      real.expires_at ?? p.exp ?? Math.floor(Date.now() / 1000) + Number(real.expires_in ?? 3600);
    const s = porSid.get(sid);
    if (s?.refreshLocal) porRefresh.delete(s.refreshLocal);
    const refreshLocal = `lr_${crypto.randomBytes(24).toString("base64url")}`;
    porSid.set(sid, {
      real: {
        access_token: real.access_token,
        refresh_token: real.refresh_token ?? s?.real.refresh_token,
        expires_at,
      },
      refreshLocal,
      criada_em: s?.criada_em ?? Math.floor(Date.now() / 1000),
    });
    porRefresh.set(refreshLocal, sid);
    const { provider_token: _a, provider_refresh_token: _b, ...resto } = real;
    return {
      ...resto,
      access_token: assinar({ ...claims, exp: expires_at, iss: EMISSOR, sid }),
      refresh_token: refreshLocal,
      expires_at,
      expires_in: Math.max(0, expires_at - Math.floor(Date.now() / 1000)),
      token_type: "bearer",
    };
  }

  return {
    /** Registra a sessão real devolvida pelo Supabase e devolve a sessão local. */
    registrar(real) {
      limpar();
      return local(crypto.randomBytes(16).toString("hex"), real);
    },
    /** Atualiza o par real de uma sessão e devolve nova sessão local (refresh local rotacionado). */
    atualizar(sid, real) {
      if (!porSid.has(sid)) return null;
      return local(sid, real);
    },
    /** sid de um token local válido (assinatura, emissor, validade e sessão existente) ou null. */
    verificar(token) {
      const partes = String(token ?? "").split(".");
      if (partes.length !== 3) return null;
      const esperado = crypto
        .createHmac("sha256", chave)
        .update(`${partes[0]}.${partes[1]}`)
        .digest();
      const recebido = Buffer.from(partes[2], "base64url");
      if (recebido.length !== esperado.length || !crypto.timingSafeEqual(recebido, esperado))
        return null;
      const p = payloadDe(token);
      if (!p || p.iss !== EMISSOR || !(Number(p.exp) > Date.now() / 1000) || !porSid.has(p.sid))
        return null;
      return p.sid;
    },
    /** Troca só o par real (renovação feita pelo proxy), sem invalidar o refresh local do cliente. */
    trocarReal(sid, real) {
      const s = porSid.get(sid);
      if (!s) return;
      const p = payloadDe(real.access_token) ?? {};
      s.real = {
        access_token: real.access_token,
        refresh_token: real.refresh_token ?? s.real.refresh_token,
        expires_at: real.expires_at ?? p.exp ?? Math.floor(Date.now() / 1000) + 3600,
      };
    },
    real: (sid) => porSid.get(sid)?.real ?? null,
    sidDoRefresh: (refreshLocal) => porRefresh.get(String(refreshLocal ?? "")) ?? null,
    remover(sid) {
      const s = porSid.get(sid);
      if (s) porRefresh.delete(s.refreshLocal);
      porSid.delete(sid);
    },
    /** Tokens reais de todas as sessões (para impedir que apareçam em respostas). */
    tokensReais: () =>
      [...porSid.values()]
        .flatMap((s) => [s.real.access_token, s.real.refresh_token])
        .filter(Boolean),
  };
}
