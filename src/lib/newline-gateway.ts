import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";
import { NEWLINE_FAMILIAS } from "./newline-fat";

/**
 * Canal do worker Newline (VPS) até o banco no Lovable Cloud, que não entrega a service_role para
 * acesso externo. O worker assina cada chamada com HMAC-SHA256 de um segredo próprio
 * (NEWLINE_WORKER_SECRET); o servidor do app confere a assinatura e a janela de tempo, aceita só as
 * funções newline_svc_* que o worker usa, valida os argumentos e chama a função com a service_role
 * que já existe no ambiente do servidor. O segredo não dá acesso a mais nada.
 *
 * Este arquivo não contém segredo e é usado pelos dois lados (assinatura e validação).
 */

export const NEWLINE_GATEWAY_PATH = "/api/public/newline-worker";
export const NEWLINE_COMPANY_ID = "c86498e0-be56-4ed4-a362-6cdfbf72eff7";
/** Diferença máxima entre o relógio do worker e o do servidor. */
export const JANELA_ASSINATURA_MS = 5 * 60 * 1000;
export const TAMANHO_MAXIMO_CORPO = 8 * 1024 * 1024;
export const SEGREDO_MINIMO = 32;
const LOTE_MAXIMO = 2000;

export function assinarChamada(segredo: string, timestamp: string, corpo: string): string {
  return createHmac("sha256", segredo).update(`${timestamp}.${corpo}`).digest("hex");
}

export function assinaturaConfere(
  segredo: string,
  timestamp: string,
  corpo: string,
  assinatura: string,
): boolean {
  if (!/^[0-9a-f]{64}$/.test(assinatura)) return false;
  const esperada = Buffer.from(assinarChamada(segredo, timestamp, corpo), "hex");
  return timingSafeEqual(esperada, Buffer.from(assinatura, "hex"));
}

export function dentroDaJanela(timestamp: string, agora = Date.now()): boolean {
  if (!/^\d{13}$/.test(timestamp)) return false;
  return Math.abs(agora - Number(timestamp)) <= JANELA_ASSINATURA_MS;
}

const uuid = z.string().uuid();
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const inteiro = z.number().int().safe();
const texto = (max: number) => z.string().max(max);
const textoOpc = (max: number) => texto(max).nullable();
const empresa = z.literal(NEWLINE_COMPANY_ID);

const fatItem = z
  .object({
    filial: inteiro,
    numero_nota: inteiro,
    serie_nota: texto(20),
    item_seq: inteiro,
    pedidos: texto(4000),
    tipo_pedido: inteiro,
    tipo_doc: inteiro,
    situacao: textoOpc(40),
    cod_cliente: inteiro.nullable(),
    cnpj: z
      .string()
      .regex(/^\d{0,14}$/)
      .nullable(),
    cod_representante: inteiro.nullable(),
    nome_representante: textoOpc(300),
    dt_emissao_nf: data,
    competencia: z.string().regex(/^\d{4}-\d{2}-01$/),
    portfolio: textoOpc(300),
    sub_portfolio: textoOpc(300),
    marca: textoOpc(300),
    familia: z.enum(NEWLINE_FAMILIAS).nullable(),
    valor_mercadoria: z.number().finite(),
    valor_total: z.number().finite().nullable(),
    entrega_futura: z.enum(["simples_faturamento", "remessa"]).nullable(),
    origem_alterado_em: textoOpc(40),
  })
  .strict();

const clienteDim = z
  .object({
    codigo: inteiro,
    chave: textoOpc(300),
    cnpj: z
      .string()
      .regex(/^\d{0,14}$/)
      .nullable(),
    razao: textoOpc(300),
    fantasia: textoOpc(300),
    consolidador: inteiro,
    consolidador_nome: textoOpc(300),
    status: textoOpc(60),
    nome_representante: textoOpc(300),
    categoria: textoOpc(300),
    grupo: textoOpc(300),
    origem_alterado_em: textoOpc(40),
  })
  .strict();

const uploadPayload = z.object({
  base_upload_id: uuid,
  sync_run_id: uuid.nullable(),
  gerado_por: uuid.nullable(),
  ativar: z.boolean(),
  rows: z.array(z.record(z.unknown())).min(1).max(20000),
}).passthrough();

/** Funções aceitas e o formato exato dos argumentos. Qualquer outra é recusada. */
export const CHAMADAS_WORKER = {
  newline_svc_auto_enabled: z.object({ _company: empresa }).strict(),
  newline_svc_claim_runs: z.object({ _worker: texto(100) }).strict(),
  newline_svc_create_run: z
    .object({
      _company: empresa,
      _tipo: z.enum(["automatica", "manual", "reprocessamento", "homologacao", "carga_completa"]),
      _inicio: data,
      _fim: data,
      _worker: texto(100),
      _cod_representante: inteiro.nullable().optional(),
    })
    .strict(),
  newline_svc_ingest_clientes: z
    .object({ _company: empresa, _clientes: z.array(clienteDim).min(1).max(LOTE_MAXIMO) })
    .strict(),
  newline_svc_ingest_itens: z
    .object({ _run: uuid, _company: empresa, _itens: z.array(fatItem).min(1).max(LOTE_MAXIMO) })
    .strict(),
  newline_svc_mark_absent: z
    .object({
      _run: uuid,
      _company: empresa,
      _inicio: data,
      _fim: data,
      _cod_representante: inteiro.nullable().optional(),
    })
    .strict(),
  newline_svc_totais: z.object({ _company: empresa, _inicio: data, _fim: data }).strict(),
  // Atualização protegida (botão da Performance): uma carteira × mês por chamada, tudo ou nada.
  newline_svc_apply_month_rep: z
    .object({
      _run: uuid,
      _company: empresa,
      _inicio: data,
      _fim: data,
      _cod_representante: inteiro,
      _itens: z.array(fatItem).max(30000),
    })
    .strict(),
  // Certificação histórica de um recorte representante × competência fechada: o banco compara item a
  // item e só grava a evidência se não houver diferença (newline_svc_certificar_recorte).
  newline_svc_certificar_recorte: z
    .object({
      _company: empresa,
      _cod_representante: inteiro,
      _competencia: data,
      _sha256: z.string().regex(/^[0-9a-f]{64}$/),
      _extraido_em: z.string().datetime({ offset: true }),
      _itens: z
        .array(
          z
            .object({
              filial: inteiro,
              numero_nota: z.number().int(),
              serie_nota: z.string().max(10),
              item_seq: inteiro,
              cod_representante: inteiro,
              competencia: data,
              cod_cliente: inteiro.nullable(),
              familia: z.string().max(40).nullable(),
              valor_mercadoria: z.number(),
              valor_total: z.number().nullable(),
              tipo_doc: z.number().int(),
              tipo_pedido: z.number().int(),
              entrega_futura: z.enum(["simples_faturamento", "remessa"]).nullable(),
            })
            .strict(),
        )
        .max(30000),
    })
    .strict(),
  newline_svc_auto_map_reps: z.object({ _company: empresa }).strict(),
  newline_svc_reps_newline: z.object({ _company: empresa }).strict(),
  newline_svc_finish_run: z
    .object({
      _run: uuid,
      _status: z.enum(["sucesso", "parcial", "erro"]),
      _resumo: z.record(z.unknown()),
    })
    .strict(),
  // Regeneração das versões Newline de quem já escolheu essa fonte (mesmas chamadas da tela).
  newline_svc_base_upload: z.object({ _upload_id: uuid }).strict(),
  newline_svc_fat_agregado: z
    .object({
      _company: empresa,
      _cod_representante: inteiro,
      _inicio: data,
      _fim: data,
      _regra: z.enum(["faturamento", "remessa"]).optional(),
    })
    .strict(),
  newline_svc_clientes: z.object({ _company: empresa }).strict(),
  newline_svc_clientes_pf: z
    .object({ _representative_id: uuid, _cod_representante: inteiro })
    .strict(),
  newline_svc_decisoes: z.object({ _company: empresa }).strict(),
  newline_svc_store_upload: z.object({ _payload: uploadPayload }).strict(),
  newline_svc_monthly_goals: z.object({ _upload_id: uuid, _competencia: data }).strict(),
  newline_svc_operational_rules: z.object({ _company: empresa }).strict(),
  newline_svc_apply_month: z.object({
    _run: uuid, _company: empresa, _inicio: data, _fim: data,
    _itens: z.array(fatItem).max(30000),
  }).strict(),
  newline_svc_publish_incremental: z.object({
    _run: uuid,
    _versoes: z.array(z.object({ anterior: uuid, payload: uploadPayload }).strict()).max(100),
  }).strict(),
  // Consultas administrativas (somente leitura, executadas no servidor sobre tabelas da empresa
  // Newline) e o vínculo inequívoco de representante. Não são funções do banco: ver CONSULTAS em
  // newline-gateway.server.ts.
  newline_q_representantes: z.object({ _company: empresa }).strict(),
  newline_q_vinculos: z.object({ _company: empresa }).strict(),
  newline_q_uploads: z.object({ _company: empresa }).strict(),
  newline_q_clientes_pf: z.object({ _company: empresa }).strict(),
  newline_q_linhas_upload: z.object({ _upload_id: uuid }).strict(),
  newline_q_vincular: z
    .object({
      _company: empresa,
      _cod_representante: inteiro,
      _representative_id: uuid,
      _criterio: z.enum(["evidencia_erp", "evidencia_carteira"]),
    })
    .strict(),
} as const;

export type ChamadaWorker = keyof typeof CHAMADAS_WORKER;

export type ResultadoValidacao =
  | { ok: true; fn: ChamadaWorker; args: Record<string, unknown> }
  | { ok: false; erro: string };

export function validarChamada(corpo: unknown): ResultadoValidacao {
  const env = z
    .object({ fn: z.string().max(80), args: z.record(z.unknown()) })
    .strict()
    .safeParse(corpo);
  if (!env.success) return { ok: false, erro: "corpo inválido: esperado { fn, args }" };
  const { fn, args } = env.data;
  if (!Object.prototype.hasOwnProperty.call(CHAMADAS_WORKER, fn)) {
    return { ok: false, erro: `função não permitida: ${fn}` };
  }
  const schema = CHAMADAS_WORKER[fn as ChamadaWorker];
  const r = schema.safeParse(args);
  if (!r.success) {
    const i = r.error.issues[0];
    return {
      ok: false,
      erro: `${fn}: argumento inválido em ${i.path.join(".") || "(raiz)"}: ${i.message}`,
    };
  }
  return { ok: true, fn: fn as ChamadaWorker, args: r.data as Record<string, unknown> };
}

type TabelaEmpresa = "rep_performance_uploads" | "representatives" | "newline_sync_runs";

/**
 * Registros citados por id que precisam ser da empresa Newline. As funções abaixo recebem ids de
 * upload, representante ou execução sem `_company`; o servidor confere a empresa antes de executar.
 */
export function referenciasDaChamada(
  fn: ChamadaWorker,
  args: Record<string, unknown>,
): { tabela: TabelaEmpresa; id: string }[] {
  const refs: { tabela: TabelaEmpresa; id: string }[] = [];
  const add = (tabela: TabelaEmpresa, id: unknown) => {
    if (typeof id === "string") refs.push({ tabela, id });
  };
  if ("_run" in args) add("newline_sync_runs", args._run);
  if (fn === "newline_svc_base_upload" || fn === "newline_q_linhas_upload" || fn === "newline_svc_monthly_goals")
    add("rep_performance_uploads", args._upload_id);
  if (fn === "newline_svc_clientes_pf" || fn === "newline_q_vincular")
    add("representatives", args._representative_id);
  if (fn === "newline_svc_store_upload") {
    const p = args._payload as { base_upload_id?: unknown; sync_run_id?: unknown };
    add("rep_performance_uploads", p.base_upload_id);
    add("newline_sync_runs", p.sync_run_id);
  }
  if (fn === "newline_svc_publish_incremental") {
    for (const v of args._versoes as { anterior: string; payload: { base_upload_id: string } }[]) {
      add("rep_performance_uploads", v.anterior);
      add("rep_performance_uploads", v.payload.base_upload_id);
    }
  }
  return refs;
}
