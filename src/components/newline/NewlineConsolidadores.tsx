import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BadgeCorporativo } from "@/components/newline/NewlineGruposClientes";
import { listarGruposClientes } from "@/lib/newline-grupo-clientes.functions";
import { consolidadoresDe, type ConsolidadorComposicao } from "@/lib/newline-grupo-clientes";

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

/**
 * Consulta da composição dos consolidadores do ERP. Somente leitura: o consolidador define o grupo
 * automaticamente e não há decisão de somar ou separar cadastros.
 */
export function NewlineConsolidadores() {
  const [busca, setBusca] = useState("");
  const [somenteCorporativo, setSomenteCorporativo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["newline-grupos-clientes"],
    queryFn: () => listarGruposClientes(),
    refetchOnWindowFocus: true,
  });
  const todos = useMemo(() => consolidadoresDe(q.data?.linhas ?? []), [q.data]);
  const visiveis = useMemo(() => {
    const t = norm(busca);
    const digitos = busca.replace(/\D/g, "");
    return todos.filter(
      (g) =>
        (!somenteCorporativo || g.corporativos > 0) &&
        (!t ||
          g.codigo === busca.trim() ||
          norm(g.nome).includes(t) ||
          g.membros.some(
            (m) =>
              m.codigo === busca.trim() ||
              norm(m.razao).includes(t) ||
              (digitos.length >= 8 && m.cnpj.includes(digitos)),
          )),
    );
  }, [todos, busca, somenteCorporativo]);
  const comCorporativo = todos.filter((g) => g.corporativos > 0).length;

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold">Composição dos consolidadores</h2>
            <p className="text-sm text-muted-foreground">
              Faturamento corporativo: todas as notas do grupo oficial do ERP (código consolidador),
              de qualquer representante. Na Performance, cada nota conta para o representante
              registrado nela, e as metas ficam com o representante do ciclo. Ao abrir um grupo, a
              divisão por representante mostra que as partes somam o total. Vendas de cadastros
              corporativos entram no total e ficam identificadas. Esta tela é só de consulta.
            </p>
          </div>
          <Button variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
            {q.isFetching ? "Atualizando…" : "Atualizar dados"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, código ou CNPJ"
            className="max-w-sm"
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={somenteCorporativo}
              onChange={(e) => setSomenteCorporativo(e.target.checked)}
            />
            Só com venda corporativa ({comCorporativo})
          </label>
        </div>
        {q.isError && (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível carregar os consolidadores:{" "}
            {q.error instanceof Error ? q.error.message : "erro de consulta"}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {visiveis.length.toLocaleString("pt-BR")} de {todos.length.toLocaleString("pt-BR")}{" "}
          consolidadores com 2 ou mais cadastros · faturamento oficial desde ago/2025
        </p>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-muted text-left">
            <tr>
              <th className="w-8 px-3 py-2" />
              <th className="px-3 py-2">Consolidador</th>
              <th className="px-3 py-2 text-right">Cadastros</th>
              <th className="px-3 py-2 text-right">Corporativos</th>
              <th className="px-3 py-2 text-right">Faturado</th>
              <th className="px-3 py-2 text-right">Parte corporativa</th>
              <th className="px-3 py-2">Representantes</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center">
                  Carregando consolidadores…
                </td>
              </tr>
            ) : visiveis.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-muted-foreground">
                  Nenhum consolidador encontrado.
                </td>
              </tr>
            ) : (
              visiveis.map((g) => (
                <Fragment key={g.codigo}>
                  <tr
                    className="cursor-pointer border-t hover:bg-muted/40"
                    onClick={() => setAberto(aberto === g.codigo ? null : g.codigo)}
                  >
                    <td className="px-3 py-2">
                      {aberto === g.codigo ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{g.nome}</span>{" "}
                      <span className="text-xs text-muted-foreground tabular-nums">{g.codigo}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{g.membros.length}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {g.corporativos || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{brl(g.valor)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {g.valorCorporativo > 0 ? (
                        brl(g.valorCorporativo)
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {g.representantes.join(" / ") || (
                        <span className="text-muted-foreground">Não informado</span>
                      )}
                    </td>
                  </tr>
                  {aberto === g.codigo &&
                    g.membros.map((m) => (
                      <tr key={m.codigo} className="border-t border-border/40 bg-muted/20">
                        <td />
                        <td className="px-3 py-1.5 pl-6">
                          {m.razao || "—"}{" "}
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {m.codigo}
                            {m.codigo === g.codigo ? " · consolidador" : ""}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-right text-xs">{m.categoria || "—"}</td>
                        <td className="px-3 py-1.5 text-right">
                          {m.corporativo ? <BadgeCorporativo /> : null}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {m.valor ? (
                            brl(m.valor)
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td />
                        <td className="px-3 py-1.5 text-xs">{m.representantes.join(" / ")}</td>
                      </tr>
                    ))}
                  {aberto === g.codigo && (
                    <tr className="border-t border-border/40 bg-muted/20">
                      <td />
                      <td colSpan={6} className="px-3 py-2 pl-6 text-xs">
                        <DivisaoPorRepresentante g={g} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Parte do faturado do grupo que cabe a cada representante da nota (Performance comercial). */
function DivisaoPorRepresentante({ g }: { g: ConsolidadorComposicao }) {
  if (!g.porRepresentante)
    return (
      <span className="text-muted-foreground">
        Divisão por representante indisponível: falta aplicar o SQL pendente
        20261216210000_newline_consolidadores_por_representante.
      </span>
    );
  return (
    <div className="space-y-1">
      <div className="font-medium">Faturado por representante da nota (Performance)</div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {g.porRepresentante.map((p) => (
          <li key={String(p.cod_representante)} className="tabular-nums">
            {p.representante}: {brl(p.valor)}
          </li>
        ))}
      </ul>
      {g.reconciliado ? (
        <div className="text-emerald-700 dark:text-emerald-400">
          Reconciliado: as partes somam o total corporativo de {brl(g.valor)}.
        </div>
      ) : (
        <div role="alert" className="text-destructive">
          As partes não somam o total corporativo de {brl(g.valor)}: verifique o faturamento.
        </div>
      )}
    </div>
  );
}
