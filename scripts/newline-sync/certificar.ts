// Conciliação e certificação histórica do faturamento Newline, por competência FECHADA e representante.
//
//   node --import tsx certificar.ts --de 2025-01 --ate 2026-11            só leitura: relatório
//   node --import tsx certificar.ts --de 2025-01 --ate 2026-11 --executar  concilia e certifica
//   (opcional: --rep 4939 para um representante)
//
// Para cada competência:
//   1. duas leituras completas da view oficial (READ COMMITTED) precisam ser idênticas;
//   2. cada linha precisa ter quantidade positiva e mercadoria = quantidade × unitário (centavo);
//      duplicidades da view precisam ser coerentes (mesmos valores);
//   3. com --executar, se o banco divergir da origem em algum representante (itens ou valor), a
//      competência inteira é reprocessada pelas funções do worker (upsert idempotente + ausentes);
//   4. cada representante é certificado por newline_svc_certificar_recorte: o banco compara item a
//      item e só grava a evidência 'certificacao_historica' se não houver nenhuma diferença.
// Representante com falha de quantidade ou duplicidade incoerente não é certificado (fica no relatório).
// Relatório (sem segredos) em ~/.local/state/poolflux/certificacao/<data>.json (600).
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  normalizarFaturamento,
  type FatItem,
  type FatLinhaOrigem,
} from "../../src/lib/newline-fat";
import { NEWLINE_COMPANY_ID as EMPRESA, assinarChamada } from "../../src/lib/newline-gateway";
import { COLUNAS_FAT, NewlineSql, type SqlConfig } from "./sqlserver";

const casa = (p: string) => p.replace(/^~(?=\/)/, os.homedir());
const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const DE = arg("--de");
const ATE = arg("--ate");
const SO_REP = arg("--rep") ? Number(arg("--rep")) : null;
const EXECUTAR = process.argv.includes("--executar");
if (!DE || !ATE || !/^\d{4}-\d{2}$/.test(DE) || !/^\d{4}-\d{2}$/.test(ATE)) {
  console.error("uso: certificar.ts --de AAAA-MM --ate AAAA-MM [--rep N] [--executar]");
  process.exit(2);
}

const cfg = JSON.parse(
  fs.readFileSync(
    process.env.NEWLINE_SYNC_CONFIG ??
      path.join(os.homedir(), ".config/poolflux/newline-sync.json"),
    "utf8",
  ),
) as {
  sql: SqlConfig & { password_file: string };
  gateway_url: string;
  gateway_secret_file: string;
};
cfg.sql.password_file = casa(cfg.sql.password_file);
const segredo = fs.readFileSync(casa(cfg.gateway_secret_file), "utf8").trim();

async function rpc<T = unknown>(fn: string, args: object): Promise<T> {
  for (let tentativa = 1; ; tentativa++) {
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
      signal: AbortSignal.timeout(180_000),
    }).catch((e: Error) => ({ status: 0, json: async () => ({ erro: e.message }) }) as const);
    const j = (await r.json().catch(() => ({}))) as { data?: T; erro?: string; error?: string };
    if (r.status === 200) return j.data as T;
    if (tentativa >= 3 || (r.status >= 400 && r.status < 500))
      throw new Error(`${fn}: ${r.status} ${String(j.error ?? j.erro ?? "").slice(0, 300)}`);
    await new Promise((ok) => setTimeout(ok, 5000 * tentativa));
  }
}

const pad = (n: number) => String(n).padStart(2, "0");
function meses(de: string, ate: string): [string, string][] {
  const out: [string, string][] = [];
  let [y, m] = de.split("-").map(Number);
  const [yf, mf] = ate.split("-").map(Number);
  while (y < yf || (y === yf && m <= mf)) {
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    out.push([`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(ultimo)}`]);
    if (++m === 13) [y, m] = [y + 1, 1];
  }
  return out;
}

type Linha = FatLinhaOrigem & { QUANT_VEND?: unknown; VALOR_UNI?: unknown };
const chave = (r: Linha) =>
  `${r.FILIAL}|${r.NUMERO_NOTA}|${String(r.SERIE_NOTA ?? "").trim()}|${r.ITN_IN_SEQUENCIA}`;
const chaveItem = (i: FatItem) => `${i.filial}|${i.numero_nota}|${i.serie_nota}|${i.item_seq}`;
const assinatura = (l: Linha[]) =>
  crypto
    .createHash("sha256")
    .update(JSON.stringify(l.map((r) => JSON.stringify(r)).sort()))
    .digest("hex");
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

async function lerMes(sql: NewlineSql, ini: string) {
  const ler = async () => {
    const l: Linha[] = [];
    let agora = "";
    await sql.comRetentativa("agora", () =>
      sql.consultar("SELECT CONVERT(varchar(33), SYSDATETIMEOFFSET(), 127) AS agora", (r) => {
        agora = String((r as { agora: unknown }).agora);
      }),
    );
    await sql.comRetentativa(`faturamento ${ini.slice(0, 7)}`, () => {
      l.length = 0;
      return sql.consultar(
        `SELECT ${COLUNAS_FAT}, QUANT_VEND, VALOR_UNI FROM dbo.VW_COMERCIAL_FATURAMENTO WHERE DT_EMISSAO_NF >= '${ini}' AND DT_EMISSAO_NF < DATEADD(month, 1, CAST('${ini}' AS date))${SO_REP ? ` AND CODIGO_REPRESENTANTE = ${SO_REP}` : ""}`,
        (r) => l.push(r as Linha),
      );
    });
    return { agora, l };
  };
  const a = await ler();
  const b = await ler();
  return { estavel: assinatura(a.l) === assinatura(b.l), extraidoEm: b.agora, linhas: b.l };
}

/** Linhas com quantidade inválida ou mercadoria diferente de quantidade × unitário (centavo). */
function falhaQuantidade(r: Linha): boolean {
  const q = num(r.QUANT_VEND);
  const u = num(r.VALOR_UNI);
  const v = num(r.VALOR_MERCADORIA);
  if (q === null || u === null || v === null || !(q > 0)) return true;
  const qi = BigInt(Math.round(q * 1e6));
  const ui = BigInt(Math.round(u * 1e6));
  const centavos = (qi * ui + 5000000000n) / 10000000000n;
  return centavos !== BigInt(Math.round(v * 100));
}

function manifestoDoRep(itens: FatItem[]) {
  const linhas = itens
    .map((i) => ({
      filial: i.filial,
      numero_nota: i.numero_nota,
      serie_nota: i.serie_nota,
      item_seq: i.item_seq,
      cod_representante: i.cod_representante as number,
      competencia: i.competencia,
      cod_cliente: i.cod_cliente,
      familia: i.familia,
      valor_mercadoria: Math.round(i.valor_mercadoria * 100) / 100,
      valor_total: i.valor_total === null ? null : Math.round(i.valor_total * 100) / 100,
      tipo_doc: i.tipo_doc,
      tipo_pedido: i.tipo_pedido,
      entrega_futura: i.entrega_futura,
    }))
    .sort((a, b) =>
      `${a.filial}|${a.numero_nota}|${a.serie_nota}|${a.item_seq}`.localeCompare(
        `${b.filial}|${b.numero_nota}|${b.serie_nota}|${b.item_seq}`,
      ),
    );
  const sha = crypto.createHash("sha256").update(JSON.stringify(linhas)).digest("hex");
  return { linhas, sha };
}

type Totais = { cod_representante: number | null; itens: number; valor: number }[];
async function totaisDoBanco(ini: string, fim: string) {
  const t = await rpc<Totais>("newline_svc_totais", { _company: EMPRESA, _inicio: ini, _fim: fim });
  const m = new Map<number, { itens: number; valor: number }>();
  for (const x of t ?? []) {
    if (x.cod_representante === null) continue;
    const k = Number(x.cod_representante);
    const e = m.get(k) ?? { itens: 0, valor: 0 };
    m.set(k, { itens: e.itens + Number(x.itens), valor: e.valor + Number(x.valor) });
  }
  return m;
}

async function reprocessar(ini: string, fim: string, itens: FatItem[], linhasLidas: number) {
  const run = await rpc<{ id: string }>("newline_svc_create_run", {
    _company: EMPRESA,
    _tipo: "reprocessamento",
    _inicio: ini,
    _fim: fim,
    _worker: "certificacao-historica",
    _cod_representante: SO_REP,
  });
  let gravados = 0;
  let alterados = 0;
  try {
    for (let i = 0; i < itens.length; i += 1000) {
      const r = await rpc<{ inseridos: number; alterados: number }>("newline_svc_ingest_itens", {
        _run: run.id,
        _company: EMPRESA,
        _itens: itens.slice(i, i + 1000),
      });
      gravados += r.inseridos;
      alterados += r.alterados;
    }
    const ausentes = await rpc<number>("newline_svc_mark_absent", {
      _run: run.id,
      _company: EMPRESA,
      _inicio: ini,
      _fim: fim,
      _cod_representante: SO_REP,
    });
    await rpc("newline_svc_finish_run", {
      _run: run.id,
      _status: "sucesso",
      _resumo: {
        linhas_lidas: linhasLidas,
        itens_gravados: gravados,
        itens_alterados: alterados,
        itens_ausentes: ausentes,
        erros: [],
        resultado: { modo: "reprocessamento_para_certificacao", mes: ini.slice(0, 7) },
      },
    });
    return { run: run.id, gravados, alterados, ausentes };
  } catch (e) {
    await rpc("newline_svc_finish_run", {
      _run: run.id,
      _status: "erro",
      _resumo: {
        erros: [(e as Error).message],
        resultado: { modo: "reprocessamento_para_certificacao" },
      },
    }).catch(() => undefined);
    throw e;
  }
}

async function principal() {
  const hoje = new Date();
  const mesAberto = `${hoje.getUTCFullYear()}-${pad(hoje.getUTCMonth() + 1)}-01`;
  const vinculos = await rpc<{ vinculos: { cod_representante: number; ativo: boolean }[] }>(
    "newline_q_vinculos",
    { _company: EMPRESA },
  );
  const mapeados = new Set(
    (vinculos.vinculos ?? []).filter((v) => v.ativo).map((v) => Number(v.cod_representante)),
  );
  const sql = new NewlineSql(cfg.sql, true);
  const relatorio: Record<string, unknown>[] = [];
  try {
    for (const [ini, fim] of meses(DE!, ATE!)) {
      if (ini >= mesAberto) {
        relatorio.push({ mes: ini.slice(0, 7), situacao: "mes_aberto_ignorado" });
        continue;
      }
      let leitura = await lerMes(sql, ini);
      if (!leitura.estavel) leitura = await lerMes(sql, ini);
      if (!leitura.estavel) {
        relatorio.push({ mes: ini.slice(0, 7), situacao: "origem_instavel" });
        console.log(`${ini.slice(0, 7)} origem instável: nada certificado`);
        continue;
      }
      const falhasQtd = new Set(leitura.linhas.filter(falhaQuantidade).map(chave));
      const porChave = new Map<string, Linha[]>();
      for (const r of leitura.linhas)
        porChave.set(chave(r), [...(porChave.get(chave(r)) ?? []), r]);
      const incoerentes = new Set(
        [...porChave]
          .filter(
            ([, v]) =>
              v.length > 1 &&
              new Set(
                v.map((r) =>
                  [
                    r.QUANT_VEND,
                    r.VALOR_UNI,
                    r.VALOR_MERCADORIA,
                    r.VALOR_TOTAL,
                    r.COD_CLIENTE,
                    r.TIPO_DOC,
                    r.TIPO_PEDIDO,
                  ].join("|"),
                ),
              ).size > 1,
          )
          .map(([k]) => k),
      );
      const { itens } = normalizarFaturamento(leitura.linhas);
      const porRep = new Map<number, FatItem[]>();
      for (const i of itens) {
        if (i.cod_representante === null) continue;
        porRep.set(i.cod_representante, [...(porRep.get(i.cod_representante) ?? []), i]);
      }
      const bloqueados = new Map<number, string>();
      for (const i of itens) {
        const k = chaveItem(i);
        if (i.cod_representante === null) continue;
        if (falhasQtd.has(k))
          bloqueados.set(i.cod_representante, "quantidade × unitário diverge do valor");
        else if (incoerentes.has(k))
          bloqueados.set(i.cod_representante, "duplicidade incoerente na view");
      }
      let banco = await totaisDoBanco(ini, fim);
      const reps = [...new Set([...porRep.keys(), ...banco.keys(), ...(SO_REP ? [] : mapeados)])]
        .filter((r) => !SO_REP || r === SO_REP)
        .sort((a, b) => a - b);
      const difere = (r: number) => {
        const o = porRep.get(r) ?? [];
        const vo = Math.round(o.reduce((s, i) => s + i.valor_mercadoria, 0) * 100);
        const b = banco.get(r) ?? { itens: 0, valor: 0 };
        return o.length !== b.itens || vo !== Math.round(b.valor * 100);
      };
      const divergentes = reps.filter(difere);
      const mes: Record<string, unknown> = {
        mes: ini.slice(0, 7),
        extraido_em: leitura.extraidoEm,
        linhas: leitura.linhas.length,
        itens: itens.length,
        divergentes_antes: divergentes,
        bloqueados: Object.fromEntries(bloqueados),
        certificados: [] as number[],
        nao_certificados: {} as Record<number, string>,
      };
      if (EXECUTAR && divergentes.length) {
        mes.reprocessamento = await reprocessar(ini, fim, itens, leitura.linhas.length);
        banco = await totaisDoBanco(ini, fim);
        mes.divergentes_depois = reps.filter(difere);
      }
      if (EXECUTAR) {
        for (const r of reps) {
          if (bloqueados.has(r)) {
            (mes.nao_certificados as Record<number, string>)[r] = bloqueados.get(r)!;
            continue;
          }
          const { linhas, sha } = manifestoDoRep(porRep.get(r) ?? []);
          const res = await rpc<{ certificado: boolean; diferencas?: number }>(
            "newline_svc_certificar_recorte",
            {
              _company: EMPRESA,
              _cod_representante: r,
              _competencia: ini,
              _sha256: sha,
              _extraido_em: leitura.extraidoEm,
              _itens: linhas,
            },
          );
          if (res.certificado) (mes.certificados as number[]).push(r);
          else
            (mes.nao_certificados as Record<number, string>)[r] =
              `${res.diferencas} item(ns) diferentes no banco`;
        }
      }
      relatorio.push(mes);
      console.log(
        `${ini.slice(0, 7)} itens=${itens.length} divergentes=${divergentes.length} bloqueados=${bloqueados.size}` +
          (EXECUTAR
            ? ` certificados=${(mes.certificados as number[]).length} nao=${Object.keys(mes.nao_certificados as object).length}`
            : ""),
      );
    }
  } finally {
    sql.fechar();
    const dir = path.join(os.homedir(), ".local/state/poolflux/certificacao");
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const arq = path.join(
      dir,
      `${new Date().toISOString().replace(/[:.]/g, "-")}${EXECUTAR ? "-executado" : "-leitura"}.json`,
    );
    fs.writeFileSync(
      arq,
      JSON.stringify({ de: DE, ate: ATE, rep: SO_REP, executar: EXECUTAR, relatorio }, null, 1),
      { mode: 0o600 },
    );
    console.log(`relatório: ${arq}`);
  }
}

await principal();
