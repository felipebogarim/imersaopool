// Período escolhido na Performance de um representante Newline, compartilhado pelo painel, pelo BI
// (inclusive nas telas de cliente abertas a partir dele) e pelas exportações. Fica na sessão do
// navegador, por representante.
import { useSyncExternalStore } from "react";
import { periodoQueContem, type Periodo } from "./performance-newline-periodo";

const ouvintes = new Set<() => void>();
const memoria = new Map<string, Periodo>();
const chave = (repId: string) => `perf-newline-periodo:${repId}`;

export function mesAtualISO(hoje: Date = new Date()): string {
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-01`;
}

function valido(p: unknown): p is Periodo {
  const x = p as Periodo | null;
  return (
    !!x &&
    ["mes", "trimestre", "semestre", "ano", "personalizado"].includes(x.tipo) &&
    /^\d{4}-\d{2}-01$/.test(x.inicio) &&
    /^\d{4}-\d{2}-01$/.test(x.fim)
  );
}

export function lerPeriodo(repId: string): Periodo {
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
  if (atual.tipo === p.tipo && atual.inicio === p.inicio && atual.fim === p.fim) return;
  memoria.set(repId, p);
  try {
    sessionStorage.setItem(chave(repId), JSON.stringify(p));
  } catch {
    // sessão indisponível: fica só em memória
  }
  for (const o of ouvintes) o();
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
