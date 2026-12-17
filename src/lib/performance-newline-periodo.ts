// Performance Newline por período (lógica pura): o realizado vem do faturamento oficial já
// sincronizado (linhas montadas por montarPerformanceNewline, com o valor mensal por família) e a
// meta de cada mês vem, nesta ordem:
//   1. da planilha-base (metas oficiais), só nos meses do período dela: modalidade "média" já é meta
//      mensal; modalidade "realizado" é a meta do período inteiro, distribuída igualmente pelos meses;
//   2. do ciclo de metas da plataforma (performance_goal_cycles/items) vigente no mês: um único ciclo
//      do cliente contendo o mês e o item com maior vigente_desde <= mês;
//   3. nenhuma: o faturamento aparece, mas não há atingimento nem farol.
// Metas nunca são reaproveitadas fora da vigência. O atingimento de um período só existe quando
// todos os meses têm meta; senão a meta fica "incompleta" (sem percentual e sem farol).
import type { FonteMeta } from "./metas-hierarquia";
import { familiaDoUpload, NEWLINE_FAMILIAS, type NewlineFamilia } from "./newline-fat";
import {
  faixaFarol,
  VINCULO_CONFIAVEL,
  type LinhaNewline,
  type Modalidade,
  type VendasCorporativas,
} from "./newline-performance";

import { somaNewline } from "./newline-valores";
import { atingimentoDe } from "./indicadores-comerciais";

/**
 * "meses": meses escolhidos um a um (não precisam ser seguidos); "ultimos12": os 12 meses fechados
 * antes do mês em andamento. Trimestre, semestre e ano seguem aceitos em links antigos e na apuração
 * de categoria, mas não aparecem mais no filtro.
 */
export type TipoPeriodo =
  | "mes"
  | "meses"
  | "ultimos12"
  | "trimestre"
  | "semestre"
  | "ano"
  | "personalizado";

export const TIPOS_PERIODO: readonly TipoPeriodo[] = [
  "mes",
  "meses",
  "ultimos12",
  "trimestre",
  "semestre",
  "ano",
  "personalizado",
];

export interface Periodo {
  tipo: TipoPeriodo;
  /** Primeiro mês (AAAA-MM-01). */
  inicio: string;
  /** Último mês (AAAA-MM-01). */
  fim: string;
  /** Só no tipo "meses": os meses escolhidos (AAAA-MM-01), em ordem. */
  meses?: string[];
}

export const MAX_MESES_PERIODO = 12;

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function mesISO(d: string): string {
  if (!/^\d{4}-\d{2}/.test(d)) throw new Error(`Competência inválida: ${d}`);
  return `${d.slice(0, 7)}-01`;
}

export function somarMeses(comp: string, n: number): string {
  const y = Number(comp.slice(0, 4));
  const m = Number(comp.slice(5, 7)) - 1 + n;
  const ano = y + Math.floor(m / 12);
  const mes = ((m % 12) + 12) % 12;
  return `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
}

export function competenciasDoPeriodo(inicio: string, fim: string): string[] {
  const a = mesISO(inicio);
  const b = mesISO(fim);
  if (b < a) return [];
  const out: string[] = [];
  for (let c = a; c <= b; c = somarMeses(c, 1)) out.push(c);
  return out;
}

/** Meses do período: os escolhidos (tipo "meses") ou todos de inicio a fim. */
export function competenciasSelecionadas(p: Periodo): string[] {
  if (p.tipo === "meses" && p.meses?.length) return [...new Set(p.meses.map(mesISO))].sort();
  return competenciasDoPeriodo(p.inicio, p.fim);
}

/** Período com os meses escolhidos (um só mês vira período mensal). */
export function periodoDosMeses(meses: readonly string[]): Periodo | null {
  const ms = [...new Set(meses.map(mesISO))].sort();
  if (!ms.length) return null;
  if (ms.length === 1) return { tipo: "mes", inicio: ms[0], fim: ms[0] };
  return { tipo: "meses", inicio: ms[0], fim: ms[ms.length - 1], meses: ms };
}

/** Os 12 meses fechados antes do mês em andamento. */
export function ultimos12Fechados(mesAtual: string): Periodo {
  const fim = somarMeses(mesISO(mesAtual), -1);
  return { tipo: "ultimos12", inicio: somarMeses(fim, -11), fim };
}

/** Tipos de calendário fixo (um mês, trimestre, semestre ou ano). */
export type TipoFixo = "mes" | "trimestre" | "semestre" | "ano";

/** Período do tipo pedido que contém a competência de referência. */
export function periodoQueContem(tipo: TipoFixo, ref: string): Periodo {
  const c = mesISO(ref);
  const ano = c.slice(0, 4);
  const m = Number(c.slice(5, 7));
  if (tipo === "mes") return { tipo, inicio: c, fim: c };
  if (tipo === "ano") return { tipo, inicio: `${ano}-01-01`, fim: `${ano}-12-01` };
  const tam = tipo === "trimestre" ? 3 : 6;
  const ini = Math.floor((m - 1) / tam) * tam + 1;
  const inicio = `${ano}-${String(ini).padStart(2, "0")}-01`;
  return { tipo, inicio, fim: somarMeses(inicio, tam - 1) };
}

/** Opções (mais recente primeiro) de um tipo de período entre duas competências. */
export function opcoesPeriodo(tipo: TipoFixo, primeira: string, ultima: string): Periodo[] {
  const out: Periodo[] = [];
  const vistos = new Set<string>();
  for (let c = mesISO(ultima); c >= mesISO(primeira); c = somarMeses(c, -1)) {
    const p = periodoQueContem(tipo, c);
    if (vistos.has(p.inicio)) continue;
    vistos.add(p.inicio);
    out.push(p);
  }
  return out;
}

/** Meses escolhidos agrupados em trechos seguidos: "Março a Maio, Novembro 2026". */
function rotuloDosMeses(meses: string[]): string {
  const trechos: { inicio: string; fim: string }[] = [];
  for (const m of meses) {
    const ult = trechos[trechos.length - 1];
    if (ult && somarMeses(ult.fim, 1) === m) ult.fim = m;
    else trechos.push({ inicio: m, fim: m });
  }
  const porAno = new Map<string, string[]>();
  for (const t of trechos) {
    const ano = t.fim.slice(0, 4);
    const ni = MESES[Number(t.inicio.slice(5, 7)) - 1];
    const nf = MESES[Number(t.fim.slice(5, 7)) - 1];
    const texto =
      t.inicio === t.fim
        ? nf
        : t.inicio.slice(0, 4) === ano
          ? `${ni} a ${nf}`
          : `${ni} ${t.inicio.slice(0, 4)} a ${nf}`;
    porAno.set(ano, [...(porAno.get(ano) ?? []), texto]);
  }
  return [...porAno].map(([ano, ts]) => `${ts.join(", ")} ${ano}`).join(" · ");
}

export function rotuloPeriodo(p: Periodo): string {
  const ano = p.inicio.slice(0, 4);
  const mi = Number(p.inicio.slice(5, 7));
  const mf = Number(p.fim.slice(5, 7));
  switch (p.tipo) {
    case "meses":
      return rotuloDosMeses(competenciasSelecionadas(p));
    case "ultimos12":
      return `Últimos 12 meses (${rotuloPeriodo({ tipo: "personalizado", inicio: p.inicio, fim: p.fim })})`;
    case "mes":
      return `${MESES[mi - 1]} ${ano}`;
    case "trimestre":
      return `${Math.ceil(mi / 3)}º trimestre ${ano}`;
    case "semestre":
      return `${mi <= 6 ? 1 : 2}º semestre ${ano}`;
    case "ano":
      return ano;
    default: {
      const anoFim = p.fim.slice(0, 4);
      if (p.inicio === p.fim) return `${MESES[mi - 1]} ${ano}`;
      return anoFim === ano
        ? `${MESES[mi - 1]} a ${MESES[mf - 1]} ${ano}`
        : `${MESES[mi - 1]} ${ano} a ${MESES[mf - 1]} ${anoFim}`;
    }
  }
}

/**
 * Recorta o período aos meses com dados (até a última competência sincronizada) e valida o tamanho.
 * Devolve as competências efetivas.
 */
export function competenciasEfetivas(p: Periodo, ultimaDisponivel: string): string[] {
  const ult = mesISO(ultimaDisponivel);
  const comps = competenciasSelecionadas(p).filter((c) => c <= ult);
  if (!comps.length) throw new Error("Período sem competências disponíveis");
  if (comps.length > MAX_MESES_PERIODO)
    throw new Error(`Período máximo de ${MAX_MESES_PERIODO} meses por consulta`);
  return comps;
}

// ------------------------------------------------------------------ metas

export interface ItemMetaCiclo {
  familia: string;
  vigente_desde: string;
  meta_mensal: number | null;
}
export interface CicloMeta {
  cliente_key: string;
  inicio: string;
  fim: string;
  itens: ItemMetaCiclo[];
}
export interface BaseMetas {
  /** Período coberto por metas de planilha; null na carteira da integração (só ciclos). */
  periodo_inicio: string | null;
  periodo_fim: string | null;
  modalidade: Modalidade;
  familias: string[];
}
export type OrigemMeta = "planilha" | "ciclo";

/** Mesma chave da importação e dos ciclos: upper(btrim(razao_social)). */
export const chaveCliente = (razao: string) => razao.trim().toUpperCase();

export interface ResolvedorMetas {
  (
    linha: Pick<LinhaNewline, "razao_social" | "metas">,
    familia: string,
    comp: string,
  ): {
    valor: number;
    origem: OrigemMeta;
    /** Fonte na hierarquia do ciclo (gestor, IA registrada ou mínimo em massa). */
    fonte?: FonteMeta;
  } | null;
}

/** Competências cobertas por metas de planilha (nenhuma na carteira da integração). */
export function competenciasDaBase(base: Pick<BaseMetas, "periodo_inicio" | "periodo_fim">) {
  return base.periodo_inicio && base.periodo_fim
    ? competenciasDoPeriodo(base.periodo_inicio, base.periodo_fim)
    : [];
}

export function criarResolvedorMetas(
  base: BaseMetas,
  ciclos: CicloMeta[],
  linhas: Pick<LinhaNewline, "razao_social">[],
): ResolvedorMetas {
  const baseComps = new Set(competenciasDaBase(base));
  const nBase = baseComps.size;
  // Nome repetido na carteira: o ciclo não identifica a linha, então não é usado.
  const repetidos = new Set<string>();
  const vistos = new Set<string>();
  for (const l of linhas) {
    const k = chaveCliente(l.razao_social);
    if (vistos.has(k)) repetidos.add(k);
    vistos.add(k);
  }
  const porCliente = new Map<string, CicloMeta[]>();
  for (const c of ciclos) {
    const k = chaveCliente(c.cliente_key);
    const l = porCliente.get(k) ?? [];
    l.push(c);
    porCliente.set(k, l);
  }
  // família do ciclo (nome canônico) → família da planilha
  const famCiclo = (f: string) =>
    (NEWLINE_FAMILIAS as readonly string[]).includes(f)
      ? familiaDoUpload(base.familias, f as NewlineFamilia)
      : null;

  return (linha, familia, comp) => {
    if (baseComps.has(comp)) {
      const m = linha.metas?.[familia];
      if (typeof m === "number" && Number.isFinite(m) && m > 0)
        return {
          valor: base.modalidade === "media" ? m : m / nBase,
          origem: "planilha",
        };
      return null;
    }
    const k = chaveCliente(linha.razao_social);
    if (repetidos.has(k)) return null;
    const vigentes = (porCliente.get(k) ?? []).filter(
      (c) => mesISO(c.inicio) <= comp && comp <= mesISO(c.fim),
    );
    if (vigentes.length !== 1) return null;
    let melhor: ItemMetaCiclo | null = null;
    for (const i of vigentes[0].itens) {
      if (famCiclo(i.familia) !== familia || mesISO(i.vigente_desde) > comp) continue;
      if (!melhor || i.vigente_desde > melhor.vigente_desde) melhor = i;
    }
    if (!melhor || melhor.meta_mensal === null || !(melhor.meta_mensal > 0)) return null;
    return { valor: Number(melhor.meta_mensal), origem: "ciclo" };
  };
}

// ------------------------------------------------------------------ cálculo

export interface CelulaPeriodo {
  /** Realizado acumulado no período. */
  realizado: number;
  /** Parte do realizado comparável com a meta (clientes/famílias com meta completa). */
  realizado_com_meta: number;
  /** Soma das metas mensais do período; null quando nenhum mês/família tem meta completa. */
  meta: number | null;
  /** Meses do período com meta (numa célula de família; nos totais, o nº de meses do período). */
  meses_com_meta: number;
  atingimento: number | null;
  farol: string | null;
  origem_meta: OrigemMeta | "mista" | null;
  /**
   * Meses × famílias da meta por fonte da hierarquia (só com meta completa): mostra se a meta usada
   * é decisão do gestor, sugestão da IA sem revisão ou mínimo em massa provisório.
   */
  fontes_meta?: Partial<Record<FonteMeta, number>>;
}
export interface LinhaPeriodo {
  ordem: number;
  razao_social: string;
  categoria: string | null;
  /** Origem da categoria: só cadastro_erp ou cadastro_poolflux são oficiais. */
  categoria_fonte?: "cadastro_erp" | "cadastro_poolflux" | "planilha" | "nao_informada";
  status_vinculo: string;
  motivo_vinculo: string;
  /** Códigos de cliente Newline da linha (grupo: todos os cadastros do consolidador do ERP). */
  cod_clientes: number[];
  /** Código consolidador do ERP que define o grupo da linha (null: sem vínculo confiável). */
  consolidador?: number | null;
  /**
   * Vendas de cadastros corporativos do grupo: JÁ SOMADAS ao realizado da linha, identificadas para
   * um filtro futuro "com/sem corporativo". Ausente quando não há; nunca enviado sem acesso a R$.
   */
  corporativo?: VendasCorporativas;
  /** Vínculo não confiável: fora dos totais (mesma regra do BI). */
  pendente: boolean;
  familias: Record<string, CelulaPeriodo>;
  total: CelulaPeriodo;
  valor_sem_familia: number;
}
export interface ResultadoPeriodo {
  competencias: string[];
  familias: string[];
  linhas: LinhaPeriodo[];
  totais: { familias: Record<string, CelulaPeriodo>; total: CelulaPeriodo };
  clientes_pendentes: number;
  clientes_sem_meta: number;
}

const arred = (v: number) => Math.round(v * 100) / 100;

function comAtingimento(c: Omit<CelulaPeriodo, "atingimento" | "farol">): CelulaPeriodo {
  const atingimento = atingimentoDe(c.realizado_com_meta, c.meta);
  return { ...c, atingimento, farol: atingimento === null ? null : faixaFarol(atingimento) };
}

/** Soma células: o atingimento compara só o realizado que tem meta com a soma dessas metas. */
export function somarCelulas(cs: CelulaPeriodo[], nMeses: number, monetario = true): CelulaPeriodo {
  let real = 0;
  let realComMeta = 0;
  let meta = 0;
  let temMeta = false;
  const origens = new Set<string>();
  const fontes: Partial<Record<FonteMeta, number>> = {};
  for (const c of cs) {
    real += c.realizado;
    if (c.meta !== null) {
      temMeta = true;
      meta += c.meta;
      realComMeta += c.realizado_com_meta;
      if (c.origem_meta) origens.add(c.origem_meta);
      for (const [f, n] of Object.entries(c.fontes_meta ?? {}) as [FonteMeta, number][])
        fontes[f] = (fontes[f] ?? 0) + n;
    }
  }
  return comAtingimento({
    realizado: monetario ? somaNewline(cs.map((c) => c.realizado)) : real,
    realizado_com_meta: monetario
      ? somaNewline(cs.filter((c) => c.meta !== null).map((c) => c.realizado_com_meta))
      : realComMeta,
    meta: temMeta ? meta : null,
    meses_com_meta: temMeta ? nMeses : 0,
    origem_meta:
      origens.size > 1 || origens.has("mista")
        ? "mista"
        : ((origens.values().next().value as OrigemMeta | undefined) ?? null),
    ...(Object.keys(fontes).length ? { fontes_meta: fontes } : {}),
  });
}

export function calcularPerformancePeriodo(args: {
  linhas: LinhaNewline[];
  familias: string[];
  competencias: string[];
  metaDe: ResolvedorMetas;
}): ResultadoPeriodo {
  const { linhas, familias, competencias, metaDe } = args;
  const n = competencias.length;
  const out: LinhaPeriodo[] = [];
  const acumFam: Record<string, CelulaPeriodo[]> = Object.fromEntries(familias.map((f) => [f, []]));
  const acumTotal: CelulaPeriodo[] = [];
  let pendentes = 0;
  let semMeta = 0;

  for (const l of linhas) {
    // Vínculo não confiável: a montagem já não atribui faturamento; a linha fica fora dos totais.
    const pendente = !VINCULO_CONFIAVEL.has(l.vinculo.status);
    const fams: Record<string, CelulaPeriodo> = {};
    for (const f of familias) {
      const real = pendente ? 0 : somaNewline(competencias.map((c) => l.mensal[f]?.[c] ?? 0));
      let meta = 0;
      let meses = 0;
      const origens = new Set<OrigemMeta>();
      const fontes: Partial<Record<FonteMeta, number>> = {};
      for (const c of competencias) {
        const m = metaDe(l, f, c);
        if (!m) continue;
        meta += m.valor;
        meses++;
        origens.add(m.origem);
        if (m.fonte) fontes[m.fonte] = (fontes[m.fonte] ?? 0) + 1;
      }
      const completa = !pendente && meses === n && n > 0;
      fams[f] = comAtingimento({
        realizado: real,
        realizado_com_meta: completa ? real : 0,
        meta: completa ? meta : null,
        meses_com_meta: meses,
        origem_meta: !completa
          ? null
          : origens.size > 1
            ? "mista"
            : ((origens.values().next().value as OrigemMeta | undefined) ?? null),
        ...(completa && Object.keys(fontes).length ? { fontes_meta: fontes } : {}),
      });
    }
    const total = somarCelulas(Object.values(fams), n);
    if (pendente) pendentes++;
    else {
      if (total.meta === null) semMeta++;
      for (const f of familias) acumFam[f].push(fams[f]);
      acumTotal.push(total);
    }
    out.push({
      ordem: l.ordem,
      razao_social: l.razao_social,
      categoria: l.categoria,
      categoria_fonte: l.categoria_fonte,
      status_vinculo: l.vinculo.status,
      motivo_vinculo: l.vinculo.motivo,
      cod_clientes: [...l.vinculo.cod_clientes],
      consolidador: pendente ? null : (l.consolidador ?? null),
      ...(!pendente && l.corporativo ? { corporativo: l.corporativo } : {}),
      pendente,
      familias: fams,
      total,
      valor_sem_familia: pendente ? 0 : arred(l.valor_sem_familia),
    });
  }

  const totFam: Record<string, CelulaPeriodo> = {};
  for (const f of familias) totFam[f] = somarCelulas(acumFam[f], n);
  return {
    competencias,
    familias,
    linhas: out,
    totais: { familias: totFam, total: somarCelulas(acumTotal, n) },
    clientes_pendentes: pendentes,
    clientes_sem_meta: semMeta,
  };
}

// ------------------------------------------------------------------ sigilo

/**
 * Versão sem valores financeiros (usuários fora de administração/gestão e representantes): cada meta
 * vira um peso relativo (pontos por milhão da meta total da carteira) e o realizado comparável vira
 * atingimento × peso. Atingimentos e faróis ficam idênticos; nenhum valor em R$ sai do servidor.
 */
export function sanitizarResultado(res: ResultadoPeriodo): ResultadoPeriodo & { sigiloso: true } {
  let total = 0;
  for (const l of res.linhas)
    if (!l.pendente) for (const f of res.familias) total += l.familias[f].meta ?? 0;
  // pontos por milhão da meta total (os totais arredondam em 2 casas: frações se perderiam)
  const peso = (m: number | null) => (m === null || total <= 0 ? null : (m / total) * 1_000_000);
  const n = res.competencias.length;
  const cel = (c: CelulaPeriodo): CelulaPeriodo => {
    const p = peso(c.meta);
    const comparavel = p === null || c.atingimento === null ? 0 : c.atingimento * p;
    return comAtingimento({
      realizado: comparavel,
      realizado_com_meta: comparavel,
      meta: p,
      meses_com_meta: c.meses_com_meta,
      origem_meta: c.origem_meta,
      ...(c.fontes_meta ? { fontes_meta: c.fontes_meta } : {}),
    });
  };
  const linhas = res.linhas.map(({ corporativo: _corporativo, ...l }) => {
    const familias = Object.fromEntries(res.familias.map((f) => [f, cel(l.familias[f])]));
    return {
      ...l,
      familias,
      total: somarCelulas(Object.values(familias), n, false),
      valor_sem_familia: 0,
    };
  });
  const ativas = linhas.filter((l) => !l.pendente);
  const totFam = Object.fromEntries(
    res.familias.map((f) => [
      f,
      somarCelulas(
        ativas.map((l) => l.familias[f]),
        n,
        false,
      ),
    ]),
  );
  return {
    ...res,
    linhas,
    totais: {
      familias: totFam,
      total: somarCelulas(
        ativas.map((l) => l.total),
        n,
        false,
      ),
    },
    sigiloso: true,
  };
}
