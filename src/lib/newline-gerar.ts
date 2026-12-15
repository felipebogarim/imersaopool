// Orquestra a geração de um upload de Performance a partir da Newline. Compartilhado pelo servidor
// do app (supabaseAdmin.rpc) e pelo worker do VPS (REST com service_role). Somente funções
// newline_svc_* (service_role) são chamadas; nenhum segredo é tratado aqui.
import { competenciasEntre, type NewlineFamilia, type RegraEntregaFutura } from "./newline-fat";
import {
  compararComBase,
  montarPerformanceNewline,
  type BaseUpload,
  type ClienteNL,
  type ClientePF,
  type LinkDecisao,
} from "./newline-performance";

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

interface BaseSvc extends BaseUpload {
  company_id: string;
  representative_id: string;
  origem: string;
  ativo: boolean;
}

export interface GerarArgs {
  companyId: string;
  representativeId: string;
  codRepresentante: number;
  baseUploadId: string;
  regraEntregaFutura?: RegraEntregaFutura;
  syncRunId?: string | null;
  competenciaMensal?: string;
  geradoPor?: string | null;
  /** true: substitui o upload Newline ativo gerado da mesma base (regeneração após sincronização). */
  ativar?: boolean;
  /** true: só compara com a planilha, sem gravar a versão (conciliação de versão já gerada). */
  somenteComparar?: boolean;
  /**
   * Atingimento por família das linhas do upload-base (rep_performance_rows.familia_pct), para
   * planilhas que trazem meta e percentual em vez do realizado. Sem esta função, usa a consulta
   * newline_q_linhas_upload do canal do worker.
   */
  linhasDaBase?: (uploadId: string) => Promise<LinhaPct[]>;
}

export type LinhaPct = {
  razao_social: string;
  ordem?: number | null;
  familia_pct: Record<string, number> | null;
};

type Agregado = {
  cod_cliente: number | null;
  competencia: string;
  familia: string | null;
  valor: number | string;
};

/** Limite de linhas por resposta da API do banco (max_rows do PostgREST no Supabase). */
export const LIMITE_LINHAS_API = 1000;

/**
 * Agregados do representante buscados mês a mês: numa chamada só, o período inteiro passa do
 * limite de linhas da API e a resposta vem truncada sem erro (valor da Performance subestimado).
 * Um mês fica bem abaixo do limite; se algum chegar nele, a geração é recusada em vez de truncar.
 */
export async function agregadosPorMes(
  rpc: Rpc,
  companyId: string,
  codRepresentante: number,
  competencias: string[],
  regra: RegraEntregaFutura,
): Promise<Agregado[]> {
  const out: Agregado[] = [];
  for (const c of competencias) {
    const linhas =
      ((await rpc("newline_svc_fat_agregado", {
        _company: companyId,
        _cod_representante: codRepresentante,
        _inicio: c,
        _fim: c,
        _regra: regra,
      })) as Agregado[] | null) ?? [];
    if (linhas.length >= LIMITE_LINHAS_API)
      throw new Error(
        `Faturamento de ${c.slice(0, 7)} chegou ao limite de ${LIMITE_LINHAS_API} linhas da API: geração recusada para não truncar valores`,
      );
    out.push(...linhas);
  }
  return out;
}

export async function gerarUploadNewline(rpc: Rpc, a: GerarArgs) {
  let base = (await rpc("newline_svc_base_upload", {
    _upload_id: a.baseUploadId,
  })) as BaseSvc | null;
  if (!base) throw new Error("Upload-base não encontrado");
  if (base.representative_id !== a.representativeId)
    throw new Error("Upload-base é de outro representante");
  if (base.company_id !== a.companyId) throw new Error("Upload-base é de outra empresa");
  if (base.origem === "newline") throw new Error("Escolha um upload manual como base (metas)");
  if (!base.periodo_inicio || !base.periodo_fim)
    throw new Error("Upload-base sem período (início/fim) definido");
  if (!base.rows?.length)
    throw new Error("Upload-base sem linhas de clientes: não há metas para comparar com a Newline");
  if (a.competenciaMensal) {
    const metas = (await rpc("newline_svc_monthly_goals", {
      _upload_id: a.baseUploadId,
      _competencia: a.competenciaMensal,
    })) as Record<string, Record<string, number>>;
    const inicio = new Date(`${a.competenciaMensal}T00:00:00.000Z`);
    inicio.setUTCMonth(inicio.getUTCMonth() + 1, 0);
    base = {
      ...base,
      periodo_inicio: a.competenciaMensal,
      periodo_fim: inicio.toISOString().slice(0, 10),
      rows: base.rows.map((row) => {
        const valores = metas[String(row.ordem)] ?? {};
        return {
          ...row,
          metas: valores,
          total_meta: Object.keys(valores).length
            ? Object.values(valores).reduce((soma, meta) => soma + meta, 0)
            : null,
          realizado: {},
          media: {},
          familia_pct: null,
        };
      }),
    };
  }
  const semValores =
    !a.competenciaMensal &&
    base.rows.every(
      (r) => !Object.keys(r.realizado ?? {}).length && !Object.keys(r.media ?? {}).length,
    );
  if (semValores) {
    const linhas = a.linhasDaBase
      ? await a.linhasDaBase(a.baseUploadId)
      : ((await rpc("newline_q_linhas_upload", { _upload_id: a.baseUploadId })) as LinhaPct[]);
    // a mesma razão social pode aparecer em mais de uma linha: casa por nome e ordem
    const pct = new Map(linhas.map((l) => [`${l.razao_social}|${l.ordem ?? ""}`, l.familia_pct]));
    const soNome = new Map(linhas.map((l) => [l.razao_social, l.familia_pct]));
    base.rows = base.rows.map((r) => ({
      ...r,
      familia_pct: pct.get(`${r.razao_social}|${r.ordem}`) ?? soNome.get(r.razao_social) ?? null,
    }));
  }
  const regra = a.regraEntregaFutura ?? "faturamento";
  if (!base.periodo_inicio || !base.periodo_fim) throw new Error("Planilha-base sem período");
  const competencias = competenciasEntre(base.periodo_inicio, base.periodo_fim);

  const [agregados, clientesNL, clientesPF, decisoes] = await Promise.all([
    agregadosPorMes(rpc, a.companyId, a.codRepresentante, competencias, regra),
    rpc("newline_svc_clientes", { _company: a.companyId }) as Promise<ClienteNL[]>,
    rpc("newline_svc_clientes_pf", {
      _representative_id: a.representativeId,
      _cod_representante: a.codRepresentante,
    }) as Promise<ClientePF[]>,
    rpc("newline_svc_decisoes", { _company: a.companyId }) as Promise<LinkDecisao[]>,
  ]);

  const entrada = {
    base,
    competencias,
    agregados: (agregados ?? []).map((g) => ({
      cod_cliente: g.cod_cliente === null ? null : Number(g.cod_cliente),
      competencia: String(g.competencia).slice(0, 10),
      familia: (g.familia as NewlineFamilia | null) ?? null,
      valor: Number(g.valor),
    })),
    clientesPF: clientesPF ?? [],
    clientesNL: clientesNL ?? [],
    decisoes: decisoes ?? [],
  };
  let res = montarPerformanceNewline({
    ...entrada,
    modalidade: a.competenciaMensal ? "realizado" : undefined,
  });
  let comparacao = compararComBase(base, res);
  let criterioModalidade = "valores da planilha";
  if (semValores && base.rows.some((r) => Object.keys(r.familia_pct ?? {}).length)) {
    // Planilha só com meta e atingimento: a meta pode ser do período (realizado acumulado) ou mensal
    // (média). Vale a modalidade que reproduz os atingimentos da própria planilha.
    const outra = res.modalidade === "media" ? "realizado" : "media";
    const alt = montarPerformanceNewline({ ...entrada, modalidade: outra });
    const altCmp = compararComBase(base, alt);
    const taxa = (c: typeof comparacao) => (c.total ? c.dentro / c.total : 0);
    if (taxa(altCmp) > taxa(comparacao)) {
      res = alt;
      comparacao = altCmp;
    }
    criterioModalidade = `atingimentos da planilha (${res.modalidade}: ${Math.round(taxa(comparacao) * 100)}% das células)`;
  }
  const resumoComparacao = {
    tipo: comparacao.tipo,
    criterio_modalidade: criterioModalidade,
    total: comparacao.total,
    dentro_1pct: comparacao.dentro,
    total_planilha: comparacao.total_planilha,
    total_newline: comparacao.total_newline,
    dif_pct: comparacao.dif_pct,
    maiores_diferencas: [...comparacao.celulas]
      .sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif))
      .slice(0, 10),
  };

  if (a.somenteComparar)
    return {
      upload_id: null as string | null,
      ativo: false,
      substituiu: null as string | null,
      modalidade: res.modalidade,
      diagnostico: res.diagnostico,
      comparacao: resumoComparacao,
    };
  const stored = (await rpc("newline_svc_store_upload", {
    _payload: {
      base_upload_id: a.baseUploadId,
      modalidade: res.modalidade,
      competencias: res.competencias,
      regra_entrega_futura: regra,
      sync_run_id: a.syncRunId ?? null,
      gerado_por: a.geradoPor ?? null,
      ativar: a.ativar ?? false,
      diagnostico: a.competenciaMensal
        ? {
            ...res.diagnostico,
            competencia_mensal: a.competenciaMensal,
            clientes_sem_meta_vigente: res.linhas.filter(
              (linha) => !Object.keys(linha.metas).length,
            ).length,
          }
        : res.diagnostico,
      comparacao: resumoComparacao,
      rows: res.linhas,
    },
  })) as { upload_id: string | null; ativo: boolean; substituiu: string | null };

  return {
    ...stored,
    modalidade: res.modalidade,
    diagnostico: res.diagnostico,
    comparacao: resumoComparacao,
  };
}
