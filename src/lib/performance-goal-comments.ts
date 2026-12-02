// Comentários por portfólio do painel de METAS (tabela `performance_goal_comments`).
// Um comentário vigente por cliente × portfólio; os substituídos formam o histórico.

export const COMMENT_CONTEXTS = [
  "imersao_campo",
  "entrevista_rep",
  "visita_cliente",
  "reuniao_interna",
  "outro",
] as const;
export type CommentContext = (typeof COMMENT_CONTEXTS)[number];

export const COMMENT_CONTEXT_LABEL: Record<CommentContext, string> = {
  imersao_campo: "Imersão em campo",
  entrevista_rep: "Entrevista com rep",
  visita_cliente: "Visita ao cliente",
  reuniao_interna: "Reunião interna",
  outro: "Outro",
};

export type GoalComment = {
  id: string;
  familia: string;
  contexto: CommentContext;
  comentario: string;
  /** Quem levantou a informação (informado na tela). */
  inputado_por: string;
  /** Data do input (AAAA-MM-DD). */
  data_input: string;
  author_id: string;
  author_name: string | null;
  created_at: string;
  edited_at: string | null;
  edited_by_name: string | null;
  replaced_at: string | null;
};

/** Separa o comentário vigente do portfólio e o histórico (mais recente primeiro). */
export function commentsForFamily(
  list: GoalComment[],
  familia: string,
): { vigente: GoalComment | null; historico: GoalComment[] } {
  const doPortfolio = list
    .filter((c) => c.familia === familia)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    vigente: doPortfolio.find((c) => !c.replaced_at) ?? null,
    historico: doPortfolio.filter((c) => !!c.replaced_at),
  };
}

export function formatCommentDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** AAAA-MM-DD → DD/MM/AAAA, sem fuso (data pura). */
export function formatInputDate(value: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}

/** Hoje em AAAA-MM-DD no fuso local. */
export function todayInputDate(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
