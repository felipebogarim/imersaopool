// Acesso do navegador à Performance Newline por período, com cache curto compartilhado pelo painel,
// pelo BI e pelas exportações (uma consulta por representante × período).
import type { PerformanceRow, PerformanceVersion } from "./performance-bi-engine";
import {
  ehVersaoNewline,
  linhasBI,
  versaoVirtual,
  type PeriodoCalculado,
} from "./performance-newline-adaptador";
import { lerPeriodo } from "./performance-newline-selecao";
import type { Periodo } from "./performance-newline-periodo";
import { fontePerformanceFn, performanceNewlinePeriodoFn } from "./performance-newline.functions";

const TTL = 60_000;
type Fonte = Awaited<ReturnType<typeof fontePerformanceFn>>;
export type DadosPeriodo = Extract<
  Awaited<ReturnType<typeof performanceNewlinePeriodoFn>>,
  { fonte: "newline" }
>;

const fontes = new Map<string, { em: number; p: Promise<Fonte> }>();
const periodos = new Map<string, { em: number; p: Promise<DadosPeriodo | null> }>();
const linhasVirtuais = new Map<string, PerformanceRow[]>();

export function limparCacheNewline() {
  fontes.clear();
  periodos.clear();
}

/** Falha na verificação é propagada (a página mostra o motivo); não cai em silêncio nas versões. */
export function fonteDoRepresentante(repId: string): Promise<Fonte> {
  const c = fontes.get(repId);
  if (c && Date.now() - c.em < TTL) return c.p;
  const p = fontePerformanceFn({ data: { representativeId: repId } });
  p.catch(() => fontes.delete(repId));
  fontes.set(repId, { em: Date.now(), p });
  return p;
}

/** Para o BI: sem fonte verificável, segue com a versão da planilha (comportamento anterior). */
const fonteOuNula = (repId: string) => fonteDoRepresentante(repId).catch(() => null);

export const chavePeriodo = (repId: string, p: Periodo) =>
  `${repId}|${p.tipo}|${p.inicio}|${p.fim}`;

/** `forcar`: ignora o cache (o painel, cuja consulta é invalidada ao salvar agrupamentos). */
export function carregarPeriodoNewline(
  repId: string,
  p: Periodo,
  forcar = false,
): Promise<DadosPeriodo | null> {
  const k = chavePeriodo(repId, p);
  const c = periodos.get(k);
  if (!forcar && c && Date.now() - c.em < TTL) return c.p;
  const prom = performanceNewlinePeriodoFn({
    data: { representativeId: repId, tipo: p.tipo, inicio: p.inicio, fim: p.fim },
  }).then((d) => (d.fonte === "newline" ? (d as DadosPeriodo) : null));
  prom.catch(() => periodos.delete(k));
  periodos.set(k, { em: Date.now(), p: prom });
  return prom;
}

/**
 * Para o BI: com fonte Newline, a "versão" é o período escolhido na Performance (calculado do
 * faturamento oficial); senão null e o BI segue com a versão ativa da planilha.
 */
export async function versaoNewlineDoBI(repId: string): Promise<PerformanceVersion | null> {
  const f = await fonteOuNula(repId);
  if (!f || f.fonte !== "newline") return null;
  const d = await carregarPeriodoNewline(repId, lerPeriodo(repId));
  if (!d) return null;
  const v = versaoVirtual(repId, d as unknown as PeriodoCalculado);
  linhasVirtuais.set(v.id, linhasBI(d as unknown as PeriodoCalculado));
  return v;
}

export function linhasDaVersaoNewline(versionId: string): PerformanceRow[] | null {
  return ehVersaoNewline(versionId) ? (linhasVirtuais.get(versionId) ?? []) : null;
}
