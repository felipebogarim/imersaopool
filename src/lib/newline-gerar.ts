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
  geradoPor?: string | null;
  /** true: substitui o upload Newline ativo gerado da mesma base (regeneração após sincronização). */
  ativar?: boolean;
}

export async function gerarUploadNewline(rpc: Rpc, a: GerarArgs) {
  const base = (await rpc("newline_svc_base_upload", {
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
  const regra = a.regraEntregaFutura ?? "faturamento";
  const competencias = competenciasEntre(base.periodo_inicio, base.periodo_fim);

  const [agregados, clientesNL, clientesPF, decisoes] = await Promise.all([
    rpc("newline_svc_fat_agregado", {
      _company: a.companyId,
      _cod_representante: a.codRepresentante,
      _inicio: base.periodo_inicio,
      _fim: base.periodo_fim,
      _regra: regra,
    }) as Promise<
      {
        cod_cliente: number | null;
        competencia: string;
        familia: string | null;
        valor: number | string;
      }[]
    >,
    rpc("newline_svc_clientes", { _company: a.companyId }) as Promise<ClienteNL[]>,
    rpc("newline_svc_clientes_pf", {
      _representative_id: a.representativeId,
      _cod_representante: a.codRepresentante,
    }) as Promise<ClientePF[]>,
    rpc("newline_svc_decisoes", { _company: a.companyId }) as Promise<LinkDecisao[]>,
  ]);

  const res = montarPerformanceNewline({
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
  });
  const comparacao = compararComBase(base, res);
  const resumoComparacao = {
    total: comparacao.total,
    dentro_1pct: comparacao.dentro,
    total_planilha: comparacao.total_planilha,
    total_newline: comparacao.total_newline,
    dif_pct: comparacao.dif_pct,
    maiores_diferencas: [...comparacao.celulas]
      .sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif))
      .slice(0, 10),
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
      diagnostico: res.diagnostico,
      comparacao: resumoComparacao,
      rows: res.linhas,
    },
  })) as { upload_id: string; ativo: boolean; substituiu: string | null };

  return {
    ...stored,
    modalidade: res.modalidade,
    diagnostico: res.diagnostico,
    comparacao: resumoComparacao,
  };
}
