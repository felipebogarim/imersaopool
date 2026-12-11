// Recomendação (nunca decisão) para um consolidador da Newline com mais de um cadastro faturado, e o
// efeito de cada decisão por representante. A decisão final é sempre do administrador.

export type MembroGrupo = {
  codigo: number;
  razao: string | null;
  cnpj: string | null;
  representante: string | null;
  valor: number;
};

export type GrupoParaDecisao = {
  consolidador: number;
  consolidador_nome: string;
  valor: number;
  impacta_performance: boolean;
  membros: MembroGrupo[];
};

export type Recomendacao = {
  sugestao: "somar" | "individual" | "revisar";
  motivos: string[];
};

const digitos = (c: string | null) => (c ?? "").replace(/\D/g, "");

/**
 * Mesma raiz de CNPJ em todos os cadastros faturados → matriz e filiais: sugere somar. Empresas
 * distintas → sugere decidir individualmente, salvo quando a planilha usa o nome do grupo (a meta pode
 * ter sido dada ao grupo) ou há pessoa física/cadastro sem documento (agência e profissionais
 * associados não são presumidos independentes): aí pede revisão.
 */
export function recomendarAgrupamento(g: GrupoParaDecisao): Recomendacao {
  const faturados = g.membros.filter((m) => m.valor > 0);
  const docs = faturados.map((m) => digitos(m.cnpj));
  const pf = docs.filter((d) => d.length === 11).length;
  const semDoc = docs.filter((d) => d.length !== 11 && d.length !== 14).length;
  const raizes = new Set(docs.filter((d) => d.length === 14).map((d) => d.slice(0, 8)));
  const reps = new Set(faturados.map((m) => m.representante ?? "—"));
  const motivos: string[] = [];
  if (reps.size > 1) motivos.push(`faturamento distribuído entre ${reps.size} representantes`);

  if (pf || semDoc) {
    if (pf) motivos.unshift(`${pf} cadastro(s) de pessoa física no grupo`);
    if (semDoc) motivos.unshift(`${semDoc} cadastro(s) sem CNPJ/CPF válido`);
    motivos.push("agência e profissionais associados não são presumidos independentes");
    return { sugestao: "revisar", motivos };
  }
  if (raizes.size === 1) {
    motivos.unshift(
      `todos os cadastros faturados são da mesma empresa (raiz de CNPJ ${[...raizes][0]})`,
    );
    return { sugestao: "somar", motivos };
  }
  motivos.unshift(`${raizes.size} empresas distintas (raízes de CNPJ diferentes)`);
  if (g.impacta_performance) {
    motivos.push(
      "a planilha tem uma linha com o nome do grupo: confirme se a meta foi dada ao grupo",
    );
    return { sugestao: "revisar", motivos };
  }
  return { sugestao: "individual", motivos };
}

/** Faturamento do grupo por representante do cadastro (o que cada decisão move na Performance). */
export function efeitoPorRepresentante(g: GrupoParaDecisao) {
  const porRep = new Map<string, { valor: number; cadastros: number }>();
  for (const m of g.membros) {
    if (m.valor <= 0) continue;
    const k = m.representante ?? "sem representante";
    const e = porRep.get(k) ?? { valor: 0, cadastros: 0 };
    e.valor += m.valor;
    e.cadastros += 1;
    porRep.set(k, e);
  }
  return [...porRep.entries()]
    .map(([representante, e]) => ({ representante, ...e }))
    .sort((a, b) => b.valor - a.valor);
}
