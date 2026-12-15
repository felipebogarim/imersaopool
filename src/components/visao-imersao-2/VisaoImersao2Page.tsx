import { type PerfResumo } from "@/lib/visao-rep";
import { describeSaveError, normalizeVisitDate } from "@/lib/visao-imersao-2-save";

import { useMemo, useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useVersaoDosPeriodos } from "@/lib/performance-newline-selecao";
import { PeriodoAnaliseNewline } from "@/components/newline/PeriodoAnaliseNewline";
import { useCategoriaOficial } from "@/components/performance-metas/use-categoria-oficial";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { 
  ExecutiveBriefV2
} from "@/components/visao-rep2/ExecutiveBriefV2";

import { AreasAprofundamento } from "@/components/visao-imersao-2/AreasAprofundamento";

import { LeituraIntegradaV2 } from "@/components/visao-rep2/LeituraIntegradaV2";
import { ClientFamiliasChart } from "@/components/ClientFamiliasChart";
import { Immersion2DataSchema } from "@/lib/visao-imersao-2-parser";
import {
  extractEditorialChapters,
  buildVisaoImersao2ViewModel,
} from "@/lib/visao-imersao-2-import";
import { withGroupComparison } from "@/lib/visao-imersao-2-grupo";
import {
  VisaoImersao2Importer,
  type VisaoImersao2Import,
} from "@/components/visao-imersao-2/VisaoImersao2Importer";
import { VisaoImersao2ExportDialog } from "@/components/visao-imersao-2/VisaoImersao2ExportDialog";
import { VisaoImersao2ImportPreview } from "@/components/visao-imersao-2/VisaoImersao2ImportPreview";
import { AcoesComerciaisCliente } from "@/components/visao-imersao-2/AcoesComerciaisCliente";
import { ExecutiveReportButton } from "@/components/executive-report/ExecutiveReportButton";
import { BrandPositioningRadarV2 } from "@/components/visao-rep2/BrandPositioningRadarV2";
import { buildPerspectivasVM } from "@/lib/visao-rep2-perspectivas";
import {
  resolveClientCommercialData,
  type ResolvedClientCommercialData,
} from "@/lib/client-commercial-resolver";
import {
  PARTNER_KIND_LABELS,
  partnerKindLabel,
  coercePartner,
  readPartner,
  type PartnerKind,
  type ReportPartner,
} from "@/lib/visao-imersao-2-partner";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  ArrowLeft, 
  Compass,
  Save,
  AlertCircle,
  MoreVertical,
  Mail,
  MessageCircle,
  Link as LinkIcon,
  Pencil,
  Trash2,
  Search,
  CheckCircle2,
  Building2,
  Loader2,
  Handshake,
  Download,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  EMPTY_LIST_FILTERS,
  matchesListFilters,
  reportClientId,
  reportListMeta,
  type ListClient,
  type ListRep,
  type ReportListFilters,
  type ReportListMeta,
} from "@/lib/visao-imersao-2-list";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";


import { useNavigate } from "@tanstack/react-router";

export function VisaoImersao2Page({ reportId }: { reportId?: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [avulso, setAvulso] = useState<VisaoImersao2Import | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [preview, setPreview] = useState<VisaoImersao2Import | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const [dirty, setDirty] = useState(false);
  const [duplicata, setDuplicata] = useState<any | null>(null);
  /** Data informada à mão quando o arquivo não traz a data da visita. */
  const [dataManual, setDataManual] = useState<string | null>(null);
  const [pedirData, setPedirData] = useState(false);
  const [dataDigitada, setDataDigitada] = useState("");
  const [excluir, setExcluir] = useState<any | null>(null);

  const [vincularOpen, setVincularOpen] = useState(false);
  const [buscaTermo, setBuscaTermo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [clientesEncontrados, setClientesEncontrados] = useState<any[]>([]);

  // Parceiro especificador (arquiteto, light designer…): relatório que não é de cliente cadastrado.
  const [partner, setPartner] = useState<ReportPartner | null>(null);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [partnerStep, setPartnerStep] = useState<"confirm" | "form">("form");
  const [partnerDraft, setPartnerDraft] = useState<ReportPartner>({ kind: "arquiteto" });
  const [partnerAsked, setPartnerAsked] = useState(false);

  function linkRelatorio(r: any) {
    return `${window.location.origin}/visao-imersao-2/${r.id}`;
  }

  function resumoRelatorio(r: any) {
    const dt = r.visit_date ? new Date(`${r.visit_date}T00:00:00`).toLocaleDateString("pt-BR") : "—";
    return `Visão Imersão 2 · ${r.client_name} · ${dt}\n${linkRelatorio(r)}`;
  }


  function compartilharEmail(r: any) {
    const subject = `Visão Imersão 2 · ${r.client_name}`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(resumoRelatorio(r))}`;
  }

  function compartilharWhats(r: any) {
    window.open(`https://wa.me/?text=${encodeURIComponent(resumoRelatorio(r))}`, "_blank");
  }

  async function excluirRelatorio(id: string) {
    const { data, error } = await supabase
      .from("field_immersion_v2_reports")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) {
      toast.error("Não foi possível excluir o relatório.");
      return;
    }
    if (!data || data.length === 0) {
      toast.error("Você não tem permissão para excluir este relatório.");
      return;
    }

    setExcluir(null);
    await queryClient.invalidateQueries({ queryKey: ["vi2-reports"] });
    await refetchReports();
    toast.success("Relatório excluído.");
  }




  const { data: reports = [], refetch: refetchReports } = useQuery({
    queryKey: ["vi2-reports"],
    queryFn: async () => {
      const { data } = await supabase
        .from("field_immersion_v2_reports")
        .select("id, client_name, visit_date, source_filename, content_markdown, structured_data, created_at")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const [listFilters, setListFilters] = useState<ReportListFilters>(EMPTY_LIST_FILTERS);

  const { data: listReps = [] } = useQuery({
    queryKey: ["vi2-list-reps"],
    queryFn: async () => {
      const { data } = await supabase.from("representatives").select("nome, representacao, regiao");
      return (data ?? []) as ListRep[];
    },
  });

  const resolvedIds = useMemo(
    () => Array.from(new Set((reports as any[]).map((r) => reportClientId(r.structured_data)).filter(Boolean))),
    [reports],
  );
  const { data: listClients = [] } = useQuery({
    queryKey: ["vi2-list-clients", resolvedIds],
    enabled: resolvedIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("clients")
        .select("id, categoria, representatives:representative_id (nome, representacao, regiao)")
        .in("id", resolvedIds);
      return (data ?? []) as unknown as ListClient[];
    },
  });

  const rowsMeta = useMemo(() => {
    const byId = new Map(listClients.map((c) => [c.id, c]));
    return (reports as any[]).map((r) => ({ r, meta: reportListMeta(r, byId, listReps) }));
  }, [reports, listClients, listReps]);

  const filteredRows = useMemo(
    () => rowsMeta.filter(({ r, meta }) => matchesListFilters(r, meta, listFilters)),
    [rowsMeta, listFilters],
  );

  const filterOptions = useMemo(() => {
    const uniq = (pick: (m: ReportListMeta) => string) =>
      Array.from(new Set(rowsMeta.map((x) => pick(x.meta)).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      );
    return {
      representante: uniq((m) => m.representante),
      regiao: uniq((m) => m.regiao),
      categoria: uniq((m) => m.categoria),
    };
  }, [rowsMeta]);

  /** Abre diretamente o relatório salvo quando a URL traz /visao-imersao-2/<id>. */
  useEffect(() => {
    if (!reportId || !reports.length) return;
    if (avulso?.id === reportId) return;
    const match = (reports as any[]).find((r) => r.id === reportId);
    if (match) {
      abrirRelatorio(match, { navegar: false });
      if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId, reports.length, avulso?.id]);

  function voltarParaLista() {
    setAvulso(null);
    setDirty(false);
    if (reportId) void navigate({ to: "/visao-imersao-2" });
  }

  function abrirRelatorio(report: any, opts?: { navegar?: boolean }) {
    try {
      const stored = report.structured_data as Record<string, unknown> | null;
      const data = Immersion2DataSchema.parse((stored as any)?.data ?? stored);
      setAvulso({
        data,
        chapters: extractEditorialChapters(report.content_markdown),
        arquivo: report.source_filename,
        markdown: report.content_markdown,
        id: report.id,
      });
      setPartner(readPartner(stored));
      setPartnerAsked(true);
      setDirty(false);
      if (opts?.navegar !== false && report.id) {
        void navigate({ to: "/visao-imersao-2/$reportId", params: { reportId: String(report.id) } });
      }
    } catch {
      toast.error("Relatório salvo não é compatível com o schema V2.");
    }
  }


  const visao = useMemo(() => {
    if (!avulso) return null;
    try {
      return buildVisaoImersao2ViewModel(avulso.data, avulso.chapters);
    } catch (e: any) {
      console.error("[VisaoImersao2] Erro ao montar view-model:", e);
      return null;
    }
  }, [avulso]);

  /** Base comparável: demais relatórios salvos (um por cliente), exceto o aberto. */
  const outrosRelatorios = useMemo(() => {
    if (!avulso) return [] as NonNullable<typeof visao>[];
    const atualNome = (avulso.data.client.name ?? "").trim().toLowerCase();
    const vistos = new Set<string>();
    const out: NonNullable<typeof visao>[] = [];
    for (const r of reports as any[]) {
      if (r.id === avulso.id) continue;
      const nome = String(r.client_name ?? "").trim().toLowerCase();
      if (!nome || nome === atualNome || vistos.has(nome)) continue;
      try {
        const stored = r.structured_data as Record<string, unknown> | null;
        const data = Immersion2DataSchema.parse((stored as any)?.data ?? stored);
        const vm = buildVisaoImersao2ViewModel(data, extractEditorialChapters(r.content_markdown));
        if (!vm) continue;
        vistos.add(nome);
        out.push(vm);
      } catch {
        /* relatório incompatível é ignorado na base comparativa */
      }
    }
    return out;
  }, [reports, avulso]);

  /** Teia exige posicionamento de marcas; o paralelo com o grupo usa toda a base. */
  const comparaveis = useMemo(
    () => outrosRelatorios.filter(v => !!v.brand_positioning),
    [outrosRelatorios],
  );

  /** Relatório enriquecido com o paralelo calculado contra os demais clientes. */
  const visaoComGrupo = useMemo(
    () => (visao ? withGroupComparison(visao, outrosRelatorios) : null),
    [visao, outrosRelatorios],
  );



  function confirmarImportacao() {
    if (!preview) return;
    try {
      buildVisaoImersao2ViewModel(preview.data, preview.chapters);
      let next = preview;
      const subject = preview.subject;
      if (subject) {
        // Vínculo escolhido na abertura (representante + cliente ou tipo não cadastrado)
        // prevalece sobre a busca automática pelo nome do arquivo.
        const clientId = subject.client?.id;
        next = {
          ...preview,
          data: {
            ...preview.data,
            resolved_client_id: clientId,
            client: {
              ...preview.data.client,
              representative: preview.data.client.representative || subject.representative.nome,
              resolved_client_id: clientId,
            },
          },
        };
        setPartner(subject.partner);
        setPartnerAsked(true);
      } else if (!avulso) {
        // Arquivo de parceiro (sem bloco de cliente) já entra marcado como parceiro.
        const fromFile = coercePartner((preview.data as any).partner);
        setPartner(fromFile);
        setPartnerAsked(Boolean(fromFile));
      }
      setAvulso(next);
      setDataManual(null);
      setDirty(true);
      setPreview(null);
      toast.success("Relatório carregado. Clique em Salvar para publicar na lista.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao montar a Visão Imersão 2.");
    }
  }

  async function salvarRelatorio(opts?: { replaceId?: string; visitDate?: string }) {
    if (!avulso) return;
    const visitDate =
      normalizeVisitDate(opts?.visitDate) ??
      normalizeVisitDate(avulso.data.client.visit_date) ??
      normalizeVisitDate(dataManual);
    if (!visitDate) {
      // Arquivo sem data da visita: pede a data antes de salvar.
      setDataDigitada(new Date().toISOString().slice(0, 10));
      setPedirData(true);
      return;
    }
    if (opts?.visitDate) setDataManual(visitDate);
    setSalvando(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error("Sessão inválida.");
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("company_id")
        .eq("id", userId)
        .single();
      if (profileError || !profile?.company_id) throw new Error("Empresa ativa não encontrada.");

      const resolvedId = partner
        ? undefined
        : avulso.data.resolved_client_id ||
          (avulso.data.client as any)?.resolved_client_id ||
          (avulso.data.client as any)?.client_id ||
          undefined;

      const clientName = String(avulso.data.client.name ?? "").trim();
      if (!clientName) throw new Error("Nome do cliente ausente no arquivo.");

      const payload = {
        client_name: clientName,
        visit_date: visitDate,
        source_filename: avulso.arquivo,
        content_markdown: avulso.markdown,
        structured_data: {
          schema: "visao_imersao_2_data_v1",
          block: "visao_imersao_2",
          data: {
            ...avulso.data,
            client: { ...avulso.data.client, visit_date: visitDate },
            resolved_client_id: resolvedId,
          },
          resolved_client_id: resolvedId,
          partner: partner ?? undefined,
          representative: avulso.subject?.representative,
        } as any,
        company_id: profile.company_id,
        created_by: userId,
      };

      const targetId = avulso.id ?? opts?.replaceId;

      if (!targetId) {
        // Regra: apenas um relatório por cliente na mesma data.
        const duplicado = (reports as any[]).find(
          (r) =>
            String(r.client_name ?? "").trim().toLowerCase() ===
              payload.client_name.trim().toLowerCase() && r.visit_date === payload.visit_date,
        );
        if (duplicado) {
          setDuplicata(duplicado);
          setSalvando(false);
          return;
        }
      }

      if (targetId) {
        const { error } = await supabase
          .from("field_immersion_v2_reports")
          .update(payload as any)
          .eq("id", targetId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("field_immersion_v2_reports").insert(payload as any);
        if (error) throw error;
      }

      await queryClient.invalidateQueries({ queryKey: ["vi2-reports"] });
      await refetchReports();
      setDirty(false);
      setAvulso(null);
      setDuplicata(null);
      setDataManual(null);
      toast.success("Relatório salvo. Disponível na lista de Visão Imersão 2.");
    } catch (error) {
      console.error("[visao-imersao-2] save failed", error);
      toast.error(describeSaveError(error));
    } finally {
      setSalvando(false);
    }
  }


  // 1. Busca vínculo persistente ou candidatos em caso de ambiguidade
  const clientName = visao?.metadata?.client_name;
  const representativeName = visao?.metadata?.representative_name;
  const clientTradeName =
    (avulso?.data?.client as any)?.trade_name ||
    (avulso?.data as any)?.trade_name ||
    visao?.metadata?.client_trade_name ||
    "";
  const clientDoc =
    (avulso?.data?.client as any)?.documento ||
    (avulso?.data?.client as any)?.cnpj ||
    (avulso?.data as any)?.documento ||
    (avulso?.data as any)?.cnpj ||
    avulso?.markdown?.match(/(?:documento|cnpj)\s*:\s*([^\n\r]+)/i)?.[1]?.trim() ||
    avulso?.markdown?.match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/)?.[0] ||
    "";
  const clientLocation =
    (avulso?.data?.client as any)?.location ||
    visao?.metadata?.region ||
    avulso?.markdown?.match(/(?:local|cidade)\s*:\s*([^\n\r]+)/i)?.[1]?.trim() ||
    "";

  // Trocar o período de análise recalcula o atingimento e o gráfico por família.
  const versaoPeriodos = useVersaoDosPeriodos();
  const {
    data: commercialData,
    isLoading: carregandoComercial,
    isError: erroComercial,
    refetch: refetchCommercial,
  } = useQuery({
    queryKey: [
      "vi2-commercial",
      versaoPeriodos,
      avulso?.id,
      clientName,
      representativeName,
      clientTradeName,
      clientDoc,
      avulso?.data?.resolved_client_id,
      (avulso?.data?.client as any)?.resolved_client_id,
    ],
    enabled: !!clientName && !partner,
    queryFn: async () => {
      // 1. PRIORIDADE: Vínculo em memória (estado local do componente) ou persistido
      const manualId =
        avulso?.data?.resolved_client_id ||
        (avulso?.data?.client as any)?.resolved_client_id ||
        (avulso?.data?.client as any)?.client_id;
      if (manualId) {
        console.log("[VisaoImersao2] Usando ID de cliente em memória:", manualId);
        return await fetchClientCommercialData(manualId);
      }

      const reportId = avulso?.id;
      if (reportId) {
        const { data: savedReport } = await supabase
          .from("field_immersion_v2_reports")
          .select("structured_data")
          .eq("id", reportId)
          .single();

        const savedClientId =
          (savedReport?.structured_data as any)?.data?.resolved_client_id ||
          (savedReport?.structured_data as any)?.resolved_client_id ||
          (savedReport?.structured_data as any)?.data?.client?.resolved_client_id;
        if (savedClientId) {
          console.log("[VisaoImersao2] Usando ID de cliente persistido:", savedClientId);
          return await fetchClientCommercialData(savedClientId);
        }
      }

      // 2. BUSCA INTELIGENTE DE CANDIDATOS (trade_name, nome fantasia, razão social, documento/cnpj)
      const cleanCorp = (str: string) =>
        str
          .toUpperCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(
            /\b(LTDA|ME|EPP|EIRELI|S\/A|S\.A\.|SA|SOCIEDADE ANONIMA|DISTRIBUIDORA DE MATERIAL ELETRICO E SERVICOS|DISTRIBUIDORA DE MATERIAL ELETRICO|DISTRIBUIDORA|COMERCIO DE MATERIAIS E ARTIGOS ELETRICOS|COMERCIO DE MATERIAIS ELETRICOS|COMERCIO DE MATERIAIS E ARTIGOS EL|MATERIAIS E ARTIGOS ELETRICOS|MATERIAIS E ARTIGOS EL)\b/g,
            "",
          )
          .replace(/[^\w\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();

      const getSignificantPrefixes = (str: string) => {
        const stopWords = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "EM", "COM", "PARA", "POR", "LTDA", "ME", "EPP", "EIRELI"]);
        const words = str
          .toUpperCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^\w\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !stopWords.has(w));
        const prefixes: string[] = [];
        if (words.length >= 2) {
          prefixes.push(words.slice(0, 2).join(" "));
        }
        if (words.length >= 3) {
          prefixes.push(words.slice(0, 3).join(" "));
        }
        return prefixes;
      };

      const namePrefixes = clientName ? getSignificantPrefixes(clientName) : [];
      const tradePrefixes = clientTradeName ? getSignificantPrefixes(clientTradeName) : [];

      const searchPhrases = Array.from(
        new Set(
          [
            clientTradeName,
            cleanCorp(clientTradeName),
            clientName,
            cleanCorp(clientName || ""),
            ...namePrefixes,
            ...tradePrefixes,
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

      const docNumbers: string[] = [];
      if (clientDoc) {
        const rawDoc = clientDoc.trim();
        if (rawDoc.length >= 4) docNumbers.push(rawDoc);
        const digits = rawDoc.replace(/\D/g, "");
        if (digits.length >= 4) {
          docNumbers.push(digits);
          if (digits.length === 14) {
            docNumbers.push(digits.slice(0, 8));
            docNumbers.push(`${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}`);
          }
        }
      }

      let candidates: any[] = [];
      const orClauses: string[] = [];
      for (const phrase of searchPhrases) {
        orClauses.push(`razao_social.ilike.%${phrase}%`);
        orClauses.push(`nome_fantasia.ilike.%${phrase}%`);
      }
      for (const doc of Array.from(new Set(docNumbers))) {
        orClauses.push(`documento.ilike.%${doc}%`);
        orClauses.push(`cnpj.ilike.%${doc}%`);
      }

      if (orClauses.length > 0) {
        const { data } = await supabase
          .from("clients")
          .select(`
            id, 
            razao_social, 
            nome_fantasia, 
            cnpj, 
            documento,
            cidade, 
            estado,
            categoria,
            representative_id,
            representatives:representative_id (nome, representacao)
          `)
          .or(orClauses.join(","))
          .limit(30);

        candidates = data ?? [];
      }

      if (!candidates || candidates.length === 0) return { status: "not_found" };

      // Se houver mais de um candidato, tentar desempatar por documento/CNPJ, localidade, matriz, representante ou correspondência exata
      let chosenCandidate = candidates.length === 1 ? candidates[0] : null;

      if (!chosenCandidate && candidates.length > 1) {
        // Desempate 0: Documento / CNPJ
        if (clientDoc) {
          const targetDigits = clientDoc.replace(/\D/g, "");
          if (targetDigits.length >= 8) {
            const docMatches = candidates.filter((c) => {
              const cDoc = (c.documento || c.cnpj || "").replace(/\D/g, "");
              if (targetDigits.length === 14) {
                return cDoc === targetDigits;
              }
              return cDoc.includes(targetDigits) || targetDigits.includes(cDoc);
            });
            if (docMatches.length === 1) {
              chosenCandidate = docMatches[0];
            } else if (docMatches.length > 1) {
              let narrowed = docMatches;
              if (clientLocation) {
                const normLoc = clientLocation.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                const cm = narrowed.filter((c) => {
                  const cLoc = `${c.cidade || ""} ${c.estado || ""}`.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                  return (c.cidade && normLoc.includes(c.cidade.toUpperCase())) || cLoc.includes(normLoc);
                });
                if (cm.length > 0) narrowed = cm;
              }
              if (narrowed.length === 1) {
                chosenCandidate = narrowed[0];
              } else {
                const matriz = narrowed.find((c) => {
                  const cDoc = (c.documento || c.cnpj || "").replace(/\D/g, "");
                  return cDoc.includes("0001");
                });
                if (matriz) chosenCandidate = matriz;
              }
            }
          }
        }

        // Desempate 1: Representante
        if (!chosenCandidate && representativeName) {
          const normRep = representativeName
            .toUpperCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim();
          const repMatches = candidates.filter((c) => {
            const rNome = String((c as any).representatives?.nome || "")
              .toUpperCase()
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "");
            const rRep = String((c as any).representatives?.representacao || "")
              .toUpperCase()
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "");
            return rNome.includes(normRep) || rRep.includes(normRep) || normRep.includes(rNome);
          });
          if (repMatches.length === 1) {
            chosenCandidate = repMatches[0];
          } else if (repMatches.length > 1) {
            const matriz = repMatches.find((c) => {
              const cDoc = (c.documento || c.cnpj || "").replace(/\D/g, "");
              return cDoc.includes("0001");
            });
            if (matriz) chosenCandidate = matriz;
          }
        }

        // Desempate 2: Razão Social ou Trade Name exato + Localidade
        if (!chosenCandidate) {
          const normTrade = cleanCorp(clientTradeName);
          const normName = cleanCorp(clientName || "");
          const exactMatches = candidates.filter((c) => {
            const cTrade = cleanCorp(c.nome_fantasia || "");
            const cName = cleanCorp(c.razao_social || "");
            return (
              (normTrade && (cTrade === normTrade || cName === normTrade)) ||
              (normName && (cTrade === normName || cName === normName))
            );
          });
          if (exactMatches.length === 1) {
            chosenCandidate = exactMatches[0];
          } else if (exactMatches.length > 1) {
            let cityFiltered = exactMatches;
            if (clientLocation) {
              const normLoc = clientLocation.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
              const cm = cityFiltered.filter((c) => {
                const cLoc = `${c.cidade || ""} ${c.estado || ""}`.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                return (c.cidade && normLoc.includes(c.cidade.toUpperCase())) || cLoc.includes(normLoc);
              });
              if (cm.length > 0) cityFiltered = cm;
            }
            if (cityFiltered.length === 1) {
              chosenCandidate = cityFiltered[0];
            } else {
              const matriz = cityFiltered.find((c) => {
                const cDoc = (c.documento || c.cnpj || "").replace(/\D/g, "");
                return cDoc.includes("0001");
              });
              if (matriz) chosenCandidate = matriz;
            }
          }
        }
      }

      if (chosenCandidate) {
        const candidate = chosenCandidate;
        if (reportId) {
          const { data: current } = await supabase
            .from("field_immersion_v2_reports")
            .select("structured_data")
            .eq("id", reportId)
            .single();

          if (
            !(current?.structured_data as any)?.data?.resolved_client_id &&
            !(current?.structured_data as any)?.resolved_client_id
          ) {
            console.log("[VisaoImersao2] Persistindo vínculo automático único:", candidate.id);
            const currentData =
              (current?.structured_data as any)?.data || (current?.structured_data as any) || {};
            const newData = {
              ...((current?.structured_data as any) || {}),
              data: {
                ...currentData,
                resolved_client_id: candidate.id,
              },
              resolved_client_id: candidate.id,
              resolved_at: new Date().toISOString(),
              resolution_method: "auto_unique",
            };
            await supabase
              .from("field_immersion_v2_reports")
              .update({ structured_data: newData })
              .eq("id", reportId);

            setAvulso((prev) =>
              prev
                ? {
                    ...prev,
                    data: { ...prev.data, resolved_client_id: candidate.id },
                  }
                : null,
            );
          }
        } else {
          // Relatório avulso em memória: já anota no estado para que ao clicar em "Salvar" vá vinculado
          setAvulso((prev) =>
            prev && !prev.data.resolved_client_id
              ? {
                  ...prev,
                  data: { ...prev.data, resolved_client_id: candidate.id },
                }
              : prev,
          );
        }
        return await fetchClientCommercialData(candidate.id);
      }

      // 3. AMBIGUIDADE: Retorna lista de candidatos para seleção manual
      return {
        status: "ambiguous",
        candidates: candidates.map((c) => ({
          id: c.id,
          razao_social: c.razao_social,
          nome_fantasia: c.nome_fantasia,
          cnpj: c.cnpj || c.documento,
          local: `${c.cidade || ""} / ${c.estado || ""}`,
          representante:
            (c as any).representatives?.nome || (c as any).representatives?.representacao || "—",
          categoria: c.categoria,
        })),
      };
    },
  });

  // Categoria oficial do histórico formal (quando implantado), independente do período.
  const categoriaOficial = useCategoriaOficial(
    commercialData && "clientId" in commercialData ? commercialData.clientId : null,
  );

  async function fetchClientCommercialData(clientId: string) {
    return await resolveClientCommercialData(clientId);
  }

  function abrirModalVinculo() {
    const initialTerm =
      clientTradeName ||
      visao?.metadata?.client_name ||
      "";
    setBuscaTermo(initialTerm);
    setVincularOpen(true);
    void executarBuscaClientes(initialTerm);
  }

  async function executarBuscaClientes(termo: string) {
    setBuscando(true);
    try {
      const clean = termo.trim();
      let query = supabase
        .from("clients")
        .select(`
          id, 
          razao_social, 
          nome_fantasia, 
          cnpj, 
          documento,
          cidade, 
          estado,
          categoria,
          representative_id,
          representatives:representative_id (nome, representacao)
        `)
        .order("nome_fantasia", { ascending: true })
        .limit(30);

      if (clean) {
        const norm = clean
          .toUpperCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        const digits = clean.replace(/\D/g, "");
        const conditions = [
          `razao_social.ilike.%${norm}%`,
          `nome_fantasia.ilike.%${norm}%`,
          `cnpj.ilike.%${norm}%`,
          `documento.ilike.%${norm}%`,
        ];
        if (digits.length >= 4) {
          conditions.push(`cnpj.ilike.%${digits}%`);
          conditions.push(`documento.ilike.%${digits}%`);
        }
        query = query.or(conditions.join(","));
      }

      const { data, error } = await query;
      if (error) throw error;
      setClientesEncontrados(data ?? []);
    } catch (e: any) {
      console.error("[VisaoImersao2] Erro na busca manual de clientes:", e);
      toast.error("Falha ao buscar clientes na base comercial.");
    } finally {
      setBuscando(false);
    }
  }

  async function confirmarVinculo(clientId: string) {
    // 1. Atualiza estado em memória imediatamente para renderizar na UI
    setAvulso((prev) =>
      prev
        ? {
            ...prev,
            data: {
              ...prev.data,
              resolved_client_id: clientId,
              client: {
                ...prev.data.client,
                resolved_client_id: clientId,
              },
            },
          }
        : null,
    );
    setDirty(true);
    setVincularOpen(false);

    // 2. Se o relatório já foi salvo, persiste no banco
    if (avulso?.id) {
      setSalvando(true);
      try {
        const { data: current, error: fetchError } = await supabase
          .from("field_immersion_v2_reports")
          .select("structured_data")
          .eq("id", avulso.id)
          .single();

        if (fetchError) throw fetchError;

        const currentData =
          (current?.structured_data as any)?.data || (current?.structured_data as any) || {};
        const newData = {
          ...((current?.structured_data as any) || {}),
          data: {
            ...currentData,
            resolved_client_id: clientId,
            client: {
              ...(currentData.client || {}),
              resolved_client_id: clientId,
            },
          },
          resolved_client_id: clientId,
          resolved_at: new Date().toISOString(),
          resolution_method: "manual",
        };

        const { error: updateError } = await supabase
          .from("field_immersion_v2_reports")
          .update({ structured_data: newData })
          .eq("id", avulso.id);

        if (updateError) throw updateError;
        toast.success("Vínculo comercial confirmado e persistido.");
      } catch (e: any) {
        console.error("[VisaoImersao2] Erro na persistência do vínculo:", e);
        toast.error("Erro ao salvar vínculo no banco: " + e.message);
      } finally {
        setSalvando(false);
      }
    } else {
      toast.success("Cliente vinculado em memória. Clique em 'Salvar relatório' para persistir.");
    }

    await queryClient.invalidateQueries({ queryKey: ["vi2-commercial"] });
    await refetchCommercial();
  }


  function abrirParceiro(step: "confirm" | "form") {
    setPartnerDraft(partner ?? { kind: "arquiteto" });
    setPartnerStep(step);
    setPartnerOpen(true);
  }

  // Cliente não localizado na base: pergunta uma única vez se é parceiro especificador.
  useEffect(() => {
    if (
      avulso &&
      !avulso.id &&
      !partner &&
      !partnerAsked &&
      commercialData?.status === "not_found"
    ) {
      setPartnerAsked(true);
      abrirParceiro("confirm");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avulso, partner, partnerAsked, commercialData?.status]);

  /** Marca (ou desmarca, com `null`) o relatório como de parceiro; persiste se já estiver salvo. */
  async function confirmarParceiro(next: ReportPartner | null) {
    setPartnerOpen(false);
    setPartner(next);
    setPartnerAsked(true);
    setAvulso((prev) =>
      prev && next
        ? {
            ...prev,
            data: {
              ...prev.data,
              resolved_client_id: undefined,
              client: { ...prev.data.client, resolved_client_id: undefined },
            },
          }
        : prev,
    );
    setDirty(true);

    if (!avulso?.id) {
      toast.success(
        next
          ? "Parceiro registrado. Clique em 'Salvar relatório' para persistir."
          : "Marcação de parceiro removida.",
      );
      void queryClient.invalidateQueries({ queryKey: ["vi2-commercial"] });
      return;
    }

    setSalvando(true);
    try {
      const { data: current, error: fetchError } = await supabase
        .from("field_immersion_v2_reports")
        .select("structured_data")
        .eq("id", avulso.id)
        .single();
      if (fetchError) throw fetchError;
      const stored = (current?.structured_data as any) || {};
      const currentData = stored.data || stored;
      const newData = {
        ...stored,
        data: next
          ? {
              ...currentData,
              resolved_client_id: undefined,
              client: { ...(currentData.client || {}), resolved_client_id: undefined },
            }
          : currentData,
        partner: next ?? undefined,
        ...(next ? { resolved_client_id: undefined } : {}),
      };
      const { error } = await supabase
        .from("field_immersion_v2_reports")
        .update({ structured_data: newData })
        .eq("id", avulso.id);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["vi2-reports"] });
      await queryClient.invalidateQueries({ queryKey: ["vi2-commercial"] });
      setDirty(false);
      toast.success(next ? "Parceiro salvo no relatório." : "Marcação de parceiro removida.");
    } catch (e: any) {
      toast.error("Erro ao salvar parceiro: " + (e?.message ?? e));
    } finally {
      setSalvando(false);
    }
  }

  const perf = useMemo((): PerfResumo | null => {
    if (!commercialData || (commercialData as any).status !== "linked") return null;
    const cd = commercialData as any;
    
    return {
      geralPct: cd.geralPct,
      periodoLabel: cd.periodoLabel,
      familias: cd.familias,
      mediaGrupoPct: 0,
      diffPp: 0,
      posicao: 0,
      totalReps: 0,
      clientes: 1,
      destaques: [],
      criticas: [],
      farol: [],
      estimado: false,
      semAtingimento: cd.geralPct == null ? (cd.pendencia ?? null) : null,
    };
  }, [commercialData]);



  const previewDialog = (
    <>
      <VisaoImersao2ImportPreview
        value={preview}
        saving={salvando}
        onCancel={() => setPreview(null)}
        onConfirm={() => void confirmarImportacao()}
      />
      <Dialog open={pedirData} onOpenChange={(o) => { if (!salvando) setPedirData(o); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Data da visita não informada</DialogTitle>
            <DialogDescription>
              O arquivo não traz a data da visita. Informe a data para salvar o relatório.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="vi2-data-visita">Data da visita</Label>
            <Input
              id="vi2-data-visita"
              type="date"
              value={dataDigitada}
              onChange={(e) => setDataDigitada(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPedirData(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button
              disabled={salvando || !normalizeVisitDate(dataDigitada)}
              onClick={() => {
                const d = normalizeVisitDate(dataDigitada);
                if (!d) return;
                setPedirData(false);
                void salvarRelatorio({ visitDate: d });
              }}
            >
              Salvar com esta data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(duplicata)} onOpenChange={(o) => { if (!o) setDuplicata(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Já existe um relatório deste cliente nesta data</AlertDialogTitle>
            <AlertDialogDescription>
              {duplicata?.client_name} ·{" "}
              {duplicata?.visit_date
                ? new Date(`${duplicata.visit_date}T00:00:00`).toLocaleDateString("pt-BR")
                : "—"}
              . Deseja substituir o relatório anterior por esta versão?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={salvando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={salvando}
              onClick={(e) => {
                e.preventDefault();
                const id = duplicata?.id;
                if (id) void salvarRelatorio({ replaceId: id, visitDate: dataManual ?? undefined });
              }}
            >
              {salvando ? "Substituindo…" : "Substituir anterior"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(excluir)} onOpenChange={(o) => { if (!o) setExcluir(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir relatório?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluir?.client_name} · esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (excluir?.id) void excluirRelatorio(excluir.id);
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );



  if (!avulso || !visao) {
    return (
      <div>
        <PageHeader 
          title="Visão Imersão 2" 
          subtitle="Nova arquitetura de diagnóstico comercial (Experimental)" 
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => setExportOpen(true)}
                disabled={reports.length === 0}
                className="gap-2"
                title="Exportar relatórios em massa como PDF ou Markdown"
              >
                <Download className="h-4 w-4" />
                Exportar em massa
              </Button>
              <VisaoImersao2Importer onValidated={setPreview} />
            </div>
          }
        />
        <VisaoImersao2ExportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          rowsMeta={rowsMeta}
          filterOptions={filterOptions}
        />
        <div className="p-4 sm:p-8">
          {reports.length === 0 ? (
            <EmptyState
              icon={Compass}
              title="Nenhum relatório salvo"
              description="Carregue o arquivo MD canônico para visualizar a nova estrutura de dados."
              action={
                <VisaoImersao2Importer onValidated={setPreview} label="Selecionar arquivo" />
              }
            />
          ) : (
            <div className="space-y-3">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Relatórios salvos
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={listFilters.busca}
                    onChange={(e) => setListFilters((f) => ({ ...f, busca: e.target.value }))}
                    placeholder="Pesquisar por nome ou palavra-chave"
                    className="pl-8"
                    aria-label="Pesquisar relatórios"
                  />
                </div>
                {(["representante", "regiao", "categoria"] as const).map((k) => (
                  <select
                    key={k}
                    value={listFilters[k]}
                    onChange={(e) => setListFilters((f) => ({ ...f, [k]: e.target.value }))}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    aria-label={`Filtrar por ${k === "regiao" ? "região" : k}`}
                  >
                    <option value="">
                      {k === "representante" ? "Todos os representantes" : k === "regiao" ? "Todas as regiões" : "Todas as categorias"}
                    </option>
                    {filterOptions[k].map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                ))}
                <Input
                  type="date"
                  value={listFilters.dataDe}
                  onChange={(e) => setListFilters((f) => ({ ...f, dataDe: e.target.value }))}
                  className="h-9 w-[140px]"
                  aria-label="Data da visita a partir de"
                  title="Data da visita: de"
                />
                <Input
                  type="date"
                  value={listFilters.dataAte}
                  onChange={(e) => setListFilters((f) => ({ ...f, dataAte: e.target.value }))}
                  className="h-9 w-[140px]"
                  aria-label="Data da visita até"
                  title="Data da visita: até"
                />
                {(listFilters.busca || listFilters.dataDe || listFilters.dataAte || listFilters.representante || listFilters.regiao || listFilters.categoria) && (
                  <Button variant="ghost" size="sm" onClick={() => setListFilters(EMPTY_LIST_FILTERS)}>
                    Limpar
                  </Button>
                )}
                <span className="text-xs text-muted-foreground">
                  {filteredRows.length} de {rowsMeta.length}
                </span>
              </div>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {filteredRows.length === 0 && (
                  <li className="bg-card p-6 text-center text-sm text-muted-foreground">
                    Nenhum relatório encontrado com os filtros atuais.
                  </li>
                )}
                {filteredRows.map(({ r, meta }) => (
                  <li key={r.id} className="flex items-center justify-between gap-4 bg-card p-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {r.client_name}
                        {readPartner(r.structured_data) && (
                          <Badge variant="secondary" className="ml-2 align-middle text-[10px]">
                            Parceiro · {partnerKindLabel(readPartner(r.structured_data)!)}
                          </Badge>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {r.visit_date ? new Date(`${r.visit_date}T00:00:00`).toLocaleDateString("pt-BR") : "—"} · {r.source_filename}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {meta.representante && (
                          <Badge variant="outline" className="text-[10px]">Rep: {meta.representante}</Badge>
                        )}
                        {meta.regiao && (
                          <Badge variant="outline" className="text-[10px]">{meta.regiao}</Badge>
                        )}
                        {meta.categoria && (
                          <Badge variant="secondary" className="text-[10px]">{meta.categoria}</Badge>
                        )}
                        {r.visit_date && (
                          <Badge variant="outline" className="text-[10px]">
                            {new Date(`${r.visit_date}T00:00:00`).toLocaleDateString("pt-BR")}
                          </Badge>
                        )}
                      </div>
                      <Button variant="outline" size="sm" onClick={() => abrirRelatorio(r)}>Abrir</Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label="Mais ações">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => compartilharEmail(r)}>
                            <Mail className="mr-2 h-4 w-4" /> Compartilhar por e-mail
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              void navigator.clipboard?.writeText(linkRelatorio(r));
                              toast.success("Link da análise copiado.");
                            }}
                          >
                            <LinkIcon className="mr-2 h-4 w-4" /> Copiar link da análise
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => compartilharWhats(r)}>
                            <MessageCircle className="mr-2 h-4 w-4" /> Compartilhar por WhatsApp
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => abrirRelatorio(r)}>
                            <Pencil className="mr-2 h-4 w-4" /> Editar
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => setExcluir(r)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" /> Excluir
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </li>
                ))}

              </ul>
            </div>
          )}
        </div>
        {previewDialog}
      </div>
    );
  }


  return (
    <div className="pb-20">
      {previewDialog}
      <PageHeader 
        title={`Visão Imersão 2 · ${visao.metadata.client_name}`} 
        subtitle={`Arquivo: ${avulso.arquivo}${dirty ? " · alterações não salvas" : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <ExecutiveReportButton reportId={avulso.id} />
            <Button onClick={() => void salvarRelatorio()} disabled={salvando}>
              <Save className="mr-1 h-4 w-4" />
              {salvando ? "Salvando…" : avulso.id ? "Salvar versão atualizada" : "Salvar relatório"}
            </Button>
            {partner ? (
              <Button
                variant="outline"
                onClick={() => abrirParceiro("form")}
                title="Editar cadastro do parceiro"
              >
                <Handshake className="mr-1 h-4 w-4" /> Editar parceiro
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={abrirModalVinculo}
                  title="Gerenciar vínculo comercial com cliente da base"
                >
                  <LinkIcon className="mr-1 h-4 w-4" />
                  {commercialData?.status === "linked" ? "Alterar vínculo" : "Vincular cliente"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => abrirParceiro("confirm")}
                  title="Este relatório não é de um cliente cadastrado"
                >
                  <Handshake className="mr-1 h-4 w-4" /> É parceiro
                </Button>
              </>
            )}
            <VisaoImersao2Importer onValidated={setPreview} variant="outline" label="Substituir relatório" />
            <Button variant="outline" onClick={() => setDebugMode(!debugMode)}>
              {debugMode ? "Esconder Diagnóstico" : "Ver Diagnóstico"}
            </Button>
            <Button variant="ghost" onClick={voltarParaLista}>
              <ArrowLeft className="mr-1 h-4 w-4" /> Voltar à lista
            </Button>
          </div>
        }

      />

      <div className="space-y-8 p-4 sm:p-8">
        {/* 1, 2, 3, 4. Header (Briefing, Marcas, Atingimento) + Síntese */}
        <div className="space-y-6">
          <ExecutiveBriefV2
            brief={{
              contexto: {
                marcas: visao.representative_context.represented_brands,
                regiaoModelo: visao.representative_context.additional_context || "",
              },
              clientes: visao.strategic_clients.map(c => ({
                nome: c.client_name || "",
                motivo: c.strategic_reason || "",
              })),
              sintese: visao.executive_brief?.presidential_synthesis || "",
              temas: [],
              conclusoes: [],
              perspectivas: [],
              decisoes: visao.executive_view.decisions_required.map(d => ({
                texto: d,
                status: "A decidir",
              })),
              validacoes: visao.executive_view.validation_required.map(v => ({
                texto: v,
                status: "A validar",
              })),
            }}
            nome={visao.metadata.client_name || ""}
            regiao={visao.metadata.region || ""}
            perf={perf}
            carregandoComercial={carregandoComercial}
            visao={visao}
            teia={<BrandPositioningRadarV2 atual={visao} comparaveis={comparaveis} />}
            mode="imersao"
            categoria={
              commercialData?.status === "linked"
                ? categoriaOficial || (commercialData as any).categoria
                : null
            }
          />

          {partner && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Handshake className="h-4 w-4 shrink-0 text-primary" />
                <span>
                  Parceiro especificador · <strong className="font-semibold">{partnerKindLabel(partner)}</strong>
                  {[partner.contact_name, partner.city].filter(Boolean).length > 0 && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {[partner.contact_name, partner.city].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </div>
              <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => abrirParceiro("form")}>
                <Pencil className="h-3 w-3" /> Editar parceiro
              </Button>
            </div>
          )}

          {commercialData?.status === "linked" && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Vínculo comercial estabelecido: <strong className="font-semibold text-foreground">{(commercialData as any).razaoSocial}</strong>
                  {(commercialData as any).nomeFantasia &&
                    (commercialData as any).nomeFantasia !== (commercialData as any).razaoSocial && (
                      <span className="text-muted-foreground"> ({(commercialData as any).nomeFantasia})</span>
                    )}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs gap-1 border-emerald-500/30 hover:bg-emerald-500/10"
                onClick={abrirModalVinculo}
              >
                <Pencil className="h-3 w-3" /> Alterar cliente
              </Button>
            </div>
          )}

          {commercialData?.status === "ambiguous" && (
            <Alert variant="destructive" className="bg-destructive/5">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle className="flex items-center justify-between">
                <span>Ambiguidade comercial</span>
                <Button size="sm" variant="outline" onClick={abrirModalVinculo} className="h-7 text-xs gap-1">
                  <Search className="h-3 w-3" /> Buscar outro cadastro
                </Button>
              </AlertTitle>
              <AlertDescription className="space-y-4">
                <p>Encontramos mais de um cliente compatível com este relatório. Selecione o cadastro correto para vincular os dados de performance:</p>
                <div className="grid gap-2 mt-2">
                  {commercialData?.status === "ambiguous" && (commercialData as any).candidates?.map((c: any) => (
                    <div key={c.id} className="flex items-center justify-between p-3 border rounded-lg bg-card hover:bg-accent transition-colors">
                      <div className="text-sm">
                        <p className="font-bold">{c.razao_social}</p>
                        {c.nome_fantasia && c.nome_fantasia !== c.razao_social && (
                          <p className="text-xs text-muted-foreground font-medium">{c.nome_fantasia}</p>
                        )}
                        <p className="text-muted-foreground text-xs">
                          {c.local} · Rep: {c.representante} · Categoria: {c.categoria || "—"}
                        </p>
                        {c.cnpj && <p className="text-[10px] text-muted-foreground">CNPJ: {c.cnpj}</p>}
                      </div>
                      <Button size="sm" onClick={() => confirmarVinculo(c.id)}>
                        Confirmar vínculo
                      </Button>
                    </div>
                  ))}
                </div>
              </AlertDescription>
            </Alert>
          )}

          {commercialData?.status === "not_found" && (
            <Alert className="border-amber-500/30 bg-amber-500/5">
              <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <AlertTitle className="text-amber-900 dark:text-amber-200">Aguardando vínculo com a base comercial</AlertTitle>
              <AlertDescription className="space-y-3">
                <p className="text-muted-foreground">
                  Não foi possível localizar este cliente automaticamente na base comercial. Clique no botão abaixo para buscar e selecionar o cadastro correspondente:
                </p>
                <div>
                  <Button size="sm" onClick={abrirModalVinculo} className="gap-1.5 shadow-sm">
                    <LinkIcon className="h-3.5 w-3.5" /> Buscar e vincular cliente manualmente
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => abrirParceiro("confirm")} className="ml-2 gap-1.5">
                    <Handshake className="h-3.5 w-3.5" /> Não é cliente (parceiro)
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}
        </div>
        
        {/* 5. RESULTADO POR FAMÍLIA — o mesmo gráfico e a mesma fonte do BI do cliente. */}
        {!partner &&
          commercialData &&
          "source" in commercialData &&
          commercialData.source === "newline_periodo" && (
            <PeriodoAnaliseNewline
              repId={commercialData.representativeId}
              className="print:hidden"
            />
          )}
        {partner ? null : commercialData?.status === "linked" ? (
          <ClientFamiliasChart
            repId={(commercialData as any).representativeId}
            razaoSocial={(commercialData as any).razaoSocial}
            versionId={(commercialData as ResolvedClientCommercialData).versionId ?? null}
            codigoErp={(commercialData as ResolvedClientCommercialData).codigoErp ?? null}
            codigosNewline={(commercialData as ResolvedClientCommercialData).codigosNewline ?? null}
            companyId={null}
            filterFams={[]}
          />
        ) : (
          <section className="surface overflow-hidden rounded-xl" aria-labelledby="vi2-resultado-familia">
            <div className="border-b border-border px-4 py-3">
              <h3 id="vi2-resultado-familia" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Resultado por família
              </h3>
            </div>
            <div className="p-12 text-center">
              <p className="text-sm text-muted-foreground">
                {carregandoComercial
                  ? "Carregando dados comerciais…"
                  : erroComercial
                    ? "Não foi possível consultar a base comercial."
                    : "Aguardando vínculo com a base comercial para carregar resultados por família."}
              </p>
            </div>
          </section>
        )}


        {/* 6. LEITURA INTEGRADA */}
        <LeituraIntegradaV2 visao={visaoComGrupo ?? visao} defaultOpen={true} />

        {/* 7. ÁREAS DE APROFUNDAMENTO */}
        <AreasAprofundamento
          perspectivas={buildPerspectivasVM(visao)}
          titulo="ÁREAS DE APROFUNDAMENTO"
          defaultOpen={false}
        />


        {/* 8. AÇÕES COMERCIAIS NO CLIENTE (espelho da Gestão de Tarefas) */}
        <AcoesComerciaisCliente
          clientId={commercialData?.status === "linked" ? (commercialData as any).clientId : null}
          clientName={visao.metadata.client_name ?? null}
        />



        {/* Diagnóstico Técnico (Admin Only) */}
        {debugMode && (
          <div className="rounded-xl border border-dashed border-primary/40 bg-primary/5 p-6">
            <h4 className="mb-4 font-bold text-primary">Diagnóstico Técnico da Importação</h4>
            <div className="grid gap-6 text-xs md:grid-cols-2">
              <div className="space-y-2">
                <p><strong>Status do vínculo:</strong> {commercialData?.status === "linked" ? "Resolvido" : commercialData?.status === "ambiguous" ? "Ambíguo" : "Não encontrado"}</p>
                <p><strong>Método:</strong> {(commercialData as any)?.status === "linked" ? "Persistido/Auto" : "N/A"}</p>
                <p><strong>Cliente resolvido:</strong> {commercialData?.status === "linked" ? (commercialData as any).clientId : "Não vinculado"}</p>
                {commercialData?.status === "linked" && (
                  <>
                    <p><strong>Razão:</strong> {(commercialData as any).razaoSocial}</p>
                    <p><strong>Categoria:</strong> {categoriaOficial || (commercialData as any).categoria || "—"}</p>
                  </>
                )}
                <p><strong>Sinais válidos:</strong> {visao.executive_view.priority_signals.length}</p>
                <p><strong>Perspectivas válidas:</strong> {visao.perspectives.length}</p>
                <p><strong>Marcas detectadas:</strong> {visao.representative_context.represented_brands.join(", ")}</p>
              </div>
              <div className="space-y-2">
                 <p className="font-semibold">Mapeamento de Sinais:</p>
                 {visao.executive_view.priority_signals.map(s => (
                   <div key={s.signal_id} className="border-l border-primary/20 pl-2">
                     <p>{s.signal_id}: {s.title}</p>
                     <p className="text-muted-foreground">Perspectivas: {s.related_perspectives?.join(", ")}</p>
                   </div>
                 ))}
              </div>
            </div>
          </div>
        )}
        {/* Cadastro mínimo de parceiro especificador */}
        <Dialog open={partnerOpen} onOpenChange={setPartnerOpen}>
          <DialogContent className="max-w-md">
            {partnerStep === "confirm" ? (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Handshake className="h-5 w-5 text-primary" /> Este relatório não é de um cliente?
                  </DialogTitle>
                  <DialogDescription>
                    Se for de um parceiro especificador (arquiteto, light designer…), o relatório não
                    puxa cadastro de cliente nem dados de performance, e segue normalmente para a
                    Visão Imersão e o Relatório Executivo.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setPartnerOpen(false)}>
                    Não, é cliente
                  </Button>
                  <Button onClick={() => setPartnerStep("form")}>Sim, é parceiro</Button>
                </DialogFooter>
              </>
            ) : (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Handshake className="h-5 w-5 text-primary" /> Cadastro de parceiro
                  </DialogTitle>
                  <DialogDescription>
                    Informe o tipo de parceiro. Os demais campos são opcionais.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 py-1">
                  <div className="space-y-1.5">
                    <Label>Tipo de parceiro</Label>
                    <Select
                      value={partnerDraft.kind}
                      onValueChange={(v) => setPartnerDraft((d) => ({ ...d, kind: v as PartnerKind }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(PARTNER_KIND_LABELS) as PartnerKind[]).map((k) => (
                          <SelectItem key={k} value={k}>
                            {PARTNER_KIND_LABELS[k]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {partnerDraft.kind === "outro" && (
                    <div className="space-y-1.5">
                      <Label>Especifique</Label>
                      <Input
                        value={partnerDraft.kind_label ?? ""}
                        onChange={(e) => setPartnerDraft((d) => ({ ...d, kind_label: e.target.value }))}
                        placeholder="Ex.: Engenheiro, Designer de interiores"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Contato</Label>
                      <Input
                        value={partnerDraft.contact_name ?? ""}
                        onChange={(e) => setPartnerDraft((d) => ({ ...d, contact_name: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Cidade</Label>
                      <Input
                        value={partnerDraft.city ?? ""}
                        onChange={(e) => setPartnerDraft((d) => ({ ...d, city: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Telefone</Label>
                      <Input
                        value={partnerDraft.phone ?? ""}
                        onChange={(e) => setPartnerDraft((d) => ({ ...d, phone: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>E-mail</Label>
                      <Input
                        value={partnerDraft.email ?? ""}
                        onChange={(e) => setPartnerDraft((d) => ({ ...d, email: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Observações</Label>
                    <Textarea
                      rows={2}
                      value={partnerDraft.notes ?? ""}
                      onChange={(e) => setPartnerDraft((d) => ({ ...d, notes: e.target.value }))}
                    />
                  </div>
                </div>
                <DialogFooter className="gap-2 sm:justify-between">
                  {partner ? (
                    <Button variant="ghost" onClick={() => void confirmarParceiro(null)}>
                      Não é parceiro (é cliente)
                    </Button>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <Button variant="ghost" onClick={() => setPartnerOpen(false)}>
                      Cancelar
                    </Button>
                    <Button onClick={() => void confirmarParceiro(readPartner({ partner: partnerDraft }))}>
                      Salvar parceiro
                    </Button>
                  </div>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Modal de Busca e Vínculo Manual de Cliente */}
        <Dialog open={vincularOpen} onOpenChange={setVincularOpen}>
          <DialogContent className="max-w-xl max-h-[85vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" /> Vincular Cliente Comercial
              </DialogTitle>
              <DialogDescription>
                Pesquise pelo nome fantasia, razão social ou CNPJ para vincular este relatório aos dados de atingimento e metas.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 flex-1 overflow-hidden flex flex-col">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Ex: ALL LED, RSS DISTRIBUIDORA, Salvador..."
                    value={buscaTermo}
                    onChange={(e) => {
                      setBuscaTermo(e.target.value);
                      void executarBuscaClientes(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void executarBuscaClientes(buscaTermo);
                      }
                    }}
                    className="pl-8"
                    autoFocus
                  />
                </div>
                <Button
                  variant="outline"
                  onClick={() => void executarBuscaClientes(buscaTermo)}
                  disabled={buscando}
                >
                  {buscando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Buscar"}
                </Button>
              </div>

              <div className="overflow-y-auto flex-1 divide-y divide-border border rounded-lg max-h-[400px]">
                {buscando && (
                  <div className="p-6 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Buscando clientes...
                  </div>
                )}
                {!buscando && clientesEncontrados.length === 0 && (
                  <div className="p-6 text-center text-sm text-muted-foreground">
                    Nenhum cliente localizado para "{buscaTermo}". Tente outro termo ou limpe o campo para ver os primeiros cadastros.
                  </div>
                )}
                {!buscando &&
                  clientesEncontrados.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sm truncate">
                            {c.nome_fantasia || c.razao_social}
                          </p>
                          {c.categoria && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                              {c.categoria}
                            </Badge>
                          )}
                        </div>
                        {c.nome_fantasia && c.razao_social && c.nome_fantasia !== c.razao_social && (
                          <p className="text-xs text-muted-foreground truncate">{c.razao_social}</p>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          {[
                            c.cidade && c.estado ? `${c.cidade}/${c.estado}` : c.cidade || c.estado,
                            c.representatives?.nome || c.representatives?.representacao
                              ? `Rep: ${c.representatives.nome || c.representatives.representacao}`
                              : null,
                            c.cnpj || c.documento ? `CNPJ: ${c.cnpj || c.documento}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        className="shrink-0"
                        onClick={() => void confirmarVinculo(c.id)}
                      >
                        Vincular
                      </Button>
                    </div>
                  ))}
              </div>
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={() => setVincularOpen(false)}>
                Fechar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}

