// Período escolhido na Performance de um representante Newline, compartilhado pelo painel, pelo BI
// (inclusive nas telas de cliente abertas a partir dele), por Metas, pela Visão Imersão 2 e pelas
// exportações. Fica na sessão do navegador, por representante; um link com `?periodo=` (gravado na
// URL da Performance ao escolher o período) leva o mesmo contexto para outra aba ou pessoa.
import { useSyncExternalStore } from "react";
import {
  MAX_MESES_PERIODO,
  periodoDosMeses,
  periodoQueContem,
  TIPOS_PERIODO,
  type Periodo,
} from "./performance-newline-periodo";

const ouvintes = new Set<() => void>();
/** Muda a cada período escolhido (qualquer representante): chave de consultas que leem vários. */
let versao = 0;
const memoria = new Map<string, Periodo>();
const chave = (repId: string) => `perf-newline-periodo:${repId}`;

export function mesAtualISO(hoje: Date = new Date()): string {
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-01`;
}

const MES_01 = /^\d{4}-(0[1-9]|1[0-2])-01$/;

function valido(p: unknown): p is Periodo {
  const x = p as Periodo | null;
  if (!x || !TIPOS_PERIODO.includes(x.tipo) || !MES_01.test(x.inicio) || !MES_01.test(x.fim))
    return false;
  if (x.tipo !== "meses") return true;
  return (
    Array.isArray(x.meses) &&
    x.meses.length > 1 &&
    x.meses.length <= MAX_MESES_PERIODO &&
    x.meses.every((m) => MES_01.test(m))
  );
}

/**
 * Parâmetro de URL: `tipo:AAAA-MM:AAAA-MM` (ex.: `personalizado:2026-01:2026-10`) ou, para meses
 * escolhidos, `meses:AAAA-MM,AAAA-MM,...`.
 */
export const PARAM_PERIODO = "periodo";

export function periodoParaParam(p: Periodo): string {
  if (p.tipo === "meses" && p.meses?.length)
    return `meses:${p.meses.map((m) => m.slice(0, 7)).join(",")}`;
  return `${p.tipo}:${p.inicio.slice(0, 7)}:${p.fim.slice(0, 7)}`;
}

export function periodoDoParam(v: string | null | undefined): Periodo | null {
  const texto = String(v ?? "").trim();
  const lista = /^meses:(\d{4}-\d{2}(?:,\d{4}-\d{2})*)$/.exec(texto);
  if (lista) {
    const p = periodoDosMeses(lista[1].split(",").map((m) => `${m}-01`));
    return p && valido(p) ? p : null;
  }
  const m =
    /^(mes|ultimos12|trimestre|semestre|ano|personalizado):(\d{4}-\d{2}):(\d{4}-\d{2})$/.exec(
      texto,
    );
  if (!m) return null;
  const p = { tipo: m[1], inicio: `${m[2]}-01`, fim: `${m[3]}-01` } as Periodo;
  return valido(p) && p.inicio <= p.fim ? p : null;
}

// Mesmo objeto para a mesma URL (useSyncExternalStore compara por referência).
let urlLida: { busca: string; p: Periodo | null } | null = null;
function periodoDaUrl(): Periodo | null {
  if (typeof window === "undefined") return null;
  const busca = window.location.search;
  if (urlLida?.busca !== busca)
    urlLida = { busca, p: periodoDoParam(new URLSearchParams(busca).get(PARAM_PERIODO)) };
  return urlLida.p;
}

/** O período na URL atual: grava o escolhido sem navegar (o link copiado leva o contexto). */
function escreverNaUrl(p: Periodo) {
  if (typeof window === "undefined") return;
  try {
    const u = new URL(window.location.href);
    u.searchParams.set(PARAM_PERIODO, periodoParaParam(p));
    window.history.replaceState(window.history.state, "", u.toString());
  } catch {
    // sem history: o período fica só na sessão
  }
}

/** Período do cálculo: o da URL (link de relatório/compartilhado) prevalece sobre o da sessão. */
export function lerPeriodo(repId: string): Periodo {
  const u = periodoDaUrl();
  if (u) return u;
  const m = memoria.get(repId);
  if (m) return m;
  let p: Periodo | null = null;
  try {
    const s = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(chave(repId)) : null;
    const j = s ? JSON.parse(s) : null;
    if (valido(j)) p = j;
  } catch {
    p = null;
  }
  const r = p ?? periodoQueContem("mes", mesAtualISO());
  memoria.set(repId, r);
  return r;
}

export function definirPeriodo(repId: string, p: Periodo) {
  const atual = lerPeriodo(repId);
  if (periodoParaParam(atual) === periodoParaParam(p)) return;
  memoria.set(repId, p);
  escreverNaUrl(p);
  try {
    sessionStorage.setItem(chave(repId), JSON.stringify(p));
  } catch {
    // sessão indisponível: fica só em memória
  }
  versao++;
  for (const o of ouvintes) o();
}

const assinar = (cb: () => void) => {
  ouvintes.add(cb);
  return () => {
    ouvintes.delete(cb);
  };
};

/**
 * Versão dos períodos escolhidos: entra na chave das consultas que resolvem o representante só
 * depois (Relatório Executivo, Visão Imersão 2) ou leem vários (carteira de Metas), para que trocar
 * o período em qualquer tela recalcule os indicadores daquele contexto.
 */
export function useVersaoDosPeriodos(): number {
  return useSyncExternalStore(
    assinar,
    () => versao,
    () => versao,
  );
}

export function usePeriodoNewline(repId: string): Periodo {
  return useSyncExternalStore(
    (cb) => {
      ouvintes.add(cb);
      return () => ouvintes.delete(cb);
    },
    () => lerPeriodo(repId),
    () => lerPeriodo(repId),
  );
}

/**
 * Período da CARTEIRA (telas com vários representantes: Metas por cliente, BI Metas, Metas por
 * Rep). Escolher aqui aplica o mesmo período a cada representante da tela, então abrir um cliente
 * ou a Performance de um deles mantém o recorte. Mesmo armazenamento (sessão + URL) da Performance.
 */
export const PERIODO_CARTEIRA = "__carteira__";

export function definirPeriodoDaCarteira(p: Periodo, repIds: readonly string[] = []) {
  definirPeriodo(PERIODO_CARTEIRA, p);
  for (const id of new Set(repIds)) if (id) definirPeriodo(id, p);
}

export function usePeriodoDaCarteira(): Periodo {
  return usePeriodoNewline(PERIODO_CARTEIRA);
}
