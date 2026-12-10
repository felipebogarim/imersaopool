// Tipos e utilitários das telas da Integração Newline (dados lidos por RPCs SECURITY DEFINER que
// conferem admin/gestor da empresa ativa; tabelas novas ainda fora dos tipos gerados do Supabase).
import { supabase } from "@/integrations/supabase/client";

export const db = supabase as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas ainda fora dos tipos gerados
  from: (t: string) => any;
  rpc: (
    fn: string,
    a?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};

export async function rpc(fn: string, a?: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, a);
  if (error) throw new Error(error.message);
  return data;
}

export type TipoCodigo =
  | "representante"
  | "carteira_interna"
  | "atendimento_direto"
  | "funcionarios"
  | "outro";

export type RepNewline = {
  cod_representante: number;
  nome: string;
  itens: number;
  valor?: number;
  clientes?: number;
  criterio?: string | null;
  tipo?: TipoCodigo;
  tipo_definido_por?: string | null;
  representative_id: string | null;
};

export type Overview = {
  config: {
    ativo: boolean;
    sincronizacao_automatica: boolean;
    regra_entrega_futura: string;
  } | null;
  itens: {
    total: number;
    ausentes: number;
    competencia_min: string | null;
    competencia_max: string | null;
    atualizado_em: string | null;
    notas?: number;
    valor?: number;
    valor_sem_familia?: number;
  };
  clientes: number;
  consolidadores?: number;
  representantes_newline: RepNewline[];
  ultima_execucao?: {
    tipo: string;
    status: string;
    iniciado_em: string | null;
    finalizado_em: string | null;
  } | null;
  ultima_sincronizacao_ok?: string | null;
  execucao_pendente?: boolean;
};

export type RepPoolFlux = { id: string; nome: string };

export const brl = (v: number | undefined | null) =>
  (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dt = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR") : "—");
export const mes = (s: string) => s.slice(0, 7);

/** Último dia do mês "AAAA-MM" como "AAAA-MM-DD", sem depender do fuso do navegador. */
export function fimDoMes(m: string) {
  const [y, mm] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mm, 0)).getUTCDate();
  return `${m}-${String(d).padStart(2, "0")}`;
}

/** "AAAA-MM" de hoje deslocado em n meses (fuso local). */
export function mesRelativo(n: number) {
  const h = new Date();
  const d = new Date(h.getFullYear(), h.getMonth() + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const TIPO_LABEL: Record<TipoCodigo, string> = {
  representante: "Representante comercial",
  carteira_interna: "Carteira interna",
  atendimento_direto: "Atendimento direto",
  funcionarios: "Funcionários",
  outro: "Outro (não comercial)",
};

export const CRITERIO_LABEL: Record<string, string> = {
  manual: "Confirmado pelo administrador",
  nome_identico: "Automático: nome da representação",
  clientes_vinculados: "Automático: clientes do PoolFlux",
  carteira_performance: "Automático: carteira das planilhas",
};

/** Mensagem amigável para erros comuns (migration não aplicada, permissão). */
export function mensagemErro(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (/schema cache|does not exist|não existe|PGRST20[25]/i.test(m))
    return "A integração Newline ainda não foi instalada neste banco (migrations pendentes).";
  if (/Acesso negado|permission denied|Apenas administradores/i.test(m))
    return `Sem permissão: ${m}`;
  return m;
}

/** Texto para busca: minúsculo, sem acento. */
export const normBusca = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
