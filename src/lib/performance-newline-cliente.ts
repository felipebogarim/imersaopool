// Acesso do navegador à Performance Newline por período, com cache curto compartilhado pelo painel,
// pelo BI e pelas exportações (uma consulta por representante × período).
import type { PerformanceRow, PerformanceVersion } from "./performance-bi-engine";
import {
  ehVersaoNewline,
  linhasBI,
  versaoVirtual,
  type PeriodoCalculado,
} from "./performance-newline-adaptador";
import type { QueryClient } from "@tanstack/react-query";
import { lerPeriodo } from "./performance-newline-selecao";
import type { LinhaPeriodo, Periodo } from "./performance-newline-periodo";
import {
  casarCliente,
  situacaoDoCliente,
  type AlvoCliente,
  type CriterioCasamento,
  type SituacaoCliente,
} from "./performance-newline-metas";
import {
  fontePerformanceFn,
  performanceNewlineCarteiraLoteFn,
  performanceNewlinePeriodoFn,
} from "./performance-newline.functions";

const TTL = 60_000;
type Fonte = Awaited<ReturnType<typeof fontePerformanceFn>>;
export type DadosPeriodo = Extract<
  Awaited<ReturnType<typeof performanceNewlinePeriodoFn>>,
  { fonte: "newline" }
>;

const fontes = new Map<string, { em: number; p: Promise<Fonte> }>();
const periodos = new Map<string, { em: number; p: Promise<DadosPeriodo | null> }>();
const linhasVirtuais = new Map<string, PerformanceRow[]>();
let contextoAtual = "";

export function limparCacheNewline() {
  fontes.clear();
  periodos.clear();
  linhasVirtuais.clear();
}

/**
 * Isola e invalida integralmente o cache em memória quando muda usuário, empresa ou nível de
 * acesso na mesma sessão do navegador.
 */
export function sincronizarContextoCacheNewline(contexto: string) {
  if (contexto === contextoAtual) return;
  contextoAtual = contexto;
  limparCacheNewline();
}

export function obterContextoCacheNewline() {
  return contextoAtual;
}

/** Falha na verificação é propagada (a página mostra o motivo); não cai em silêncio nas versões. */
export function fonteDoRepresentante(repId: string): Promise<Fonte> {
  const ctx = contextoAtual;
  const k = `${ctx}::${repId}`;
  const c = fontes.get(k);
  if (c && Date.now() - c.em < TTL) return c.p;
  const p = fontePerformanceFn({ data: { representativeId: repId } });
  p.catch(() => fontes.delete(k));
  if (ctx === contextoAtual) fontes.set(k, { em: Date.now(), p });
  return p;
}

/**
 * Fonte confirmada ou erro com a causa: quem lê a Performance (BI, Metas, Visão Imersão 2) nunca
 * troca em silêncio a fonte Newline pela versão de planilha quando a verificação falha.
 */
export async function fonteVerificada(repId: string): Promise<Fonte> {
  try {
    return await fonteDoRepresentante(repId);
  } catch (e) {
    throw new Error(
      `Não foi possível verificar a fonte de dados da Performance: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

export const chavePeriodo = (repId: string, p: Periodo) =>
  `${repId}|${p.tipo}|${p.inicio}|${p.fim}|${p.meses?.join(",") ?? ""}`;

/** `forcar`: ignora o cache (o painel, cuja consulta é invalidada ao salvar agrupamentos). */
export function carregarPeriodoNewline(
  repId: string,
  p: Periodo,
  forcar = false,
): Promise<DadosPeriodo | null> {
  const ctx = contextoAtual;
  const k = `${ctx}::${chavePeriodo(repId, p)}`;
  const c = periodos.get(k);
  if (!forcar && c && Date.now() - c.em < TTL) return c.p;
  const prom = performanceNewlinePeriodoFn({
    data: {
      representativeId: repId,
      tipo: p.tipo,
      inicio: p.inicio,
      fim: p.fim,
      ...(p.tipo === "meses" && p.meses ? { meses: p.meses } : {}),
    },
  }).then((d) => (d.fonte === "newline" ? (d as DadosPeriodo) : null));
  prom.catch(() => periodos.delete(k));
  if (ctx === contextoAtual) periodos.set(k, { em: Date.now(), p: prom });
  return prom;
}

/**
 * Carrega em lote (1 única requisição) os períodos de múltiplos representantes, aproveitando e
 * aquecendo o cache curto compartilhado por representante × período (isolado pelo contexto atual).
 */
export async function carregarPeriodosNewlineLote(
  entradas: ReadonlyArray<{ repId: string; periodo: Periodo }>,
): Promise<Map<string, { ok: true; dados: DadosPeriodo | null } | { ok: false; erro: string }>> {
  const ctx = contextoAtual;
  const agora = Date.now();
  const out = new Map<
    string,
    { ok: true; dados: DadosPeriodo | null } | { ok: false; erro: string }
  >();
  const faltantes: Array<{ repId: string; periodo: Periodo; chave: string }> = [];

  await Promise.all(
    entradas.map(async ({ repId, periodo }) => {
      const k = `${ctx}::${chavePeriodo(repId, periodo)}`;
      const c = periodos.get(k);
      if (c && agora - c.em < TTL) {
        try {
          out.set(repId, { ok: true, dados: await c.p });
        } catch (e) {
          out.set(repId, { ok: false, erro: e instanceof Error ? e.message : String(e) });
        }
      } else {
        faltantes.push({ repId, periodo, chave: k });
      }
    }),
  );

  if (!faltantes.length) return out;

  const resp = (await performanceNewlineCarteiraLoteFn({
    data: {
      itens: faltantes.map(({ repId, periodo: p }) => ({
        representativeId: repId,
        tipo: p.tipo,
        inicio: p.inicio,
        fim: p.fim,
        ...(p.tipo === "meses" && p.meses ? { meses: p.meses } : {}),
      })),
    },
  })) as Record<
    string,
    { ok: true; dados: { fonte: string } & Partial<DadosPeriodo> } | { ok: false; erro: string }
  >;

  const gravadoEm = Date.now();
  for (const { repId, chave } of faltantes) {
    const r = resp[repId];
    if (!r) continue;
    if (r.ok) {
      const dados = r.dados.fonte === "newline" ? (r.dados as DadosPeriodo) : null;
      // Só aquece o cache se o contexto (usuário, empresa e acesso) não mudou durante o voo.
      if (ctx === contextoAtual) {
        periodos.set(chave, { em: gravadoEm, p: Promise.resolve(dados) });
      }
      out.set(repId, { ok: true, dados });
    } else {
      out.set(repId, { ok: false, erro: r.erro });
    }
  }
  return out;
}

/**
 * Para o BI: com fonte Newline, a "versão" é o período escolhido na Performance (calculado do
 * faturamento oficial); fonte manual (Excel): null e o BI segue com a versão ativa da planilha.
 * Falha ao verificar a fonte: erro (a tela mostra a causa), sem cair na versão da planilha.
 */
export async function versaoNewlineDoBI(repId: string): Promise<PerformanceVersion | null> {
  const f = await fonteVerificada(repId);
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

/** Um cliente no período escolhido na Performance: a mesma linha que o painel e o BI usam. */
export interface ClienteNewline {
  dados: DadosPeriodo;
  linha: LinhaPeriodo | null;
  criterio: CriterioCasamento | null;
  situacao: SituacaoCliente;
  /** Versão virtual do período e a linha no formato do BI (a mesma do gráfico por família). */
  versao: PerformanceVersion;
  row: PerformanceRow | null;
}

/**
 * Cliente na Performance Newline do representante. null quando o representante não tem fonte
 * Newline (a tela segue com as versões de planilha); lança quando a consulta do período falha, para
 * a tela distinguir falha de integração de ausência de dados.
 */
export async function clienteNewlineNoPeriodo(
  repId: string,
  alvo: AlvoCliente,
  periodo: Periodo = lerPeriodo(repId),
): Promise<ClienteNewline | null> {
  const f = await fonteVerificada(repId);
  if (!f || f.fonte !== "newline") return null;
  const dados = await carregarPeriodoNewline(repId, periodo);
  if (!dados) return null;
  const calc = dados as unknown as PeriodoCalculado;
  const versao = versaoVirtual(repId, calc);
  const rows = linhasBI(calc);
  linhasVirtuais.set(versao.id, rows);
  const achado = casarCliente(dados.resultado.linhas, alvo);
  const linha = achado?.linha ?? null;
  return {
    dados,
    linha,
    criterio: achado && achado.linha ? achado.criterio : null,
    situacao: situacaoDoCliente(
      linha,
      dados.periodo.rotulo,
      achado && !achado.linha ? achado.homonimas : 0,
    ),
    versao,
    // linhasBI converte as linhas uma a uma, na mesma ordem do resultado.
    row: linha ? (rows[dados.resultado.linhas.indexOf(linha)] ?? null) : null,
  };
}

/**
 * Depois de mudar vínculo, agrupamento ou dados Newline: descarta o cache e recarrega todas as telas
 * que leem o período (Performance, BI, Metas e Visão Imersão 2), sem novo upload.
 */
export function invalidarPerformanceNewline(qc: QueryClient) {
  limparCacheNewline();
  for (const k of ["perf-newline-periodo", "performance-bi", "performance-metas", "vi2-commercial"])
    void qc.invalidateQueries({ queryKey: [k] });
}
