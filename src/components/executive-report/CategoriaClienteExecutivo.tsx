import { useQuery } from "@tanstack/react-query";
import { CategoriaTimelineCard } from "@/components/performance-metas/CategoriaTimelineCard";
import {
  linhaNewlineDaCarteira,
  useNewlineDosReps,
} from "@/components/performance-metas/use-metas-newline";
import { supabase } from "@/integrations/supabase/client";
import { matchPerformanceRow } from "@/lib/client-commercial-resolver";
import { situacaoCategoria } from "@/lib/performance-categoria";
import { mediaMensalCompras } from "@/lib/performance-media-cliente";
import { carregarPeriodoNewline } from "@/lib/performance-newline-cliente";
import { mesAtualISO } from "@/lib/performance-newline-selecao";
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
          .select("id, razao_social")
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
  const nl = newline?.get(repId);
  const periodoSelecionado = nl && !("erro" in nl) ? nl.dados[0]?.periodo : null;
  const fimYtd = periodoSelecionado
    ? periodoSelecionado.fim < mesAtualISO()
      ? periodoSelecionado.fim
      : mesAtualISO()
    : null;
  const {
    data: ytd,
    isLoading: loadingYtd,
    isError: ytdError,
  } = useQuery({
    queryKey: ["exec-categoria-ytd", repId, fimYtd],
    enabled: !!fimYtd,
    queryFn: () =>
      carregarPeriodoNewline(repId, {
        tipo: "personalizado",
        inicio: `${fimYtd!.slice(0, 4)}-01-01`,
        fim: fimYtd!,
      }),
  });
  if (isLoading || loadingNewline || (!!fimYtd && loadingYtd)) return null;
  if (isError || !linha)
    return (
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar a categoria em Metas para este cliente.
      </p>
    );

  // Uma média mensal isolada não comprova o acumulado anual. Só apura quando a fonte
  // fornece o período completo de janeiro até a competência de referência.
  const resultadoYtd = ytd
    ? linhaNewlineDaCarteira(
        { repId, dados: [ytd], rotulo: ytd.periodo.rotulo },
        linha.razao_social,
      )
    : null;
  const l = resultadoYtd?.linha && !resultadoYtd.linha.pendente ? resultadoYtd.linha : null;
  const base = l && ytd ? baseMetasDaLinha(ytd.resultado, l) : null;
  if (
    ytdError ||
    !fimYtd ||
    !ytd ||
    !l ||
    !base ||
    "sigiloso" in ytd.resultado ||
    ytd.competencias.length !== Number(fimYtd.slice(5, 7)) ||
    ytd.competencias[0] !== `${fimYtd.slice(0, 4)}-01-01` ||
    ytd.competencias[ytd.competencias.length - 1] !== fimYtd
  )
    return (
      <p className="text-sm text-muted-foreground">
        Acumulado anual da categoria indisponível para este cliente.
      </p>
    );
  const media = {
    ...mediaMensalCompras(base),
    total: l.total.realizado / Number(fimYtd.slice(5, 7)),
  };
  // Só a categoria oficial (cadastro ERP do consolidador ou cadastro PoolFlux) entra na apuração:
  // a da planilha nunca decide a categoria.
  const oficial =
    l.categoria_fonte === "cadastro_erp" || l.categoria_fonte === "cadastro_poolflux"
      ? l.categoria
      : null;
  if (!oficial)
    return (
      <p className="text-sm text-muted-foreground">
        Categoria oficial não informada para este cliente.
      </p>
    );
  const situacao = situacaoCategoria(oficial, media, {
    valor: l.total.realizado,
    meses: Number(fimYtd.slice(5, 7)),
    ano: Number(fimYtd.slice(0, 4)),
    estimado: false,
  });
  return (
    <CategoriaTimelineCard
      situacao={situacao}
      mediaCliente={media}
      periodoLabel={ytd.periodo.rotulo}
    />
  );
}
