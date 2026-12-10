// Valida o canal do worker (endpoint /api/public/newline-worker) sem gravar nada no banco:
//   node --import tsx scripts/newline-sync/testar-canal.ts
// Usa gateway_url e gateway_secret_file da configuração do worker. O segredo não é impresso.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NEWLINE_COMPANY_ID, assinarChamada } from "../../src/lib/newline-gateway";

const cfgPath =
  process.env.NEWLINE_SYNC_CONFIG ?? path.join(os.homedir(), ".config/poolflux/newline-sync.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as {
  gateway_url: string;
  gateway_secret_file: string;
};
const segredo = fs
  .readFileSync(cfg.gateway_secret_file.replace(/^~(?=\/)/, os.homedir()), "utf8")
  .trim();

async function chamar(
  corpo: unknown,
  opts: { segredo?: string; ts?: number; semAssinatura?: boolean } = {},
) {
  const texto = JSON.stringify(corpo);
  const ts = String(opts.ts ?? Date.now());
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!opts.semAssinatura) {
    headers["x-newline-timestamp"] = ts;
    headers["x-newline-signature"] = assinarChamada(opts.segredo ?? segredo, ts, texto);
  }
  const r = await fetch(cfg.gateway_url, { method: "POST", headers, body: texto });
  return { status: r.status, corpo: (await r.text()).slice(0, 160) };
}

const leitura = { fn: "newline_svc_auto_enabled", args: { _company: NEWLINE_COMPANY_ID } };
const casos: { nome: string; esperado: number; req: () => ReturnType<typeof chamar> }[] = [
  { nome: "sem assinatura", esperado: 401, req: () => chamar(leitura, { semAssinatura: true }) },
  {
    nome: "segredo errado",
    esperado: 401,
    req: () => chamar(leitura, { segredo: "x".repeat(64) }),
  },
  {
    nome: "assinatura válida com horário vencido (10 min)",
    esperado: 401,
    req: () => chamar(leitura, { ts: Date.now() - 10 * 60 * 1000 }),
  },
  {
    nome: "função fora da lista",
    esperado: 400,
    req: () => chamar({ fn: "newline_set_config", args: { _modo: "manual" } }),
  },
  {
    nome: "outra empresa",
    esperado: 400,
    req: () =>
      chamar({
        fn: "newline_svc_auto_enabled",
        args: { _company: "00000000-0000-4000-8000-000000000000" },
      }),
  },
  {
    nome: "execução que não é da empresa (recusada antes de executar)",
    esperado: 403,
    req: () =>
      chamar({
        fn: "newline_svc_finish_run",
        args: { _run: "00000000-0000-4000-8000-000000000000", _status: "erro", _resumo: {} },
      }),
  },
  {
    nome: "leitura autenticada (sincronização automática)",
    esperado: 200,
    req: () => chamar(leitura),
  },
  {
    nome: "leitura autenticada (totais gravados)",
    esperado: 200,
    req: () =>
      chamar({
        fn: "newline_svc_totais",
        args: { _company: NEWLINE_COMPANY_ID, _inicio: "2025-01-01", _fim: "2026-12-31" },
      }),
  },
];

let falhas = 0;
for (const c of casos) {
  const r = await c.req();
  const ok = r.status === c.esperado;
  if (!ok) falhas++;
  console.log(
    `${ok ? "OK  " : "FALHA"} ${c.nome}: HTTP ${r.status} (esperado ${c.esperado}) ${r.corpo}`,
  );
}
console.log(
  falhas
    ? `${falhas} verificação(ões) falharam`
    : "canal aprovado: autenticação, autorização e leitura",
);
process.exit(falhas ? 1 : 0);
