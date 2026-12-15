// Hooks de acesso ao motor Performance → BI.
// Toda leitura parte SEMPRE de uma versão de Performance (rep_performance_uploads)
// e das linhas normalizadas (rep_performance_rows). Nenhum artefato antigo de BI
// (Excel/JSON) participa do cálculo.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  calculateClientBI,
  calculateRepresentativeBI,
  type ClientBIResult,
  type PerformanceRow,
  type PerformanceVersion,
  type RepresentativeBIResult,
} from "./performance-bi-engine";
import { sortPerformanceVersions } from "./performance-periods";
import { linhasDaVersaoNewline, versaoNewlineDoBI } from "./performance-newline-cliente";
import { ehVersaoNewline } from "./performance-newline-adaptador";
import { linhaDoCliente, type AlvoCliente } from "./performance-newline-metas";

export const PERFORMANCE_BI_KEY = "performance-bi";

export async function fetchVersion(repId: string, versionId?: string | null) {
  // Fonte Newline: o BI usa o período escolhido na Performance (mesmos dados do painel).
  if (!versionId || versionId.startsWith("newline-periodo:")) {
    const nl = await versaoNewlineDoBI(repId);
    if (nl) return nl;
  }
  if (versionId) {
    const { data, error } = await supabase
      .from("rep_performance_uploads")
      .select(
        "id, representative_id, periodo_label, periodo_inicio, periodo_fim, created_at, familias, familia_participacao_categoria, categoria_participacao",
      )
      .eq("representative_id", repId)
      .eq("id", versionId)
      .maybeSingle();
    if (error) throw error;
    return (data as PerformanceVersion | null) ?? null;
  }

  const { data, error } = await supabase
    .from("rep_performance_uploads")
    .select(
      "id, representative_id, periodo_label, periodo_inicio, periodo_fim, created_at, familias, familia_participacao_categoria, categoria_participacao",
    )
    .eq("representative_id", repId)
    .is("substituida_em", null)
    .order("periodo_fim", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (error) throw error;
  if (!data || data.length === 0) return null;
  const sorted = sortPerformanceVersions(data as unknown as PerformanceVersion[]);
  return sorted[0] ?? null;
}

export async function fetchRows(versionId: string): Promise<PerformanceRow[]> {
  const nl = linhasDaVersaoNewline(versionId);
  if (nl) return nl;
  // ATENÇÃO: metas/realizado em R$ não existem nesta tabela (privacidade).
  // O motor trabalha com percentuais e faróis.
  const { data, error } = await supabase
    .from("rep_performance_rows")
    .select(
      "razao_social, categoria, ordem, familia_pct, metas_status, total_pct, total_pct_status, observacao",
    )

    .eq("upload_id", versionId)
    .order("ordem", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as PerformanceRow[];
}

/** Versão de Performance ativa (ou a versão explicitamente selecionada). */
export function usePerformanceVersion(repId: string, versionId?: string | null) {
  return useQuery({
    queryKey: [PERFORMANCE_BI_KEY, "version", repId, versionId ?? "active"],
    refetchInterval: versionId ? false : 30_000,
    enabled: !!repId,
    queryFn: () => fetchVersion(repId, versionId),
  });
}

/** BI de um cliente, derivado exclusivamente da versão de Performance. */
/** BI do cliente + observação da linha (versões Newline registram ali o vínculo pendente). */
export type ClientBIComObservacao = ClientBIResult & {
  observacao: string | null;
  /** Metas/realizado da linha em pontos relativos (sigilo): o gráfico não mostra R$. */
  sigiloso?: boolean;
};

/**
 * `alvo`: identificação do cliente (código ERP e códigos do vínculo Newline). Numa versão Newline
 * por período, a linha é localizada pelos códigos e só depois pela razão social única, a mesma regra
 * do indicador geral; homônimos sem código que os distinga não viram escolha arbitrária. Versões de
 * planilha (Excel) seguem pela razão social, como antes.
 */
export function useClientBI(
  repId: string,
  razaoSocial: string,
  versionId?: string | null,
  alvo?: Pick<AlvoCliente, "codigoErp" | "codigos"> | null,
) {
  return useQuery<ClientBIComObservacao | null>({
    queryKey: [
      PERFORMANCE_BI_KEY,
      "client",
      repId,
      razaoSocial,
      versionId ?? "active",
      alvo?.codigoErp ?? null,
      alvo?.codigos ?? null,
    ],
    refetchInterval: versionId ? false : 30_000,
    enabled: !!repId && !!razaoSocial,
    queryFn: async () => {
      const version = await fetchVersion(repId, versionId);
      if (!version) return null;
      const rows = await fetchRows(version.id);
      const target = String(razaoSocial).trim().toUpperCase();
      const row = ehVersaoNewline(version.id)
        ? (linhaDoCliente(rows, { ...alvo, razaoSocial })?.linha ?? null)
        : (rows.find(
            (r) =>
              String(r.razao_social ?? "")
                .trim()
                .toUpperCase() === target,
          ) ?? null);
      if (!row) return null;
      return {
        ...calculateClientBI(version, row),
        observacao: (row as { observacao?: string | null }).observacao ?? null,
        sigiloso: !!row.sigiloso,
      };
    },
  });
}

/** BI do representante, derivado exclusivamente da versão de Performance. */
export function useRepresentativeBI(repId: string, versionId?: string | null) {
  return useQuery<{ version: PerformanceVersion; bi: RepresentativeBIResult } | null>({
    queryKey: [PERFORMANCE_BI_KEY, "rep", repId, versionId ?? "active"],
    refetchInterval: versionId ? false : 30_000,
    enabled: !!repId,
    queryFn: async () => {
      const version = await fetchVersion(repId, versionId);
      if (!version) return null;
      const rows = await fetchRows(version.id);
      return { version, bi: calculateRepresentativeBI(version, rows) };
    },
  });
}

/** "Atualizar BI" = recalcular a partir da versão selecionada (nunca restaurar dados antigos). */
export function useRecalcBI() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [PERFORMANCE_BI_KEY] });
}

/** BIs de todos os clientes da versão de Performance (base para comparativos). */
export function useAllClientBIs(repId: string, versionId?: string | null) {
  return useQuery<{ version: PerformanceVersion; bis: ClientBIResult[] } | null>({
    queryKey: [PERFORMANCE_BI_KEY, "clients", repId, versionId ?? "active"],
    refetchInterval: versionId ? false : 30_000,
    enabled: !!repId,
    queryFn: async () => {
      const version = await fetchVersion(repId, versionId);
      if (!version) return null;
      const rows = await fetchRows(version.id);
      return { version, bis: rows.map((r) => calculateClientBI(version, r)) };
    },
  });
}
