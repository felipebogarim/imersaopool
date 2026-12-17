// Convite em massa ao representante (área Metas): avalia, por cliente, se o gestor já gravou a
// meta dos 7 portfólios e monta o que falta a partir da sugestão IA. Lógica pura (sem I/O).

import {
  MARCA_IA_CONVITE_MASSA,
  MARCA_MINIMO_MASSA,
  ehMinimoEmMassa,
  metaPorHierarquia,
  registroIa,
  type ItemHierarquia,
} from "@/lib/metas-hierarquia";
import { CANONICAL_FAMILIES, type CanonicalFamily } from "@/lib/client-bi-familias";
import {
  competenciasDoCiclo,
  type GoalsCycle,
  type GoalsState,
} from "@/lib/performance-metas-persistence";

export type BulkRowStatus = {
  rowId: string;
  /** Ciclo de metas já criado (o representante só vê clientes com metas gravadas). */
  temCiclo: boolean;
  /** Portfólios com meta gravada no ciclo vigente. */
  salvas: CanonicalFamily[];
  /** Portfólios ainda sem meta gravada pelo gestor. */
  faltando: CanonicalFamily[];
  /** Dos que faltam, quais já têm sugestão IA registrada. */
  faltandoComIa: CanonicalFamily[];
  /** Falha ao consultar (permissão, vínculo etc.). */
  erro?: string;
};

export type BulkCategoria = "completo" | "parcial" | "pendente" | "erro";

export function bulkRowStatus(rowId: string, state: GoalsState | null): BulkRowStatus {
  if (!state) {
    return {
      rowId,
      temCiclo: false,
      salvas: [],
      faltando: [...CANONICAL_FAMILIES],
      faltandoComIa: [],
    };
  }
  const gravadas = new Set(
    state.items.filter((i) => i.meta_mensal != null).map((i) => i.familia as string),
  );
  const comIa = new Set(
    state.ai_suggestions.filter((s) => s.origem === "modelo").map((s) => s.familia),
  );
  const salvas = CANONICAL_FAMILIES.filter((f) => gravadas.has(f));
  const faltando = CANONICAL_FAMILIES.filter((f) => !gravadas.has(f));
  return {
    rowId,
    temCiclo: state.cycle != null,
    salvas,
    faltando,
    faltandoComIa: faltando.filter((f) => comIa.has(f)),
  };
}

export function bulkCategoria(s: BulkRowStatus): BulkCategoria {
  if (s.erro) return "erro";
  if (s.temCiclo && s.faltando.length === 0) return "completo";
  if (s.salvas.length > 0) return "parcial";
  return "pendente";
}

export type BulkResumo = Record<BulkCategoria, string[]>;

export function bulkResumo(statuses: readonly BulkRowStatus[]): BulkResumo {
  const r: BulkResumo = { completo: [], parcial: [], pendente: [], erro: [] };
  for (const s of statuses) r[bulkCategoria(s)].push(s.rowId);
  return r;
}

/** Metas a gravar com a sugestão IA nos portfólios que faltam (origem "ia"). */
export function aiFillForMissing(state: GoalsState): Array<{
  familia: CanonicalFamily;
  meta_mensal: number;
  origem: "ia";
  comentario_gestor: string;
  referencia: null;
}> {
  const { faltando } = bulkRowStatus("", state);
  const ia = new Map(
    state.ai_suggestions.filter((s) => s.origem === "modelo").map((s) => [s.familia, s]),
  );
  return faltando.flatMap((familia) => {
    const s = ia.get(familia);
    const valor = s == null ? NaN : Number(s.valor);
    if (!Number.isFinite(valor) || valor < 0) return [];
    return [
      {
        familia,
        meta_mensal: valor,
        origem: "ia" as const,
        comentario_gestor: MARCA_IA_CONVITE_MASSA,
        referencia: null,
      },
    ];
  });
}

// ------------------------- Metas mínimas aplicadas em massa -------------------------
// Preenche a META DO GESTOR com o mínimo da tabela "Metas Mínimas" (categoria × portfólio) nos
// portfólios ainda SEM meta gravada. Grava como origem "ia" + esta marca no comentário: conta em
// todos os cálculos, mas a carteira mostra "IA" azul (não o check verde de revisado). Quando o
// gestor salva o painel do cliente, a marca é removida e a meta passa a contar como revisada.

export { MARCA_MINIMO_MASSA };

type ItemMeta = {
  familia: string;
  meta_mensal: number | null;
  origem?: string | null;
  comentario_gestor?: string | null;
  vigente_desde?: string | null;
};

export const ehMetaMinimaMassa = (i: Pick<ItemMeta, "origem" | "comentario_gestor">) =>
  ehMinimoEmMassa(i);

/** Comentário a gravar quando o gestor salva o painel: a marca de massa sai (vira revisada). */
export const comentarioRevisado = (c: string) => (c.trim() === MARCA_MINIMO_MASSA ? "" : c);

/**
 * Estado das metas por portfólio pela hierarquia oficial (metas-hierarquia.ts), na competência de
 * referência: a mesma fonte que a Performance aplica. `revisadas` = decisão do gestor (inclui a
 * sugestão do representante adotada); `ia` = sugestão individual da IA registrada, em uso sem
 * revisão (condição válida, revisão facultativa); `iaPainel` = parte de `ia` registrada pelo painel
 * antes de 15/12, quando adotar a IA ainda gravava origem `ia` (a revisão não é comprovável);
 * `emMassa` = mínimo por categoria provisório. Meta padrão não é meta aplicada.
 * Portfólio sem item em vigor na referência considera os itens futuros (ciclo já programado).
 */
export function statusRevisao(
  items: readonly ItemMeta[],
  referencia = "9999-12-01",
): {
  revisadas: number;
  ia: number;
  iaPainel: number;
  emMassa: number;
} {
  const porFamilia = new Map<string, ItemHierarquia[]>();
  for (const i of items) {
    const l = porFamilia.get(i.familia) ?? [];
    // Sem data de vigência (estado local do painel): vale desde sempre.
    l.push({ ...i, vigente_desde: i.vigente_desde || "0000-01-01" });
    porFamilia.set(i.familia, l);
  }
  let revisadas = 0;
  let ia = 0;
  let iaPainel = 0;
  let emMassa = 0;
  for (const lista of porFamilia.values()) {
    const m = metaPorHierarquia(lista, referencia) ?? metaPorHierarquia(lista, "9999-12-01");
    if (!m) continue;
    if (m.fonte === "gestor") revisadas += 1;
    else if (m.fonte === "minimo_massa") emMassa += 1;
    else if (m.fonte === "ia") {
      ia += 1;
      if (registroIa(m.item) === "painel") iaPainel += 1;
    }
  }
  return { revisadas, ia, iaPainel, emMassa };
}

const categoriaDe = (c: string | null | undefined) => {
  const n = (c ?? "").trim().toLowerCase();
  return n === "silver" || n === "gold" || n === "black" ? n : null;
};

/** Metas a gravar: mínimo da categoria nos portfólios sem meta revisada (nunca sobrescreve revisão). */
export function minimosParaFaltantes(
  state: Pick<GoalsState, "items" | "agendadas"> | null,
  categoria: string | null | undefined,
  minimos: ReadonlyArray<{ categoria: string; familia: string; minimo: number }>,
): Array<{
  familia: CanonicalFamily;
  meta_mensal: number;
  origem: "ia";
  comentario_gestor: string;
  referencia: null;
}> {
  const cat = categoriaDe(categoria);
  if (!cat) return [];
  // Só meta REVISADA (gravada pelo gestor/representante/IA aceita) é preservada; portfólio sem
  // meta gravada (exibindo apenas a meta padrão do upload) ou com mínimo em massa anterior recebe
  // o mínimo atual da tabela.
  const definidas = new Set(
    [...(state?.items ?? []), ...(state?.agendadas ?? [])]
      .filter((i) => i.meta_mensal != null && !ehMetaMinimaMassa(i as ItemMeta))
      .map((i) => i.familia),
  );
  return CANONICAL_FAMILIES.flatMap((familia) => {
    if (definidas.has(familia)) return [];
    const m = minimos.find((x) => x.categoria.toLowerCase() === cat && x.familia === familia);
    if (!m || !Number.isFinite(m.minimo) || m.minimo <= 0) return [];
    return [
      {
        familia,
        meta_mensal: m.minimo,
        origem: "ia" as const,
        comentario_gestor: MARCA_MINIMO_MASSA,
        referencia: null,
      },
    ];
  });
}

/**
 * Competências em que o mínimo em massa é gravado: a VIGENTE agora (1º mês do ciclo ≥ mês atual),
 * para entrar nos cálculos imediatamente, e o início do próximo semestre se ele já estiver
 * programado (o ciclo futuro já copiou as metas antigas e não herdaria as novas).
 */
export function competenciasMassa(
  cycle: GoalsCycle | null,
  proximo: GoalsCycle | null,
  today = new Date(),
): string[] {
  const { meses } = competenciasDoCiclo(cycle, proximo, today);
  const atual = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
  const vigente = meses.find((m) => m >= atual) ?? meses[meses.length - 1];
  const out = [vigente];
  if (cycle && proximo && proximo.inicio > vigente) out.push(proximo.inicio);
  return out;
}

type CicloRevisao = { inicio: string; fim: string; items: readonly ItemMeta[] };

/**
 * Revisão do cliente considerando TODOS os ciclos ainda em vigor (vigente + futuros), e não só o
 * de início mais recente: um semestre futuro criado antes das revisões pode ter só parte dos
 * portfólios, enquanto as demais metas revisadas estão no ciclo vigente (o painel mostra ambas).
 * Sem ciclo em vigor, usa o último. Por portfólio vale a versão mais recente entre os ciclos.
 */
export function statusRevisaoCliente(
  ciclos: readonly CicloRevisao[],
  today = new Date(),
): ReturnType<typeof statusRevisao> {
  if (!ciclos.length) return { revisadas: 0, ia: 0, iaPainel: 0, emMassa: 0 };
  const mesAtual = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
  const emVigor = ciclos.filter((c) => c.fim >= mesAtual);
  const usados = emVigor.length
    ? emVigor
    : [ciclos.reduce((a, b) => (b.inicio > a.inicio ? b : a))];
  return statusRevisao(
    usados.flatMap((c) => c.items),
    mesAtual,
  );
}
