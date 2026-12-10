// Aba "Execuções": pede atualização manual ou reprocessamento de competências (o worker do VPS
// atende a fila) e mostra o registro de cada execução: início, fim, contagens, erros e resultado.
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { dt, fimDoMes, mensagemErro, mes, mesRelativo, rpc } from "./newline-admin";

export type Run = {
  id: string;
  tipo: string;
  status: string;
  competencia_inicio: string;
  competencia_fim: string;
  cod_representante: number | null;
  solicitado_em: string;
  iniciado_em: string | null;
  finalizado_em: string | null;
  linhas_lidas: number | null;
  itens_gravados: number | null;
  itens_alterados: number | null;
  itens_ausentes: number | null;
  uploads_regenerados: number | null;
  erros: string[];
};

const STATUS_RUN: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  sucesso: "default",
  parcial: "secondary",
  erro: "destructive",
  solicitada: "outline",
  executando: "outline",
};
const TIPO_RUN: Record<string, string> = {
  automatica: "Automática",
  manual: "Atualização manual",
  reprocessamento: "Reprocessamento",
  homologacao: "Homologação",
  carga_completa: "Carga histórica completa",
};

export function NewlineExecucoes(props: { runs: Run[]; pendente: boolean; onChange: () => void }) {
  const { runs, pendente, onChange } = props;
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [enviando, setEnviando] = useState(false);

  const pedir = async (tipo: string, inicio: string, fimData: string) => {
    setEnviando(true);
    try {
      await rpc("newline_request_sync", { _tipo: tipo, _inicio: inicio, _fim: fimData });
      toast.success("Execução solicitada. O worker do VPS a processa na próxima rodada.");
      onChange();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  };
  const bloqueado = enviando || pendente;
  const fimEfetivo = fim || ini;
  const periodoInvalido = !ini || fimEfetivo < ini;

  return (
    <Card>
      <CardHeader className="space-y-3">
        <CardTitle className="text-base">Execuções</CardTitle>
        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <Button
            disabled={bloqueado}
            onClick={() => void pedir("manual", `${mesRelativo(-1)}-01`, fimDoMes(mesRelativo(0)))}
          >
            Atualizar agora (mês anterior e atual)
          </Button>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted-foreground">
              De
              <Input
                type="month"
                className="w-40"
                value={ini}
                onChange={(e) => setIni(e.target.value)}
              />
            </label>
            <label className="text-xs text-muted-foreground">
              Até (opcional)
              <Input
                type="month"
                className="w-40"
                value={fim}
                onChange={(e) => setFim(e.target.value)}
              />
            </label>
            <Button
              variant="outline"
              disabled={bloqueado || periodoInvalido}
              onClick={() => void pedir("reprocessamento", `${ini}-01`, fimDoMes(fimEfetivo))}
            >
              Reprocessar competências
            </Button>
          </div>
        </div>
        {pendente && (
          <p className="text-xs text-muted-foreground">
            Há uma execução pendente ou em andamento. Novos pedidos ficam disponíveis quando ela
            terminar.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          O reprocessamento lê de novo a origem no período, atualiza itens alterados e marca como
          ausentes (sem apagar) os que sumiram. Até 13 meses por pedido.
        </p>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Competências</TableHead>
              <TableHead>Início</TableHead>
              <TableHead>Fim</TableHead>
              <TableHead className="text-right">Linhas lidas</TableHead>
              <TableHead className="text-right">Novos</TableHead>
              <TableHead className="text-right">Alterados</TableHead>
              <TableHead className="text-right">Ausentes</TableHead>
              <TableHead className="text-right">Uploads</TableHead>
              <TableHead>Erros</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">
                  {TIPO_RUN[r.tipo] ?? r.tipo}
                  {r.cod_representante ? ` · rep ${r.cod_representante}` : ""}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_RUN[r.status] ?? "outline"}>{r.status}</Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {mes(r.competencia_inicio)} → {mes(r.competencia_fim)}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {dt(r.iniciado_em ?? r.solicitado_em)}
                </TableCell>
                <TableCell className="whitespace-nowrap">{dt(r.finalizado_em)}</TableCell>
                <TableCell className="text-right">
                  {r.linhas_lidas?.toLocaleString("pt-BR") ?? "—"}
                </TableCell>
                <TableCell className="text-right">
                  {r.itens_gravados?.toLocaleString("pt-BR") ?? "—"}
                </TableCell>
                <TableCell className="text-right">
                  {r.itens_alterados?.toLocaleString("pt-BR") ?? "—"}
                </TableCell>
                <TableCell className="text-right">{r.itens_ausentes ?? "—"}</TableCell>
                <TableCell className="text-right">{r.uploads_regenerados ?? "—"}</TableCell>
                <TableCell className="text-xs max-w-80 truncate" title={(r.erros ?? []).join("\n")}>
                  {(r.erros ?? []).join("; ") || "—"}
                </TableCell>
              </TableRow>
            ))}
            {!runs.length && (
              <TableRow>
                <TableCell colSpan={11} className="text-center text-sm text-muted-foreground">
                  Nenhuma execução registrada.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
