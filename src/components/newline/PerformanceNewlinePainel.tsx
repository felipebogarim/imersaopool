// Performance de representante com fonte Newline: período livre (mês, trimestre, semestre, ano ou
// intervalo) calculado do faturamento oficial já sincronizado, sem planilha nem escolha de versão.
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Search } from "lucide-react";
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
import {
  MAX_MESES_PERIODO,
  competenciasDoPeriodo,
  opcoesPeriodo,
  periodoQueContem,
  rotuloPeriodo,
  somarMeses,
  type Periodo,
  type TipoPeriodo,
} from "@/lib/performance-newline-periodo";
import { performanceNewlinePeriodoFn } from "@/lib/performance-newline.functions";
import { AtualizarDadosNewline, useEstadoAtualizacaoNewline } from "./AtualizarDadosNewline";
import { brl, Celula, Indicador, pct } from "./PerformanceNewlineCelula";

const TIPOS: { v: TipoPeriodo; l: string }[] = [
  { v: "mes", l: "Mês" },
  { v: "trimestre", l: "Trimestre" },
  { v: "semestre", l: "Semestre" },
  { v: "ano", l: "Ano" },
  { v: "personalizado", l: "Intervalo" },
];

function mesAtualISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export function PerformanceNewlinePainel({
  repId,
  podeAtualizar,
}: {
  repId: string;
  podeAtualizar: boolean;
}) {
  const mesAtual = mesAtualISO();
  const [tipo, setTipo] = useState<TipoPeriodo>("mes");
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoQueContem("mes", mesAtual));
  const [ini, setIni] = useState(mesAtual.slice(0, 7));
  const [fim, setFim] = useState(mesAtual.slice(0, 7));
  const [modo, setModo] = useState<"percentual" | "realizado" | "completo">("completo");
  const [busca, setBusca] = useState("");
  const { estado } = useEstadoAtualizacaoNewline();

  const primeira = somarMeses(mesAtual, -35);
  const opcoes = useMemo(
    () => (tipo === "personalizado" ? [] : opcoesPeriodo(tipo, primeira, mesAtual)),
    [tipo, primeira, mesAtual],
  );
  const efetivo: Periodo =
    tipo === "personalizado" ? { tipo, inicio: `${ini}-01`, fim: `${fim}-01` } : periodo;
  const nMeses = competenciasDoPeriodo(efetivo.inicio, efetivo.fim).length;
  const intervaloInvalido = nMeses === 0 || nMeses > MAX_MESES_PERIODO;

  const q = useQuery({
    queryKey: ["perf-newline-periodo", repId, efetivo.tipo, efetivo.inicio, efetivo.fim],
    enabled: !!repId && !intervaloInvalido,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: () =>
      performanceNewlinePeriodoFn({
        data: {
          representativeId: repId,
          tipo: efetivo.tipo,
          inicio: efetivo.inicio,
          fim: efetivo.fim,
        },
      }),
  });
  const d = q.data && q.data.fonte === "newline" ? q.data : null;
  const r = d?.resultado;
  const divergente =
    !!d?.codRepresentante &&
    estado.fase === "parcial" &&
    estado.representantesDivergentes.includes(d.codRepresentante);

  const linhas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (r?.linhas ?? []).filter((l) => !t || l.razao_social.toLowerCase().includes(t));
  }, [r, busca]);

  return (
    <div className="space-y-4">
      <div className="surface rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div className="w-36">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Período</Label>
          <Select
            value={tipo}
            onValueChange={(v) => {
              const t = v as TipoPeriodo;
              setTipo(t);
              if (t !== "personalizado") setPeriodo(periodoQueContem(t, mesAtual));
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIPOS.map((t) => (
                <SelectItem key={t.v} value={t.v}>
                  {t.l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {tipo === "personalizado" ? (
          <>
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">De</Label>
              <Input
                type="month"
                value={ini}
                max={mesAtual.slice(0, 7)}
                onChange={(e) => setIni(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Até</Label>
              <Input
                type="month"
                value={fim}
                max={mesAtual.slice(0, 7)}
                onChange={(e) => setFim(e.target.value)}
              />
            </div>
          </>
        ) : (
          <div className="w-56">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">&nbsp;</Label>
            <Select
              value={periodo.inicio}
              onValueChange={(v) => setPeriodo(opcoes.find((o) => o.inicio === v) ?? periodo)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {opcoes.map((o) => (
                  <SelectItem key={o.inicio} value={o.inicio}>
                    {rotuloPeriodo(o)}
                    {o.fim >= mesAtual ? " (em andamento)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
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
        <div className="ml-auto">
          <AtualizarDadosNewline podeSolicitar={podeAtualizar} />
        </div>
      </div>

      {intervaloInvalido && (
        <p className="text-sm text-destructive">
          Escolha um intervalo de 1 a {MAX_MESES_PERIODO} meses, com o início antes do fim.
        </p>
      )}
      {q.isError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          Não foi possível calcular a Performance: {(q.error as Error).message}
        </div>
      )}
      {divergente && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm flex gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />A última atualização encontrou
          divergência na carteira deste representante ({estado.mesesDivergentes.join(", ")}). Os
          valores destes meses estão em conferência.
        </div>
      )}

      {!d && q.isLoading && (
        <div className="surface rounded-xl p-10 flex items-center justify-center text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Calculando a Performance do período…
        </div>
      )}

      {d && r && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Indicador
              rotulo="Realizado"
              valor={brl(r.totais.total.realizado)}
              sub={d.periodo.rotulo}
            />
            <Indicador
              rotulo="Meta do período"
              valor={brl(r.totais.total.meta)}
              sub={`${d.competencias.length} mês(es) · clientes com meta completa`}
            />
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
                d.diagnostico.total_codigos_pendentes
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
                Faturamento oficial Newline{q.isFetching ? " · atualizando…" : ""}. Metas: planilha
                oficial ({d.base.periodo_label}) nos meses dela; depois, ciclos de metas vigentes.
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
                      <Celula key={f} c={r.totais.familias[f]} modo={modo} />
                    ))}
                    <Celula c={r.totais.total} modo={modo} />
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
                            <Celula key={f} c={l.familias[f]} modo={modo} />
                          ))}
                          <Celula c={l.total} modo={modo} />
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
