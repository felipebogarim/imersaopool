import { supabase } from "@/integrations/supabase/client";
import {
  calculateClientBI,
  type PerformanceRow,
  type PerformanceVersion,
} from "./performance-bi-engine";
import { sanitizeRatio } from "./performance-metrics";
import { sortPerformanceVersions } from "./performance-periods";
import type { AlvoCliente } from "./performance-newline-metas";
import type { ClienteNewline } from "./performance-newline-cliente";

type BuscaNewline = (repId: string, alvo: AlvoCliente) => Promise<ClienteNewline | null>;
const buscaNewlinePadrao: BuscaNewline = async (repId, alvo) =>
  (await import("./performance-newline-cliente")).clienteNewlineNoPeriodo(repId, alvo);

/** Representante pelo código ERP do cadastro no vínculo de representante aprovado (ou null). */
type RepresentanteDoCodigo = (clientId: string) => Promise<string | null>;
const representantePadrao: RepresentanteDoCodigo = async (clientId) => {
  const { representanteDoClienteFn } = await import("./performance-newline.functions");
  return (await representanteDoClienteFn({ data: { clientId } }))?.representativeId ?? null;
};

export interface ResolvedClientCommercialData {
  status: "linked" | "not_found";
  clientId: string;
  razaoSocial: string | null;
  nomeFantasia?: string | null;
  representativeId?: string | null;
  categoria: string | null;
  geralPct: number | null;
  periodoLabel: string;
  familias: Array<{
    familia: string;
    pct: number;
    status: string;
  }>;
  source: "performance_bi" | "legacy_bi" | "client_record" | "newline_periodo";
  versionId?: string | null;
  /** Sem atingimento geral: o motivo (vínculo pendente, sem meta, falha de consulta…). */
  pendencia?: string | null;
  /**
   * Newline: identificação da linha resolvida (código ERP do cadastro e códigos do vínculo). O
   * gráfico por família localiza a mesma linha por eles, não só pela razão social (homônimos).
   */
  codigoErp?: string | null;
  codigosNewline?: number[] | null;
}

export function normalizeCommercialName(text?: string | null): string {
  return String(text ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripCorporateSuffixes(text?: string | null): string {
  const norm = normalizeCommercialName(text);
  return norm
    .replace(/\b(LTDA|ME|EPP|EIRELI|S\/A|S\.A\.|SA|SOCIEDADE ANONIMA)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchPerformanceRow(
  rowRazaoSocial: string | null | undefined,
  clientInfo: { razao_social?: string | null; nome_fantasia?: string | null }
): boolean {
  if (!rowRazaoSocial) return false;
  const normRow = normalizeCommercialName(rowRazaoSocial);
  if (!normRow) return false;

  const namesToTest = [
    clientInfo.razao_social,
    clientInfo.nome_fantasia,
  ].filter(Boolean) as string[];

  for (const name of namesToTest) {
    const normName = normalizeCommercialName(name);
    if (!normName) continue;

    // 1. Exato normalizado
    if (normRow === normName) return true;

    // 2. Sem sufixos corporativos (LTDA, S/A, etc.)
    const cleanRow = stripCorporateSuffixes(normRow);
    const cleanName = stripCorporateSuffixes(normName);
    if (cleanRow && cleanName && cleanRow === cleanName) return true;

    // 3. Substring mútua para nomes com comprimento significativo (>= 4 caracteres)
    if (cleanRow.length >= 4 && cleanName.length >= 4) {
      if (cleanRow.includes(cleanName) || cleanName.includes(cleanRow)) return true;
    }
    if (normRow.length >= 4 && normName.length >= 4) {
      if (normRow.includes(normName) || normName.includes(normRow)) return true;
    }
  }

  return false;
}

/**
 * Resolve os dados comerciais e de atingimento de um cliente sempre
 * a partir do relatório mais recente do sistema (motor Performance → BI).
 * A categoria e atingimento do relatório mais recente sempre prevalecem.
 */
export async function resolveClientCommercialData(
  clientId: string,
  options?: {
    forcedRepresentativeId?: string | null;
    customSupabase?: typeof supabase;
    /** Performance Newline por período (padrão: o mesmo motor do painel e do BI). */
    newline?: BuscaNewline;
    /** Cadastro sem representative_id: representante pelo cod_representante (vínculo aprovado). */
    representanteDoCodigo?: RepresentanteDoCodigo;
  },
): Promise<ResolvedClientCommercialData | { status: "not_found" }> {
  const sb = options?.customSupabase || supabase;

  // 1. Busca cadastro canônico do cliente
  const { data: clientInfo } = await sb
    .from("clients")
    .select("id, razao_social, nome_fantasia, categoria, representative_id, codigo_erp")
    .eq("id", clientId)
    .single();

  if (!clientInfo) {
    return { status: "not_found" };
  }

  // Cadastros importados do ERP não têm representative_id: o representante vem do código ERP do
  // cadastro no vínculo de representante aprovado na integração. Sem ele o cliente caía na busca
  // por nome nas versões de planilha, fora do consolidador Newline. Falha na consulta é mostrada.
  let targetRepId = options?.forcedRepresentativeId || clientInfo.representative_id;
  if (!targetRepId) {
    try {
      targetRepId = await (options?.representanteDoCodigo ?? representantePadrao)(clientInfo.id);
    } catch (e) {
      return {
        status: "linked",
        clientId: clientInfo.id,
        razaoSocial: clientInfo.razao_social,
        nomeFantasia: clientInfo.nome_fantasia,
        representativeId: null,
        categoria: clientInfo.categoria,
        geralPct: null,
        periodoLabel: "",
        familias: [],
        source: "client_record",
        pendencia: `Falha ao identificar o representante do cliente: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
  }

  // Representante com fonte Newline: o cliente é resolvido no período escolhido na Performance,
  // pelo vínculo comercial (código ERP no agrupamento confirmado) e com as mesmas regras do gráfico
  // por família. Versões/snapshots gravados não entram (podem ser anteriores às decisões de vínculo).
  if (targetRepId) {
    const nl = await (options?.newline ?? buscaNewlinePadrao)(targetRepId, {
      codigoErp: (clientInfo as { codigo_erp?: string | null }).codigo_erp ?? null,
      razaoSocial: clientInfo.razao_social,
      nomeFantasia: clientInfo.nome_fantasia,
    }).catch((e: unknown) => ({ erro: e instanceof Error ? e.message : String(e) }));
    if (nl && "erro" in nl)
      return {
        status: "linked",
        clientId: clientInfo.id,
        razaoSocial: clientInfo.razao_social,
        nomeFantasia: clientInfo.nome_fantasia,
        representativeId: targetRepId,
        categoria: clientInfo.categoria,
        geralPct: null,
        periodoLabel: "",
        familias: [],
        source: "newline_periodo",
        pendencia: `Falha ao consultar a Performance Newline: ${nl.erro}`,
      };
    if (nl) {
      const bi = nl.row ? calculateClientBI(nl.versao, nl.row) : null;
      const ating = nl.linha && !nl.linha.pendente ? nl.linha.total.atingimento : null;
      return {
        status: "linked",
        clientId: clientInfo.id,
        // O nome da linha Newline: o gráfico por família procura exatamente esta linha.
        razaoSocial: nl.linha?.razao_social ?? clientInfo.razao_social,
        nomeFantasia: clientInfo.nome_fantasia,
        representativeId: targetRepId,
        categoria: nl.linha?.categoria ?? clientInfo.categoria,
        geralPct: ating === null ? null : ating * 100,
        periodoLabel: nl.dados.periodo.rotulo,
        familias: (bi?.familias ?? [])
          .filter((f) => f.atingimento_ratio != null)
          .map((f) => ({
            familia: f.familia,
            pct: (f.atingimento_ratio as number) * 100,
            status: f.farol ?? "normal",
          })),
        source: "newline_periodo",
        versionId: nl.versao.id,
        codigoErp: (clientInfo as { codigo_erp?: string | null }).codigo_erp ?? null,
        codigosNewline: nl.linha ? [...nl.linha.cod_clientes] : null,
        pendencia: ating === null && nl.situacao.tipo !== "ok" ? nl.situacao.texto : null,
      };
    }
  }

  let targetVersion: PerformanceVersion | null = null;
  let targetRow: PerformanceRow | null = null;

  // 2. Tenta buscar nas versões de Performance ativas do representante
  if (targetRepId) {
    const { data: repUploads } = await sb
      .from("rep_performance_uploads")
      .select(
        "id, representative_id, periodo_label, periodo_inicio, periodo_fim, created_at, familias, familia_participacao_categoria, categoria_participacao",
      )
      .eq("representative_id", targetRepId)
      .is("substituida_em", null)
      .order("periodo_fim", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });

    if (repUploads && repUploads.length > 0) {
      const sorted = sortPerformanceVersions(repUploads as unknown as PerformanceVersion[]);

      // Percorre das versões mais recentes para as mais antigas procurando a linha do cliente
      for (const ver of sorted) {
        const { data: rows } = await sb
          .from("rep_performance_rows")
          .select("id, razao_social, categoria, ordem, familia_pct, metas_status, total_pct, total_pct_status")
          .eq("upload_id", ver.id);

        const found = (rows ?? []).find(
          (r: any) => matchPerformanceRow(r.razao_social, clientInfo),
        );

        if (found) {
          targetVersion = ver;
          targetRow = found as unknown as PerformanceRow;
          break;
        }
      }
    }
  }

  // 3. Se não achou com o representante direto, busca globalmente em rep_performance_rows por Razão Social e Nome Fantasia
  if (!targetRow) {
    const searchTerms = Array.from(
      new Set(
        [
          clientInfo.razao_social,
          stripCorporateSuffixes(clientInfo.razao_social),
          clientInfo.nome_fantasia,
          stripCorporateSuffixes(clientInfo.nome_fantasia),
        ]
          .filter(Boolean)
          .map((s) => s!.trim())
          .filter((s) => s.length >= 3),
      ),
    );

    const directRows: any[] = [];
    for (const term of searchTerms) {
      const { data } = await sb
        .from("rep_performance_rows")
        .select(
          `
          id, 
          razao_social, 
          categoria, 
          ordem, 
          familia_pct, 
          metas_status, 
          total_pct, 
          total_pct_status,
          upload_id
        `,
        )
        .ilike("razao_social", `%${term}%`)
        .limit(20);

      if (data && data.length > 0) {
        directRows.push(...data);
      }
    }

    const matchingRows = directRows.filter((r: any) =>
      matchPerformanceRow(r.razao_social, clientInfo),
    );

    if (matchingRows.length > 0) {
      const uploadIds = Array.from(new Set(matchingRows.map((r: any) => r.upload_id)));
      const { data: uploads } = await sb
        .from("rep_performance_uploads")
        .select(
          "id, representative_id, periodo_label, periodo_inicio, periodo_fim, created_at, familias, familia_participacao_categoria, categoria_participacao, substituida_em",
        )
        .in("id", uploadIds)
        .is("substituida_em", null);

      if (uploads && uploads.length > 0) {
        const sortedUploads = sortPerformanceVersions(uploads as unknown as PerformanceVersion[]);
        const latestUpload = sortedUploads[0];
        const row = matchingRows.find((r: any) => r.upload_id === latestUpload.id);
        if (row && latestUpload) {
          targetVersion = latestUpload;
          targetRow = row as unknown as PerformanceRow;
        }
      }
    }
  }

  // 4. Se encontrou linha em Performance BI (fonte de verdade primária)
  if (targetVersion && targetRow) {
    const bi = calculateClientBI(targetVersion, targetRow);
    const resolvedCategoria = targetRow.categoria || clientInfo.categoria || null;

    // Sincroniza em background a categoria do cliente se estiver desatualizada no cadastro
    const catVal = targetRow.categoria;
    if (
      catVal &&
      ["Black", "Gold", "Silver"].includes(catVal) &&
      catVal !== clientInfo.categoria
    ) {
      void (async () => {
        try {
          await (sb as any)
            .from("clients")
            .update({ categoria: catVal })
            .eq("id", clientInfo.id);
        } catch (err) {
          console.warn("[resolveClientCommercialData] Falha ao sincronizar categoria do cliente:", err);
        }
      })();
    }

    let geralPct: number | null = null;
    if (targetRow.total_pct != null) {
      const sanitized = sanitizeRatio(targetRow.total_pct);
      geralPct = sanitized != null ? sanitized * 100 : null;
    }
    if (geralPct == null && bi.atingimento_geral_ratio != null) {
      geralPct = bi.atingimento_geral_ratio * 100;
    }

    const familias = (bi.familias ?? []).map((f) => ({
      familia: f.familia,
      pct: f.atingimento_ratio != null ? f.atingimento_ratio * 100 : 0,
      status: f.farol ?? "normal",
    }));

    return {
      status: "linked",
      clientId: clientInfo.id,
      razaoSocial: targetRow.razao_social || clientInfo.razao_social,
      nomeFantasia: clientInfo.nome_fantasia,
      representativeId: targetVersion.representative_id || targetRepId || clientInfo.representative_id,
      categoria: resolvedCategoria,
      geralPct,
      periodoLabel: targetVersion.periodo_label || "Período recente",
      familias,
      source: "performance_bi",
      versionId: targetVersion.id,
    };
  }

  // 5. Fallback para client_bi_uploads (artefatos legados)
  const { data: biUpload } = await (sb as any)
    .from("client_bi_uploads")
    .select("data, representative_id, razao_social")
    .eq("razao_social", clientInfo.razao_social)
    .eq("kind", "bi")
    .is("substituida_em", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const biPayload = biUpload?.data as any;

  if (biPayload) {
    const resolvedCategoria = biPayload?.categoria || clientInfo.categoria || null;
    const familias = Array.isArray(biPayload?.familias)
      ? biPayload.familias.map((item: any) => ({
          familia: String(item.familia ?? ""),
          pct:
            Math.abs(Number(item.atingimento ?? 0)) <= 1.5
              ? Number(item.atingimento ?? 0) * 100
              : Number(item.atingimento ?? 0),
          status: item.farol ?? "normal",
        }))
      : [];

    const geralRaw = biPayload?.geral != null ? Number(biPayload.geral) : null;
    const geralPct =
      geralRaw == null ? null : Math.abs(geralRaw) <= 1.5 ? geralRaw * 100 : geralRaw;

    return {
      status: "linked",
      clientId: clientInfo.id,
      razaoSocial: clientInfo.razao_social || biUpload?.razao_social,
      nomeFantasia: clientInfo.nome_fantasia,
      representativeId: targetRepId || clientInfo.representative_id || biUpload?.representative_id,
      categoria: resolvedCategoria,
      geralPct,
      periodoLabel: biPayload?.periodo || "1º Semestre 2026",
      familias,
      source: "legacy_bi",
    };
  }

  // 6. Fallback final apenas com os dados do cadastro do cliente
  return {
    status: "linked",
    clientId: clientInfo.id,
    razaoSocial: clientInfo.razao_social,
    nomeFantasia: clientInfo.nome_fantasia,
    representativeId: targetRepId || clientInfo.representative_id,
    categoria: clientInfo.categoria,
    geralPct: null,
    periodoLabel: "1º Semestre 2026",
    familias: [],
    source: "client_record",
  };
}
