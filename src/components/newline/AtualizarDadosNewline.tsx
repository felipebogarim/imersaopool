// Botão "Atualizar dados" da Performance: pede ao worker existente a atualização da base Newline
// (toda a empresa, mês anterior e atual) e acompanha a execução pela fila newline_sync_runs.
// Só mostra "Atualizado" quando a execução termina com sucesso (conferências incluídas).
import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { db } from "@/components/newline/newline-admin";
import { estadoAtualizacao, TEXTO_FASE, type RunResumo } from "@/lib/newline-atualizacao";
import { solicitarAtualizacaoNewlineFn } from "@/lib/performance-newline.functions";
import { limparCacheNewline } from "@/lib/performance-newline-cliente";
import { PERFORMANCE_BI_KEY } from "@/lib/use-performance-bi";

export const NEWLINE_RUNS_KEY = ["newline-runs-performance"];

const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export function useEstadoAtualizacaoNewline(habilitado = true) {
  const q = useQuery({
    queryKey: NEWLINE_RUNS_KEY,
    // A fila só é legível por administração/gestão (RLS); os demais veem a data no resultado.
    enabled: habilitado,
    queryFn: async () => {
      const { data, error } = await db
        .from("newline_sync_runs")
        .select(
          "id, tipo, status, solicitado_em, iniciado_em, finalizado_em, competencia_inicio, competencia_fim, erros, resultado",
        )
        .order("solicitado_em", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as unknown as RunResumo[];
    },
    // Acompanha a execução ativa de perto; parado, confere de minuto em minuto (pega execuções
    // pedidas em outra tela ou pela rotina automática).
    refetchInterval: (query) =>
      estadoAtualizacao((query.state.data as RunResumo[] | undefined) ?? []).ocupado
        ? 10_000
        : 60_000,
    refetchIntervalInBackground: false,
  });
  return { ...q, estado: estadoAtualizacao(q.data ?? []) };
}

export function AtualizarDadosNewline({
  podeSolicitar,
  bloqueio = null,
}: {
  podeSolicitar: boolean;
  /** Motivo quando a atualização sob demanda ainda não está liberada (o botão aparece desabilitado). */
  bloqueio?: string | null;
}) {
  const qc = useQueryClient();
  const { estado, isLoading } = useEstadoAtualizacaoNewline();

  // Ao terminar uma execução, recarrega a Performance e o BI da tela aberta.
  const ultimoFim = useRef<string | null>(null);
  const fimAtual = estado.ocupado ? null : (estado.run?.finalizado_em ?? null);
  useEffect(() => {
    if (fimAtual && ultimoFim.current && fimAtual !== ultimoFim.current) {
      limparCacheNewline();
      qc.invalidateQueries({ queryKey: ["perf-newline-periodo"] });
      qc.invalidateQueries({ queryKey: [PERFORMANCE_BI_KEY] });
      qc.invalidateQueries({ queryKey: ["perf-rows"] });
      qc.invalidateQueries({ queryKey: ["perf-uploads"] });
    }
    if (fimAtual) ultimoFim.current = fimAtual;
  }, [fimAtual, qc]);

  const pedir = useMutation({
    mutationFn: () => solicitarAtualizacaoNewlineFn(),
    onSuccess: (r) => {
      if (r.criada)
        toast.success("Atualização solicitada. Os dados serão atualizados em alguns minutos.");
      else toast.info("Já existe uma atualização em andamento. Acompanhe o andamento aqui mesmo.");
      qc.invalidateQueries({ queryKey: NEWLINE_RUNS_KEY });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível solicitar a atualização"),
  });

  const fase = estado.fase;
  const ocupado = estado.ocupado || pedir.isPending;
  const Icone =
    fase === "executando" || fase === "solicitada" || pedir.isPending
      ? Loader2
      : fase === "parcial" || fase === "falhou"
        ? AlertTriangle
        : fase === "concluida"
          ? CheckCircle2
          : RefreshCw;
  const rotulo = ocupado
    ? pedir.isPending
      ? "Solicitando…"
      : TEXTO_FASE[fase]
    : fase === "parcial" || fase === "falhou"
      ? "Tentar novamente"
      : "Atualizar dados";

  return (
    <div className="flex flex-col items-start gap-1 min-w-0">
      {podeSolicitar ? (
        <Button
          size="sm"
          variant={fase === "parcial" || fase === "falhou" ? "outline" : "default"}
          onClick={() => pedir.mutate()}
          disabled={ocupado || isLoading}
          title={
            ocupado
              ? "Uma atualização já está em andamento; outra só pode ser pedida quando ela terminar"
              : "Atualiza a base Newline (mês anterior e atual) para todos os representantes"
          }
        >
          <Icone className={`h-4 w-4 mr-1 ${ocupado ? "animate-spin" : ""}`} />
          {rotulo}
        </Button>
      ) : bloqueio ? (
        <Button size="sm" variant="outline" disabled title={bloqueio}>
          <RefreshCw className="h-4 w-4 mr-1" />
          Atualizar dados
        </Button>
      ) : null}
      {bloqueio && <p className="text-xs text-muted-foreground">{bloqueio}.</p>}
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {fase === "solicitada" && "Atualização solicitada: aguardando o processamento. "}
        {fase === "executando" && "Atualizando a base Newline. Você pode continuar navegando. "}
        {fase === "parcial" && (
          <span className="text-amber-700 dark:text-amber-300">
            Última atualização parcial ({dataHora(estado.run?.finalizado_em ?? null)}):{" "}
            {estado.detalhe}. Carteiras sem divergência seguem válidas.{" "}
          </span>
        )}
        {fase === "falhou" && (
          <span className="text-destructive">
            Última atualização falhou ({dataHora(estado.run?.finalizado_em ?? null)}):{" "}
            {estado.detalhe}.{" "}
          </span>
        )}
        Dados atualizados em <strong>{dataHora(estado.ultimaAtualizacao)}</strong>
      </p>
    </div>
  );
}
