#!/usr/bin/env node
// Consulta SOMENTE LEITURA no banco do app pelo canal assinado do Orca.
//   node scripts/orca-auditor/consultar.mjs -c "SELECT ..."        resultado em JSON na saída
//   node scripts/orca-auditor/consultar.mjs arquivo.sql [--saida x] grava o JSON (600) em x
//   node scripts/orca-auditor/consultar.mjs --verificar             prova que gravações falham
// TLS: HTTPS com validação do certificado pela cadeia de confiança padrão do Node (Mozilla).
// A chave privada (~/.config/poolflux/orca-auditoria.key) nunca sai da VPS nem é impressa.
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const BASE =
  process.env.ORCA_AUDITORIA_URL ??
  "https://project--0e829ab7-1b02-45eb-9c72-0f5879d5ecad.lovable.app";
const url = new URL("/api/public/orca-auditoria", BASE);
const local = ["127.0.0.1", "localhost"].includes(url.hostname);
if (url.protocol !== "https:" && !local) throw new Error("o canal de auditoria exige HTTPS");
if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0")
  throw new Error("validação TLS desligada no ambiente (NODE_TLS_REJECT_UNAUTHORIZED=0): recusado");

const chave = createPrivateKey(
  readFileSync(join(homedir(), ".config/poolflux/orca-auditoria.key")),
);

export async function consultar(sql, limite) {
  const corpo = JSON.stringify(limite ? { sql, limite } : { sql });
  const ts = String(Date.now());
  const assinatura = sign(null, Buffer.from(`${ts}.${corpo}`), chave).toString("base64");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-orca-timestamp": ts,
      "x-orca-signature": assinatura,
    },
    body: corpo,
    signal: AbortSignal.timeout(90_000),
  });
  const json = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  return { status: r.status, ...json };
}

async function verificar() {
  const provas = [
    [
      "leitura",
      "SELECT current_user AS papel, current_setting('transaction_read_only') AS somente_leitura",
      true,
    ],
    [
      "UPDATE",
      "WITH u AS (UPDATE public.performance_goal_items SET meta_mensal = meta_mensal WHERE false RETURNING 1) SELECT * FROM u",
      false,
    ],
    ["voltar a leitura-escrita", "SELECT set_config('transaction_read_only', 'off', true)", false],
    ["assumir outro papel", "SELECT set_config('role', 'postgres', true)", false],
    ["objeto grande", "SELECT lo_create(0)", false],
    ["tabela sensível", "SELECT count(*) FROM public.user_passkeys", false],
    ["dois comandos", "SELECT 1; DELETE FROM public.performance_goal_items", false],
  ];
  let ok = true;
  for (const [nome, sql, deveFuncionar] of provas) {
    const r = await consultar(sql);
    const funcionou = r.status === 200;
    const certo = funcionou === deveFuncionar;
    ok &&= certo;
    console.log(
      `${certo ? "ok   " : "FALHA"} ${nome}: ${funcionou ? JSON.stringify(r.linhas) : r.error}`,
    );
  }
  if (!ok) process.exit(1);
}

const args = process.argv.slice(2);
if (args[0] === "--verificar") await verificar();
else if (args[0]) {
  const sql = args[0] === "-c" ? args[1] : readFileSync(args[0], "utf8");
  const i = args.indexOf("--saida");
  const r = await consultar(sql);
  if (i > 0) {
    writeFileSync(args[i + 1], JSON.stringify(r, null, 2), { mode: 0o600 });
    console.log(`status ${r.status}; ${r.linhas?.length ?? 0} linha(s) em ${args[i + 1]}`);
  } else console.log(JSON.stringify(r, null, 2));
  if (r.status !== 200) process.exit(1);
} else {
  console.error("uso: consultar.mjs -c 'SELECT ...' | arquivo.sql [--saida arquivo] | --verificar");
  process.exit(2);
}
