import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { CategoriaDecisaoPainel } from "@/components/performance-metas/CategoriaDecisaoPainel";
import { categoriaOficialFn, clienteOficialDaLinhaFn } from "@/lib/categoria-oficial.functions";
import { MetasPainel, type MetasClienteInfo } from "@/components/performance-metas/MetasPainel";
import { useMetasViewer } from "@/components/performance-metas/use-metas-viewer";
import { getMetasGoals } from "@/lib/performance-metas.functions";
import { baseMetasDaLinha, metaDoPeriodo } from "@/lib/performance-newline-metas";
import {
  REFERENCIA_PADRAO,
  periodoDaReferencia,
  rotuloReferencia,
  type ReferenciaHistorica,
} from "@/lib/performance-metas-referencia";
import { mesAtualISO } from "@/lib/performance-newline-selecao";
import {
  linhaNewlineDaCarteira,
  situacaoNewlineDaCarteira,
  useApuracaoCategoria,
  useNewlineDosReps,
} from "@/components/performance-metas/use-metas-newline";

export const Route = createFileRoute("/_authenticated/performance/metas/$rowId")({
  head: () => ({ meta: [{ title: "Metas do cliente — PoolFlux" }] }),
  component: MetasClientePage,
});

function MetasClientePage() {
  const { rowId } = Route.useParams();
  const viewer = useMetasViewer();
  const [previewRep, setPreviewRep] = useState(false);
  // Referência histórica (consulta): local a esta tela, padrão média dos últimos 12 meses fechados.
  // Não muda a meta, a categoria nem o período compartilhado da Performance.
  const [referencia, setReferencia] = useState<ReferenciaHistorica>(REFERENCIA_PADRAO);
  const mesAtual = mesAtualISO();
  const periodoReferencia = useMemo(
    () => periodoDaReferencia(referencia, mesAtual),
    [referencia, mesAtual],
  );

  const { data: cliente, isLoading } = useQuery({
    queryKey: ["performance-metas", "cliente", rowId],
    queryFn: async (): Promise<MetasClienteInfo | null> => {
      const { data: row } = await supabase
        .from("rep_performance_rows")
        .select("id, upload_id, razao_social, categoria, total_pct, familia_pct")
        .eq("id", rowId)
        .maybeSingle();
      if (!row) return null;
      const { data: upload } = await supabase
        .from("rep_performance_uploads")
        .select("representative_id, periodo_label, periodo_inicio, periodo_fim")
        .eq("id", row.upload_id)
        .maybeSingle();
      let repName = "—";
      if (upload?.representative_id) {
        const { data: rep } = await supabase
          .from("representatives")
          .select("nome")
          .eq("id", upload.representative_id)
          .maybeSingle();
        repName = rep?.nome ?? "—";
      }
      return {
        razaoSocial: row.razao_social,
        categoria: row.categoria,
        repId: upload?.representative_id ?? null,
        repName,
        periodoLabel: upload?.periodo_label ?? null,
        periodoInicio: upload?.periodo_inicio ?? null,
        periodoFim: upload?.periodo_fim ?? null,
        totalPct: row.total_pct,
        familiaPct: (row.familia_pct ?? {}) as Record<string, number | null>,
        uploadId: row.upload_id,
      };
    },
  });

  // Representante Newline: indicadores e base do motor na referência histórica desta tela, no
  // lugar dos valores da versão gravada. Excel: nada muda.
  const { data: newline, isLoading: loadingNewline } = useNewlineDosReps(
    cliente?.repId ? [cliente.repId] : [],
    null,
    periodoReferencia,
  );
  // Faixa de categoria: faturamento real da janela da revisão oficial, não do período de análise.
  const { data: apuracaoCategoria } = useApuracaoCategoria(
    cliente?.repId ?? null,
    cliente?.razaoSocial ?? null,
  );
  // Categoria oficial e vigência pelo cadastro do consolidador da linha (códigos Newline do vínculo,
  // nunca o nome). Sem linha Newline (Excel): a categoria da versão, sem vigência registrada.
  const nlRep = cliente?.repId ? newline?.get(cliente.repId) : undefined;
  const codigosLinha =
    (cliente && linhaNewlineDaCarteira(nlRep, cliente.razaoSocial)?.linha?.cod_clientes) || [];
  const { data: oficial } = useQuery({
    queryKey: ["categoria-oficial", "metas", codigosLinha.join(",")],
    enabled: codigosLinha.length > 0,
    queryFn: async () => {
      const c = await clienteOficialDaLinhaFn({ data: { codigos: codigosLinha } });
      return c ? categoriaOficialFn({ data: { clientId: c.clientIdOficial } }) : null;
    },
  });
  const clienteEfetivo = useMemo((): MetasClienteInfo | null => {
    if (!cliente) return null;
    const nl = cliente.repId ? newline?.get(cliente.repId) : undefined;
    const cat = {
      apuracaoCategoria: apuracaoCategoria ?? null,
      portfoliosCategoria: apuracaoCategoria?.portfolios ?? null,
    };
    if (!nl) return { ...cliente, ...cat };
    const r = linhaNewlineDaCarteira(nl, cliente.razaoSocial);
    const situacaoNewline = situacaoNewlineDaCarteira(nl, cliente.razaoSocial);
    if (!r)
      return {
        ...cliente,
        ...cat,
        baseNewline: null,
        metaPeriodo: null,
        situacaoNewline,
        totalPct: null,
        familiaPct: {},
      };
    const l = r.linha && !r.linha.pendente ? r.linha : null;
    const comps = r.dados.competencias;
    const ult = comps[comps.length - 1];
    const familiaPct: Record<string, number | null> = {};
    if (l) for (const [f, c] of Object.entries(l.familias)) familiaPct[f] = c.atingimento;
    return {
      ...cliente,
      ...cat,
      // Categoria oficial registrada (a da planilha-base), não muda com o período de análise.
      categoria: cliente.categoria ?? r.linha?.categoria ?? null,
      periodoLabel: rotuloReferencia(referencia, mesAtual),
      periodoInicio: comps[0] ?? cliente.periodoInicio,
      periodoFim: ult
        ? new Date(Date.UTC(+ult.slice(0, 4), +ult.slice(5, 7), 0)).toISOString().slice(0, 10)
        : cliente.periodoFim,
      totalPct: l ? l.total.atingimento : null,
      familiaPct,
      baseNewline: l ? baseMetasDaLinha(r.dados.resultado, l) : null,
      metaPeriodo: metaDoPeriodo(r.dados.resultado, l, r.dados.periodo.rotulo),
      situacaoNewline,
    };
  }, [cliente, newline, apuracaoCategoria, referencia, mesAtual]);
  const clienteComCategoria = useMemo((): MetasClienteInfo | null => {
    const c = clienteEfetivo ?? cliente ?? null;
    if (!c || !oficial) return c;
    // Com histórico implantado, a categoria oficial vem dele; vigência só com decisão formal.
    return {
      ...c,
      categoria:
        oficial.historico === "disponivel" ? (oficial.categoria ?? c.categoria) : c.categoria,
      categoriaVigenteDesde: oficial.vigenteDesde,
    };
  }, [clienteEfetivo, cliente, oficial]);

  const isGestor = viewer.role === "gestor";
  // Metas gravadas (gestão). Funções ausentes no banco → { available: false } (tela avisa).
  const { data: persisted, isLoading: loadingGoals } = useQuery({
    queryKey: ["performance-metas", "goals", rowId],
    enabled: !viewer.loading && isGestor,
    staleTime: Infinity,
    queryFn: () => getMetasGoals({ data: { rowId } }),
  });
  const role = isGestor && !previewRep ? "gestor" : "representante";
  const forbidden =
    !viewer.loading &&
    !isGestor &&
    cliente != null &&
    !(cliente.repId && viewer.repIds.includes(cliente.repId));

  return (
    <div className="min-h-screen bg-background">
      <PageHeader
        title={cliente?.razaoSocial ?? "Metas do cliente"}
        subtitle={
          cliente
            ? `${cliente.repName} · ${cliente.categoria ?? "Sem categoria"} · Metas mensais`
            : undefined
        }
      />
      <div className="p-3 sm:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-4">
        <Link
          to="/performance/metas"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Voltar para a carteira
        </Link>

        {isLoading ||
        viewer.loading ||
        (isGestor && loadingGoals) ||
        (!!cliente?.repId && loadingNewline) ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : !cliente ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Cliente não encontrado.</p>
        ) : forbidden ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            Este cliente não pertence à sua carteira.
          </p>
        ) : (
          <MetasPainel
            rowId={rowId}
            persisted={persisted ?? { available: false }}
            cliente={clienteComCategoria ?? cliente}
            role={role}
            canPreview={isGestor}
            previewRep={previewRep}
            onPreviewChange={setPreviewRep}
            referencia={
              cliente.repId && newline?.has(cliente.repId)
                ? { value: referencia, onChange: setReferencia }
                : null
            }
          />
        )}
        {isGestor && !previewRep && oficial?.clientIdOficial && (
          <CategoriaDecisaoPainel clientId={oficial.clientIdOficial} />
        )}
      </div>
    </div>
  );
}
