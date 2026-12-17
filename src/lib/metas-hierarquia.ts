// Hierarquia oficial das metas (17/12/2026). Lógica pura, usada pela Performance (meta aplicada) e
// pelos indicadores do módulo Metas (check verde / IA), para os dois mostrarem a mesma fonte.
//
// Para cada cliente, família e competência, dentro do ciclo vigente:
//   1. decisão do gestor: item `gestor` (inclui sugestão da IA adotada no painel desde 15/12) ou
//      `representante` (sugestão do representante adotada e gravada pelo gestor; o representante não
//      grava itens, só performance_goal_rep_suggestions);
//   2. sugestão individual da IA registrada como item (`ia`): painel ou convite em massa. Vale sem
//      revisão; a revisão do gestor é facultativa;
//   3. mínimo por categoria aplicado em massa (`ia` + marca): referência provisória;
//   4. na Performance, item padrão já salvo no ciclo, quando não há fonte superior;
//      os indicadores de revisão do Metas não contam o padrão como revisão.
// Em cada nível vale a versão mais recente já em vigor no mês (vigente_desde <= mês): uma revisão
// vale a partir da sua competência e os meses anteriores mantêm a meta que valia. Uma sugestão
// posterior nunca substitui uma decisão do gestor em vigor. Sugestões apenas geradas
// (performance_goal_ai_suggestions) não são itens e não entram.

export const MARCA_MINIMO_MASSA =
  "Meta mínima da categoria aplicada em massa (aguardando revisão).";
/** Comentário gravado pelo convite em massa ao representante (aiFillForMissing). */
export const MARCA_IA_CONVITE_MASSA = "Sugestão IA aceita no convite em massa ao representante.";

/** Nível do item na hierarquia. */
export type ClasseMeta = "gestor" | "ia" | "minimo_massa" | "padrao";
/** Fonte da meta aplicada (o que a Performance usa). */
export type FonteMeta = ClasseMeta;
/** Registro da sugestão de IA: o estado de revisão não é comprovável para `ia_painel`. */
export type RegistroIa = "painel" | "convite_massa";

export type ItemHierarquia = {
  vigente_desde: string;
  meta_mensal: number | string | null;
  origem?: string | null;
  comentario_gestor?: string | null;
};

const comentario = (i: Pick<ItemHierarquia, "comentario_gestor">) =>
  (i.comentario_gestor ?? "").trim();

export const ehMinimoEmMassa = (i: Pick<ItemHierarquia, "origem" | "comentario_gestor">) =>
  i.origem === "ia" && comentario(i) === MARCA_MINIMO_MASSA;

export function classeDoItem(i: Pick<ItemHierarquia, "origem" | "comentario_gestor">): ClasseMeta {
  if (i.origem === "gestor" || i.origem === "representante") return "gestor";
  if (i.origem === "ia") return ehMinimoEmMassa(i) ? "minimo_massa" : "ia";
  return "padrao";
}

/** Como a sugestão de IA foi registrada (só para itens de classe `ia`). */
export function registroIa(i: Pick<ItemHierarquia, "comentario_gestor">): RegistroIa {
  return comentario(i).startsWith("Sugestão IA aceita no convite em massa")
    ? "convite_massa"
    : "painel";
}

const ORDEM: readonly FonteMeta[] = ["gestor", "ia", "minimo_massa"];
const mes = (d: string) => `${d.slice(0, 7)}-01`;

/**
 * Meta aplicada no mês pela hierarquia. `itens` são os do ciclo vigente (uma família). Itens sem
 * valor (meta_mensal null) não são decisão e são ignorados. O valor devolvido pode ser 0: decisão
 * do gestor de meta zero (não recai na IA); quem consome trata <= 0 como sem meta.
 * incluirPadraoSalvo é usado pela Performance para um padrão registrado no próprio ciclo.
 */
export function metaPorHierarquia<T extends ItemHierarquia>(
  itens: readonly T[],
  competencia: string,
  opcoes?: { incluirPadraoSalvo?: boolean },
): { item: T; fonte: FonteMeta; valor: number } | null {
  const m = mes(competencia);
  const vigentes = itens.filter((i) => i.meta_mensal !== null && mes(i.vigente_desde) <= m);
  for (const fonte of opcoes?.incluirPadraoSalvo ? [...ORDEM, "padrao" as const] : ORDEM) {
    const doNivel = vigentes
      .filter((i) => classeDoItem(i) === fonte && (fonte !== "padrao" || i.origem === "padrao"))
      .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde));
    const [item, outra] = doNivel;
    // Duas versões do mesmo nível no mesmo mês (o banco impede no mesmo ciclo): sem meta, sem palpite.
    if (item && outra && mes(item.vigente_desde) === mes(outra.vigente_desde)) return null;
    if (item) {
      const valor = Number(item.meta_mensal);
      return { item, fonte, valor: Number.isFinite(valor) ? valor : 0 };
    }
  }
  return null;
}
