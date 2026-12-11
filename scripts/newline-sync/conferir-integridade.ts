// Conferência de integridade (somente leitura): a view oficial da Newline, normalizada pelas mesmas
// regras da carga, contra os itens ativos gravados, por competência e representante.
//
//   node --import tsx conferir-integridade.ts
//
// Saída: ~/.local/state/poolflux/newline-integridade-<data>.json (600) com totais e divergências. A
// view não emite exclusões: nota removida na origem só deixa de aparecer, e a atualização incremental
// só revisita meses com inserção/alteração. Competência com banco > origem indica itens removidos na
// origem que continuam ativos aqui; o tratamento é uma atualização manual daquelas competências.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COLUNAS_FAT, NewlineSql } from "./sqlserver";
import { normalizarFaturamento } from "../../src/lib/newline-fat";
import { NEWLINE_COMPANY_ID as C, assinarChamada } from "../../src/lib/newline-gateway";

const casa = (p: string) => p.replace(/^~(?=\/)/, os.homedir());
const cfg = JSON.parse(
  fs.readFileSync(
    process.env.NEWLINE_SYNC_CONFIG ??
      path.join(os.homedir(), ".config/poolflux/newline-sync.json"),
    "utf8",
  ),
);
cfg.sql.password_file = casa(cfg.sql.password_file);
const segredo = fs.readFileSync(casa(cfg.gateway_secret_file), "utf8").trim();

async function rpc(fn: string, args: object) {
  const body = JSON.stringify({ fn, args });
  const ts = String(Date.now());
  const r = await fetch(cfg.gateway_url, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "x-newline-timestamp": ts,
      "x-newline-signature": assinarChamada(segredo, ts, body),
    },
  });
  const j = await r.json();
  if (r.status !== 200) throw new Error(`${fn}: ${r.status}`);
  return j.data;
}

type Tot = { itens: number; valor: number };
const somar = (m: Map<string, Tot>, k: string, valor: number, itens = 1) => {
  const e = m.get(k) ?? { itens: 0, valor: 0 };
  e.itens += itens;
  e.valor += valor;
  m.set(k, e);
};

const sql = new NewlineSql(cfg.sql);
const linhas: Parameters<typeof normalizarFaturamento>[0] = [];
await sql.comRetentativa("leitura integral", () => {
  linhas.length = 0;
  return sql.consultar(`SELECT ${COLUNAS_FAT} FROM dbo.VW_COMERCIAL_FATURAMENTO`, (r) =>
    linhas.push(r as (typeof linhas)[number]),
  );
});
sql.fechar();
const { itens, duplicadas } = normalizarFaturamento(linhas);
const origem = new Map<string, Tot>();
for (const i of itens)
  somar(origem, `${i.competencia}|${i.cod_representante ?? ""}`, i.valor_mercadoria);

const tot = (await rpc("newline_svc_totais", {
  _company: C,
  _inicio: "2000-01-01",
  _fim: "2099-12-31",
})) as { competencia: string; cod_representante: number | null; itens: number; valor: number }[];
const banco = new Map<string, Tot>();
for (const t of tot)
  somar(
    banco,
    `${String(t.competencia).slice(0, 10)}|${t.cod_representante ?? ""}`,
    +t.valor,
    +t.itens,
  );

const divergencias = [...new Set([...origem.keys(), ...banco.keys()])].sort().flatMap((k) => {
  const o = origem.get(k) ?? { itens: 0, valor: 0 };
  const b = banco.get(k) ?? { itens: 0, valor: 0 };
  if (o.itens === b.itens && Math.abs(o.valor - b.valor) < 0.005) return [];
  const [competencia, rep] = k.split("|");
  return [
    {
      competencia,
      cod_representante: rep ? Number(rep) : null,
      itens_origem: o.itens,
      itens_banco: b.itens,
      valor_origem: Math.round(o.valor * 100) / 100,
      valor_banco: Math.round(b.valor * 100) / 100,
    },
  ];
});
const total = (m: Map<string, Tot>) =>
  [...m.values()].reduce((a, x) => ({ itens: a.itens + x.itens, valor: a.valor + x.valor }), {
    itens: 0,
    valor: 0,
  });
const res = {
  conferido_em: new Date().toISOString(),
  linhas_lidas: linhas.length,
  duplicadas_na_origem: duplicadas,
  origem: total(origem),
  banco_ativos: total(banco),
  competencias_a_atualizar: [...new Set(divergencias.map((d) => d.competencia))],
  divergencias,
};
const dir = path.join(os.homedir(), ".local/state/poolflux");
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const arq = path.join(dir, `newline-integridade-${res.conferido_em.slice(0, 10)}.json`);
fs.writeFileSync(arq, JSON.stringify(res, null, 1), { mode: 0o600 });
console.log(JSON.stringify({ ...res, divergencias: divergencias.length, arquivo: arq }, null, 1));
