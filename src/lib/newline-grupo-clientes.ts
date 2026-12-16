import { cadastroCorporativo } from "./newline-performance";
import { reconciliarPorConsolidador } from "./newline-reconciliacao";

export type CadastroNewline = {
  codigo: number | string;
  razao: string | null;
  cnpj: string | null;
  consolidador: number | string | null;
  consolidador_nome: string | null;
  categoria?: string | null;
  grupo?: string | null;
  corporativo?: boolean | null;
};
export type DecisaoGrupo = {
  cod_cliente: number | string;
  agrupamento: string | null;
  observacao?: string | null;
};
export type ClientePool = {
  codigo_erp: string | null;
  cod_representante: string | null;
  representative_id: string | null;
};
export type RepresentanteCodigo = { cod_representante: number | string; nome: string | null };
export type RepresentanteCadastro = { id: string; nome: string | null };
export type GrupoComMembros = {
  membros?: {
    codigo: number | string;
    representante: string | null;
    valor?: number | null;
    /** Parte do faturamento de cada representante registrado na nota (null = sem representante). */
    por_representante?:
      | { cod_representante: number | string | null; valor: number | string }[]
      | null;
  }[];
};
/** Parte do faturamento corporativo atribuída ao representante da nota. */
export type ParteRepresentanteGrupo = {
  cod_representante: number | null;
  representante: string;
  valor: number;
};
export type LinhaGrupoCliente = {
  codigo: string;
  razao: string;
  cnpj: string;
  consolidador: string;
  grupo: string;
  representantes: string[];
  /** Categoria do cadastro no ERP (Black, Gold, Silver, Corporativo...). */
  categoria: string;
  /** Cadastro corporativo (grupo ou categoria "Corporativo" no ERP): soma no grupo, identificado. */
  corporativo: boolean;
  /** Cadastros corporativos do mesmo consolidador. */
  corporativosNoGrupo: number;
  /** Faturamento oficial desde ago/2025 (só cadastros de consolidadores com 2+ cadastros). */
  valor: number | null;
  /** Divisão do faturado por representante da nota; null quando a consulta ainda não a traz. */
  porRepresentante: ParteRepresentanteGrupo[] | null;
  membros: number;
  observacao: string | null;
};
const chave = (x: unknown) => String(x ?? "").trim();
const nomeDoRepresentante = (cod: number | null, nomes: ReadonlyMap<string, string | null>) =>
  cod == null ? "Sem representante" : nomes.get(String(cod))?.trim() || `Representante ${cod}`;

/**
 * Composição dos consolidadores do ERP (somente consulta): o código consolidador define o grupo e a
 * Performance soma todos os cadastros dele; não há decisão de agrupamento. Nada é deduzido por nome.
 */
export function montarGruposClientes(
  cadastros: CadastroNewline[],
  decisoes: DecisaoGrupo[],
  clientes: ClientePool[],
  codigos: RepresentanteCodigo[],
  reps: RepresentanteCadastro[],
  grupos: GrupoComMembros[],
): LinhaGrupoCliente[] {
  const nomes = new Map(codigos.map((r) => [chave(r.cod_representante), r.nome]));
  const nomesId = new Map(reps.map((r) => [r.id, r.nome]));
  const porCliente = new Map<string, Set<string>>();
  function acrescentar(codigo: unknown, nome: string | null | undefined) {
    if (!nome?.trim()) return;
    const k = chave(codigo),
      lista = porCliente.get(k) ?? new Set<string>();
    lista.add(nome.trim());
    porCliente.set(k, lista);
  }
  for (const c of clientes)
    acrescentar(
      c.codigo_erp,
      nomes.get(chave(c.cod_representante)) ?? nomesId.get(c.representative_id ?? ""),
    );
  for (const g of grupos) for (const c of g.membros ?? []) acrescentar(c.codigo, c.representante);
  const valores = new Map<string, number>();
  const partes = new Map<string, ParteRepresentanteGrupo[]>();
  for (const g of grupos)
    for (const c of g.membros ?? []) {
      if (c.valor != null) valores.set(chave(c.codigo), Number(c.valor));
      if (Array.isArray(c.por_representante))
        partes.set(
          chave(c.codigo),
          c.por_representante.map((p) => {
            const cod = p.cod_representante == null ? null : Number(p.cod_representante);
            return {
              cod_representante: cod,
              representante: nomeDoRepresentante(cod, nomes),
              valor: Number(p.valor),
            };
          }),
        );
    }
  const corporativos = new Map<string, number>();
  for (const c of cadastros) {
    if (!cadastroCorporativo(c)) continue;
    const k = chave(c.consolidador) || chave(c.codigo);
    corporativos.set(k, (corporativos.get(k) ?? 0) + 1);
  }
  const observacoes = new Map(decisoes.map((d) => [chave(d.cod_cliente), d.observacao ?? null]));
  const totais = new Map<string, number>();
  for (const c of cadastros) {
    const k = chave(c.consolidador) || chave(c.codigo);
    totais.set(k, (totais.get(k) ?? 0) + 1);
  }
  return cadastros
    .map<LinhaGrupoCliente>((c) => {
      const codigo = chave(c.codigo),
        consolidador = chave(c.consolidador) || codigo;
      return {
        codigo,
        razao: c.razao ?? "",
        cnpj: c.cnpj ?? "",
        consolidador,
        grupo: c.consolidador_nome ?? "",
        representantes: [...(porCliente.get(codigo) ?? [])].sort((a, b) =>
          a.localeCompare(b, "pt-BR"),
        ),
        categoria: c.categoria ?? "",
        corporativo: cadastroCorporativo(c),
        corporativosNoGrupo: corporativos.get(consolidador) ?? 0,
        valor: valores.get(codigo) ?? null,
        porRepresentante: partes.get(codigo) ?? null,
        membros: totais.get(consolidador) ?? 1,
        observacao: observacoes.get(codigo) ?? null,
      };
    })
    .sort(
      (a, b) =>
        a.consolidador.localeCompare(b.consolidador, "pt-BR", { numeric: true }) ||
        (a.codigo === a.consolidador
          ? -1
          : b.codigo === b.consolidador
            ? 1
            : a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })),
    );
}

export type ConsolidadorComposicao = {
  codigo: string;
  nome: string;
  membros: LinhaGrupoCliente[];
  corporativos: number;
  valor: number;
  valorCorporativo: number;
  representantes: string[];
  /**
   * Faturado do grupo dividido pelo representante da nota (Performance comercial) e a conferência
   * de que as partes somam o total corporativo. null quando a consulta ainda não traz a divisão.
   */
  porRepresentante: ParteRepresentanteGrupo[] | null;
  reconciliado: boolean | null;
};

/** Agrupa as linhas por código consolidador (só consolidadores com 2 ou mais cadastros). */
export function consolidadoresDe(linhas: readonly LinhaGrupoCliente[]): ConsolidadorComposicao[] {
  const mapa = new Map<string, LinhaGrupoCliente[]>();
  for (const l of linhas) mapa.set(l.consolidador, [...(mapa.get(l.consolidador) ?? []), l]);
  return [...mapa]
    .filter(([, ms]) => ms.length > 1)
    .map(([codigo, ms]) => ({
      codigo,
      nome: ms[0].grupo || ms.find((m) => m.codigo === codigo)?.razao || `Consolidador ${codigo}`,
      membros: [...ms].sort(
        (a, b) =>
          Number(b.codigo === codigo) - Number(a.codigo === codigo) ||
          (b.valor ?? 0) - (a.valor ?? 0),
      ),
      corporativos: ms.filter((m) => m.corporativo).length,
      valor: ms.reduce((t, m) => t + (m.valor ?? 0), 0),
      valorCorporativo: ms.filter((m) => m.corporativo).reduce((t, m) => t + (m.valor ?? 0), 0),
      representantes: [...new Set(ms.flatMap((m) => m.representantes))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
      ...divisaoPorRepresentante(ms),
    }))
    .sort(
      (a, b) => b.valor - a.valor || a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
    );
}

function divisaoPorRepresentante(
  ms: readonly LinhaGrupoCliente[],
): Pick<ConsolidadorComposicao, "porRepresentante" | "reconciliado"> {
  if (ms.some((m) => (m.valor ?? 0) !== 0 && !m.porRepresentante))
    return { porRepresentante: null, reconciliado: null };
  const nomes = new Map<number | null, string>();
  const notas = ms.flatMap((m) =>
    (m.porRepresentante ?? []).map((p) => {
      nomes.set(p.cod_representante, p.representante);
      return { consolidador: 0, cod_representante: p.cod_representante, valor: p.valor };
    }),
  );
  const r = reconciliarPorConsolidador(notas).get(0);
  const total = Math.round(ms.reduce((t, m) => t + (m.valor ?? 0), 0) * 100);
  return {
    porRepresentante: (r?.partes ?? []).map((p) => ({
      cod_representante: p.cod_representante,
      representante: nomes.get(p.cod_representante) ?? "",
      valor: p.valor,
    })),
    reconciliado: Math.round((r?.soma_partes ?? 0) * 100) === total,
  };
}
