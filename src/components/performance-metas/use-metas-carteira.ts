// Carteira da área Metas, compartilhada pela lista e pelo BI Metas. A identidade dos clientes (as
// linhas que as metas usam) vem da versão mais recente de cada representante, sem linhas de resumo.
// Os indicadores vêm da fonte do representante: Newline = motor por período da Performance
// (faturamento oficial, agrupamentos e vínculos vigentes); Excel = a própria versão.

import { useMemo } from "react";
import { statusRevisaoCliente } from "@/lib/performance-metas-bulk";

type ItemRevisao = {
  familia: string;
  meta_mensal: number | null;
  origem: string | null;
  comentario_gestor: string | null;
  vigente_desde: string | null;
};
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { FarolStatus } from "@/lib/performance-farol";
import { sanitizeRatio } from "@/lib/performance-metrics";
import { indicadoresDaLinha } from "@/lib/indicadores-comerciais";
import { getLatestActiveVersionByRep } from "@/lib/performance-periods";
import { isClientRow } from "@/lib/client-row-filter";
import { linhaNewlineDaCarteira, useNewlineDosReps, type NewlineDoRep } from "./use-metas-newline";
import { useMetasViewer } from "./use-metas-viewer";
import { situacaoDoCliente } from "@/lib/performance-newline-metas";

type StatusMetasCliente = {
  count: number;
  completo: boolean;
  emMassa: number;
  ia: number;
  iaPainel: number;
};

export type CarteiraRow = {
  id: string;
  razao_social: string;
  categoria: string | null;
  repId: string | null;
  repName: string;
  totalPct: number | null;
  familiaPct: Record<string, number | null>;
  metasStatus: Record<string, FarolStatus | null>;
  revisadoCompleto: boolean;
  /** Portfólios com decisão do gestor em uso (inclui sugestão do representante adotada). */
  metasSalvasCount: number;
  /** Portfólios com mínimo por categoria aplicado em massa em uso (provisório). */
  metasEmMassaCount: number;
  /** Portfólios com sugestão individual da IA em uso, sem revisão (válida; revisão facultativa). */
  metasIaCount: number;
  /** Parte de metasIaCount registrada pelo painel antes de 15/12: revisão não comprovável. */
  metasIaPainelCount: number;
  /** Gestor marcou "Em investigação" (investigação detalhada antes de definir a meta). */
  emInvestigacao: boolean;
  /** Origem dos indicadores: motor Newline por período ou versão de planilha. */
  fonte: "newline" | "planilha";
  /** Período dos indicadores (Newline: o escolhido na Performance do representante). */
  periodoLabel: string | null;
  /** Newline sem atingimento: o motivo (pendência, sem meta, falha de consulta). */
  situacao: string | null;
  /** True enquanto os indicadores Newline ainda estão sendo carregados em lote. */
  indicadoresCarregando: boolean;
};

type InvestigacoesClient = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (
        col: string,
        v: boolean,
      ) => PromiseLike<{
        data: Array<{ representative_id: string; cliente_key: string }> | null;
        error: unknown;
      }>;
    };
  };
};

export function useMetasCarteira(restrictToRepIds: string[] | null) {
  const viewer = useMetasViewer();
  const scope = viewer.cacheScope;

  const { data: reps = [] } = useQuery({
    queryKey: ["performance-metas", "reps", scope],
    enabled: !viewer.loading,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("representatives").select("id, nome").order("nome");
      return data ?? [];
    },
  });

  const { data: uploads = [], isLoading: loadingUploads } = useQuery({
    queryKey: ["performance-metas", "uploads", scope],
    enabled: !viewer.loading,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("rep_performance_uploads")
        .select("id, representative_id, familias, periodo_fim, periodo_label, created_at")
        .is("substituida_em", null)
        .order("periodo_fim", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });
      return Array.from(getLatestActiveVersionByRep(data ?? []).values());
    },
  });

  const uploadIds = useMemo(() => uploads.map((u) => u.id), [uploads]);
  const repIds = useMemo(
    () => uploads.map((u) => u.representative_id).filter((r): r is string => !!r),
    [uploads],
  );
  const { data: newline, isLoading: loadingNewline } = useNewlineDosReps(repIds);

  const { data: allRows = [], isLoading: loadingRows } = useQuery({
    queryKey: ["performance-metas", "rows", scope, uploadIds],
    enabled: !viewer.loading && uploadIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("rep_performance_rows")
        .select("id, upload_id, razao_social, categoria, total_pct, familia_pct, metas_status")
        .in("upload_id", uploadIds)
        .order("razao_social");
      return data ?? [];
    },
  });

  // Metas salvas/revisadas pelo gestor no ciclo vigente (por representante e cliente)
  const { data: reviewedMap = new Map<string, StatusMetasCliente>() } = useQuery({
    queryKey: ["performance-metas", "reviewed-status", scope],
    enabled: !viewer.loading,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const { data: cycles, error } = await supabase
          .from("performance_goal_cycles")
          .select(
            `
            id,
            representative_id,
            cliente_key,
            inicio,
            fim,
            performance_goal_items (
              familia,
              meta_mensal,
              origem,
              comentario_gestor,
              vigente_desde
            )
          `,
          )
          .order("inicio", { ascending: false });

        if (error || !cycles) {
          return new Map<string, StatusMetasCliente>();
        }

        // Agrupa os ciclos por cliente: as metas revisadas podem estar no ciclo vigente e no
        // próximo semestre (o painel mostra os dois), então a contagem considera ambos.
        const porCliente = new Map<
          string,
          Array<{ inicio: string; fim: string; items: ItemRevisao[] }>
        >();
        for (const c of cycles) {
          const key = `${c.representative_id}|${c.cliente_key}`;
          const lista = porCliente.get(key) ?? [];
          lista.push({
            inicio: c.inicio,
            fim: c.fim,
            items: (c.performance_goal_items ?? []) as ItemRevisao[],
          });
          porCliente.set(key, lista);
        }
        const map = new Map<string, StatusMetasCliente>();
        for (const [key, ciclos] of porCliente) {
          // Mesma hierarquia da Performance, por portfólio, no mês atual: gestor > IA > mínimo.
          const { revisadas, ia, iaPainel, emMassa } = statusRevisaoCliente(ciclos);
          map.set(key, { count: revisadas, completo: revisadas >= 7, emMassa, ia, iaPainel });
        }
        return map;
      } catch {
        return new Map<string, StatusMetasCliente>();
      }
    },
  });

  // Clientes marcados "Em investigação" (tabela fora dos tipos gerados; sem migration → vazio).
  const { data: investigacoes = new Set<string>() } = useQuery({
    queryKey: ["performance-metas", "investigacoes", scope],
    enabled: !viewer.loading,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as InvestigacoesClient)
        .from("performance_goal_investigations")
        .select("representative_id, cliente_key")
        .eq("em_investigacao", true);
      if (error || !data) return new Set<string>();
      return new Set(data.map((i) => `${i.representative_id}|${i.cliente_key}`));
    },
  });

  const rows: CarteiraRow[] = useMemo(() => {
    const repById = new Map(reps.map((r) => [r.id, r.nome]));
    const uploadById = new Map(uploads.map((u) => [u.id, u]));
    return allRows
      .filter((r) => isClientRow(r))
      .map((r) => {
        const upload = uploadById.get(r.upload_id);
        const repId = upload?.representative_id ?? null;
        const clienteKey = r.razao_social ? r.razao_social.trim().toUpperCase() : "";
        const revStatus = repId ? reviewedMap.get(`${repId}|${clienteKey}`) : undefined;
        const metasSalvasCount = revStatus?.count ?? 0;
        const revisadoCompleto = revStatus?.completo ?? false;
        const metasEmMassaCount = revStatus?.emMassa ?? 0;
        const metasIaCount = revStatus?.ia ?? 0;
        const metasIaPainelCount = revStatus?.iaPainel ?? 0;

        const nl = repId ? newline?.get(repId) : undefined;
        const aguardandoNewline = loadingNewline && !newline;
        const base = aguardandoNewline
          ? {
              totalPct: null,
              familiaPct: {} as Record<string, number | null>,
              metasStatus: {} as Record<string, FarolStatus | null>,
              categoria: r.categoria,
              fonte: "planilha" as const,
              periodoLabel: null,
              situacao: null as string | null,
              indicadoresCarregando: true,
            }
          : {
              totalPct: sanitizeRatio(r.total_pct),
              familiaPct: (r.familia_pct ?? {}) as Record<string, number | null>,
              metasStatus: (r.metas_status ?? {}) as Record<string, FarolStatus | null>,
              categoria: r.categoria,
              fonte: "planilha" as const,
              periodoLabel: upload?.periodo_label ?? null,
              situacao: null as string | null,
              indicadoresCarregando: false,
            };
        const ind = nl
          ? { ...indicadoresNewline(nl, r.razao_social, r.categoria), indicadoresCarregando: false }
          : base;

        return {
          id: r.id,
          razao_social: r.razao_social,
          repId,
          repName: (repId && repById.get(repId)) || "—",
          ...ind,
          revisadoCompleto,
          metasSalvasCount,
          metasEmMassaCount,
          metasIaCount,
          metasIaPainelCount,
          emInvestigacao: repId ? investigacoes.has(`${repId}|${clienteKey}`) : false,
        };
      })
      .filter((r) => !restrictToRepIds || (r.repId != null && restrictToRepIds.includes(r.repId)));
  }, [
    allRows,
    uploads,
    reps,
    restrictToRepIds,
    reviewedMap,
    investigacoes,
    newline,
    loadingNewline,
  ]);

  const visibleReps = useMemo(
    () => (restrictToRepIds ? reps.filter((r) => restrictToRepIds.includes(r.id)) : reps),
    [reps, restrictToRepIds],
  );

  return {
    rows,
    visibleReps,
    newline,
    isLoading: loadingUploads || loadingRows,
    loadingNewline: repIds.length > 0 && loadingNewline,
  };
}

/** Indicadores de um cliente Newline no período (vazios, nunca os da versão, sem linha válida). */
function indicadoresNewline(nl: NewlineDoRep, razaoSocial: string, categoriaVersao: string | null) {
  if ("erro" in nl) {
    return {
      totalPct: null,
      familiaPct: {} as Record<string, number | null>,
      metasStatus: {} as Record<string, FarolStatus | null>,
      categoria: categoriaVersao,
      fonte: "newline" as const,
      periodoLabel: null,
      situacao: `Falha ao consultar a Performance Newline: ${nl.erro}`,
    };
  }
  const r = linhaNewlineDaCarteira(nl, razaoSocial);
  const l = r?.linha && !r.linha.pendente ? r.linha : null;
  // Indicadores oficiais da linha (fonte compartilhada): mesmo atingimento e farol da Performance,
  // sem o corte de plausibilidade da planilha (atingimento real acima de 1000% é exibido).
  const ind = l ? indicadoresDaLinha(Object.keys(l.familias), l) : null;
  const familiaPct: Record<string, number | null> = {};
  const metasStatus: Record<string, FarolStatus | null> = {};
  for (const f of ind?.familias ?? []) {
    familiaPct[f.familia] = f.atingimento;
    metasStatus[f.familia] = f.farol;
  }
  const s = r ? situacaoDoCliente(r.linha, r.dados.periodo.rotulo, r.homonimas) : null;
  return {
    totalPct: ind ? ind.total.atingimento : null,
    familiaPct,
    metasStatus,
    categoria: r?.linha?.categoria ?? categoriaVersao,
    fonte: "newline" as const,
    periodoLabel: r?.dados.periodo.rotulo ?? null,
    situacao: s && s.tipo !== "ok" ? s.texto : null,
  };
}
