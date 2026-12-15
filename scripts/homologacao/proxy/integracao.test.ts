// Proxy da homologação com um Supabase falso e dados fictícios (duas empresas).
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarProxy } from "./servidor.mjs";
import {
  EMPRESA,
  OUTRA,
  REP_OK,
  REP_OUTRA,
  UPLOAD_OK,
  SEGREDO,
  TOKEN,
  PUBLICA,
  USUARIO,
  SUB,
  b64,
  jwt,
  JWT_OK,
} from "./ficticios";

const priv = { apikey: TOKEN, authorization: `Bearer ${TOKEN}` };

// ---------------- Integração com Supabase falso
type Recebida = { metodo: string; url: string; cab: http.IncomingHttpHeaders };
const recebidas: Recebida[] = [];
const dados = {
  representatives: [
    { id: REP_OK, company_id: EMPRESA },
    { id: REP_OUTRA, company_id: OUTRA },
  ],
  rep_performance_uploads: [{ id: UPLOAD_OK, company_id: EMPRESA }],
  newline_rep_map: [
    { id: 4939, cod_representante: 4939, company_id: EMPRESA, ativo: true },
    { id: 7777, cod_representante: 7777, company_id: OUTRA, ativo: true },
  ],
  clients: [
    { id: "c1", company_id: EMPRESA, nome: "Cliente Newline" },
    { id: "c2", company_id: OUTRA, nome: "Cliente Outra" },
  ],
};
let falso: http.Server;
let renovacoes = 0;
let proxy: ReturnType<typeof criarProxy>;
const logs: string[] = [];
let urlFalso = "";
const porta = (s: http.Server) => (s.address() as AddressInfo).port;

function filtrar(tabela: keyof typeof dados, q: URLSearchParams) {
  let linhas = dados[tabela] as Record<string, unknown>[];
  for (const [k, v] of q) {
    if (["select", "order", "limit", "offset"].includes(k)) continue;
    const [op, ...resto] = v.split(".");
    const val = resto.join(".");
    if (op === "eq") linhas = linhas.filter((l) => String(l[k]) === val);
    if (op === "in") {
      const ids = val.slice(1, -1).split(",");
      linhas = linhas.filter((l) =>
        ids.includes(
          String(l[k === "id" && tabela === "newline_rep_map" ? "cod_representante" : k]),
        ),
      );
    }
    if (op === "is") linhas = linhas.filter((l) => String(l[k]) === val);
  }
  return linhas;
}

beforeAll(async () => {
  falso = http.createServer((req, res) => {
    recebidas.push({ metodo: req.method!, url: req.url!, cab: req.headers });
    const u = new URL(req.url!, "http://x");
    const json = (s: number, o: unknown) => {
      res.writeHead(s, { "content-type": "application/json" });
      res.end(JSON.stringify(o));
    };
    if (u.pathname === "/rest/v1/") {
      if (req.headers.apikey !== SEGREDO) return json(401, {});
      return json(200, {
        definitions: Object.fromEntries(
          Object.keys(dados).map((t) => [t, { properties: { id: {}, company_id: {} } }]),
        ),
      });
    }
    if (u.pathname === "/auth/v1/token") {
      renovacoes += u.searchParams.get("grant_type") === "refresh_token" ? 1 : 0;
      return json(200, {
        access_token: JWT_OK,
        refresh_token: `refresh-ficticio-${renovacoes}`,
        expires_in: 3600,
        user: { id: SUB, email: USUARIO },
      });
    }
    if (u.pathname === "/auth/v1/logout") {
      res.writeHead(204);
      return res.end();
    }
    if (u.pathname === "/auth/v1/user")
      return req.headers.authorization === `Bearer ${JWT_OK}`
        ? json(200, { id: SUB, email: USUARIO })
        : json(401, { msg: "invalid JWT" });
    const t = /^\/rest\/v1\/([a-z_]+)$/.exec(u.pathname);
    if (t && t[1] in dados) return json(200, filtrar(t[1] as keyof typeof dados, u.searchParams));
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(200, { ok: true, metodo: req.method });
    if (u.pathname === "/eco-segredo") return json(200, { vazou: SEGREDO });
    json(404, {});
  });
  await new Promise<void>((ok) => falso.listen(0, "127.0.0.1", ok));
  urlFalso = `http://127.0.0.1:${porta(falso)}`;
  proxy = criarProxy({
    config: {
      upstream: urlFalso,
      empresa: EMPRESA,
      chave_publica: PUBLICA,
      usuarios_permitidos: [USUARIO],
      origens_permitidas: ["http://localhost:8095"],
    },
    segredos: {
      SUPABASE_SECRET_KEY: SEGREDO,
      BACKEND_TOKEN: TOKEN,
      HOMOLOG_EMAIL: USUARIO,
      HOMOLOG_SENHA: "senha-ficticia",
    },
    log: (l) => logs.push(l),
  });
  await proxy.introspectar();
  await new Promise<void>((ok) => proxy.backend.listen(0, "127.0.0.1", ok));
  await new Promise<void>((ok) => proxy.navegador.listen(0, "127.0.0.1", ok));
});
afterAll(() => {
  falso.close();
  proxy.backend.close();
  proxy.navegador.close();
});

const viaBackend = (url: string, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${porta(proxy.backend)}${url}`, init);
const viaNavegador = (url: string, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${porta(proxy.navegador)}${url}`, init);

describe("integração com Supabase falso", () => {
  it("leitura privilegiada só devolve a empresa e usa a chave real apenas no upstream", async () => {
    recebidas.length = 0;
    const r = await viaBackend("/rest/v1/clients?select=id,nome", { headers: priv });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual([{ id: "c1", company_id: EMPRESA, nome: "Cliente Newline" }]);
    const up = recebidas.at(-1)!;
    expect(up.cab.apikey).toBe(SEGREDO);
    expect(up.cab.authorization).toBeUndefined(); // chave sb_secret_ vai só no apikey
    expect(up.cab["user-agent"]).toBe("imersao-homolog-proxy/1");
  });
  it("tentativa de ler outra empresa volta vazia ou 403", async () => {
    const r = await viaBackend(`/rest/v1/clients?select=id&company_id=eq.${OUTRA}`, {
      headers: priv,
    });
    expect(await r.json()).toEqual([]);
    const r2 = await viaBackend("/rest/v1/rpc/newline_svc_clientes_pf", {
      method: "POST",
      headers: { ...priv, "content-type": "application/json" },
      body: JSON.stringify({ _representative_id: REP_OUTRA, _cod_representante: 4939 }),
    });
    expect(r2.status).toBe(403);
    const r3 = await viaBackend("/rest/v1/rpc/newline_svc_fat_agregado", {
      method: "POST",
      headers: { ...priv, "content-type": "application/json" },
      body: JSON.stringify({
        _company: EMPRESA,
        _cod_representante: 7777,
        _inicio: "2026-11-01",
        _fim: "2026-11-30",
      }),
    });
    expect(r3.status).toBe(403);
  });
  it("função liberada da empresa passa, convertida em GET", async () => {
    recebidas.length = 0;
    const r = await viaBackend("/rest/v1/rpc/newline_svc_clientes_pf", {
      method: "POST",
      headers: { ...priv, "content-type": "application/json" },
      body: JSON.stringify({ _representative_id: REP_OK, _cod_representante: 4939 }),
    });
    expect(r.status).toBe(200);
    expect(recebidas.at(-1)!.metodo).toBe("GET");
  });
  it("gravação não chega ao upstream", async () => {
    recebidas.length = 0;
    for (const [url, metodo] of [
      ["/rest/v1/clients", "PATCH"],
      ["/rest/v1/clients", "POST"],
      ["/rest/v1/rpc/save_performance_goals", "POST"],
      ["/auth/v1/admin/users", "GET"],
    ]) {
      const r = await viaBackend(url, {
        method: metodo,
        headers: { ...priv, "content-type": "application/json" },
        body: metodo === "GET" ? undefined : "{}",
      });
      expect([403, 404]).toContain(r.status); // função bloqueada responde como inexistente (PGRST202)
    }
    expect(recebidas).toEqual([]);
  });
  it("troca de tokens: o token real nunca sai do proxy", async () => {
    // login do navegador
    const login = await viaNavegador("/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: PUBLICA, "content-type": "application/json" },
      body: JSON.stringify({ email: USUARIO, password: "x" }),
    });
    expect(login.status).toBe(200);
    const sessao = await login.json();
    expect(sessao.access_token).not.toBe(JWT_OK);
    expect(sessao.refresh_token).toMatch(/^lr_/);
    expect(JSON.stringify(sessao)).not.toContain("refresh-ficticio");
    // o token local funciona só pelo proxy, que troca pelo real
    recebidas.length = 0;
    const lido = await viaNavegador("/rest/v1/clients?select=id", {
      headers: { apikey: PUBLICA, authorization: `Bearer ${sessao.access_token}` },
    });
    expect(lido.status).toBe(200);
    expect(recebidas.at(-1)!.cab.authorization).toBe(`Bearer ${JWT_OK}`);
    const usuario = await viaBackend("/auth/v1/user", {
      headers: { apikey: PUBLICA, authorization: `Bearer ${sessao.access_token}` },
    });
    expect(await usuario.json()).toEqual({ id: SUB, email: USUARIO });
    // o token real e um token local forjado são recusados
    for (const t of [JWT_OK, `${sessao.access_token.slice(0, -4)}AAAA`]) {
      const r = await viaNavegador("/rest/v1/clients?select=id", {
        headers: { apikey: PUBLICA, authorization: `Bearer ${t}` },
      });
      expect(r.status).toBe(401);
    }
    // renovação com refresh local rotaciona; refresh real é desconhecido
    const ren = await viaNavegador("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { apikey: PUBLICA, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: sessao.refresh_token }),
    });
    const nova = await ren.json();
    expect(ren.status).toBe(200);
    expect(nova.refresh_token).not.toBe(sessao.refresh_token);
    const velho = await viaNavegador("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { apikey: PUBLICA, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: "refresh-ficticio-0" }),
    });
    expect(velho.status).toBe(400);
    // logout invalida a sessão local
    await viaNavegador("/auth/v1/logout", {
      method: "POST",
      headers: { apikey: PUBLICA, authorization: `Bearer ${nova.access_token}` },
    });
    const depois = await viaNavegador("/rest/v1/clients?select=id", {
      headers: { apikey: PUBLICA, authorization: `Bearer ${nova.access_token}` },
    });
    expect(depois.status).toBe(401);
  });
  it("sessão técnica dos agentes também é local", async () => {
    const s = await (await viaNavegador("/__homolog/sessao")).json();
    expect(s.access_token).not.toBe(JWT_OK);
    expect(JSON.stringify(s)).not.toContain("refresh-ficticio");
    expect(JSON.stringify(s)).not.toContain(SEGREDO);
    const r = await viaNavegador("/rest/v1/clients?select=id", {
      headers: { apikey: PUBLICA, authorization: `Bearer ${s.access_token}` },
    });
    expect(r.status).toBe(200);
    const r3 = await viaNavegador("/rest/v1/clients?select=id", { headers: priv });
    expect(r3.status).toBe(403);
  });
  it("logout chega ao upstream sempre com scope=local e remove a sessão local", async () => {
    for (const busca of ["?scope=global", "?scope=others", ""]) {
      const login = await viaNavegador("/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { apikey: PUBLICA, "content-type": "application/json" },
        body: JSON.stringify({ email: USUARIO, password: "x" }),
      });
      const sessao = await login.json();
      recebidas.length = 0;
      const r = await viaNavegador(`/auth/v1/logout${busca}`, {
        method: "POST",
        headers: { apikey: PUBLICA, authorization: `Bearer ${sessao.access_token}` },
      });
      expect(r.status).toBe(204);
      const up = recebidas.at(-1)!;
      expect(up.metodo).toBe("POST");
      // scope global/others revogaria sessões do usuário técnico em produção.
      expect(new URL(up.url, "http://x").searchParams.getAll("scope")).toEqual(["local"]);
      const depois = await viaNavegador("/rest/v1/clients?select=id", {
        headers: { apikey: PUBLICA, authorization: `Bearer ${sessao.access_token}` },
      });
      expect(depois.status).toBe(401);
    }
  });
  it("logs não contêm credenciais", () => {
    const tudo = logs.join("\n");
    for (const s of [SEGREDO, TOKEN, JWT_OK, "senha-ficticia", "refresh-ficticio"])
      expect(tudo).not.toContain(s);
    expect(tudo).toContain("-> 403");
  });
});
