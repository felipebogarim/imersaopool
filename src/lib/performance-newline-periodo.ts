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
import { familiaDoUpload, NEWLINE_FAMILIAS, type NewlineFamilia } from "./newline-fat";
import {
  faixaFarol,
  VINCULO_CONFIAVEL,
  type LinhaNewline,
  type Modalidade,
} from "./newline-performance";

export type TipoPeriodo = "mes" | "trimestre" | "semestre" | "ano" | "personalizado";

export interface Periodo {
  tipo: TipoPeriodo;
  /** Primeiro mês (AAAA-MM-01). */
  inicio: string;
  /** Último mês (AAAA-MM-01). */
  fim: string;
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

/** Período do tipo pedido que contém a competência de referência. */
export function periodoQueContem(
  tipo: Exclude<TipoPeriodo, "personalizado">,
  ref: string,
): Periodo {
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
export function opcoesPeriodo(
  tipo: Exclude<TipoPeriodo, "personalizado">,
  primeira: string,
  ultima: string,
): Periodo[] {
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

export function rotuloPeriodo(p: Periodo): string {
  const ano = p.inicio.slice(0, 4);
  const mi = Number(p.inicio.slice(5, 7));
  const mf = Number(p.fim.slice(5, 7));
  switch (p.tipo) {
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
  const fim = mesISO(p.fim) > mesISO(ultimaDisponivel) ? mesISO(ultimaDisponivel) : mesISO(p.fim);
  const comps = competenciasDoPeriodo(p.inicio, fim);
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
  /** performance_goal_items.origem: padrao | ia | representante | gestor. */
  origem?: string | null;
}
export interface CicloMeta {
  cliente_key: string;
  inicio: string;
  fim: string;
  itens: ItemMetaCiclo[];
}
export interface BaseMetas {
  periodo_inicio: string;
  periodo_fim: string;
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
  } | null;
}

/**
 * Precedência entre a planilha-base e as metas oficiais dos ciclos nas competências da planilha.
 * - "planilha" (padrão, comportamento atual): nos meses da planilha-base vale só a planilha.
 * - "gestor_vigente": nos meses da planilha, a meta oficial vigente do ciclo prevalece quando a
 *   sua origem está em `origensQuePrevalecem` (padrão: só "gestor"); senão, a planilha.
 * Fora dos meses da planilha, vale o ciclo em qualquer caso. A escolha da regra é decisão de
 * negócio: o padrão não muda o resultado atual.
 */
export type PrecedenciaMetas = "planilha" | "gestor_vigente";
export interface OpcoesMetas {
  precedencia?: PrecedenciaMetas;
  origensQuePrevalecem?: readonly string[];
}

type MotivoSemCiclo = "chave_repetida" | "sem_ciclo" | "ciclos_sobrepostos" | "sem_item";

/** Índice dos ciclos pela chave do cliente, com as mesmas regras de identificação do motor. */
function indiceDeCiclos(
  base: BaseMetas,
  ciclos: CicloMeta[],
  linhas: Pick<LinhaNewline, "razao_social">[],
) {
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
  /** Item oficial vigente (o de maior vigente_desde ≤ competência no único ciclo aplicável). */
  return (
    razao: string,
    familia: string,
    comp: string,
  ): { item: ItemMetaCiclo } | { item: null; motivo: MotivoSemCiclo } => {
    const k = chaveCliente(razao);
    if (repetidos.has(k)) return { item: null, motivo: "chave_repetida" };
    const vigentes = (porCliente.get(k) ?? []).filter(
      (c) => mesISO(c.inicio) <= comp && comp <= mesISO(c.fim),
    );
    if (vigentes.length === 0) return { item: null, motivo: "sem_ciclo" };
    if (vigentes.length > 1) return { item: null, motivo: "ciclos_sobrepostos" };
    let melhor: ItemMetaCiclo | null = null;
    for (const i of vigentes[0].itens) {
      if (famCiclo(i.familia) !== familia || mesISO(i.vigente_desde) > comp) continue;
      if (!melhor || i.vigente_desde > melhor.vigente_desde) melhor = i;
    }
    return melhor ? { item: melhor } : { item: null, motivo: "sem_item" };
  };
}

const metaPositiva = (i: ItemMetaCiclo | null) =>
  i !== null && i.meta_mensal !== null && Number(i.meta_mensal) > 0;

export function criarResolvedorMetas(
  base: BaseMetas,
  ciclos: CicloMeta[],
  linhas: Pick<LinhaNewline, "razao_social">[],
  opcoes: OpcoesMetas = {},
): ResolvedorMetas {
  const baseComps = new Set(competenciasDoPeriodo(base.periodo_inicio, base.periodo_fim));
  const nBase = baseComps.size;
  const itemVigente = indiceDeCiclos(base, ciclos, linhas);
  const prevalecem = new Set(opcoes.origensQuePrevalecem ?? ["gestor"]);

  return (linha, familia, comp) => {
    if (baseComps.has(comp)) {
      if (opcoes.precedencia === "gestor_vigente") {
        const { item } = itemVigente(linha.razao_social, familia, comp);
        if (item && metaPositiva(item) && prevalecem.has(String(item.origem ?? "")))
          return { valor: Number(item.meta_mensal), origem: "ciclo" };
      }
      const m = linha.metas?.[familia];
      if (typeof m === "number" && Number.isFinite(m) && m > 0)
        return {
          valor: base.modalidade === "media" ? m : m / nBase,
          origem: "planilha",
        };
      return null;
    }
    const { item } = itemVigente(linha.razao_social, familia, comp);
    if (!item || !metaPositiva(item)) return null;
    return { valor: Number(item.meta_mensal), origem: "ciclo" };
  };
}

/** Uma meta oficial (do ciclo) que a Performance não usa numa competência, e por quê. */
export interface MetaNaoAplicada {
  cliente_key: string;
  familia: string;
  competencia: string;
  meta_ciclo: number;
  origem: string | null;
  /** Meta da planilha-base na mesma competência (R$/mês), quando houver. */
  meta_planilha: number | null;
  motivo: "planilha_prevalece" | "chave_repetida" | "ciclos_sobrepostos" | "sem_linha";
}

/**
 * Diagnóstico (sem alterar nada): metas oficiais de ciclos com origem em `origens` que ficam fora
 * do cálculo da Performance nas competências informadas, pela regra de precedência escolhida.
 * Ciclos cuja chave não corresponde a nenhuma linha aparecem como "sem_linha".
 */
export function metasDoCicloNaoAplicadas(
  base: BaseMetas,
  ciclos: CicloMeta[],
  linhas: Pick<LinhaNewline, "razao_social" | "metas">[],
  competencias: readonly string[],
  opcoes: OpcoesMetas & { origens?: readonly string[] } = {},
): MetaNaoAplicada[] {
  const origens = new Set(opcoes.origens ?? ["gestor"]);
  const metaDe = criarResolvedorMetas(base, ciclos, linhas, opcoes);
  const porChave = new Map<string, Pick<LinhaNewline, "razao_social" | "metas">[]>();
  for (const l of linhas) {
    const k = chaveCliente(l.razao_social);
    porChave.set(k, [...(porChave.get(k) ?? []), l]);
  }
  const famCiclo = (f: string) =>
    (NEWLINE_FAMILIAS as readonly string[]).includes(f)
      ? familiaDoUpload(base.familias, f as NewlineFamilia)
      : null;
  const out: MetaNaoAplicada[] = [];
  for (const c of ciclos) {
    const k = chaveCliente(c.cliente_key);
    const ls = porChave.get(k) ?? [];
    const comCiclo = ciclos.filter((d) => chaveCliente(d.cliente_key) === k);
    for (const comp of competencias) {
      if (!(mesISO(c.inicio) <= comp && comp <= mesISO(c.fim))) continue;
      const fams = new Set(c.itens.map((i) => i.familia));
      for (const famC of fams) {
        const familia = famCiclo(famC);
        if (!familia) continue;
        let item: ItemMetaCiclo | null = null;
        for (const i of c.itens)
          if (i.familia === famC && mesISO(i.vigente_desde) <= comp)
            if (!item || i.vigente_desde > item.vigente_desde) item = i;
        if (!item || !metaPositiva(item) || !origens.has(String(item.origem ?? ""))) continue;
        const reg = {
          cliente_key: k,
          familia,
          competencia: comp,
          meta_ciclo: Number(item.meta_mensal),
          origem: item.origem ?? null,
        };
        if (ls.length === 0) {
          out.push({ ...reg, meta_planilha: null, motivo: "sem_linha" });
          continue;
        }
        if (ls.length > 1) {
          out.push({ ...reg, meta_planilha: null, motivo: "chave_repetida" });
          continue;
        }
        const vigentes = comCiclo.filter((d) => mesISO(d.inicio) <= comp && comp <= mesISO(d.fim));
        if (vigentes.length > 1) {
          out.push({ ...reg, meta_planilha: null, motivo: "ciclos_sobrepostos" });
          continue;
        }
        const r = metaDe(ls[0], familia, comp);
        if (r?.origem === "ciclo") continue; // aplicada
        out.push({
          ...reg,
          meta_planilha: r?.origem === "planilha" ? r.valor : null,
          motivo: "planilha_prevalece",
        });
      }
    }
  }
  return out;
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
}
export interface LinhaPeriodo {
  ordem: number;
  razao_social: string;
  categoria: string | null;
  status_vinculo: string;
  motivo_vinculo: string;
  /** Códigos de cliente Newline da linha (agrupamento confirmado: todos os cadastros do grupo). */
  cod_clientes: number[];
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
  const atingimento = c.meta !== null && c.meta > 0 ? c.realizado_com_meta / c.meta : null;
  return { ...c, atingimento, farol: atingimento === null ? null : faixaFarol(atingimento) };
}

/** Soma células: o atingimento compara só o realizado que tem meta com a soma dessas metas. */
export function somarCelulas(cs: CelulaPeriodo[], nMeses: number): CelulaPeriodo {
  let real = 0;
  let realComMeta = 0;
  let meta = 0;
  let temMeta = false;
  const origens = new Set<string>();
  for (const c of cs) {
    real += c.realizado;
    if (c.meta !== null) {
      temMeta = true;
      meta += c.meta;
      realComMeta += c.realizado_com_meta;
      if (c.origem_meta) origens.add(c.origem_meta);
    }
  }
  return comAtingimento({
    realizado: arred(real),
    realizado_com_meta: arred(realComMeta),
    meta: temMeta ? arred(meta) : null,
    meses_com_meta: temMeta ? nMeses : 0,
    origem_meta:
      origens.size > 1 || origens.has("mista")
        ? "mista"
        : ((origens.values().next().value as OrigemMeta | undefined) ?? null),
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
      const real = pendente ? 0 : competencias.reduce((s, c) => s + (l.mensal[f]?.[c] ?? 0), 0);
      let meta = 0;
      let meses = 0;
      const origens = new Set<OrigemMeta>();
      for (const c of competencias) {
        const m = metaDe(l, f, c);
        if (!m) continue;
        meta += m.valor;
        meses++;
        origens.add(m.origem);
      }
      const completa = meses === n && n > 0;
      fams[f] = comAtingimento({
        realizado: arred(real),
        realizado_com_meta: completa ? arred(real) : 0,
        meta: completa ? arred(meta) : null,
        meses_com_meta: meses,
        origem_meta: !completa
          ? null
          : origens.size > 1
            ? "mista"
            : ((origens.values().next().value as OrigemMeta | undefined) ?? null),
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
      status_vinculo: l.vinculo.status,
      motivo_vinculo: l.vinculo.motivo,
      cod_clientes: [...l.vinculo.cod_clientes],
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
    });
  };
  const linhas = res.linhas.map((l) => {
    const familias = Object.fromEntries(res.familias.map((f) => [f, cel(l.familias[f])]));
    return {
      ...l,
      familias,
      total: somarCelulas(Object.values(familias), n),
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
      ),
    },
    sigiloso: true,
  };
}
