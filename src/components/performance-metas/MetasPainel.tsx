// Painel individual de metas do cliente.
// Ordem: período da meta (título fixo do semestre) → dash da meta → quadro da categoria →
// mensagem de tendência → gráfico de performance por portfólio → painel do portfólio.
// Dois conceitos de período: a referência histórica (consulta, só no gráfico e no dash) e o
// período da meta (o semestre para o qual a meta vale). A categoria é o retrato do estado atual
// (faturamento real do ano até o último mês fechado) e não muda com a meta nem com a referência.
// Grava em performance_goal_* (sem tocar nas metas oficiais do BI). A sugestão IA é gerada
// no servidor (imersão → tendência → perfil → comparáveis) e registrada no banco.

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Layers, Link2, Loader2, Mail, Save, Unlock, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { FAROL_CELL_CLASS, statusFromRatio } from "@/lib/performance-farol";
import { sanitizeRatio } from "@/lib/performance-metrics";
import { limparCacheNewline } from "@/lib/performance-newline-cliente";
import { type CanonicalFamily } from "@/lib/client-bi-familias";
import {
  BASE_FONTE_LABEL,
  META_ORIGEM_LABEL,
  METAS_FAMILIES,
  METAS_FAMILY_LABEL,
  applyAiSuggestion,
  buildComparativo,
  buildSavePayload,
  changedFamilies,
  mergeSaved,
  projectedTotalAttainment,
  buildInitialDrafts,
  copyRepSuggestion,
  displayPercents,
  fmtBRL,
  fmtPct,
  fmtSignedBRL,
  metasVisibility,
  restoreDefault,
  setMetaOficial,
  summarizeDrafts,
  type FamilyMetaDraft,
  type MetaOrigem,
  type MetasViewerRole,
} from "@/lib/performance-metas";
import {
  baseFromBackend,
  competenciasDoCiclo,
  gestorRpcArgs,
  hydrateDrafts,
  type GoalsState,
  type GoalReview,
  type MetasLoadResult,
} from "@/lib/performance-metas-persistence";
import {
  generateMetasAiSuggestions,
  getMetasReview,
  reopenMetasReview,
  saveMetasGoals,
} from "@/lib/performance-metas.functions";
import { MetaPeriodoTitulo } from "./MetaPeriodoTitulo";
import { ReferenciaHistoricaControl } from "./ReferenciaHistoricaControl";
import {
  estadoAtualDaCategoria,
  semestreDaCompetencia,
  type ReferenciaHistorica,
} from "@/lib/performance-metas-referencia";
import type { MediaCliente } from "@/lib/performance-media-cliente";
import { PortfolioMetaPanel } from "./PortfolioMetaPanel";
import { PortfolioComentariosPanel } from "./PortfolioComentariosPanel";
import { useIsMasterAdmin } from "@/hooks/use-is-admin";
import { MetasInvestigacaoToggle } from "./MetasInvestigacaoToggle";
import { MetasSecaoTitulo } from "./MetasSecaoTitulo";
import { MetasHistoricoButton } from "./MetasHistoricoDialog";
import { useMetasMinimos } from "./use-metas-minimos";
import { abaixoDoMinimo, minimoPara } from "@/lib/performance-metas-minimos";
import { MetasComparativoChart } from "./MetasComparativoChart";
import { ConviteRepresentanteDialog } from "./ConviteRepresentanteDialog";
import { RevisarVinculoDialog } from "./RevisarVinculoDialog";
import { MetaAtualGaugeCard } from "./MetaAtualGaugeCard";
import { CategoriaTimelineCard } from "./CategoriaTimelineCard";
import { situacaoCategoria } from "@/lib/performance-categoria";
import type { ApuracaoCategoria } from "./CategoriaTimelineCard";
import { acumuladoNoAno, mediaMensalCompras } from "@/lib/performance-media-cliente";
import type { MetaDoPeriodo } from "@/lib/performance-newline-metas";
import { mesAtualISO } from "@/lib/performance-newline-selecao";
import { AlertaSituacaoCard } from "./AlertaSituacaoCard";
import { MetasShareWhatsapp } from "./MetasShareWhatsapp";

const FAMILY_SWATCH = [
  "bg-sky-500",
  "bg-indigo-500",
  "bg-violet-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-teal-500",
];

const STATUS_CLASS: Record<MetaOrigem | "misto", string> = {
  padrao: "bg-muted text-foreground",
  ia: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  representante: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  gestor: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  misto: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

export type MetasClienteInfo = {
  razaoSocial: string;
  categoria: string | null;
  repId: string | null;
  repName: string;
  periodoLabel: string | null;
  /** Início e fim do período do upload (YYYY-MM-DD): acumulado no ano e semestre (complemento). */
  periodoInicio?: string | null;
  periodoFim?: string | null;
  totalPct: number | null;
  familiaPct: Record<string, number | null>;
  uploadId?: string | null;
  /**
   * Representante Newline: base do motor por período (média mensal do faturamento oficial, metas e
   * atingimento do período). Prevalece sobre a base da versão gravada, inclusive depois de salvar.
   */
  baseNewline?: GoalsState["base"] | null;
  /** Newline: por que não há atingimento (vínculo pendente, sem meta, falha de consulta). */
  situacaoNewline?: string | null;
  /**
   * Newline: meta, realizado e atingimento do período escolhido na Performance (a meta válida em
   * cada mês do período). O gauge principal usa estes valores; a meta vigente do ciclo de gestão
   * aparece à parte. null: sem atingimento no período (pendente, sem meta, ambíguo).
   */
  metaPeriodo?: MetaDoPeriodo | null;
  /**
   * Faturamento REAL do cliente na janela da próxima revisão oficial de categoria (competências
   * fechadas), independente do período de análise. undefined/null: indisponível (fluxo Excel).
   */
  apuracaoCategoria?: ApuracaoCategoria | null;
  /** Newline: média mensal por portfólio na mesma janela da apuração (estado atual). */
  portfoliosCategoria?: MediaCliente | null;
  /** Início da vigência da categoria oficial (histórico formal); null: não registrada. */
  categoriaVigenteDesde?: string | null;
};

/** Competência "infinita": hidrata com a última versão gravada de cada portfólio. */
const ULTIMA_VERSAO = "9999-12-01";

export function MetasPainel({
  rowId,
  persisted,
  cliente,
  role,
  canPreview,
  previewRep,
  onPreviewChange,
  referencia,
}: {
  rowId: string;
  persisted: MetasLoadResult;
  cliente: MetasClienteInfo;
  role: MetasViewerRole;
  canPreview: boolean;
  previewRep: boolean;
  onPreviewChange: (v: boolean) => void;
  /** Newline: referência histórica do gráfico (consulta; não altera a meta nem a categoria). */
  referencia?: { value: ReferenciaHistorica; onChange: (r: ReferenciaHistorica) => void } | null;
}) {
  const vis = metasVisibility(role);
  const isMasterAdmin = useIsMasterAdmin();
  const dbEnabled = persisted.available;
  const [goals, setGoals] = useState<GoalsState | null>(
    persisted.available ? persisted.state : null,
  );
  // Rascunho inicial = meta padrão da categoria; o que estiver gravado no banco prevalece,
  // inclusive a última sugestão IA registrada (o gestor decide se adere ou não).
  // Período da meta: as metas salvas valem a partir do início do semestre da meta (o próximo
  // semestre); não há escolha de competência na tela, só a atualização semestral do período.
  const competencia = useMemo(
    () => competenciasDoCiclo(goals?.cycle ?? null, goals?.proximo ?? null).padrao,
    [goals?.cycle, goals?.proximo],
  );
  const semestreMeta = semestreDaCompetencia(competencia);
  // Assim que a meta é definida ela aparece na página: a meta exibida é a última versão gravada
  // (inclusive a programada para o próximo semestre); versões anteriores ficam no histórico.
  const [initialDrafts] = useState<FamilyMetaDraft[]>(() => {
    const base = buildInitialDrafts(cliente.categoria);
    return persisted.available ? hydrateDrafts(base, persisted.state, ULTIMA_VERSAO) : base;
  });
  const [drafts, setDrafts] = useState<FamilyMetaDraft[]>(initialDrafts);
  const [savedDrafts, setSavedDrafts] = useState<FamilyMetaDraft[]>(initialDrafts);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const [gerandoIa, setGerandoIa] = useState(false);
  const [selected, setSelected] = useState<CanonicalFamily>(METAS_FAMILIES[0]);
  const [vinculoOpen, setVinculoOpen] = useState(false);
  const [conviteOpen, setConviteOpen] = useState(false);
  const [review, setReview] = useState<GoalReview | null>(null);
  const [reopening, setReopening] = useState(false);
  const headerCardsRef = useRef<HTMLDivElement>(null);
  const alertaRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const edicaoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!vis.usarControlesGestao) return;
    void getMetasReview({ data: { rowId } })
      .then((result) => result.available && setReview(result.review))
      .catch(() => undefined);
  }, [rowId, vis.usarControlesGestao]);

  async function handleReopen() {
    setReopening(true);
    try {
      const result = await reopenMetasReview({ data: { rowId } });
      if (!result.available) throw new Error("Fluxo de revisão indisponível no banco.");
      setReview(result.review);
      toast.success("Edição reaberta para o representante.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível reabrir a edição.");
    } finally {
      setReopening(false);
    }
  }

  // Newline: atingimento oficial do motor (fonte compartilhada), exibido como na Performance, sem o
  // limite de plausibilidade que só protege percentuais lidos de planilha.
  const atingimentoOficial = cliente.baseNewline !== undefined;
  const ratio = (v: number | null | undefined) =>
    atingimentoOficial
      ? typeof v === "number" && Number.isFinite(v) && v >= 0
        ? v
        : null
      : sanitizeRatio(v);
  const atingimento = useMemo(
    () =>
      Object.fromEntries(METAS_FAMILIES.map((f) => [f, ratio(cliente.familiaPct[f])])) as Record<
        string,
        number | null
      >,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ratio depende só de atingimentoOficial
    [cliente.familiaPct, atingimentoOficial],
  );
  // Valor vendido real (R$) do backend; sem ele o atingimento é marcado como estimado.
  // null (Newline sem base: pendente ou fora da carteira) = sem dado, nunca a base da versão.
  const baseEfetiva =
    cliente.baseNewline === undefined ? goals?.base : (cliente.baseNewline ?? undefined);
  const fonteNewline = cliente.baseNewline !== undefined;
  const base = useMemo(
    () => baseFromBackend(baseEfetiva, undefined, !fonteNewline),
    [baseEfetiva, fonteNewline],
  );
  const { data: minimosRes } = useMetasMinimos(dbEnabled && role === "gestor");
  const minimos = minimosRes?.available ? minimosRes.itens : null;
  // Média mensal de compras: FONTE ÚNICA (performance-media-cliente) para timeline, alerta e
  // gauge. Vem da base já carregada com a página; nenhuma consulta posterior a substitui.
  const mediaCliente = useMemo(
    () => mediaMensalCompras(baseEfetiva, !fonteNewline),
    [baseEfetiva, fonteNewline],
  );
  // Classificação comercial (Silver/Gold/Black) — independe de "Metas Mínimas" e da meta do
  // gestor. Usa a categoria cadastrada do cliente, a mesma do cabeçalho.
  // Fechamento anual (jan–dez): acumulado do ano até o último mês consolidado da base.
  const acumuladoAno = useMemo(
    () => acumuladoNoAno(mediaCliente.total, cliente.periodoFim),
    [mediaCliente.total, cliente.periodoFim],
  );
  // Newline: a categoria é o retrato do estado atual — faturamento REAL do ano até o último mês
  // fechado (janela da revisão oficial) —, nunca a referência histórica nem a meta em edição.
  const estadoCategoria = useMemo(() => {
    const a = cliente.apuracaoCategoria;
    return a
      ? estadoAtualDaCategoria(
          {
            valor: a.apuracao.valor,
            meses: a.janela.meses,
            ano: Number(a.janela.inicio.slice(0, 4)),
          },
          cliente.portfoliosCategoria,
        )
      : null;
  }, [cliente.apuracaoCategoria, cliente.portfoliosCategoria]);
  const mediaCategoria = useMemo<MediaCliente>(
    () =>
      fonteNewline
        ? (estadoCategoria?.media ?? { total: null, portfolios: [], estimado: false, semDado: [] })
        : mediaCliente,
    [fonteNewline, estadoCategoria, mediaCliente],
  );
  const situacaoCat = useMemo(
    () =>
      situacaoCategoria(
        cliente.categoria,
        mediaCategoria,
        fonteNewline ? (estadoCategoria?.acumulado ?? null) : acumuladoAno,
      ),
    [cliente.categoria, mediaCategoria, fonteNewline, estadoCategoria, acumuladoAno],
  );
  const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const janelaCat = cliente.apuracaoCategoria?.janela;
  const rotuloCategoria = fonteNewline
    ? janelaCat
      ? `Faturamento real ${MES[Number(janelaCat.inicio.slice(5, 7)) - 1]} a ${
          MES[Number(janelaCat.fim.slice(5, 7)) - 1]
        }/${janelaCat.fim.slice(0, 4)}${
          janelaCat.anoAnteriorFechado ? " (ano anterior fechado)" : ""
        }`
      : "Sem competência fechada no ano"
    : cliente.periodoLabel;
  const summary = useMemo(() => summarizeDrafts(drafts), [drafts]);
  const percents = useMemo(() => displayPercents(summary.composicao), [summary.composicao]);
  const comparativo = useMemo(
    () => buildComparativo(drafts, atingimento, vis, base, !fonteNewline),
    [drafts, atingimento, vis, base, fonteNewline],
  );
  const semReferencia = drafts.every((d) => d.referencia == null);
  const totalOficial = ratio(cliente.totalPct);
  const totalProjetado = useMemo(
    () => projectedTotalAttainment(drafts, atingimento, base, !fonteNewline),
    [drafts, atingimento, base, fonteNewline],
  );
  const totalStatus = statusFromRatio(totalProjetado.ratio);
  const unsaved = useMemo(
    () => changedFamilies(savedDrafts, drafts, role),
    [savedDrafts, drafts, role],
  );

  // Cenário de meta total da empresa (9MM ou 8MM/mês); null = meta real do cliente.
  const [cenarioMM, setCenarioMM] = useState<number | null>(null);
  const podeVerVisao9mm = role === "gestor" && !previewRep && vis.verMetaPadrao;

  // Racional dos cenários: proporção sobre o total mensal da empresa (~13.047.100)
  const COMPANY_META_BASE_MENSAL = 13_047_100;

  const baseMetaTotal = summary.total > 0 ? summary.total : (summary.referenciaTotal ?? 0);
  const displayedMeta =
    cenarioMM != null && podeVerVisao9mm
      ? Math.round((baseMetaTotal * cenarioMM * 1_000_000) / COMPANY_META_BASE_MENSAL)
      : baseMetaTotal;

  // Dash: meta do semestre (a que está sendo definida, recalculada ao editar) × média mensal da
  // referência histórica. Trocar a referência muda só a base de comparação, nunca a meta.
  // Base do gauge = a mesma média mensal (nunca derivada da meta do gestor).
  const totalRealizado = fonteNewline ? mediaCliente.total : (mediaCliente.total ?? 0);
  const displayedAtingimento =
    mediaCliente.total != null && displayedMeta > 0 ? mediaCliente.total / displayedMeta : null;

  // Aviso ao sair da página com alterações não salvas.
  useEffect(() => {
    if (unsaved.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsaved.length]);

  async function handleSave() {
    if (unsaved.length === 0) return;
    // Bloqueio: meta do gestor abaixo do mínimo da categoria (o banco confere de novo).
    if (role === "gestor" && !previewRep) {
      const abaixo = abaixoDoMinimo(
        drafts.filter((d) => unsaved.includes(d.familia)),
        minimos,
        cliente.categoria,
      );
      if (abaixo.length > 0) {
        setSelected(abaixo[0].familia as CanonicalFamily);
        toast.error("Meta abaixo do mínimo da categoria.", {
          description: abaixo
            .map(
              (a) =>
                `${METAS_FAMILY_LABEL[a.familia as CanonicalFamily]}: ${fmtBRL(a.meta)} < mínimo ${fmtBRL(a.minimo)}`,
            )
            .join(" · "),
        });
        return;
      }
    }
    const payload = buildSavePayload(drafts, role, unsaved);
    // A prévia "ver como representante" não grava nada.
    if (previewRep || payload.perfil !== "gestor") {
      setSavedDrafts((prev) => mergeSaved(prev, drafts, role));
      toast.info("Pré-visualização do representante: nada é gravado.");
      return;
    }
    const indisponivel = () =>
      toast.error("Não foi possível gravar.", {
        description: "Persistência das metas indisponível. Recarregue a página e tente novamente.",
      });
    if (!dbEnabled) return indisponivel();
    setSaving(true);
    try {
      const res = await saveMetasGoals({
        data: { rowId, ...gestorRpcArgs(payload), vigenteDesde: competencia },
      });
      if (!res.available) return indisponivel();
      // Mostra o que vale na competência salva (as demais mudanças seguem como agendadas).
      const hydrated = hydrateDrafts(drafts, res.state, competencia);
      setGoals(res.state);
      setDrafts((prev) => mergeSaved(prev, hydrated, role));
      setSavedDrafts((prev) => mergeSaved(prev, hydrated, role));
      // Invalida o cache curto Newline e as consultas do módulo Metas para refletir imediatamente.
      limparCacheNewline();
      void queryClient.invalidateQueries({ queryKey: ["performance-metas"] });
      toast.success(`${unsaved.length} portfólio(s) salvo(s).`, {
        description: `Meta do ${semestreMeta.titulo} (${semestreMeta.faixa}).`,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  /** Gera ou atualiza a sugestão da IA dos 7 portfólios; não altera a meta oficial. */
  async function handleGerarIa(force = false, silent = false) {
    if (!dbEnabled || gerandoIa) return;
    setGerandoIa(true);
    try {
      const res = await generateMetasAiSuggestions({ data: { rowId, force } });
      if (!res.available) throw new Error("Persistência das metas indisponível.");
      setGoals(res.state);
      const ia = new Map(hydrateDrafts(drafts, res.state).map((d) => [d.familia, d.sugestaoIa]));
      setDrafts((prev) => prev.map((d) => ({ ...d, sugestaoIa: ia.get(d.familia) ?? null })));

      if (silent) return;
      if ("hasNewInputs" in res && res.hasNewInputs === false) {
        toast.info("Nenhum novo input identificado no sistema.", {
          description:
            "Não houve novas visitas, imersões ou sugestões que justifiquem reavaliar. As sugestões vigentes foram mantidas.",
          action: {
            label: "Reavaliar mesmo assim",
            onClick: () => void handleGerarIa(true),
          },
        });
      } else {
        const isUpdate = Boolean(temIa);
        toast.success(
          isUpdate
            ? "Sugestão IA atualizada com novos inputs!"
            : "Análise da IA registrada para as 7 famílias.",
          {
            description: "A meta oficial não foi alterada. Use “Aceitar sugestão IA” por família.",
          },
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar a sugestão IA.");
    } finally {
      setGerandoIa(false);
    }
  }
  const temIa = drafts.some((d) => d.sugestaoIa);

  // Sugestão IA por padrão: sem sugestão registrada, gera automaticamente ao abrir o cliente
  // (uma vez por abertura). Não altera a meta oficial; o gestor aceita ou não por família.
  const autoIaRef = useRef(false);
  useEffect(() => {
    if (autoIaRef.current || !dbEnabled || !vis.verSugestaoIa) return;
    autoIaRef.current = true;
    if (!initialDrafts.some((d) => d.sugestaoIa)) void handleGerarIa(false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = (familia: CanonicalFamily, p: Partial<FamilyMetaDraft>) =>
    setDrafts((prev) => prev.map((d) => (d.familia === familia ? { ...d, ...p } : d)));

  return (
    <div className="space-y-5">
      {review?.status === "reabertura_solicitada" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">O representante solicitou reabertura da edição</p>
            <p className="text-xs opacity-80">
              {review.reopen_request_note || "Nenhuma justificativa informada."}
            </p>
          </div>
          <Button size="sm" onClick={() => void handleReopen()} disabled={reopening}>
            {reopening ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Unlock className="mr-1.5 h-4 w-4" />
            )}
            Reabrir edição
          </Button>
        </div>
      )}
      {/* ================= 1. Dashboard fixo ================= */}
      <div className="sticky top-0 z-30 -mx-3 space-y-3 border-b border-border bg-background/95 px-3 pb-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center gap-2">
          {/* Resumo discreto; o botão Salvar fica no rodapé do bloco de edição. */}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-xs",
              unsaved.length > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                unsaved.length > 0 ? "bg-amber-500" : "bg-emerald-500",
              )}
            />
            {saving
              ? "Salvando…"
              : unsaved.length > 0
                ? `${unsaved.length} portfólio(s) com alterações não salvas`
                : "Tudo salvo"}
          </span>
          {vis.usarControlesGestao && (
            <>
              {temIa && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDrafts((d) => applyAiSuggestion(d))}
                  title="Usa a sugestão da IA como meta oficial em todos os portfólios"
                >
                  <Wand2 className="mr-1.5 h-4 w-4" /> Aplicar IA
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setConviteOpen(true)}>
                <Mail className="mr-1.5 h-4 w-4" /> Convidar representante
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground"
                onClick={() => setVinculoOpen(true)}
              >
                <Link2 className="mr-1.5 h-4 w-4" /> Revisar vínculo
              </Button>
              <MetasShareWhatsapp
                clienteNome={cliente.razaoSocial}
                periodoReferencia={cliente.periodoLabel ?? "nov/26"}
                categoria={cliente.categoria}
                repName={cliente.repName}
                blocks={[headerCardsRef, alertaRef, chartRef]}
              />
            </>
          )}
          <div className="ml-auto flex items-center gap-3">
            {canPreview && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={previewRep} onCheckedChange={onPreviewChange} />
                Ver como representante
              </label>
            )}
          </div>
        </div>

        <MetaPeriodoTitulo
          rowId={rowId}
          competencia={competencia}
          cycle={goals?.cycle ?? null}
          proximo={goals?.proximo ?? null}
          enabled={dbEnabled}
          canManage={vis.usarControlesGestao}
          onRenewed={setGoals}
          onRevisar={() => edicaoRef.current?.scrollIntoView({ behavior: "smooth" })}
        />

        <MetasSecaoTitulo
          numero={1}
          icon={Gauge}
          titulo="Visão geral do cliente"
          descricao="Meta geral e categoria: soma de todos os portfólios"
        />

        {/* Cabeçalho: Dash de Resultado Geral + Timeline de Categoria */}
        <div ref={headerCardsRef} className="grid gap-3 grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* 1. Dash de resultado geral: Gauge Meta Atual com visão 9MM proporcional */}
          <div className="lg:col-span-4 flex flex-col h-full">
            <MetaAtualGaugeCard
              metaAtual={displayedMeta}
              realizado={totalRealizado}
              metaComBase={displayedMeta}
              atingimento={displayedAtingimento}
              periodo={cliente.periodoLabel ?? "nov/26"}
              hint={
                fonteNewline
                  ? `Meta do ${semestreMeta.titulo} × média mensal da referência histórica (faturamento oficial Newline); proporcional ao cenário de 9MM ou 8MM quando ativado`
                  : "Meta individual do cliente; proporcional ao cenário de 9MM ou 8MM quando ativado"
              }
              cenarioMM={cenarioMM}
              onCenarioMM={podeVerVisao9mm ? setCenarioMM : undefined}
              showCenarios={podeVerVisao9mm}
            />
          </div>

          {/* 2. Timeline de Categoria: Faixa preenchida, caminho até a próxima categoria, manutenção e upgrade */}
          <div className="lg:col-span-8 flex flex-col h-full">
            <CategoriaTimelineCard
              apuracao={cliente.apuracaoCategoria ?? null}
              vigenteDesde={cliente.categoriaVigenteDesde ?? null}
              situacao={situacaoCat}
              mediaCliente={mediaCategoria}
              periodoLabel={rotuloCategoria}
            />
          </div>
        </div>

        {/* 3. Destaque separado: Alerta de Situação (degrade, upgrade, consolidação) */}
        <div ref={alertaRef}>
          <AlertaSituacaoCard situacao={situacaoCat} periodoLabel={rotuloCategoria} />
        </div>
      </div>

      {cliente.situacaoNewline && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
          {cliente.situacaoNewline}
        </div>
      )}
      {semReferencia && (
        <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Categoria “{cliente.categoria ?? "—"}” sem referência padrão. Defina as metas manualmente.
        </div>
      )}

      {/* ================= 2. Gráfico principal ================= */}
      <MetasSecaoTitulo
        numero={2}
        icon={Layers}
        tom="violet"
        titulo="Detalhe por portfólio"
        descricao="Atingimento e meta de cada portfólio: clique em um portfólio para editar"
        className="pt-4"
      />
      <div ref={chartRef}>
        <MetasComparativoChart
          data={comparativo}
          vis={vis}
          selected={selected}
          onSelect={setSelected}
          controles={
            referencia ? (
              <ReferenciaHistoricaControl
                value={referencia.value}
                onChange={referencia.onChange}
                mesAtual={mesAtualISO()}
                repId={cliente.repId}
              />
            ) : undefined
          }
        />
      </div>

      {/* ================= Comentários por portfólio (gestão) ================= */}
      {dbEnabled && role === "gestor" && (
        <PortfolioComentariosPanel
          rowId={rowId}
          selected={selected}
          onSelect={setSelected}
          swatches={FAMILY_SWATCH}
          isAdmin={isMasterAdmin}
        />
      )}

      {/* ================= 3. Painel do portfólio selecionado ================= */}
      {(() => {
        const idx = drafts.findIndex((d) => d.familia === selected);
        const d = drafts[idx];
        const fam = d.familia;
        return (
          <div ref={edicaoRef} className="scroll-mt-4">
            <PortfolioMetaPanel
              draft={d}
              point={comparativo[idx]}
              // Só mudanças POSTERIORES à competência selecionada: as que já valem nela estão no campo.
              agendadas={(goals?.agendadas ?? []).filter(
                (a) => a.familia === fam && a.vigente_desde.slice(0, 10) > competencia,
              )}
              unsaved={unsaved}
              minimo={minimoPara(minimos, cliente.categoria, fam)}
              categoria={cliente.categoria}
              investigacao={
                dbEnabled && vis.editarMetaOficial ? (
                  <MetasInvestigacaoToggle rowId={rowId} />
                ) : undefined
              }
              gerandoIa={gerandoIa}
              iaDisponivel={dbEnabled}
              saveBar={
                <>
                  {dbEnabled && vis.editarMetaOficial && (
                    <span className="text-[11px] text-muted-foreground">
                      Vale para {semestreMeta.faixa}
                    </span>
                  )}
                  <Button
                    size="sm"
                    className="h-7 px-3 text-[11px]"
                    onClick={handleSave}
                    disabled={saving || unsaved.length === 0}
                  >
                    <Save className="mr-1 h-3 w-3" />
                    {unsaved.length > 0 ? `Salvar (${unsaved.length})` : "Salvo"}
                  </Button>
                </>
              }
              vis={vis}
              selected={selected}
              onSelect={setSelected}
              swatches={FAMILY_SWATCH}
              actions={{
                setMetaOficial: (v) => setDrafts((prev) => setMetaOficial(prev, fam, v)),
                setComentarioGestor: (t) => patch(fam, { comentarioGestor: t }),
                setSugestaoRep: (v) => patch(fam, { sugestaoRep: v }),
                setJustificativaRep: (t) => patch(fam, { justificativaRep: t }),
                gerarIa: () => void handleGerarIa(false),
                usarIa: () => setDrafts((prev) => applyAiSuggestion(prev, fam)),
                restaurarPadrao: () => setDrafts((prev) => restoreDefault(prev, fam)),
                copiarRep: () => setDrafts((prev) => copyRepSuggestion(prev, fam)),
                aplicarMinimo:
                  role === "gestor"
                    ? () => {
                        const min = minimoPara(minimos, cliente.categoria, fam);
                        if (min != null) setDrafts((prev) => setMetaOficial(prev, fam, min));
                      }
                    : undefined,
              }}
            />
          </div>
        );
      })()}

      {dbEnabled && role === "gestor" && (
        <MetasHistoricoButton repId={cliente.repId} razaoSocial={cliente.razaoSocial} />
      )}

      <RevisarVinculoDialog
        open={vinculoOpen}
        onOpenChange={setVinculoOpen}
        razaoSocial={cliente.razaoSocial}
        categoria={cliente.categoria}
        repId={cliente.repId}
        repName={cliente.repName}
        rowId={rowId}
        enabled={dbEnabled}
        confirmedClientId={goals?.cycle?.client_id ?? null}
        onConfirmed={setGoals}
      />
      <ConviteRepresentanteDialog
        open={conviteOpen}
        onOpenChange={setConviteOpen}
        rowId={rowId}
        enabled={dbEnabled}
        repName={cliente.repName}
        clienteNome={cliente.razaoSocial}
      />
    </div>
  );
}
