import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useIsMasterAdmin } from "@/hooks/use-is-admin";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  salvarAgrupamentoNewline,
  salvarObservacaoGrupoCliente,
} from "@/lib/newline-agrupamento.functions";
import { invalidarPerformanceNewline } from "@/lib/performance-newline-cliente";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listarGruposClientes } from "@/lib/newline-grupo-clientes.functions";
import type { LinhaGrupoCliente } from "@/lib/newline-grupo-clientes";

const LINHAS_VAZIAS: LinhaGrupoCliente[] = [];

const textos: Record<LinhaGrupoCliente["situacao"], string> = {
  grupo_confirmado: "Grupo confirmado",
  individual_confirmado: "Individual confirmado",
  pendente: "Pendente",
};
const cnpj = (v: string) => {
  const d = v.replace(/\D/g, "");
  return d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : v || "—";
};
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function NewlineGruposClientes() {
  const admin = useIsMasterAdmin();
  const queryClient = useQueryClient();
  const [decisao, setDecisao] = useState<{
    linha: LinhaGrupoCliente;
    valor: LinhaGrupoCliente["situacao"];
  } | null>(null);
  const [nota, setNota] = useState<{ linha: LinhaGrupoCliente; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("todos");
  const [representante, setRepresentante] = useState("todos");
  const [pagina, setPagina] = useState(0);
  const q = useQuery({
    queryKey: ["newline-grupos-clientes"],
    queryFn: () => listarGruposClientes(),
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
  const linhas = q.isError ? LINHAS_VAZIAS : (q.data?.linhas ?? LINHAS_VAZIAS);
  const reps = useMemo(
    () =>
      [...new Set(linhas.flatMap((x) => x.representantes))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [linhas],
  );
  const filtradas = useMemo(() => {
    const termo = fold(busca.trim());
    return linhas.filter(
      (l) =>
        (!termo ||
          fold(
            [
              l.razao,
              l.codigo,
              l.cnpj,
              cnpj(l.cnpj),
              l.grupo,
              l.consolidador,
              ...l.representantes,
            ].join(" "),
          ).includes(termo)) &&
        (status === "todos" || l.situacao === status) &&
        (representante === "todos" || l.representantes.includes(representante)),
    );
  }, [linhas, busca, status, representante]);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / 50));
  const pag = Math.min(pagina, totalPaginas - 1);
  const mostradas = filtradas.slice(pag * 50, (pag + 1) * 50);
  async function confirmarDecisao() {
    if (!decisao) return;
    setSalvando(true);
    try {
      await salvarAgrupamentoNewline({
        data: {
          consolidador: Number(decisao.linha.consolidador),
          agrupamento: decisao.valor,
          agrupamentoAnterior: decisao.linha.situacao,
        },
      });
      invalidarPerformanceNewline(queryClient);
      await q.refetch();
      setDecisao(null);
      toast.success("Decisão de agrupamento salva.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a decisão.");
    } finally {
      setSalvando(false);
    }
  }
  async function salvarNota() {
    if (!nota) return;
    setSalvando(true);
    try {
      await salvarObservacaoGrupoCliente({
        data: {
          codigo: Number(nota.linha.codigo),
          anterior: nota.linha.observacao,
          observacao: nota.texto,
        },
      });
      await q.refetch();
      setNota(null);
      toast.success("Observação salva.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a observação.");
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Grupo de clientes</h2>
            <p className="text-sm text-muted-foreground">
              Cadastros por consolidador e situação do agrupamento na integração Newline.
            </p>
          </div>
          <Button variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
            {q.isFetching ? "Atualizando…" : "Atualizar dados"}
          </Button>
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          <Input
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPagina(0);
            }}
            placeholder="Buscar cliente, CNPJ, código ou grupo"
            aria-label="Buscar cliente, CNPJ, código ou grupo"
          />
          <select
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={representante}
            aria-label="Filtrar por representante"
            onChange={(e) => {
              setRepresentante(e.target.value);
              setPagina(0);
            }}
          >
            <option value="todos">Todos os representantes</option>
            {reps.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={status}
            aria-label="Filtrar por situação"
            onChange={(e) => {
              setStatus(e.target.value);
              setPagina(0);
            }}
          >
            <option value="todos">Todas as situações</option>
            {Object.entries(textos).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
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
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
            <tr>
              {[
                "Cliente, razão social",
                "Código ERP",
                "CNPJ",
                "Grupo / consolidador",
                "Código consolidador",
                "Representante responsável",
                "Situação",
                "Minha decisão",
                "Observações",
              ].map((h) => (
                <th key={h} className="px-3 py-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {q.isLoading ? (
              <tr>
                <td colSpan={9} className="p-8 text-center">
                  Carregando clientes…
                </td>
              </tr>
            ) : !q.isError && mostradas.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-muted-foreground">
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
                  <td className="px-3 py-2 whitespace-nowrap">{textos[l.situacao]}</td>
                  <td className="px-3 py-2">
                    {admin ? (
                      <select
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                        value=""
                        aria-label={`Decisão para ${l.grupo || l.razao}`}
                        onChange={(e) => {
                          const valor = e.target.value as LinhaGrupoCliente["situacao"];
                          if (valor) setDecisao({ linha: l, valor });
                        }}
                      >
                        <option value="">Selecionar…</option>
                        <option value="grupo_confirmado">Confirmar grupo</option>
                        <option value="individual_confirmado">Confirmar individual</option>
                        <option value="pendente">Manter pendente</option>
                      </select>
                    ) : (
                      <span className="text-muted-foreground">Somente administradores</span>
                    )}
                  </td>
                  <td className="px-3 py-2 min-w-[200px]">
                    {l.observacao || <span className="text-muted-foreground">—</span>}
                    {admin && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setNota({ linha: l, texto: l.observacao ?? "" })}
                      >
                        Editar
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Dialog
        open={!!decisao}
        onOpenChange={(open) => {
          if (!open && !salvando) setDecisao(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar decisão de agrupamento</DialogTitle>
          </DialogHeader>
          {decisao && (
            <p className="text-sm">
              Aplicar <strong>{textos[decisao.valor]}</strong> ao consolidador{" "}
              <strong>{decisao.linha.grupo || decisao.linha.consolidador}</strong> (código{" "}
              {decisao.linha.consolidador}, {decisao.linha.membros}{" "}
              {decisao.linha.membros === 1 ? "cadastro" : "cadastros"})? A decisão afeta todas as
              lojas desse consolidador.
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={salvando} onClick={() => setDecisao(null)}>
              Cancelar
            </Button>
            <Button disabled={salvando} onClick={() => void confirmarDecisao()}>
              {salvando ? "Salvando…" : "Confirmar decisão"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!nota}
        onOpenChange={(open) => {
          if (!open && !salvando) setNota(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Observação do cadastro</DialogTitle>
          </DialogHeader>
          {nota && (
            <>
              <p className="text-sm text-muted-foreground">
                {nota.linha.razao} · código {nota.linha.codigo}
              </p>
              <Textarea
                aria-label="Observação"
                maxLength={2000}
                value={nota.texto}
                onChange={(e) => setNota({ ...nota, texto: e.target.value })}
              />
            </>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={salvando} onClick={() => setNota(null)}>
              Cancelar
            </Button>
            <Button disabled={salvando} onClick={() => void salvarNota()}>
              {salvando ? "Salvando…" : "Salvar observação"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
