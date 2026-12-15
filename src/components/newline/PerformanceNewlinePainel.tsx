import { saldoDaMeta } from "@/lib/newline-valores";
// Performance de representante com fonte Newline: período livre (mês, meses escolhidos, últimos 12
// meses fechados ou intervalo) calculado do faturamento oficial já sincronizado, sem planilha nem escolha de versão.
// O mesmo período alimenta o BI e as exportações (performance-newline-cliente / -adaptador).
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileDown, FileText, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { FarolStatus } from "@/lib/performance-farol";
import { exportPerformanceXlsx } from "@/lib/performance-export";
import { exportPerformanceReport } from "@/lib/performance-report";
import { linhasExportacao, type PeriodoCalculado } from "@/lib/performance-newline-adaptador";
import { carregarPeriodoNewline, chavePeriodo } from "@/lib/performance-newline-cliente";
import { definirPeriodo, mesAtualISO, usePeriodoNewline } from "@/lib/performance-newline-selecao";
import {
  competenciasBloqueadas,
  MOTIVO_BLOQUEIO,
  periodoSugerido,
  faixasBloqueadas,
  rotuloFaixa,
} from "@/lib/performance-newline-bloqueio";
import { rotuloPeriodo } from "@/lib/performance-newline-periodo";
import { PERFORMANCE_BI_KEY } from "@/lib/use-performance-bi";
import { AtualizarDadosNewline, useEstadoAtualizacaoNewline } from "./AtualizarDadosNewline";
import { brl, Celula, Indicador, pct } from "./PerformanceNewlineCelula";
import { PeriodoNewlineFiltro } from "./PeriodoNewlineFiltro";

const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export function PerformanceNewlinePainel({
  repId,
  repNome,
  equipe,
  atualizacao,
  motivoBloqueio,
}: {
  repId: string;
  repNome: string;
  /** Administração/gestão: vê valores em R$ e o botão "Atualizar dados". */
  equipe: boolean;
  atualizacao: "disponivel" | "bloqueada" | "sem_permissao";
  motivoBloqueio: string | null;
}) {
  const qc = useQueryClient();
  const mesAtual = mesAtualISO();
  const periodo = usePeriodoNewline(repId);
  const [modo, setModo] = useState<"percentual" | "realizado" | "completo">("completo");
  const [busca, setBusca] = useState("");

  const q = useQuery({
    queryKey: ["perf-newline-periodo", chavePeriodo(repId, periodo)],
    enabled: !!repId,
    // Enquanto recalcula (troca de período ou atualização), o último resultado válido segue na tela.
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    // Sempre do servidor (o React Query controla o cache): decisões de agrupamento salvas invalidam
    // "perf-newline-periodo" e o novo resultado alimenta o cache lido pelo BI.
    queryFn: () => carregarPeriodoNewline(repId, periodo, true),
    // Competência bloqueada pelo portão de certificação não muda com nova tentativa.
    retry: (n, e) => !competenciasBloqueadas((e as Error).message ?? "") && n < 2,
  });
  const bloqueadas = q.isError ? competenciasBloqueadas((q.error as Error).message ?? "") : null;
  const sugestao = bloqueadas ? periodoSugerido(periodo, bloqueadas, mesAtual) : null;
  // Novo resultado do período (troca de período, atualização ou decisão de agrupamento): o BI e as
  // telas de cliente abertas a partir dele recalculam com os mesmos dados.
  useEffect(() => {
    if (q.dataUpdatedAt) qc.invalidateQueries({ queryKey: [PERFORMANCE_BI_KEY] });
  }, [qc, q.dataUpdatedAt]);
  const d = q.data ?? null;
  const exibindoConsultaAnterior = !!d && (q.isError || q.isPlaceholderData);
  // Troca de período: o resultado do período anterior não é exibido como se fosse do novo (o farol
  // de outro mês piscava na tela antes do aviso de bloqueio).
  const outroPeriodo = q.isPlaceholderData;
  const r = d?.resultado;
  const saldo = r ? saldoDaMeta(r.totais.total.meta, r.totais.total.realizado_com_meta) : null;
  const sigiloso = !equipe || !!(r as { sigiloso?: boolean } | undefined)?.sigiloso;
  const estado = useEstadoAtualizacaoNewline(equipe).estado;
  const divergente =
    !!d?.codRepresentante &&
    estado.fase === "parcial" &&
    estado.representantesDivergentes.includes(d.codRepresentante);

  const linhas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (r?.linhas ?? []).filter((l) => !t || l.razao_social.toLowerCase().includes(t));
  }, [r, busca]);

  function exportar(tipo: "excel" | "relatorio") {
    if (!d || exibindoConsultaAnterior) return;
    const calc = d as unknown as PeriodoCalculado;
    const { rows, rowsRelatorio, totals, atingimento } = linhasExportacao(calc);
    const nome = `performance-${repNome || "rep"}-${d.periodo.rotulo}`;
    if (tipo === "excel")
      exportPerformanceXlsx({
        filename: nome,
        newlineOficial: true,
        exibirRealizadoNewline: !sigiloso,
        representante: repNome,
        periodo: d.periodo.rotulo,
        familias: d.resultado.familias,
        rows,
        totals,
        atingimento,
      });
    else
      exportPerformanceReport({
        representante: repNome,
        periodo: d.periodo.rotulo,
        familias: d.resultado.familias,
        rows: rowsRelatorio,
      });
  }

  return (
    <div className="space-y-4">
      <div className="surface rounded-xl p-4 flex flex-wrap items-end gap-3">
        <PeriodoNewlineFiltro
          periodo={periodo}
          mesAtual={mesAtual}
          repId={repId}
          onChange={(p) => definirPeriodo(repId, p)}
        />
        {!sigiloso && (
          <div className="w-40">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Visualização
            </Label>
            <Select value={modo} onValueChange={(v) => setModo(v as typeof modo)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="completo">Completo</SelectItem>
                <SelectItem value="percentual">Percentual</SelectItem>
                <SelectItem value="realizado">Realizado</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportar("relatorio")}
            disabled={!d || exibindoConsultaAnterior}
          >
            <FileText className="h-4 w-4 mr-1" /> Relatório
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportar("excel")}
            disabled={!d || exibindoConsultaAnterior}
          >
            <FileDown className="h-4 w-4 mr-1" /> Excel
          </Button>
        </div>
        <div className="ml-auto">
          {equipe ? (
            <AtualizarDadosNewline
              podeSolicitar={atualizacao === "disponivel"}
              bloqueio={atualizacao === "bloqueada" ? motivoBloqueio : null}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Dados atualizados em <strong>{dataHora(d?.ultimaAtualizacao)}</strong>
            </p>
          )}
        </div>
      </div>

      {q.isError && bloqueadas && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm space-y-2"
        >
          <div className="flex gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <p className="font-medium">
                Atingimento indisponível para {rotuloPeriodo(periodo)}: nada é estimado antes da
                conciliação.
              </p>
              <ul className="list-disc pl-5">
                {faixasBloqueadas(bloqueadas).map((f) => (
                  <li key={f.inicio}>
                    <strong>{rotuloFaixa(f, mesAtual)}</strong> · {f.rotulo}:{" "}
                    {MOTIVO_BLOQUEIO[f.rotulo]}.
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {sugestao && (
            <Button size="sm" variant="outline" onClick={() => definirPeriodo(repId, sugestao)}>
              Ver {rotuloPeriodo(sugestao)} (já disponível)
            </Button>
          )}
        </div>
      )}
      {q.isError && !bloqueadas && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          Não foi possível calcular a Performance: {(q.error as Error).message}
        </div>
      )}
      {d && !exibindoConsultaAnterior && (d as { previa?: boolean }).previa && (
        <div
          role="status"
          className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm flex gap-2"
        >
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-sky-600" />
          <span>
            <strong>Prévia não certificada:</strong>{" "}
            {rotuloPeriodo({ tipo: "mes", inicio: d.mesAtual, fim: d.mesAtual })} está em andamento.
            Os valores deste mês vêm direto da integração e podem mudar até o fechamento e a
            certificação; não alteram a categoria dos clientes.
          </span>
        </div>
      )}
      {exibindoConsultaAnterior && d && !outroPeriodo && (
        <p role="status" className="rounded-lg border px-4 py-3 text-sm">
          Última consulta conciliada exibida · Newline · {d.periodo.rotulo} · dados atualizados em{" "}
          {dataHora(d.ultimaAtualizacao)}.
        </p>
      )}
      {divergente && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm flex gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />A última atualização não aplicou a
          carteira deste representante em {estado.mesesDivergentes.join(", ")} por divergência: os
          valores exibidos são os últimos conferidos.
        </div>
      )}

      {((!d && q.isLoading) || (outroPeriodo && q.isFetching)) && (
        <div className="surface rounded-xl p-10 flex items-center justify-center text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Calculando a Performance do período…
        </div>
      )}

      {d && r && !outroPeriodo && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {!sigiloso && (
              <Indicador
                rotulo="Realizado atribuído às famílias"
                valor={brl(r.totais.total.realizado)}
                sub={d.periodo.rotulo}
              />
            )}
            {!sigiloso && (
              <Indicador
                rotulo="Meta do período"
                valor={brl(r.totais.total.meta)}
                sub={
                  !saldo
                    ? "Sem meta elegível"
                    : saldo.excedente > 0
                      ? `Excedente: ${brl(saldo.excedente)}`
                      : `Falta para a meta: ${brl(saldo.falta)}`
                }
              />
            )}
            <Indicador
              rotulo="Atingimento"
              valor={pct(r.totais.total.atingimento)}
              farol={r.totais.total.farol as FarolStatus | null}
            />
            <Indicador
              rotulo="Clientes"
              valor={String(r.linhas.length - r.clientes_pendentes)}
              sub={`${r.clientes_sem_meta} sem meta no período`}
            />
            <Indicador
              rotulo="Vínculo pendente"
              valor={String(r.clientes_pendentes)}
              sub={
                d.diagnostico?.total_codigos_pendentes
                  ? `${brl(d.diagnostico.total_codigos_pendentes)} fora dos indicadores`
                  : "fora dos indicadores"
              }
            />
          </div>

          <div className="surface rounded-xl overflow-hidden">
            <div className="px-3 py-3 border-b border-border flex flex-wrap items-center gap-3 justify-between">
              <div className="relative w-full max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder="Buscar razão social…"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {d.periodo.rotulo} · faturamento oficial Newline
                {q.isFetching ? " · atualizando…" : ""}. Metas: ciclos do módulo Metas.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="text-left px-3 py-2">Cliente</th>
                    <th className="text-left px-2 py-2">Categoria</th>
                    {r.familias.map((f) => (
                      <th key={f} className="text-right px-2 py-2 whitespace-nowrap">
                        {f}
                      </th>
                    ))}
                    <th className="text-right px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border font-medium bg-muted/20">
                    <td className="px-3 py-1.5" colSpan={2}>
                      Total da carteira
                    </td>
                    {r.familias.map((f) => (
                      <Celula key={f} c={r.totais.familias[f]} modo={modo} sigiloso={sigiloso} />
                    ))}
                    <Celula c={r.totais.total} modo={modo} sigiloso={sigiloso} />
                  </tr>
                  {linhas.map((l) => (
                    <tr
                      key={`${l.ordem}|${l.razao_social}`}
                      className={cn("border-t border-border", l.pendente && "opacity-60")}
                    >
                      <td className="px-3 py-1.5">
                        <div className="font-medium truncate max-w-[320px]">{l.razao_social}</div>
                        {l.pendente && (
                          <div
                            className="text-[11px] text-amber-700 dark:text-amber-300"
                            title={l.motivo_vinculo}
                          >
                            Vínculo pendente: fora dos indicadores
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground">{l.categoria ?? "—"}</td>
                      {l.pendente ? (
                        <td
                          colSpan={r.familias.length + 1}
                          className="px-2 py-1.5 text-xs text-muted-foreground"
                        >
                          {l.motivo_vinculo}
                        </td>
                      ) : (
                        <>
                          {r.familias.map((f) => (
                            <Celula key={f} c={l.familias[f]} modo={modo} sigiloso={sigiloso} />
                          ))}
                          <Celula c={l.total} modo={modo} sigiloso={sigiloso} />
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
