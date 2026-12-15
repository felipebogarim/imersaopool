import { useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertCircle,
  ArrowLeft,
  FileDown,
  FileUp,
  History,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  AcoesSugeridasChapter,
  BriefingChapter,
  DiagnosticoChapter,
  EvidenciasChapter,
  LeituraChapter,
  NaoPrioridadeChapter,
} from "@/components/executive-report/ExecutiveChapters";
import { ClientFamiliasChart } from "@/components/ClientFamiliasChart";
import { CategoriaClienteExecutivo } from "@/components/executive-report/CategoriaClienteExecutivo";
import { ActionEditDialog } from "@/components/executive-report/ActionEditDialog";
import { EnviarEmailDialog } from "@/components/executive-report/EnviarEmailDialog";
import { EnviarWhatsappDialog } from "@/components/executive-report/EnviarWhatsappDialog";
import { BriefingEditDialog } from "@/components/executive-report/BriefingEditDialog";
import { ListenReportButton } from "@/components/executive-report/ListenReportButton";
import { ValidateActionKanbanDialog } from "@/components/executive-report/ValidateActionKanbanDialog";
import { parseExecutiveReportFile } from "@/lib/executive-report/parse";
import {
  resolveActionOrigin,
  useExistingClientActions,
} from "@/lib/executive-report/match-existing";
import { exportExecutiveReportPdf } from "@/lib/executive-report/pdf";
import { buildExecutiveReadingFromImmersion } from "@/lib/executive-report/synthesis";
import { extractTradeName } from "@/lib/executive-report/trade-name";
import { resolveClientCommercialData } from "@/lib/client-commercial-resolver";
import { useVersaoDosPeriodos } from "@/lib/performance-newline-selecao";
import { PeriodoAnaliseNewline } from "@/components/newline/PeriodoAnaliseNewline";
import { useCategoriaOficial } from "@/components/performance-metas/use-categoria-oficial";

import {
  createExecutiveReport,
  deleteExecutiveReport,
  listEmailLogs,
  loadExecutiveReport,
  logEmail,
  reopenReport,
  saveDecisionBlocks,
  saveEvidenceRecommendations,
  saveExecutiveBriefing,
  saveExecutiveIntro,
  saveExecutiveTopics,
  saveDoNotPrioritize,
  updateAction,
} from "@/lib/executive-report/store";
import {
  isCompactLayout,
  isCompactV2,
  toFinalData,
  type ExecutiveAction,
  type ExecutiveReportData,
} from "@/lib/executive-report/types";

export const Route = createFileRoute("/_authenticated/visao-imersao-2_/$reportId/executivo")({
  head: ({ params }) => {
    const rawId = (params as any)?.reportId || "";
    const reportId = String(rawId).trim();
    const isClara = reportId === "0ab3e2a1-f172-43a5-a633-9c347c09f06f";

    const title = isClara
      ? "Arquiluz · Resultado por família"
      : "Resultado por família · Relatório Executivo";

    const description = isClara
      ? "Gráfico de atingimento por família e camada de decisão da imersão em campo."
      : "Resultado por família e camadas de decisão da imersão em campo: validar ações, fechar versão, exportar e enviar.";

    const ogImageUrl = isClara
      ? "https://poolflux.app/og-charts/0ab3e2a1-f172-43a5-a633-9c347c09f06f.png"
      : reportId
        ? `https://poolflux.app/api/og-executivo/${reportId}.png`
        : "https://poolflux.app/og-charts/default.png";

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:image", content: ogImageUrl },
        { property: "og:image:secure_url", content: ogImageUrl },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: title },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImageUrl },
      ],
    };
  },
  component: RelatorioExecutivoPage,
});

function RelatorioExecutivoPage() {
  const { reportId } = Route.useParams();
  const inputRef = useRef<HTMLInputElement>(null);

  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ExecutiveAction | null>(null);
  const [rejecting, setRejecting] = useState<ExecutiveAction | null>(null);
  const [validating, setValidating] = useState<ExecutiveAction | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [blockEditing, setBlockEditing] = useState<any | null>(null);
  const [blockForm, setBlockForm] = useState({ title: "", fact: "", cause: "", impact: "" });
  const [blockDeleting, setBlockDeleting] = useState<any | null>(null);
  const [briefingEditing, setBriefingEditing] = useState(false);
  const [introEditing, setIntroEditing] = useState(false);
  const [introText, setIntroText] = useState("");
  const [topicEditing, setTopicEditing] = useState<number | null>(null);
  const [topicForm, setTopicForm] = useState({ title: "", bullets: "" });
  const [topicDeleting, setTopicDeleting] = useState<number | null>(null);
  const [dnpEditing, setDnpEditing] = useState<number | null>(null);
  const [dnpForm, setDnpForm] = useState({ title: "", cause: "", decision: "" });
  const [dnpDeleting, setDnpDeleting] = useState<number | null>(null);
  const [erEditing, setErEditing] = useState<number | null>(null);
  const [erForm, setErForm] = useState({
    title: "",
    perception: "",
    quote: "",
    author: "",
    role: "",
    opportunity: "",
  });
  const [erDeleting, setErDeleting] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: me } = useQuery({
    queryKey: ["exec-me"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id ?? null;
      if (!uid) return { userId: null, companyId: null, activeCompanyId: null, name: null };
      const { data: prof } = await supabase
        .from("profiles")
        .select("company_id, active_company_id, full_name")
        .eq("id", uid)
        .maybeSingle();
      return {
        userId: uid,
        companyId: prof?.company_id ?? null,
        activeCompanyId: prof?.active_company_id ?? null,
        name: prof?.full_name ?? auth.user?.email ?? null,
      };
    },
  });

  const { data: parent } = useQuery({
    queryKey: ["exec-parent", reportId],
    queryFn: async () => {
      const { data } = await supabase
        .from("field_immersion_v2_reports")
        .select("id, client_name, visit_date, company_id, structured_data, content_markdown")
        .eq("id", reportId)
        .maybeSingle();
      return data ?? null;
    },
  });

  // O universo ativo da sessão prevalece. O vínculo do próprio relatório é o
  // fallback seguro durante o carregamento, evitando reutilizar marca persistida.
  const reportCompanyId = me?.activeCompanyId ?? parent?.company_id ?? me?.companyId ?? null;
  const { data: activeCompanyName } = useQuery({
    queryKey: ["exec-active-company", reportCompanyId],
    enabled: Boolean(reportCompanyId),
    queryFn: async () => {
      if (!reportCompanyId) return null;
      const { data: company, error } = await supabase
        .from("companies")
        .select("nome")
        .eq("id", reportCompanyId)
        .single();
      if (error) throw error;
      return company.nome;
    },
  });

  const {
    data: loaded,
    refetch,
    isLoading,
  } = useQuery({
    queryKey: ["exec-report", reportId],
    queryFn: () => loadExecutiveReport(reportId),
  });

  const data = loaded?.data ?? null;
  const versions = loaded?.versions ?? [];
  const closed = data?.status === "closed";

  // Dados comerciais do cliente (mesma fonte da Visão Imersão 2): categoria,
  // atingimento geral e período de referência.
  const parentClientName = parent?.client_name ?? null;
  const parentResolvedClientId =
    (parent?.structured_data as any)?.data?.resolved_client_id ??
    (parent?.structured_data as any)?.resolved_client_id ??
    null;

  const parentIsPartner = Boolean((parent?.structured_data as any)?.partner);

  // Trocar o período de análise (aqui ou na Performance) recalcula atingimento e gráfico.
  const versaoPeriodos = useVersaoDosPeriodos();
  const { data: commercial } = useQuery({
    queryKey: ["exec-commercial", parentResolvedClientId, parentClientName, versaoPeriodos],
    enabled: !parentIsPartner && Boolean(parentResolvedClientId || parentClientName),
    queryFn: async () => {
      let clientRow: any = null;
      if (parentResolvedClientId) {
        const { data: c } = await supabase
          .from("clients")
          .select("id, razao_social, nome_fantasia, categoria, representative_id")
          .eq("id", parentResolvedClientId)
          .maybeSingle();
        clientRow = c ?? null;
      }
      if (!clientRow && parentClientName) {
        const parentTradeName =
          (parent?.structured_data as any)?.data?.client?.trade_name ||
          (parent?.structured_data as any)?.data?.trade_name ||
          (parent?.structured_data as any)?.trade_name ||
          null;

        const cleanCorp = (s: string) =>
          s
            .toUpperCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/\b(LTDA|ME|EPP|EIRELI|S\/A|S\.A\.|SA|SOCIEDADE ANONIMA)\b/g, "")
            .replace(/[^\w\s]/g, " ")
            .replace(/\s+/g, " ")
            .trim();

        const searchTerms = Array.from(
          new Set(
            [
              parentTradeName,
              cleanCorp(parentTradeName || ""),
              parentClientName,
              cleanCorp(parentClientName),
            ]
              .filter((s): s is string => Boolean(s && s.trim().length >= 3))
              .map((s) =>
                s
                  .trim()
                  .toUpperCase()
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, ""),
              ),
          ),
        );

        const orClause = searchTerms
          .flatMap((t) => [`razao_social.ilike.%${t}%`, `nome_fantasia.ilike.%${t}%`])
          .join(",");

        const { data: cands } = await supabase
          .from("clients")
          .select(
            "id, razao_social, nome_fantasia, categoria, representative_id, cidade, municipio, estado",
          )
          .or(orClause)
          .limit(30);

        if (cands && cands.length >= 1) {
          // Nomes parecidos existem em regiões diferentes: nunca pegar o "primeiro" da lista.
          const fold = (v?: string | null) =>
            (v ?? "")
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toUpperCase()
              .trim();
          const loc = String(
            (parent?.structured_data as any)?.data?.client?.location ??
              (parent?.structured_data as any)?.data?.client?.city ??
              (parent?.structured_data as any)?.data?.location ??
              "",
          );
          const locCity = fold(loc.split(",")[0]);
          const locUf = fold(loc.match(/\b([A-Za-z]{2})\s*$/)?.[1]);
          const sameUf = (c: any) => !locUf || fold(c.estado) === locUf;
          const sameCity = (c: any) =>
            !locCity || fold(c.cidade) === locCity || fold(c.municipio) === locCity;
          const byPlace = cands.filter((c) => sameUf(c) && sameCity(c));
          const byUf = cands.filter(sameUf);
          const isExact = (c: any) =>
            Boolean(parentTradeName) &&
            (cleanCorp(c.nome_fantasia || "") === cleanCorp(parentTradeName) ||
              cleanCorp(c.razao_social || "") === cleanCorp(parentTradeName));
          const isExactCorp = (c: any) =>
            cleanCorp(c.razao_social || "") === cleanCorp(parentClientName);
          const pickFrom = (list: any[]) =>
            list.length === 1
              ? list[0]
              : list.filter(isExactCorp).length === 1
                ? list.find(isExactCorp)
                : list.filter(isExact).length === 1
                  ? list.find(isExact)
                  : null;
          clientRow = pickFrom(byPlace) ?? pickFrom(byUf) ?? null;
        }
      }
      if (!clientRow) return null;

      const res = await resolveClientCommercialData(clientRow.id);
      if (res.status === "not_found") return null;

      return {
        clientId: res.clientId,
        razaoSocial: res.razaoSocial,
        nomeFantasia: res.nomeFantasia ?? clientRow.nome_fantasia ?? null,
        representativeId: res.representativeId,
        categoria: res.categoria,
        geralPct: res.geralPct,
        periodoLabel: res.periodoLabel,
        // versão de Performance em que o cliente foi encontrado (o gráfico lê a mesma)
        versionId:
          res.source === "performance_bi" || res.source === "newline_periodo"
            ? (res.versionId ?? null)
            : null,
        source: res.source ?? null,
        codigoErp: res.codigoErp ?? null,
        codigosNewline: res.codigosNewline ?? null,
        pendencia: res.pendencia ?? null,
      };
    },
  });

  // Categoria oficial do histórico formal (quando implantado), independente do período.
  const categoriaOficial = useCategoriaOficial(commercial?.clientId);

  // Leitura executiva = síntese estratégica na íntegra do relatório de imersão.
  const fullReading = useMemo(
    () => buildExecutiveReadingFromImmersion(parent?.structured_data),
    [parent?.structured_data],
  );

  const viewData = useMemo<ExecutiveReportData | null>(() => {
    if (!data) return null;
    const base = closed ? toFinalData(data) : data;
    const manual = new Set(base.client.manual_fields ?? []);
    const attainment = manual.has("attainment")
      ? base.client.attainment || null
      : commercial?.geralPct != null
        ? `${commercial.geralPct.toFixed(1).replace(".", ",")}% · ${commercial.periodoLabel}`
        : // Newline sem atingimento no período: a causa, não um percentual antigo do arquivo.
          (commercial?.pendencia ?? (base.client.attainment || null));
    // No modelo compacto a leitura vem do próprio arquivo (resumo + tópicos).
    const compact = isCompactLayout(base);
    // Ação rejeitada sai do relatório, junto do bloco de diagnóstico que ficar sem ação.
    const actions = base.actions.filter((a) => a.status !== "rejected");
    const keptIds = new Set(actions.map((a) => a.id));
    const decision_blocks = isCompactV2(base)
      ? base.decision_blocks
      : base.decision_blocks
          .map((b) => ({ ...b, action_ids: b.action_ids.filter((id) => keptIds.has(id)) }))
          .filter((b) => b.action_ids.length > 0);
    const resolvedTradeName = extractTradeName({
      explicitTradeName: base.client.trade_name,
      razaoSocial: commercial?.razaoSocial || base.client.display_name || parent?.client_name,
      dbTradeName: commercial?.nomeFantasia,
      textSources: [
        parent?.content_markdown,
        base.executive_reading,
        base.executive_summary,
        ...(base.evidence_recommendations ?? []).map((e) => e.evidence?.quote || ""),
        ...(base.decision_blocks ?? []).map((b) => b.evidence?.quote || ""),
      ],
      structuredData: parent?.structured_data,
    });

    return {
      ...base,
      actions,
      decision_blocks,
      companyName: activeCompanyName || "Newline",
      executive_reading: compact ? base.executive_reading : fullReading || base.executive_reading,
      client: {
        ...base.client,
        trade_name: resolvedTradeName,
        attainment,
        category: manual.has("category")
          ? base.client.category || null
          : categoriaOficial || commercial?.categoria || base.client.category || null,
      },
    };
  }, [data, closed, commercial, categoriaOficial, fullReading, activeCompanyName, parent]);

  const { data: emailLogs = [] } = useQuery({
    queryKey: ["exec-email-logs", data?.id, historyOpen],
    queryFn: () => (data?.id ? listEmailLogs(data.id) : Promise.resolve([])),
    enabled: !!data?.id && historyOpen,
  });

  async function handleFile(file: File) {
    setImporting(true);
    setParseError(null);
    try {
      const text = await file.text();
      const parsed = parseExecutiveReportFile(text);
      const parentInfo = (parent?.structured_data as any)?.data ?? {};
      const resolvedTradeName = extractTradeName({
        explicitTradeName: parsed.client.trade_name,
        razaoSocial: commercial?.razaoSocial || parent?.client_name || parsed.client.display_name,
        dbTradeName: commercial?.nomeFantasia,
        textSources: [
          parent?.content_markdown,
          parsed.executive_reading,
          parsed.executive_summary,
          ...(parsed.evidence_recommendations ?? []).map((e) => e.evidence?.quote || ""),
          ...(parsed.decision_blocks ?? []).map((b) => b.evidence?.quote || ""),
        ],
        structuredData: parent?.structured_data,
      });
      // "Atualizar": substitui integralmente os dados atuais pelo novo arquivo.
      if (data?.id) await deleteExecutiveReport(data.id);
      await createExecutiveReport({
        immersionReportId: reportId,
        companyId: parent?.company_id ?? me?.companyId ?? null,
        userId: me?.userId ?? null,
        parsed: {
          ...parsed,
          client: {
            ...parsed.client,
            trade_name: resolvedTradeName,
            visit_date: parsed.client.visit_date || parent?.visit_date || null,
            representative:
              parsed.client.representative || parentInfo?.metadata?.representative_name || null,
            consultant: parsed.client.consultant || parentInfo?.metadata?.consultant_name || null,
          },
        },
        filename: file.name,
        clientDisplayName: parent?.client_name || parsed.client.display_name,
      });
      await refetch();
      toast.success("Relatório executivo importado.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Falha ao ler o arquivo.";
      setParseError(msg);
      toast.error("Arquivo não reconhecido.");
    } finally {
      setImporting(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function mutate(
    action: ExecutiveAction,
    patch: Partial<ExecutiveAction>,
    label: string,
    note?: string,
  ) {
    setBusy(true);
    try {
      await updateAction(action, patch, { userId: me?.userId ?? null, label, note });
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar a ação.");
    } finally {
      setBusy(false);
    }
  }

  async function persistBlocks(blocks: any[]) {
    if (!data?.id) return;
    setBusy(true);
    try {
      await saveDecisionBlocks(data.id, blocks);
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o bloco.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveBlock() {
    if (!data || !blockEditing) return;
    const blocks = data.decision_blocks.map((b) =>
      b.id === blockEditing.id
        ? {
            ...b,
            title: blockForm.title,
            fact: blockForm.fact || null,
            cause: blockForm.cause || null,
            impact: blockForm.impact || null,
          }
        : b,
    );
    setBlockEditing(null);
    await persistBlocks(blocks as any[]);
    toast.success("Bloco atualizado.");
  }

  async function persistTopics(topics: any[]) {
    if (!data?.id) return;
    setBusy(true);
    try {
      await saveExecutiveTopics(data.id, topics as any);
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o bloco.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveBriefing(client: ExecutiveReportData["client"], brands: string[]) {
    if (!data?.id) return;
    setBusy(true);
    try {
      await saveExecutiveBriefing(data.id, client, brands);
      await refetch();
      setBriefingEditing(false);
      toast.success("Briefing atualizado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o briefing.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveIntro() {
    if (!data?.id) return;
    const field = isCompactLayout(data) ? "executive_summary" : "executive_reading";
    setBusy(true);
    try {
      await saveExecutiveIntro(data.id, field, introText);
      await refetch();
      setIntroEditing(false);
      toast.success("Texto atualizado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o texto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTopic() {
    if (!data || topicEditing === null) return;
    const list = (data.executive_topics ?? []).map((t, i) =>
      i === topicEditing
        ? {
            title: topicForm.title,
            bullets: topicForm.bullets
              .split("\n")
              .map((l) => l.replace(/^[-*\s]+/, "").trim())
              .filter(Boolean),
          }
        : t,
    );
    setTopicEditing(null);
    await persistTopics(list as any[]);
    toast.success("Bloco atualizado.");
  }

  async function persistDnp(items: any[]) {
    if (!data?.id) return;
    setBusy(true);
    try {
      await saveDoNotPrioritize(data.id, items as any);
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o bloco.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDnp() {
    if (!data || dnpEditing === null) return;
    const list = (data.do_not_prioritize ?? []).map((n, i) =>
      i === dnpEditing
        ? { ...(n as any), title: dnpForm.title, cause: dnpForm.cause, decision: dnpForm.decision }
        : n,
    );
    setDnpEditing(null);
    await persistDnp(list as any[]);
    toast.success("Bloco atualizado.");
  }

  async function handleDeleteDnp() {
    if (!data || dnpDeleting === null) return;
    const list = (data.do_not_prioritize ?? []).filter((_, i) => i !== dnpDeleting);
    setDnpDeleting(null);
    await persistDnp(list as any[]);
    toast.success("Bloco excluído.");
  }

  async function persistEr(items: any[]) {
    if (!data?.id) return;
    setBusy(true);
    try {
      await saveEvidenceRecommendations(data.id, items as any);
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar o bloco.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEr() {
    if (!data || erEditing === null) return;
    const list = (data.evidence_recommendations ?? []).map((e, i) =>
      i === erEditing
        ? {
            ...e,
            title: erForm.title,
            perception: erForm.perception || null,
            evidence: erForm.quote
              ? { quote: erForm.quote, author: erForm.author || null, role: erForm.role || null }
              : null,
            opportunity: erForm.opportunity || null,
          }
        : e,
    );
    setErEditing(null);
    await persistEr(list as any[]);
    toast.success("Bloco atualizado.");
  }

  async function handleDeleteEr() {
    if (!data || erDeleting === null) return;
    const list = (data.evidence_recommendations ?? []).filter((_, i) => i !== erDeleting);
    setErDeleting(null);
    await persistEr(list as any[]);
    toast.success("Bloco excluído.");
  }

  async function handleDeleteTopic() {
    if (!data || topicDeleting === null) return;
    const list = (data.executive_topics ?? []).filter((_, i) => i !== topicDeleting);
    setTopicDeleting(null);
    await persistTopics(list as any[]);
    toast.success("Bloco excluído.");
  }

  async function handleDeleteBlock() {
    if (!data || !blockDeleting) return;
    const blocks = data.decision_blocks.filter((b) => b.id !== blockDeleting.id);
    setBlockDeleting(null);
    await persistBlocks(blocks as any[]);
    toast.success("Bloco excluído.");
  }

  async function handleRevisar() {
    if (!data?.id) return;
    await reopenReport(data.id);
    await refetch();
    toast.success("Relatório reaberto para revisão.");
  }

  async function handleDelete() {
    if (!data?.id) return;
    setBusy(true);
    try {
      await deleteExecutiveReport(data.id);
      await refetch();
      setConfirmDelete(false);
      toast.success("Relatório executivo excluído.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível excluir o relatório.");
    } finally {
      setBusy(false);
    }
  }

  const clientName = parent?.client_name ?? data?.client.display_name ?? "Cliente";

  // Distingue ações já previstas no relatório de imersão original (espelho da
  // Gestão de Tarefas) das sugestões novas geradas com o relatório executivo.
  const parentClientId = (parent?.structured_data as any)?.data?.metadata?.client_id ?? null;
  const { data: existingActions = [] } = useExistingClientActions(parentClientId, clientName);
  const originOf = useMemo(() => {
    const cache = new Map<string, { existing: boolean; displayTitle: string }>();
    return (a: ExecutiveAction) => {
      // chave inclui o título: editar a ação invalida o resultado em cache
      const key = `${a.id}::${a.title}`;
      if (!cache.has(key)) {
        const r = resolveActionOrigin(a.title, existingActions);
        cache.set(key, { existing: !!r.existing, displayTitle: r.displayTitle });
      }
      return cache.get(key)!;
    };
  }, [existingActions]);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16">
      <PageHeader
        title="Relatório Executivo"
        subtitle={clientName}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <>
                {viewData && (
                  <ListenReportButton
                    data={viewData}
                    autoStart={
                      typeof window !== "undefined" &&
                      new URLSearchParams(window.location.search).get("ouvir") === "1"
                    }
                  />
                )}
                <Button size="sm" onClick={() => viewData && exportExecutiveReportPdf(viewData)}>
                  <FileDown className="mr-1 h-4 w-4" /> Exportar PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEmailOpen(true)}>
                  <Mail className="mr-1 h-4 w-4" /> Enviar por e-mail
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setWhatsappOpen(true)}
                  className="hover:border-emerald-500/50 hover:bg-emerald-500/10 transition-colors"
                >
                  <MessageCircle className="mr-1 h-4 w-4 text-emerald-600 dark:text-emerald-400" />{" "}
                  Enviar por WhatsApp
                </Button>
                {closed && (
                  <Button size="sm" variant="outline" onClick={() => void handleRevisar()}>
                    <RefreshCw className="mr-1 h-4 w-4" /> Revisar
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => inputRef.current?.click()}
                  disabled={importing}
                >
                  {importing ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-1 h-4 w-4" />
                  )}
                  Atualizar
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="mr-1 h-4 w-4" /> Excluir
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)}>
                  <History className="mr-1 h-4 w-4" /> Histórico de envios
                </Button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".txt,.md,.markdown,text/plain,text/markdown"
                  className="hidden"
                  aria-label="Selecionar novo arquivo do relatório executivo"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
              </>
            )}
            <Button asChild size="sm" variant="ghost">
              <Link to="/visao-imersao-2">
                <ArrowLeft className="mr-1 h-4 w-4" /> Visão Imersão 2
              </Link>
            </Button>
          </div>
        }
      />

      {isLoading && (
        <div className="flex items-center gap-2 py-16 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </div>
      )}

      {!isLoading && !data && (
        <Card className="mt-6">
          <CardContent className="space-y-4 p-10 text-center">
            <h1 className="text-2xl font-bold">RELATÓRIO EXECUTIVO</h1>
            <p className="text-lg font-medium">{clientName}</p>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              Carregue o arquivo executivo para estruturar a versão de decisão desta imersão.
            </p>
            {parseError && (
              <Alert variant="destructive" className="mx-auto max-w-xl text-left">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Arquivo não reconhecido</AlertTitle>
                <AlertDescription>{parseError}</AlertDescription>
              </Alert>
            )}
            <Button onClick={() => inputRef.current?.click()} disabled={importing}>
              {importing ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <FileUp className="mr-1 h-4 w-4" />
              )}
              Carregar arquivo
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".txt,.md,.markdown,text/plain,text/markdown"
              className="hidden"
              aria-label="Selecionar arquivo do relatório executivo"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
          </CardContent>
        </Card>
      )}

      {viewData && (
        <div className="mt-6 space-y-8">
          <BriefingChapter
            data={viewData}
            readOnly={closed}
            onEdit={() => setBriefingEditing(true)}
          />
          <LeituraChapter
            data={viewData}
            readOnly={closed}
            onEditIntro={() => {
              setIntroText(
                (isCompactLayout(viewData)
                  ? viewData.executive_summary
                  : viewData.executive_reading) ?? "",
              );
              setIntroEditing(true);
            }}
            onEditTopic={(i) => {
              const t = (viewData.executive_topics ?? [])[i];
              setTopicEditing(i);
              setTopicForm({
                title: t?.title ?? "",
                bullets: (t?.bullets ?? []).join("\n"),
              });
            }}
            onDeleteTopic={(i) => setTopicDeleting(i)}
          />
          {!closed && commercial?.source === "newline_periodo" && (
            <PeriodoAnaliseNewline repId={commercial.representativeId} className="print:hidden" />
          )}
          {commercial?.representativeId && commercial?.razaoSocial && (
            <ClientFamiliasChart
              repId={commercial.representativeId}
              razaoSocial={commercial.razaoSocial}
              companyId={null}
              filterFams={[]}
              versionId={commercial.versionId}
              semPerformance={
                commercial.source !== "performance_bi" && commercial.source !== "newline_periodo"
              }
              codigoErp={commercial.codigoErp}
              codigosNewline={commercial.codigosNewline}
              reportId={reportId}
              clientName={commercial.nomeFantasia || commercial.razaoSocial || clientName}
            />
          )}

          {commercial?.representativeId && commercial?.razaoSocial && (
            <CategoriaClienteExecutivo
              repId={commercial.representativeId}
              razaoSocial={commercial.razaoSocial}
              versionId={commercial.versionId}
            />
          )}

          {isCompactV2(viewData) ? (
            <>
              <EvidenciasChapter
                data={viewData}
                readOnly={closed}
                onEditItem={(i) => {
                  const e = (viewData.evidence_recommendations ?? [])[i];
                  setErEditing(i);
                  setErForm({
                    title: e?.title ?? "",
                    perception: e?.perception ?? "",
                    quote: e?.evidence?.quote ?? "",
                    author: e?.evidence?.author ?? "",
                    role: e?.evidence?.role ?? "",
                    opportunity: e?.opportunity ?? "",
                  });
                }}
                onDeleteItem={(i) => setErDeleting(i)}
              />
              <AcoesSugeridasChapter
                data={viewData}
                readOnly={closed}
                originOf={originOf}
                onValidate={setValidating}
                onEdit={(a) => setEditing(a)}
                onReject={(a) => {
                  setRejecting(a);
                  setRejectReason("");
                }}
              />
            </>
          ) : (
            <DiagnosticoChapter
              data={viewData}
              readOnly={closed}
              originOf={originOf}
              onValidate={setValidating}
              onEdit={(a) => setEditing(a)}
              onReject={(a) => {
                setRejecting(a);
                setRejectReason("");
              }}
              onEditBlock={(b) => {
                setBlockEditing(b);
                setBlockForm({
                  title: b.title ?? "",
                  fact: (b as any).fact ?? "",
                  cause: (b as any).cause ?? "",
                  impact: (b as any).impact ?? "",
                });
              }}
              onDeleteBlock={(b) => setBlockDeleting(b)}
            />
          )}
          <NaoPrioridadeChapter
            data={viewData}
            readOnly={closed}
            num={isCompactV2(viewData) ? "05" : "04"}
            onEditItem={(i) => {
              const n = (viewData.do_not_prioritize ?? [])[i] as any;
              setDnpEditing(i);
              setDnpForm({
                title: n?.title ?? "",
                cause: n?.cause ?? "",
                decision: n?.decision ?? "",
              });
            }}
            onDeleteItem={(i) => setDnpDeleting(i)}
          />
        </div>
      )}

      {data && (
        <BriefingEditDialog
          open={briefingEditing}
          onOpenChange={setBriefingEditing}
          client={data.client}
          brands={data.brands_observed}
          busy={busy}
          onSave={(c, b) => void handleSaveBriefing(c, b)}
        />
      )}

      <Dialog open={introEditing} onOpenChange={setIntroEditing}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Editar texto de introdução</DialogTitle>
          </DialogHeader>
          <Textarea rows={14} value={introText} onChange={(e) => setIntroText(e.target.value)} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIntroEditing(false)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => void handleSaveIntro()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={topicEditing !== null} onOpenChange={(v) => !v && setTopicEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar bloco</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              rows={2}
              placeholder="Título do bloco"
              value={topicForm.title}
              onChange={(e) => setTopicForm((f) => ({ ...f, title: e.target.value }))}
            />
            <Textarea
              rows={6}
              placeholder="Um item por linha"
              value={topicForm.bullets}
              onChange={(e) => setTopicForm((f) => ({ ...f, bullets: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTopicEditing(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => void handleSaveTopic()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={erEditing !== null} onOpenChange={(v) => !v && setErEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar evidência</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="Título"
              value={erForm.title}
              onChange={(e) => setErForm((f) => ({ ...f, title: e.target.value }))}
            />
            <Textarea
              rows={3}
              placeholder="Percepção"
              value={erForm.perception}
              onChange={(e) => setErForm((f) => ({ ...f, perception: e.target.value }))}
            />
            <Textarea
              rows={2}
              placeholder="Citação (opcional)"
              value={erForm.quote}
              onChange={(e) => setErForm((f) => ({ ...f, quote: e.target.value }))}
            />
            <Input
              placeholder="Autor"
              value={erForm.author}
              onChange={(e) => setErForm((f) => ({ ...f, author: e.target.value }))}
            />
            <Input
              placeholder="Função"
              value={erForm.role}
              onChange={(e) => setErForm((f) => ({ ...f, role: e.target.value }))}
            />
            <Textarea
              rows={2}
              placeholder="Oportunidade (frase curta)"
              value={erForm.opportunity}
              onChange={(e) => setErForm((f) => ({ ...f, opportunity: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setErEditing(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => void handleSaveEr()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={erDeleting !== null} onOpenChange={(v) => !v && setErDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir bloco</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            O bloco será removido do relatório, do PDF e do e-mail.
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setErDeleting(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void handleDeleteEr()}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dnpEditing !== null} onOpenChange={(v) => !v && setDnpEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar bloco</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="Título"
              value={dnpForm.title}
              onChange={(e) => setDnpForm((f) => ({ ...f, title: e.target.value }))}
            />
            <Textarea
              placeholder="Causa"
              rows={3}
              value={dnpForm.cause}
              onChange={(e) => setDnpForm((f) => ({ ...f, cause: e.target.value }))}
            />
            <Textarea
              placeholder="Decisão recomendada"
              rows={3}
              value={dnpForm.decision}
              onChange={(e) => setDnpForm((f) => ({ ...f, decision: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDnpEditing(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => void handleSaveDnp()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dnpDeleting !== null} onOpenChange={(v) => !v && setDnpDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir bloco</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            O bloco será removido do relatório, do PDF e do e-mail.
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDnpDeleting(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void handleDeleteDnp()}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={topicDeleting !== null} onOpenChange={(v) => !v && setTopicDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir bloco</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            O bloco sai da leitura executiva, do PDF e do e-mail.
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTopicDeleting(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void handleDeleteTopic()}>
              Excluir bloco
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!blockEditing} onOpenChange={(v) => !v && setBlockEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar bloco</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              rows={2}
              placeholder="Título do diagnóstico"
              value={blockForm.title}
              onChange={(e) => setBlockForm((f) => ({ ...f, title: e.target.value }))}
            />
            <Textarea
              rows={3}
              placeholder="Fato / percepção observada"
              value={blockForm.fact}
              onChange={(e) => setBlockForm((f) => ({ ...f, fact: e.target.value }))}
            />
            <Textarea
              rows={2}
              placeholder="Causa (opcional)"
              value={blockForm.cause}
              onChange={(e) => setBlockForm((f) => ({ ...f, cause: e.target.value }))}
            />
            <Textarea
              rows={2}
              placeholder="Impacto (opcional)"
              value={blockForm.impact}
              onChange={(e) => setBlockForm((f) => ({ ...f, impact: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBlockEditing(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => void handleSaveBlock()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!blockDeleting} onOpenChange={(v) => !v && setBlockDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir bloco</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            O bloco de diagnóstico sai do relatório, do PDF e do e-mail. As ações vinculadas
            permanecem registradas no Plano de Ação.
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBlockDeleting(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void handleDeleteBlock()}>
              Excluir bloco
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir relatório executivo</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Esta ação remove o relatório executivo desta imersão, incluindo ações e versões. A Visão
            Imersão 2 original não é afetada.
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void handleDelete()}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ActionEditDialog
        action={editing}
        open={!!editing}
        onOpenChange={(v) => !v && setEditing(null)}
        onSave={(patch) => {
          if (editing) void mutate(editing, { ...patch, status: "edited" }, "editou");
          setEditing(null);
        }}
      />

      <ValidateActionKanbanDialog
        action={validating}
        client={
          commercial?.clientId && commercial.razaoSocial
            ? { id: commercial.clientId, name: commercial.razaoSocial }
            : null
        }
        representative={
          commercial?.representativeId && viewData?.client.representative
            ? { id: commercial.representativeId, name: viewData.client.representative }
            : null
        }
        onClose={() => setValidating(null)}
        onCreated={async (action) => {
          await updateAction(
            action,
            {
              status: "validated",
              validated_at: new Date().toISOString(),
              validated_by: me?.userId ?? null,
            },
            { userId: me?.userId ?? null, label: "validou" },
          );
          await refetch();
        }}
      />

      <Dialog open={!!rejecting} onOpenChange={(v) => !v && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar ação</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            A ação permanece registrada para auditoria, mas não entra no relatório final.
          </p>
          <Textarea
            rows={3}
            placeholder="Motivo (opcional)"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (rejecting)
                  void mutate(
                    rejecting,
                    { status: "rejected", reject_reason: rejectReason || null },
                    "rejeitou",
                    rejectReason,
                  );
                setRejecting(null);
              }}
            >
              Rejeitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Histórico de envios</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {emailLogs.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum envio registrado.</p>
            )}
            {emailLogs.map((l) => (
              <div key={l.id} className="rounded-md border p-3 text-sm">
                <p className="font-medium">{l.subject}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(l.sent_at).toLocaleString("pt-BR")}
                  {l.sent_by_name ? ` · ${l.sent_by_name}` : ""} · {l.status}
                </p>
                <p className="mt-1 text-xs">{(l.recipients ?? []).join(", ")}</p>
                {l.error && <p className="mt-1 text-xs text-destructive">{l.error}</p>}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {viewData && data?.id && (
        <EnviarEmailDialog
          open={emailOpen}
          onOpenChange={setEmailOpen}
          data={viewData}
          repId={commercial?.representativeId ?? null}
          razaoSocial={commercial?.razaoSocial ?? null}
          appUrl={`${typeof window !== "undefined" ? window.location.origin : ""}/visao-imersao-2/${reportId}/executivo`}
          onSent={async ({ recipients, subject, attachPdf, error }) => {
            await logEmail({
              reportId: data.id!,
              versionId: versions[0]?.id ?? null,
              companyId: parent?.company_id ?? me?.companyId ?? null,
              userId: me?.userId ?? null,
              userName: me?.name ?? null,
              recipients,
              subject,
              attachPdf,
              status: error ? "failed" : "sent",
              error: error ?? null,
            });
          }}
        />
      )}

      {viewData && (
        <EnviarWhatsappDialog
          open={whatsappOpen}
          onOpenChange={setWhatsappOpen}
          data={viewData}
          appUrl={typeof window !== "undefined" ? window.location.origin : "https://poolflux.app"}
          immersionReportId={reportId}
        />
      )}
    </div>
  );
}
