// Aba "Agrupamentos": consolidadores da Newline com mais de um cadastro. A decisão (somar o grupo ou
// usar só o cadastro individual) vale para as próximas gerações da Performance; os itens originais
// continuam guardados, então dá para mudar de ideia e gerar de novo.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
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
import { brl, mensagemErro, normBusca, rpc, type Overview } from "./newline-admin";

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
const cnpjFmt = (c: string | null) =>
  c && c.length === 14
    ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`
    : (c ?? "—");

export function NewlineAgrupamentos({ ov }: { ov: Overview | null }) {
  const [cod, setCod] = useState<string>("todos");
  const [somentePendentes, setSomentePendentes] = useState(true);
  const [somenteImpacto, setSomenteImpacto] = useState(false);
  const [busca, setBusca] = useState("");
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);
  const [salvando, setSalvando] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const d = (await rpc("newline_consolidadores", {
        _cod_representante: cod === "todos" ? null : Number(cod),
        _somente_pendentes: somentePendentes,
      })) as Grupo[];
      setGrupos(d ?? []);
    } catch (e) {
      setErro(mensagemErro(e));
      setGrupos([]);
    }
  }, [cod, somentePendentes]);
  useEffect(() => {
    setGrupos(null);
    void carregar();
  }, [carregar]);

  const visiveis = useMemo(() => {
    const q = normBusca(busca);
    return (grupos ?? []).filter(
      (g) =>
        (!somenteImpacto || g.impacta_performance) &&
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
  }, [grupos, busca, somenteImpacto]);
  const totalVisivel = visiveis.reduce((a, g) => a + g.valor, 0);

  const decidir = async (g: Grupo, agrupamento: Grupo["agrupamento"]) => {
    setSalvando(g.consolidador);
    try {
      await rpc("newline_set_client_link", {
        _cod_cliente: g.consolidador,
        _status: agrupamento === "pendente" ? "pendente" : "confirmada",
        _agrupamento: agrupamento,
        _client_id: null,
        _observacao: null,
      });
      toast.success(
        `${g.consolidador_nome}: ${DECISAO[agrupamento]}. Vale na próxima geração da Performance (sincronização ou "Gerar versão Newline").`,
      );
      void carregar();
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
        </div>
        <p className="text-xs text-muted-foreground">
          A composição exibida é a atual da Newline. Confirme como grupo só quando ela corresponder
          à composição usada nas planilhas. Enquanto estiver pendente, a linha da Performance com o
          nome do grupo fica sem realizado, e os códigos do grupo não entram em nenhuma outra linha.
          Grupos marcados como "linha de planilha" afetam a Performance hoje.
        </p>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {erro && <p className="text-sm text-destructive px-6 pb-4">{erro}</p>}
        {grupos === null ? (
          <p className="text-sm text-muted-foreground px-6 pb-4">Carregando agrupamentos…</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Consolidador</TableHead>
                <TableHead className="text-right">Clientes</TableHead>
                <TableHead className="text-right">Faturado (todo o período)</TableHead>
                <TableHead>Representantes</TableHead>
                <TableHead>Decisão</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((g) => (
                <Fragment key={g.consolidador}>
                  <TableRow>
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
                      <TableCell colSpan={6} className="bg-muted/30">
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
                  <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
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
      </CardContent>
    </Card>
  );
}
