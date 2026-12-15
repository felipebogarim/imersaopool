// Aba "Agrupamentos": consolidadores da Newline com mais de um cadastro. A decisão (somar o grupo ou
// usar só o cadastro individual) vale para as próximas gerações da Performance; os itens originais
// continuam guardados, então dá para mudar de ideia e gerar de novo.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { salvarAgrupamentoNewline } from "@/lib/newline-agrupamento.functions";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  efeitoPorRepresentante,
  recomendarAgrupamento,
  type Recomendacao,
} from "@/lib/newline-agrupamento-recomendacao";
import { brl, mensagemErro, normBusca, rpc, type Overview } from "./newline-admin";
import { invalidarPerformanceNewline } from "@/lib/performance-newline-cliente";

type Membro = {
  codigo: number;
  razao: string | null;
  fantasia: string | null;
  cnpj: string | null;
  status: string | null;
  representante: string | null;
  valor: number;
};
type Grupo = {
  consolidador: number;
  consolidador_nome: string;
  agrupamento: "pendente" | "grupo_confirmado" | "individual_confirmado";
  decidido_em: string | null;
  n_clientes: number;
  n_com_faturamento: number;
  valor: number;
  representantes: number[] | null;
  impacta_performance: boolean;
  membros: Membro[];
};

const DECISAO: Record<Grupo["agrupamento"], string> = {
  pendente: "Pendente",
  grupo_confirmado: "Grupo somado",
  individual_confirmado: "Só o cadastro individual",
};
const SUGESTAO: Record<Recomendacao["sugestao"], { texto: string; classe: string }> = {
  somar: { texto: "Sugere somar", classe: "bg-emerald-50 text-emerald-800 border-emerald-300" },
  individual: { texto: "Sugere individual", classe: "bg-sky-50 text-sky-800 border-sky-300" },
  revisar: { texto: "Revisar", classe: "bg-amber-50 text-amber-900 border-amber-300" },
};
type FiltroRecomendacao = "todos" | "somar" | "revisar";
const FILTRO_RECOMENDACAO: { v: FiltroRecomendacao; l: string }[] = [
  { v: "todos", l: "Todas as recomendações" },
  { v: "somar", l: "Sugere somar" },
  { v: "revisar", l: "Revisar" },
];
type Lote = { decisao: "grupo_confirmado" | "individual_confirmado"; grupos: Grupo[] };

const cnpjFmt = (c: string | null) =>
  c && c.length === 14
    ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`
    : (c ?? "—");

export function NewlineAgrupamentos({ ov }: { ov: Overview | null }) {
  const queryClient = useQueryClient();
  const salvarAgrupamento = useServerFn(salvarAgrupamentoNewline);
  // Agrupamento confirmado vale em todas as telas do período (Performance, BI, Metas, Visão 2).
  const atualizarDesempenho = () => invalidarPerformanceNewline(queryClient);
  const [cod, setCod] = useState<string>("todos");
  const [somentePendentes, setSomentePendentes] = useState(true);
  const [somenteImpacto, setSomenteImpacto] = useState(false);
  const [filtroRec, setFiltroRec] = useState<FiltroRecomendacao>("todos");
  const [busca, setBusca] = useState("");
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);
  const [salvando, setSalvando] = useState<number | null>(null);
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [lote, setLote] = useState<Lote | null>(null);
  const [aplicandoLote, setAplicandoLote] = useState(false);

  // A consulta agrega o faturamento: cada combinação de filtros é buscada uma vez por abertura da aba
  // (cache), uma requisição por vez, e respostas de filtros já trocados são descartadas. "Atualizar" e
  // as decisões invalidam o cache.
  const cache = useRef(new Map<string, Grupo[]>());
  const emCurso = useRef<string | null>(null);
  const chave = `${cod}|${somentePendentes}`;
  const chaveAtual = useRef(chave);
  chaveAtual.current = chave;
  const carregar = useCallback(
    async (forcar = false) => {
      const k = `${cod}|${somentePendentes}`;
      const guardado = cache.current.get(k);
      if (guardado && !forcar) {
        setErro(null);
        setGrupos(guardado);
        return;
      }
      if (emCurso.current === k) return;
      emCurso.current = k;
      setErro(null);
      try {
        const d = ((await rpc("newline_consolidadores", {
          _cod_representante: cod === "todos" ? null : Number(cod),
          _somente_pendentes: somentePendentes,
        })) ?? []) as Grupo[];
        cache.current.set(k, d);
        if (chaveAtual.current === k) setGrupos(d);
      } catch (e) {
        if (chaveAtual.current === k) {
          const msg = mensagemErro(e);
          setErro(
            /statement timeout|canceling statement/i.test(msg)
              ? "A consulta de agrupamentos excedeu o tempo do banco. Tente novamente em instantes; se persistir, aplique a versão otimizada da consulta (supabase/sql-pendente)."
              : msg,
          );
          setGrupos([]);
        }
      } finally {
        if (emCurso.current === k) emCurso.current = null;
      }
    },
    [cod, somentePendentes],
  );
  const recarregar = useCallback(() => {
    cache.current.clear();
    void carregar(true);
  }, [carregar]);
  useEffect(() => {
    setGrupos(cache.current.get(chave) ?? null);
    setSelecionados(new Set());
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chave deriva dos mesmos filtros
  }, [carregar]);

  const recomendacoes = useMemo(
    () => new Map((grupos ?? []).map((g) => [g.consolidador, recomendarAgrupamento(g)])),
    [grupos],
  );
  const visiveis = useMemo(() => {
    const q = normBusca(busca);
    // ordem de impacto financeiro: maior faturamento primeiro
    return [...(grupos ?? [])]
      .sort((a, b) => b.valor - a.valor)
      .filter(
        (g) =>
          (!somenteImpacto || g.impacta_performance) &&
          (filtroRec === "todos" || recomendacoes.get(g.consolidador)?.sugestao === filtroRec) &&
          (!q ||
            normBusca(g.consolidador_nome).includes(q) ||
            String(g.consolidador) === q ||
            g.membros.some(
              (m) =>
                String(m.codigo) === q ||
                (m.cnpj ?? "").includes(q.replace(/\D/g, "") || "#") ||
                normBusca(m.razao).includes(q) ||
                normBusca(m.fantasia).includes(q),
            )),
      );
  }, [grupos, busca, somenteImpacto, filtroRec, recomendacoes]);
  const totalVisivel = visiveis.reduce((a, g) => a + g.valor, 0);
  const escolhidos = visiveis.filter((g) => selecionados.has(g.consolidador));
  // Seleção em lote só alcança pendentes: decisões já tomadas não mudam por seleção em massa
  // (cada uma continua podendo ser reaberta na própria linha).
  const pendentesVisiveis = visiveis.filter((g) => g.agrupamento === "pendente");
  const alternar = (c: number) =>
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  // Lote: uma chamada por grupo, em sequência, sem repetição automática em caso de erro.
  const aplicarLote = async (l: Lote) => {
    setAplicandoLote(true);
    const falhas: string[] = [];
    for (const g of l.grupos) {
      try {
        await salvarAgrupamento({ data: { consolidador: g.consolidador, agrupamento: l.decisao } });
      } catch (e) {
        falhas.push(`${g.consolidador_nome}: ${mensagemErro(e)}`);
      }
    }
    setAplicandoLote(false);
    setSelecionados(new Set());
    const ok = l.grupos.length - falhas.length;
    if (ok) {
      void atualizarDesempenho();
      toast.success(`${ok} grupo(s): ${DECISAO[l.decisao]}. Versões salvas exigem nova geração.`);
    }
    if (falhas.length) toast.error(`Não aplicado em ${falhas.length}: ${falhas.join("; ")}`);
    recarregar();
  };

  const decidir = async (g: Grupo, agrupamento: Grupo["agrupamento"]) => {
    setSalvando(g.consolidador);
    try {
      await salvarAgrupamento({ data: { consolidador: g.consolidador, agrupamento } });
      void atualizarDesempenho();
      toast.success(
        `${g.consolidador_nome}: ${DECISAO[agrupamento]}. Versões salvas exigem nova geração.`,
      );
      recarregar();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setSalvando(null);
    }
  };

  return (
    <Card>
      <CardHeader className="space-y-3">
        <CardTitle className="text-base">Consolidadores com mais de um cadastro</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={cod} onValueChange={setCod}>
            <SelectTrigger className="w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os representantes</SelectItem>
              {(ov?.representantes_newline ?? []).map((r) => (
                <SelectItem key={r.cod_representante} value={String(r.cod_representante)}>
                  {r.cod_representante} · {r.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            className="w-72"
            placeholder="Buscar nome, código ERP ou CNPJ"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <Select value={filtroRec} onValueChange={(v) => setFiltroRec(v as FiltroRecomendacao)}>
            <SelectTrigger className="w-56" aria-label="Filtrar por recomendação">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTRO_RECOMENDACAO.map((f) => (
                <SelectItem key={f.v} value={f.v}>
                  {f.l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={somentePendentes}
              onChange={(e) => setSomentePendentes(e.target.checked)}
            />
            Só pendentes
          </label>
          <label className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={somenteImpacto}
              onChange={(e) => setSomenteImpacto(e.target.checked)}
            />
            Só os que são linha de planilha
          </label>
          <Button size="sm" variant="outline" onClick={recarregar}>
            Atualizar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          A composição exibida é a atual da Newline. Confirme como grupo só quando ela corresponder
          à composição usada nas planilhas. Enquanto estiver pendente, a linha da Performance com o
          nome do grupo fica sem realizado, e os códigos do grupo não entram em nenhuma outra linha.
          Grupos marcados como "linha de planilha" afetam a Performance hoje. A recomendação é só
          uma orientação (raiz de CNPJ, pessoa física, linha de planilha): a decisão é sua.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            {escolhidos.length} selecionado(s) · {brl(escolhidos.reduce((a, g) => a + g.valor, 0))}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={!pendentesVisiveis.length || aplicandoLote}
            onClick={() => setSelecionados(new Set(pendentesVisiveis.map((g) => g.consolidador)))}
          >
            Selecionar todos os filtrados ({pendentesVisiveis.length} pendente
            {pendentesVisiveis.length === 1 ? "" : "s"})
          </Button>
          <Button
            size="sm"
            disabled={!escolhidos.length || aplicandoLote}
            onClick={() => setLote({ decisao: "grupo_confirmado", grupos: escolhidos })}
          >
            Somar selecionados
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!escolhidos.length || aplicandoLote}
            onClick={() => setLote({ decisao: "individual_confirmado", grupos: escolhidos })}
          >
            Individual para selecionados
          </Button>
          {!!escolhidos.length && (
            <Button size="sm" variant="ghost" onClick={() => setSelecionados(new Set())}>
              Limpar seleção
            </Button>
          )}
          {aplicandoLote && <span className="text-muted-foreground">aplicando…</span>}
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {erro && <p className="text-sm text-destructive px-6 pb-4">{erro}</p>}
        {grupos === null ? (
          <p className="text-sm text-muted-foreground px-6 pb-4">Carregando agrupamentos…</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todos os pendentes visíveis"
                    checked={
                      escolhidos.length > 0 && escolhidos.length === pendentesVisiveis.length
                    }
                    onChange={(e) =>
                      setSelecionados(
                        e.target.checked
                          ? new Set(pendentesVisiveis.map((g) => g.consolidador))
                          : new Set(),
                      )
                    }
                  />
                </TableHead>
                <TableHead>Consolidador</TableHead>
                <TableHead className="text-right">Clientes</TableHead>
                <TableHead className="text-right">Faturado (todo o período)</TableHead>
                <TableHead>Representantes</TableHead>
                <TableHead>Recomendação</TableHead>
                <TableHead>Decisão</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((g) => (
                <Fragment key={g.consolidador}>
                  <TableRow>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${g.consolidador_nome}`}
                        checked={selecionados.has(g.consolidador)}
                        onChange={() => alternar(g.consolidador)}
                      />
                    </TableCell>
                    <TableCell className="min-w-64">
                      <button
                        type="button"
                        className="text-left hover:underline"
                        onClick={() => setAberto(aberto === g.consolidador ? null : g.consolidador)}
                      >
                        <span className="font-medium">{g.consolidador_nome}</span>
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          · cód. {g.consolidador} {aberto === g.consolidador ? "▴" : "▾"}
                        </span>
                      </button>
                      {g.impacta_performance && (
                        <Badge variant="secondary" className="ml-2">
                          linha de planilha
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {g.n_clientes}
                      <span className="text-xs text-muted-foreground">
                        {" "}
                        ({g.n_com_faturamento} com NF)
                      </span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">{brl(g.valor)}</TableCell>
                    <TableCell className="text-xs">{(g.representantes ?? []).join(", ")}</TableCell>
                    <TableCell>
                      {(() => {
                        const r = recomendacoes.get(g.consolidador);
                        return r ? (
                          <Badge
                            variant="outline"
                            className={SUGESTAO[r.sugestao].classe}
                            title={r.motivos.join("; ")}
                          >
                            {SUGESTAO[r.sugestao].texto}
                          </Badge>
                        ) : null;
                      })()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={g.agrupamento === "pendente" ? "destructive" : "outline"}>
                        {DECISAO[g.agrupamento]}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap space-x-1">
                      <Button
                        size="sm"
                        disabled={
                          salvando === g.consolidador || g.agrupamento === "grupo_confirmado"
                        }
                        onClick={() => void decidir(g, "grupo_confirmado")}
                      >
                        Somar grupo
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          salvando === g.consolidador || g.agrupamento === "individual_confirmado"
                        }
                        onClick={() => void decidir(g, "individual_confirmado")}
                      >
                        Individual
                      </Button>
                      {g.agrupamento !== "pendente" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={salvando === g.consolidador}
                          onClick={() => void decidir(g, "pendente")}
                        >
                          Reabrir
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                  {aberto === g.consolidador && (
                    <TableRow>
                      <TableCell colSpan={8} className="bg-muted/30 space-y-2">
                        <div className="text-sm space-y-1 px-2 pt-1">
                          <div>
                            <b>Recomendação:</b>{" "}
                            {
                              SUGESTAO[recomendacoes.get(g.consolidador)?.sugestao ?? "revisar"]
                                .texto
                            }{" "}
                            — {recomendacoes.get(g.consolidador)?.motivos.join("; ")}
                          </div>
                          <div>
                            <b>Efeito por representante</b> (faturamento dos cadastros do grupo):{" "}
                            {efeitoPorRepresentante(g)
                              .map(
                                (e) =>
                                  `${e.representante}: ${brl(e.valor)} em ${e.cadastros} cadastro(s)`,
                              )
                              .join(" · ") || "—"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Somar: o faturamento de todos os cadastros do grupo, de cada
                            representante, entra na linha da planilha com o nome do grupo (
                            {brl(g.valor)} no total). Individual: só o cadastro com o mesmo nome no
                            PoolFlux entra na linha; os demais ficam fora dela. Pendente: a linha
                            fica sem atingimento ("Consolidador pendente").
                          </div>
                        </div>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Código ERP</TableHead>
                              <TableHead>CNPJ</TableHead>
                              <TableHead>Razão social</TableHead>
                              <TableHead>Fantasia</TableHead>
                              <TableHead>Situação</TableHead>
                              <TableHead>Representante</TableHead>
                              <TableHead className="text-right">Faturado</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {g.membros.map((m) => (
                              <TableRow key={m.codigo}>
                                <TableCell>{m.codigo}</TableCell>
                                <TableCell className="whitespace-nowrap">
                                  {cnpjFmt(m.cnpj)}
                                </TableCell>
                                <TableCell>{m.razao ?? "—"}</TableCell>
                                <TableCell>{m.fantasia ?? "—"}</TableCell>
                                <TableCell>{m.status === "A" ? "ativo" : "inativo"}</TableCell>
                                <TableCell className="text-xs">{m.representante ?? "—"}</TableCell>
                                <TableCell className="text-right whitespace-nowrap">
                                  {brl(m.valor)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
              {!visiveis.length && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-sm text-muted-foreground">
                    Nenhum agrupamento com estes filtros.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
        {grupos !== null && (
          <p className="text-xs text-muted-foreground px-6 py-3">
            {visiveis.length} grupos · {brl(totalVisivel)} faturados nestes grupos
          </p>
        )}
        <AlertDialog open={!!lote} onOpenChange={(o) => !o && setLote(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {lote ? DECISAO[lote.decisao] : ""} para {lote?.grupos.length} grupo(s)?
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm">
                  <p>
                    Faturamento envolvido:{" "}
                    {brl((lote?.grupos ?? []).reduce((a, g) => a + g.valor, 0))}. A decisão vale nas
                    próximas gerações da Performance; os itens originais ficam guardados e cada
                    grupo pode ser reaberto.
                  </p>
                  {(() => {
                    const alvo = lote?.decisao === "grupo_confirmado" ? "somar" : "individual";
                    const divergentes = (lote?.grupos ?? []).filter(
                      (g) => recomendacoes.get(g.consolidador)?.sugestao !== alvo,
                    );
                    return divergentes.length ? (
                      <p className="font-medium text-amber-800">
                        {divergentes.length} grupo(s) com recomendação diferente desta decisão:{" "}
                        {divergentes
                          .slice(0, 8)
                          .map((g) => g.consolidador_nome)
                          .join(", ")}
                        {divergentes.length > 8 ? "…" : ""}
                      </p>
                    ) : null;
                  })()}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  const l = lote;
                  setLote(null);
                  if (l) void aplicarLote(l);
                }}
              >
                Confirmar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
