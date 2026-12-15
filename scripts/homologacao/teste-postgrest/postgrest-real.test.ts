// Proxy contra um PostgREST real com dados fictícios. Rodar por testar-postgrest-real.sh (Docker).
import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarProxy } from "../proxy/servidor.mjs";

const POSTGREST = process.env.POSTGREST_URL ?? "";
const JWT_SECRET = process.env.POSTGREST_JWT_SECRET ?? "";
const EMPRESA = "11111111-1111-4111-8111-111111111111";
const OUTRA = "22222222-2222-4222-8222-222222222222";
const SEGREDO = "sb_secret_FICTICIO_teste_real_0123456789abcdefgh";
const TOKEN = "tok_backend_ficticio_real_0123456789abcdefghijkl";
const priv = {
  apikey: TOKEN,
  authorization: `Bearer ${TOKEN}`,
  "content-type": "application/json",
};

function assinar(payload: object) {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const corpo = `${b({ alg: "HS256", typ: "JWT" })}.${b(payload)}`;
  return `${corpo}.${crypto.createHmac("sha256", JWT_SECRET).update(corpo).digest("base64url")}`;
}

let gateway: http.Server;
let proxy: ReturnType<typeof criarProxy>;
const porta = (s: http.Server) => (s.address() as AddressInfo).port;
const via = (url: string, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${porta(proxy.backend)}${url}`, init);
const auditoria = async () =>
  (
    await (
      await fetch(`${POSTGREST}/auditoria?select=em`, {
        headers: { authorization: `Bearer ${assinar({ role: "service_role" })}` },
      })
    ).json()
  ).length;

describe.skipIf(!POSTGREST)("PostgREST real (dados fictícios)", () => {
  beforeAll(async () => {
    // Gateway mínimo no papel do Supabase: /rest/v1 → PostgREST; apikey secreta → JWT service_role.
    gateway = http.createServer(async (req, res) => {
      const u = new URL(req.url!, "http://x");
      if (!u.pathname.startsWith("/rest/v1/")) return res.writeHead(404).end();
      const headers: Record<string, string> = {};
      if (req.headers.accept) headers.accept = String(req.headers.accept);
      if (req.headers.apikey === SEGREDO)
        headers.authorization = `Bearer ${assinar({ role: "service_role" })}`;
      const partes: Buffer[] = [];
      for await (const c of req) partes.push(c as Buffer);
      const r = await fetch(`${POSTGREST}${u.pathname.slice("/rest/v1".length)}${u.search}`, {
        method: req.method,
        headers: { ...headers, ...(partes.length ? { "content-type": "application/json" } : {}) },
        body: partes.length ? Buffer.concat(partes) : undefined,
      });
      res.writeHead(r.status, {
        "content-type": r.headers.get("content-type") ?? "application/json",
      });
      res.end(Buffer.from(await r.arrayBuffer()));
    });
    await new Promise<void>((ok) => gateway.listen(0, "127.0.0.1", ok));
    proxy = criarProxy({
      config: {
        upstream: `http://127.0.0.1:${porta(gateway)}`,
        empresa: EMPRESA,
        chave_publica: "sb_publishable_ficticia",
        usuarios_permitidos: [],
        origens_permitidas: [],
      },
      segredos: { SUPABASE_SECRET_KEY: SEGREDO, BACKEND_TOKEN: TOKEN },
      log: () => {},
    });
    await proxy.introspectar();
    await new Promise<void>((ok) => proxy.backend.listen(0, "127.0.0.1", ok));
  });
  afterAll(() => {
    gateway?.close();
    proxy?.backend.close();
  });

  it("introspecção real encontra company_id", () => {
    expect(proxy.cfg.colunasEmpresa.has("clients")).toBe(true);
  });

  it("filtro injetado combina com AND: outra empresa nunca volta", async () => {
    const todos = await (await via("/rest/v1/clients?select=id", { headers: priv })).json();
    expect(todos).toEqual([{ id: "c1" }]);
    const outra = await (
      await via(`/rest/v1/clients?select=id&company_id=eq.${OUTRA}`, { headers: priv })
    ).json();
    expect(outra).toEqual([]);
    const ou = await (
      await via(`/rest/v1/clients?select=id&or=(company_id.eq.${OUTRA},id.eq.c2)`, {
        headers: priv,
      })
    ).json();
    expect(ou).toEqual([]);
  });

  it("função liberada e honesta responde só a empresa", async () => {
    const r = await via("/rest/v1/rpc/newline_svc_clientes", {
      method: "POST",
      headers: priv,
      body: JSON.stringify({ _company: EMPRESA }),
    });
    expect(r.status).toBe(200);
    expect((await r.json()).map((c: { id: string }) => c.id)).toEqual(["c1"]);
  });

  it("escrita indireta dentro de função liberada falha no banco (transação somente leitura)", async () => {
    const antes = await auditoria();
    const r = await via("/rest/v1/rpc/newline_svc_decisoes", {
      method: "POST",
      headers: priv,
      body: JSON.stringify({ _company: EMPRESA }),
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(await r.json())).toMatch(/read-only transaction/);
    expect(await auditoria()).toBe(antes);
  });

  it("função VOLATILE liberada por engano é recusada pelo PostgREST no GET", async () => {
    const antes = await auditoria();
    const r = await via("/rest/v1/rpc/newline_svc_totais", {
      method: "POST",
      headers: priv,
      body: JSON.stringify({ _company: EMPRESA, _inicio: "2026-11-01", _fim: "2026-11-30" }),
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await auditoria()).toBe(antes);
  });

  it("gravações diretas não passam do proxy", async () => {
    for (const [m, url] of [
      ["POST", "/rest/v1/clients"],
      ["PATCH", "/rest/v1/clients?id=eq.c1"],
      ["DELETE", "/rest/v1/clients?id=eq.c1"],
      ["POST", "/rest/v1/rpc/grava"],
    ]) {
      const r = await via(url, {
        method: m,
        headers: priv,
        body: m === "DELETE" ? undefined : JSON.stringify({ id: "x", company_id: EMPRESA }),
      });
      expect([403, 404]).toContain(r.status);
    }
    const ainda = await (
      await fetch(`${POSTGREST}/clients?select=id&order=id`, {
        headers: { authorization: `Bearer ${assinar({ role: "service_role" })}` },
      })
    ).json();
    expect(ainda).toEqual([{ id: "c1" }, { id: "c2" }]);
    expect(await auditoria()).toBe(0);
  });
});
