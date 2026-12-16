export type CadastroNewline = {
  codigo: number | string;
  razao: string | null;
  cnpj: string | null;
  consolidador: number | string | null;
  consolidador_nome: string | null;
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
  membros?: { codigo: number | string; representante: string | null }[];
};
export type LinhaGrupoCliente = {
  codigo: string;
  razao: string;
  cnpj: string;
  consolidador: string;
  grupo: string;
  representantes: string[];
  situacao: "grupo_confirmado" | "individual_confirmado" | "pendente";
  membros: number;
  observacao: string | null;
};
const chave = (x: unknown) => String(x ?? "").trim();

/** Consolida apenas cadastros exatos por código; não deduz decisões nem vínculos por nome. */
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
  const porConsolidador = new Map(decisoes.map((d) => [chave(d.cod_cliente), d.agrupamento]));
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
      const ag = porConsolidador.get(consolidador);
      return {
        codigo,
        razao: c.razao ?? "",
        cnpj: c.cnpj ?? "",
        consolidador,
        grupo: c.consolidador_nome ?? "",
        representantes: [...(porCliente.get(codigo) ?? [])].sort((a, b) =>
          a.localeCompare(b, "pt-BR"),
        ),
        situacao: ag === "grupo_confirmado" || ag === "individual_confirmado" ? ag : "pendente",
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
