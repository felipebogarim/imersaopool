import { useQueryClient } from "@tanstack/react-query";
// Aba "Representantes": vínculo dos códigos de representação da Newline com os representantes do
// PoolFlux. Vínculos automáticos só existem quando inequívocos; o resto é escolhido e confirmado aqui.
// Carteiras internas, atendimento direto e funcionários ficam separados e não recebem pessoa.
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  brl,
  CRITERIO_LABEL,
  mensagemErro,
  rpc,
  TIPO_LABEL,
  type Overview,
  type RepNewline,
  type RepPoolFlux,
  type TipoCodigo,
} from "./newline-admin";
import { invalidarPerformanceNewline } from "@/lib/performance-newline-cliente";

export function NewlineRepresentantes(props: {
  ov: Overview | null;
  reps: RepPoolFlux[];
  onChange: () => void;
}) {
  const { ov, reps, onChange } = props;
  const lista = ov?.representantes_newline ?? [];
  const comerciais = lista.filter((r) => (r.tipo ?? "representante") === "representante");
  const pendentes = comerciais.filter((r) => !r.representative_id);
  const vinculados = comerciais.filter((r) => r.representative_id);
  const naoComerciais = lista.filter((r) => (r.tipo ?? "representante") !== "representante");
  const usados = new Set(vinculados.map((r) => r.representative_id));
  const soma = (l: RepNewline[]) => l.reduce((a, r) => a + (r.valor ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <Resumo titulo="Pendentes de vínculo" n={pendentes.length} valor={soma(pendentes)} alerta />
        <Resumo titulo="Vinculados" n={vinculados.length} valor={soma(vinculados)} />
        <Resumo
          titulo="Carteiras internas, direto e funcionários"
          n={naoComerciais.length}
          valor={soma(naoComerciais)}
        />
      </div>
      <Bloco
        titulo="Pendentes de vínculo"
        vazio="Todos os representantes comerciais estão vinculados."
        linhas={pendentes}
        reps={reps}
        usados={usados}
        onChange={onChange}
      />
      <Bloco
        titulo="Vinculados"
        vazio="Nenhum vínculo ainda."
        linhas={vinculados}
        reps={reps}
        usados={usados}
        onChange={onChange}
      />
      <Bloco
        titulo="Carteiras internas, atendimento direto e funcionários (sem pessoa)"
        vazio="Nenhum código não comercial."
        linhas={naoComerciais}
        reps={reps}
        usados={usados}
        onChange={onChange}
      />
    </div>
  );
}

function Resumo(p: { titulo: string; n: number; valor: number; alerta?: boolean }) {
  return (
    <div className={`border rounded-md p-3 ${p.alerta && p.n ? "border-destructive" : ""}`}>
      <div className="text-xs text-muted-foreground">{p.titulo}</div>
      <div className="font-semibold">
        {p.n} códigos · {brl(p.valor)}
      </div>
    </div>
  );
}

function Bloco(props: {
  titulo: string;
  vazio: string;
  linhas: RepNewline[];
  reps: RepPoolFlux[];
  usados: Set<string | null>;
  onChange: () => void;
}) {
  const { titulo, vazio, linhas, reps, usados, onChange } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nome na Newline</TableHead>
              <TableHead className="text-right">Clientes</TableHead>
              <TableHead className="text-right">Faturado (todo o período)</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Representante PoolFlux</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((r) => (
              <Linha
                key={r.cod_representante}
                r={r}
                reps={reps}
                usados={usados}
                onChange={onChange}
              />
            ))}
            {!linhas.length && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                  {vazio}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Linha(props: {
  r: RepNewline;
  reps: RepPoolFlux[];
  usados: Set<string | null>;
  onChange: () => void;
}) {
  const { r, reps, usados, onChange } = props;
  const queryClient = useQueryClient();
  const [escolha, setEscolha] = useState<string>("");
  const [ocupado, setOcupado] = useState(false);
  const tipo = (r.tipo ?? "representante") as TipoCodigo;
  const comercial = tipo === "representante";
  const nomeVinculado = reps.find((p) => p.id === r.representative_id)?.nome;

  const executar = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setOcupado(true);
    try {
      await rpc(fn, args);
      invalidarPerformanceNewline(queryClient);
      toast.success(ok);
      setEscolha("");
      onChange();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <TableRow>
      <TableCell>{r.cod_representante}</TableCell>
      <TableCell className="min-w-56">{r.nome}</TableCell>
      <TableCell className="text-right">{r.clientes ?? "—"}</TableCell>
      <TableCell className="text-right whitespace-nowrap">{brl(r.valor)}</TableCell>
      <TableCell>
        <Select
          value={tipo}
          disabled={ocupado}
          onValueChange={(v) =>
            void executar(
              "newline_set_rep_tipo",
              { _cod_representante: r.cod_representante, _tipo: v },
              "Classificação salva",
            )
          }
        >
          <SelectTrigger className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(TIPO_LABEL) as TipoCodigo[]).map((t) => (
              <SelectItem key={t} value={t}>
                {TIPO_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {r.tipo_definido_por === "manual" && (
          <div className="text-[11px] text-muted-foreground mt-1">definido pelo administrador</div>
        )}
      </TableCell>
      <TableCell className="min-w-72">
        {!comercial ? (
          <span className="text-xs text-muted-foreground">
            Não é ligado a pessoa. O faturamento fica no total da empresa.
          </span>
        ) : r.representative_id ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{nomeVinculado ?? r.representative_id}</span>
            <Badge variant="outline">{CRITERIO_LABEL[r.criterio ?? "manual"] ?? r.criterio}</Badge>
            {r.criterio !== "manual" && (
              <Button
                size="sm"
                variant="outline"
                disabled={ocupado}
                onClick={() =>
                  void executar(
                    "newline_set_rep_map",
                    {
                      _cod_representante: r.cod_representante,
                      _representative_id: r.representative_id,
                      _ativo: true,
                    },
                    "Vínculo confirmado",
                  )
                }
              >
                Confirmar
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={ocupado}
              onClick={() =>
                void executar(
                  "newline_set_rep_map",
                  {
                    _cod_representante: r.cod_representante,
                    _representative_id: r.representative_id,
                    _ativo: false,
                  },
                  "Vínculo desfeito",
                )
              }
            >
              Desvincular
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={escolha} onValueChange={setEscolha} disabled={ocupado}>
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Escolha o representante" />
              </SelectTrigger>
              <SelectContent>
                {reps.map((p) => (
                  <SelectItem key={p.id} value={p.id} disabled={usados.has(p.id)}>
                    {p.nome}
                    {usados.has(p.id) ? " (já vinculado)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              disabled={!escolha || ocupado}
              onClick={() =>
                void executar(
                  "newline_set_rep_map",
                  {
                    _cod_representante: r.cod_representante,
                    _representative_id: escolha,
                    _ativo: true,
                  },
                  "Vínculo confirmado",
                )
              }
            >
              Confirmar vínculo
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
