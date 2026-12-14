import { useQuery } from "@tanstack/react-query";
import { CategoriaTimelineCard } from "@/components/performance-metas/CategoriaTimelineCard";
import {
  linhaNewlineDaCarteira,
  useNewlineDosReps,
} from "@/components/performance-metas/use-metas-newline";
import { useMetasViewer } from "@/components/performance-metas/use-metas-viewer";
import { supabase } from "@/integrations/supabase/client";
import { matchPerformanceRow } from "@/lib/client-commercial-resolver";
import { situacaoCategoria } from "@/lib/performance-categoria";
import { acumuladoNoAno, mediaMensalCompras } from "@/lib/performance-media-cliente";
import { getMetasGoals } from "@/lib/performance-metas.functions";
import { baseMetasDaLinha } from "@/lib/performance-newline-metas";

/** Usa a linha e a apuração da tela individual de Metas, sem manter regras próprias. */
export function CategoriaClienteExecutivo({
  repId,
  razaoSocial,
  versionId,
}: {
  repId: string;
  razaoSocial: string;
  versionId?: string | null;
}) {
  const viewer = useMetasViewer();
  const {
    data: linha,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["exec-categoria-linha", repId, razaoSocial, versionId],
    queryFn: async () => {
      const { data: uploads, error } = await supabase
        .from("rep_performance_uploads")
        .select("id, periodo_label, periodo_fim")
        .eq("representative_id", repId)
        .is("substituida_em", null)
        .order("periodo_fim", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      const ordered = [...(uploads ?? [])].sort(
        (a, b) => Number(b.id === versionId) - Number(a.id === versionId),
      );
      for (const upload of ordered) {
        const { data: rows, error: rowError } = await supabase
          .from("rep_performance_rows")
          .select("id, razao_social, categoria")
          .eq("upload_id", upload.id);
        if (rowError) throw rowError;
        const matches = (rows ?? []).filter((row) =>
          matchPerformanceRow(row.razao_social, { razao_social: razaoSocial }),
        );
        if (matches.length === 1)
          return {
            ...matches[0],
            periodoLabel: upload.periodo_label,
            periodoFim: upload.periodo_fim,
          };
        if (matches.length > 1) return null;
      }
      return null;
    },
  });
  const { data: newline, isLoading: loadingNewline } = useNewlineDosReps([repId]);
  const {
    data: goals,
    isLoading: loadingGoals,
    isError: goalsError,
  } = useQuery({
    queryKey: ["performance-metas", "goals", linha?.id],
    enabled: !!linha && !viewer.loading && viewer.role === "gestor",
    queryFn: () => getMetasGoals({ data: { rowId: linha!.id } }),
    staleTime: Infinity,
  });
  if (
    isLoading ||
    loadingNewline ||
    viewer.loading ||
    (!!linha && viewer.role === "gestor" && loadingGoals)
  )
    return null;
  if (isError || goalsError || !linha)
    return (
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar a categoria em Metas para este cliente.
      </p>
    );

  const nl = newline?.get(repId);
  const r = linhaNewlineDaCarteira(nl, linha.razao_social);
  const l = r?.linha && !r.linha.pendente ? r.linha : null;
  const comps = r?.dados.competencias;
  const ult = comps?.[comps.length - 1];
  const periodoFim = ult
    ? new Date(Date.UTC(+ult.slice(0, 4), +ult.slice(5, 7), 0)).toISOString().slice(0, 10)
    : linha.periodoFim;
  const base = nl
    ? l && r
      ? baseMetasDaLinha(r.dados.resultado, l)
      : null
    : goals?.available
      ? goals.state.base
      : null;
  const media = mediaMensalCompras(base);
  const situacao = situacaoCategoria(
    r?.linha?.categoria ?? linha.categoria,
    media,
    acumuladoNoAno(media.total, periodoFim),
  );
  return (
    <CategoriaTimelineCard
      situacao={situacao}
      mediaCliente={media}
      periodoLabel={r?.dados.periodo.rotulo ?? linha.periodoLabel}
    />
  );
}
