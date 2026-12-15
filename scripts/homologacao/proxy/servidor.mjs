// Proxy somente leitura entre a homologação do Imersão e o Supabase compartilhado.
//
// Dois ouvintes, ambos só em 127.0.0.1:
//   navegador  recebe o tráfego do navegador e do cliente SSR do usuário; nunca usa a chave técnica.
//   backend    recebe o cliente administrativo da app; a app só conhece um token local, e o proxy troca
//              esse token pela chave técnica real, que só existe neste processo.
//
// Segredos: lidos de $CREDENTIALS_DIRECTORY/segredos (systemd LoadCredential) ou, nos testes, do
// ambiente. Nunca são registrados em log nem devolvidos ao cliente.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { decidir } from "./politica.mjs";

const LIMITE_CORPO = 1024 * 1024;
const CACHE_MS = 5 * 60 * 1000;

export function lerSegredos(env = process.env) {
  const out = {};
  const dir = env.CREDENTIALS_DIRECTORY;
  if (dir && fs.existsSync(path.join(dir, "segredos"))) {
    for (const linha of fs.readFileSync(path.join(dir, "segredos"), "utf8").split("\n")) {
      const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(linha);
      if (m && !linha.trimStart().startsWith("#")) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } else {
    for (const k of ["SUPABASE_SECRET_KEY", "BACKEND_TOKEN", "HOMOLOG_EMAIL", "HOMOLOG_SENHA"])
      out[k] = env[k];
  }
  for (const k of ["SUPABASE_SECRET_KEY", "BACKEND_TOKEN"])
    if (!out[k] || out[k].length < 32) throw new Error(`segredo ausente ou curto: ${k}`);
  return out;
}

/**
 * @param {{ config: object, segredos: object, log?: (l: string) => void, fetchImpl?: typeof fetch }} op
 */
export function criarProxy({ config, segredos, log = (l) => console.log(l), fetchImpl = fetch }) {
  const upstream = config.upstream.replace(/\/+$/, "");
  const cfg = {
    empresa: config.empresa,
    chavePublica: config.chave_publica,
    tokenBackend: segredos.BACKEND_TOKEN,
    usuariosPermitidos: new Set((config.usuarios_permitidos ?? []).map((e) => e.toLowerCase())),
    colunasEmpresa: new Set(),
    origensPermitidas: new Set(config.origens_permitidas ?? []),
  };
  let introspeccaoOk = false;
  const cacheEscopo = new Map();
  let sessao = null;

  const segredo = segredos.SUPABASE_SECRET_KEY;
  const cabecalhosPrivilegiados = () => ({
    apikey: segredo,
    ...(segredo.startsWith("sb_secret_") ? {} : { authorization: `Bearer ${segredo}` }),
    "user-agent": "imersao-homolog-proxy/1",
  });

  async function chamar(url, init) {
    return fetchImpl(upstream + url, {
      ...init,
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
  }

  async function introspectar() {
    const r = await chamar("/rest/v1/", {
      headers: { ...cabecalhosPrivilegiados(), accept: "application/openapi+json" },
    });
    if (r.status !== 200) throw new Error(`introspecção ${r.status}`);
    const doc = await r.json();
    const defs = doc.definitions ?? doc.components?.schemas ?? {};
    cfg.colunasEmpresa = new Set(
      Object.entries(defs)
        .filter(([, d]) => d?.properties && "company_id" in d.properties)
        .map(([nome]) => nome),
    );
    introspeccaoOk = true;
    log(`introspecção ok: ${cfg.colunasEmpresa.size} tabelas com company_id`);
  }

  const CONSULTA_ESCOPO = {
    representante: (ids) => `/rest/v1/representatives?select=id&id=in.(${ids})`,
    upload: (ids) => `/rest/v1/rep_performance_uploads?select=id&id=in.(${ids})`,
    cliente: (ids) => `/rest/v1/clients?select=id&id=in.(${ids})`,
    linha: (ids) => `/rest/v1/rep_performance_rows?select=id&id=in.(${ids})`,
    cod_rep: (ids) =>
      `/rest/v1/newline_rep_map?select=id:cod_representante&ativo=is.true&cod_representante=in.(${ids})`,
  };

  /** Confere, com consulta própria filtrada pela empresa, que cada identificador pertence a ela. */
  async function verificarEscopo({ escopo, valores }) {
    const agora = Date.now();
    const faltam = [...new Set(valores.map(String))].filter(
      (v) => (cacheEscopo.get(`${escopo}:${v}`) ?? 0) < agora,
    );
    if (!faltam.length) return true;
    const r = await chamar(
      `${CONSULTA_ESCOPO[escopo](faltam.join(","))}&company_id=eq.${cfg.empresa}`,
      {
        headers: cabecalhosPrivilegiados(),
      },
    );
    if (r.status !== 200) return false;
    const achados = new Set((await r.json()).map((x) => String(x.id).toLowerCase()));
    if (!faltam.every((v) => achados.has(v.toLowerCase()))) return false;
    for (const v of faltam) cacheEscopo.set(`${escopo}:${v}`, agora + CACHE_MS);
    return true;
  }

  async function obterSessao() {
    if (sessao && sessao.expires_at * 1000 - Date.now() > 5 * 60 * 1000) return sessao;
    if (!segredos.HOMOLOG_EMAIL || !segredos.HOMOLOG_SENHA)
      throw new Error("usuário técnico não configurado");
    const r = await chamar("/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: {
        apikey: cfg.chavePublica,
        "content-type": "application/json",
        "user-agent": "imersao-homolog-proxy/1",
      },
      body: JSON.stringify({ email: segredos.HOMOLOG_EMAIL, password: segredos.HOMOLOG_SENHA }),
    });
    if (r.status !== 200) throw new Error(`login técnico ${r.status}`);
    const j = await r.json();
    // Só o token de acesso (curto). O refresh token fica no proxy.
    sessao = {
      access_token: j.access_token,
      token_type: "bearer",
      expires_in: j.expires_in,
      expires_at: j.expires_at ?? Math.floor(Date.now() / 1000) + Number(j.expires_in ?? 3600),
      user: { id: j.user?.id, email: j.user?.email },
    };
    return sessao;
  }

  function cors(req, res) {
    const origem = req.headers.origin;
    if (origem && cfg.origensPermitidas.has(origem)) {
      res.setHeader("access-control-allow-origin", origem);
      res.setHeader("vary", "origin");
      res.setHeader(
        "access-control-expose-headers",
        "content-range, content-profile, preference-applied",
      );
    }
  }

  function responderJson(res, status, corpo) {
    const b = Buffer.from(JSON.stringify(corpo));
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "content-length": b.length,
    });
    res.end(b);
  }

  function lerCorpo(req) {
    return new Promise((ok, falha) => {
      const partes = [];
      let total = 0;
      req.on("data", (c) => {
        total += c.length;
        if (total > LIMITE_CORPO) {
          falha(new Error("corpo grande demais"));
          req.destroy();
        } else partes.push(c);
      });
      req.on("end", () => ok(partes.length ? Buffer.concat(partes) : null));
      req.on("error", falha);
    });
  }

  function tratador(ouvinte) {
    return async (req, res) => {
      const inicio = Date.now();
      const pathname = (req.url ?? "").split("?")[0];
      let caminhoLog = "-";
      const registrar = (status, motivo = "") =>
        log(
          `${ouvinte} ${caminhoLog} ${req.method} ${pathname} -> ${status}${motivo ? ` (${motivo})` : ""} ${Date.now() - inicio}ms`,
        );
      try {
        if (ouvinte === "navegador") cors(req, res);
        // Sem introspecção não se sabe onde injetar o filtro da empresa: nada de REST até lá.
        if (pathname.startsWith("/rest/v1/") && !introspeccaoOk) {
          responderJson(res, 503, {
            code: "HOMOLOG_INDISPONIVEL",
            message: "Proxy ainda sem introspecção do schema",
          });
          return registrar(503, "sem introspecção");
        }
        const corpo = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method ?? "")
          ? await lerCorpo(req)
          : null;
        const d = decidir(
          {
            ouvinte,
            metodo: req.method,
            url: req.url,
            cabecalhos: req.headers,
            corpo,
            remoto: req.socket.remoteAddress,
          },
          cfg,
        );
        if (d.tipo === "preflight") {
          res.writeHead(204, {
            "access-control-allow-origin": req.headers.origin,
            "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
            "access-control-allow-headers": String(
              req.headers["access-control-request-headers"] ?? "",
            ).replace(/[^\w, -]/g, ""),
            "access-control-max-age": "600",
            vary: "origin",
          });
          res.end();
          return registrar(204);
        }
        if (d.tipo === "sessao") {
          responderJson(res, 200, await obterSessao());
          return registrar(200, "sessão técnica");
        }
        if (d.tipo === "recusar") {
          responderJson(res, d.status, {
            code: "HOMOLOG_BLOQUEIO",
            message: `Homologação somente leitura: ${d.motivo}`,
            details: null,
            hint: null,
          });
          return registrar(d.status, d.motivo);
        }
        caminhoLog = d.caminho;
        for (const v of d.verificacoes) {
          if (!(await verificarEscopo(v))) {
            responderJson(res, 403, {
              code: "HOMOLOG_BLOQUEIO",
              message: `Homologação somente leitura: ${v.escopo} fora da empresa da homologação`,
            });
            return registrar(403, `${v.escopo} fora da empresa`);
          }
        }
        const cab =
          d.caminho === "privilegiado"
            ? { ...d.cabecalhos, ...cabecalhosPrivilegiados() }
            : {
                ...d.cabecalhos,
                apikey: cfg.chavePublica,
                authorization: d.cabecalhos.authorization ?? `Bearer ${cfg.chavePublica}`,
                "user-agent": "imersao-homolog-proxy/1",
              };
        const r = await chamar(d.url, {
          method: d.metodo,
          headers: cab,
          body: d.corpo ?? undefined,
        });
        const b = Buffer.from(await r.arrayBuffer());
        if (b.includes(segredo) || b.includes(cfg.tokenBackend)) {
          responderJson(res, 502, {
            code: "HOMOLOG_BLOQUEIO",
            message: "Resposta recusada pelo proxy",
          });
          return registrar(502, "resposta continha credencial");
        }
        const saida = { "content-length": b.length };
        for (const k of [
          "content-type",
          "content-range",
          "content-profile",
          "preference-applied",
          "cache-control",
          "etag",
          "last-modified",
        ]) {
          const v = r.headers.get(k);
          if (v) saida[k] = v;
        }
        res.writeHead(r.status, saida);
        res.end(d.metodo === "HEAD" ? undefined : b);
        return registrar(r.status);
      } catch (e) {
        if (!res.headersSent)
          responderJson(res, 502, {
            code: "HOMOLOG_ERRO",
            message: "Falha no proxy da homologação",
          });
        else res.end();
        return registrar(502, e instanceof Error ? e.message.slice(0, 120) : "erro");
      }
    };
  }

  return {
    cfg,
    introspectar,
    navegador: http.createServer(tratador("navegador")),
    backend: http.createServer(tratador("backend")),
  };
}

async function principal() {
  const config = JSON.parse(
    fs.readFileSync(process.env.HOMOLOG_CONFIG ?? "/etc/imersao-homolog/proxy.json", "utf8"),
  );
  const proxy = criarProxy({ config, segredos: lerSegredos() });
  const tentar = () =>
    proxy.introspectar().catch((e) => {
      console.log(`introspecção falhou: ${e.message}; nova tentativa em 30s`);
      setTimeout(tentar, 30_000);
    });
  await tentar();
  proxy.navegador.listen(config.navegador.porta, "127.0.0.1", () =>
    console.log(`navegador em 127.0.0.1:${config.navegador.porta}`),
  );
  proxy.backend.listen(config.backend.porta, "127.0.0.1", () =>
    console.log(`backend em 127.0.0.1:${config.backend.porta}`),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) principal();
