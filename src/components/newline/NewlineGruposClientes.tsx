import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CabecalhoFiltroColuna,
  filtroColunaAtivo,
  itemPassaFiltroColuna,
  type ColunaFiltroConfig,
  type EstadoFiltroColuna,
} from "@/components/newline/CabecalhoFiltroColuna";
import { listarGruposClientes } from "@/lib/newline-grupo-clientes.functions";
import type { LinhaGrupoCliente } from "@/lib/newline-grupo-clientes";

const LINHAS_VAZIAS: LinhaGrupoCliente[] = [];

export function BadgeCorporativo() {
  return (
    <span className="inline-flex items-center rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-900 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200">
      Corporativo
    </span>
  );
}

const tipo = (l: LinhaGrupoCliente) => (l.corporativo ? "Corporativo" : "Não corporativo");
const cnpj = (v: string) => {
  const d = v.replace(/\D/g, "");
  return d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : v || "—";
};

type ColunaFiltro =
  | "razao"
  | "codigo"
  | "cnpj"
  | "grupo"
  | "consolidador"
  | "representante"
  | "categoria"
  | "corporativo"
  | "observacao";

const COLUNAS: (ColunaFiltroConfig<LinhaGrupoCliente> & { key: ColunaFiltro })[] = [
  {
    key: "razao",
    label: "Cliente, razão social",
    valores: (l) => [l.razao || "—"],
    textoBusca: (l) => l.razao || "",
  },
  {
    key: "codigo",
    label: "Código ERP",
    numeric: true,
    valores: (l) => [l.codigo || "—"],
    textoBusca: (l) => l.codigo || "",
  },
  {
    key: "cnpj",
    label: "CNPJ",
    valores: (l) => [cnpj(l.cnpj)],
    textoBusca: (l) => `${cnpj(l.cnpj)} ${l.cnpj}`,
  },
  {
    key: "grupo",
    label: "Grupo / consolidador",
    valores: (l) => [l.grupo || "—"],
    textoBusca: (l) => l.grupo || "",
  },
  {
    key: "consolidador",
    label: "Código consolidador",
    numeric: true,
    valores: (l) => [l.consolidador || "—"],
    textoBusca: (l) => l.consolidador || "",
  },
  {
    key: "representante",
    label: "Representante responsável",
    valores: (l) => (l.representantes.length ? l.representantes : ["Não informado"]),
    textoBusca: (l) => (l.representantes.length ? l.representantes.join(" ") : "Não informado"),
  },
  {
    key: "categoria",
    label: "Categoria ERP",
    valores: (l) => [l.categoria || "—"],
    textoBusca: (l) => l.categoria || "",
  },
  {
    key: "corporativo",
    label: "Venda corporativa",
    valores: (l) => [tipo(l)],
    textoBusca: (l) => tipo(l),
  },
  {
    key: "observacao",
    label: "Observações",
    valores: (l) => [l.observacao || "—"],
    textoBusca: (l) => l.observacao || "",
  },
];

type FiltrosColunas = Partial<Record<ColunaFiltro, EstadoFiltroColuna>>;

export function NewlineGruposClientes() {
  const [filtros, setFiltros] = useState<FiltrosColunas>({});
  const [colunaAberta, setColunaAberta] = useState<ColunaFiltro | null>(null);
  const [pagina, setPagina] = useState(0);
  const q = useQuery({
    queryKey: ["newline-grupos-clientes"],
    queryFn: () => listarGruposClientes(),
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
  const linhas = q.isError ? LINHAS_VAZIAS : (q.data?.linhas ?? LINHAS_VAZIAS);

  const filtradas = useMemo(
    () =>
      linhas.filter((l) => COLUNAS.every((col) => itemPassaFiltroColuna(l, col, filtros[col.key]))),
    [linhas, filtros],
  );

  const linhasParaColunaAberta = useMemo(() => {
    if (!colunaAberta) return LINHAS_VAZIAS;
    return linhas.filter((l) =>
      COLUNAS.every(
        (col) => col.key === colunaAberta || itemPassaFiltroColuna(l, col, filtros[col.key]),
      ),
    );
  }, [linhas, filtros, colunaAberta]);

  const qtdFiltrosAtivos = COLUNAS.filter((c) => filtroColunaAtivo(filtros[c.key])).length;
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / 50));
  const pag = Math.min(pagina, totalPaginas - 1);
  const mostradas = filtradas.slice(pag * 50, (pag + 1) * 50);

  function atualizarFiltro(col: ColunaFiltro, proximo: EstadoFiltroColuna | undefined) {
    setFiltros((atual) => {
      const copia = { ...atual };
      if (proximo) copia[col] = proximo;
      else delete copia[col];
      return copia;
    });
    setPagina(0);
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Grupo de clientes</h2>
            <p className="text-sm text-muted-foreground">
              Consulta dos cadastros por código consolidador do ERP. A Performance soma todos os
              cadastros do consolidador; os corporativos entram no total e ficam identificados.
              Clique no título de qualquer coluna para filtrar ou buscar digitando.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {qtdFiltrosAtivos > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFiltros({});
                  setPagina(0);
                }}
              >
                <X className="mr-1.5 h-3.5 w-3.5" />
                Limpar filtros ({qtdFiltrosAtivos})
              </Button>
            )}
            <Button variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
              {q.isFetching ? "Atualizando…" : "Atualizar dados"}
            </Button>
          </div>
        </div>
        {q.data?.aviso && (
          <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
            {q.data.aviso}
          </p>
        )}
        {q.isError && (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível carregar os clientes:{" "}
            {q.error instanceof Error ? q.error.message : "erro de consulta"}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {filtradas.length.toLocaleString("pt-BR")} de {linhas.length.toLocaleString("pt-BR")}{" "}
          cadastros · Os dados são atualizados automaticamente enquanto esta aba estiver aberta.
        </p>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[1200px] text-sm">
          <thead className="bg-muted text-left">
            <tr>
              {COLUNAS.map((col) => (
                <CabecalhoFiltroColuna
                  key={col.key}
                  col={col}
                  aberto={colunaAberta === col.key}
                  onOpenChange={(open) => setColunaAberta(open ? col.key : null)}
                  filtro={filtros[col.key]}
                  itensBase={colunaAberta === col.key ? linhasParaColunaAberta : LINHAS_VAZIAS}
                  onChange={(proximo) => atualizarFiltro(col.key, proximo)}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {q.isLoading ? (
              <tr>
                <td colSpan={COLUNAS.length} className="p-8 text-center">
                  Carregando clientes…
                </td>
              </tr>
            ) : !q.isError && mostradas.length === 0 ? (
              <tr>
                <td colSpan={COLUNAS.length} className="p-8 text-center text-muted-foreground">
                  Nenhum cadastro encontrado.
                </td>
              </tr>
            ) : (
              mostradas.map((l, i) => (
                <tr
                  key={l.codigo}
                  className={`${l.membros > 1 ? "bg-sky-500/[0.04]" : ""} ${i === 0 || mostradas[i - 1]?.consolidador !== l.consolidador ? "border-t-2 border-border" : "border-t border-border/40"}`}
                >
                  <td className="px-3 py-2 font-medium">{l.razao || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{l.codigo}</td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">{cnpj(l.cnpj)}</td>
                  <td className="px-3 py-2">
                    {l.grupo || "—"}
                    {l.membros > 1 && (
                      <span className="ml-2 text-xs text-primary">{l.membros} cadastros</span>
                    )}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{l.consolidador || "—"}</td>
                  <td className="px-3 py-2">
                    {l.representantes.length ? (
                      l.representantes.join(" / ")
                    ) : (
                      <span className="text-muted-foreground">Não informado</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{l.categoria || "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {l.corporativo ? (
                      <BadgeCorporativo />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 min-w-[200px]">
                    {l.observacao || <span className="text-muted-foreground">—</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-3 text-sm">
        <Button variant="outline" size="sm" disabled={pag === 0} onClick={() => setPagina(pag - 1)}>
          Anterior
        </Button>
        <span>
          Página {pag + 1} de {totalPaginas}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={pag + 1 >= totalPaginas}
          onClick={() => setPagina(pag + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
