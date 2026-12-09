// Integração Newline × Performance — regras puras do faturamento (sem dependências).
// Usado pelo app (agregação/visualização) e pelo worker do VPS (scripts/newline-sync), que importa
// este arquivo diretamente com o type stripping do Node. Não use alias "@/" nem imports de runtime.

/** As sete famílias comerciais da Performance (grafia canônica do PoolFlux). */
export const NEWLINE_FAMILIAS = [
  "DECOR NEWLINE",
  "DECOR STUDIO",
  "SISTEMAS E MÓDULOS",
  "PRO LED",
  "PRO LAMP",
  "PERFIL",
  "FITAS E FONTES",
] as const;
export type NewlineFamilia = (typeof NEWLINE_FAMILIAS)[number];

/** Normaliza texto para comparação (sem acento, maiúsculas, espaços simples). */
export function normTexto(s: unknown): string {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9&]+/g, " ")
    .trim();
}

/**
 * Mapeia PORTIFOLIO/marca do item de NF para uma das sete famílias. Retorna null quando o produto
 * não tem classificação segura (acessórios, área externa, fora de linha, vazio): esses valores ficam
 * registrados e aparecem como "sem família", nunca distribuídos entre as famílias.
 */
export function familiaNewline(
  portfolio: string | null | undefined,
  marca: string | null | undefined,
): NewlineFamilia | null {
  const p = normTexto(portfolio);
  const m = normTexto(marca);
  if (p === "DECOR") return m === "STUDIOLUCE" ? "DECOR STUDIO" : "DECOR NEWLINE";
  if (p === "SISTEMAS E MODULOS") return "SISTEMAS E MÓDULOS";
  if (p === "PRO LED") return "PRO LED";
  if (p === "PRO LAMP") return "PRO LAMP";
  if (p === "PERFIL VAZIO" || p === "PERFIL LED") return "PERFIL";
  if (p === "FITAS" || p === "FONTES DRIVERS") return "FITAS E FONTES";
  return null;
}

/** Encontra, no array de famílias de um upload, a grafia usada para uma família canônica. */
export function familiaDoUpload(familias: readonly string[], f: NewlineFamilia): string | null {
  const alvo = normTexto(f);
  return familias.find((x) => normTexto(x) === alvo) ?? null;
}

/**
 * Entrega futura: o mesmo pedido pode gerar uma NF de simples faturamento (623/723) e outra de
 * venda/remessa (517). Os dois documentos são preservados; a classificação só marca o papel.
 */
export const ENTREGA_FUTURA_SIMPLES_FATURAMENTO = new Set([623, 723]);
export const ENTREGA_FUTURA_REMESSA = new Set([517]);
export type PapelEntregaFutura = "simples_faturamento" | "remessa" | null;
export function papelEntregaFutura(tipoDoc: number): PapelEntregaFutura {
  if (ENTREGA_FUTURA_SIMPLES_FATURAMENTO.has(tipoDoc)) return "simples_faturamento";
  if (ENTREGA_FUTURA_REMESSA.has(tipoDoc)) return "remessa";
  return null;
}

/** Linha bruta de VW_COMERCIAL_FATURAMENTO (somente as colunas usadas). */
export interface FatLinhaOrigem {
  FILIAL: number;
  NUMERO_NOTA: number;
  SERIE_NOTA: string | null;
  ITN_IN_SEQUENCIA: number;
  PED_IN_CODIGO: string | null;
  TIPO_PEDIDO: number;
  TIPO_DOC: number;
  NOT_CH_SITUACAO: string | null;
  COD_CLIENTE: number | null;
  CNPJ: string | null;
  CODIGO_REPRESENTANTE: number | null;
  NOME_REPRESENTANTE: string | null;
  DT_EMISSAO_NF: Date | string;
  PORTIFOLIO: string | null;
  SUB_PORTIFOLIO: string | null;
  DESC_MARCA: string | null;
  VALOR_MERCADORIA: number | string | null;
  VALOR_TOTAL: number | string | null;
  DT_ALTERACAO: Date | string | null;
}

/** Item de NF normalizado, um por FILIAL+NÚMERO+SÉRIE+ITEM (chave de idempotência). */
export interface FatItem {
  filial: number;
  numero_nota: number;
  serie_nota: string;
  item_seq: number;
  pedidos: string;
  tipo_pedido: number;
  tipo_doc: number;
  situacao: string | null;
  cod_cliente: number | null;
  cnpj: string | null;
  cod_representante: number | null;
  nome_representante: string | null;
  dt_emissao_nf: string; // AAAA-MM-DD
  competencia: string; // AAAA-MM-01
  portfolio: string | null;
  sub_portfolio: string | null;
  marca: string | null;
  familia: NewlineFamilia | null;
  valor_mercadoria: number;
  valor_total: number | null;
  entrega_futura: PapelEntregaFutura;
  origem_alterado_em: string | null;
}

export const SITUACOES_VALIDAS = new Set(["NORMAL", "IMPRESSA"]);

export function chaveItem(i: Pick<FatItem, "filial" | "numero_nota" | "serie_nota" | "item_seq">) {
  return `${i.filial}|${i.numero_nota}|${i.serie_nota}|${i.item_seq}`;
}

function isoData(d: Date | string): string {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}
function numero(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Normaliza e deduplica linhas da view. Um mesmo item de NF ligado a dois pedidos aparece duas vezes
 * na origem: fica um único item (o do menor pedido), com todos os pedidos listados. NFs fora das
 * situações Normal/Impressa são descartadas e contadas.
 */
export function normalizarFaturamento(linhas: FatLinhaOrigem[]): {
  itens: FatItem[];
  descartadas_situacao: number;
  duplicadas: number;
} {
  const porChave = new Map<string, FatItem>();
  let descartadas = 0;
  let duplicadas = 0;
  const ordenadas = [...linhas].sort((a, b) =>
    String(a.PED_IN_CODIGO ?? "").localeCompare(String(b.PED_IN_CODIGO ?? "")),
  );
  for (const l of ordenadas) {
    if (!SITUACOES_VALIDAS.has(normTexto(l.NOT_CH_SITUACAO))) {
      descartadas++;
      continue;
    }
    const dt = isoData(l.DT_EMISSAO_NF);
    const item: FatItem = {
      filial: Number(l.FILIAL),
      numero_nota: Number(l.NUMERO_NOTA),
      serie_nota: String(l.SERIE_NOTA ?? "").trim(),
      item_seq: Number(l.ITN_IN_SEQUENCIA),
      pedidos: String(l.PED_IN_CODIGO ?? "").trim(),
      tipo_pedido: Number(l.TIPO_PEDIDO),
      tipo_doc: Number(l.TIPO_DOC),
      situacao: l.NOT_CH_SITUACAO,
      cod_cliente: l.COD_CLIENTE === null ? null : Number(l.COD_CLIENTE),
      cnpj: l.CNPJ ? l.CNPJ.replace(/\D/g, "") : null,
      cod_representante: l.CODIGO_REPRESENTANTE === null ? null : Number(l.CODIGO_REPRESENTANTE),
      nome_representante: l.NOME_REPRESENTANTE,
      dt_emissao_nf: dt,
      competencia: `${dt.slice(0, 7)}-01`,
      portfolio: l.PORTIFOLIO,
      sub_portfolio: l.SUB_PORTIFOLIO,
      marca: l.DESC_MARCA,
      familia: familiaNewline(l.PORTIFOLIO, l.DESC_MARCA),
      valor_mercadoria: numero(l.VALOR_MERCADORIA) ?? 0,
      valor_total: numero(l.VALOR_TOTAL),
      entrega_futura: papelEntregaFutura(Number(l.TIPO_DOC)),
      origem_alterado_em: l.DT_ALTERACAO
        ? l.DT_ALTERACAO instanceof Date
          ? l.DT_ALTERACAO.toISOString()
          : String(l.DT_ALTERACAO)
        : null,
    };
    const k = chaveItem(item);
    const ja = porChave.get(k);
    if (ja) {
      duplicadas++;
      if (item.pedidos && !ja.pedidos.split(",").includes(item.pedidos)) {
        ja.pedidos = ja.pedidos ? `${ja.pedidos},${item.pedidos}` : item.pedidos;
      }
      continue;
    }
    porChave.set(k, item);
  }
  return { itens: [...porChave.values()], descartadas_situacao: descartadas, duplicadas };
}

export type RegraEntregaFutura = "faturamento" | "remessa";

/**
 * Identifica itens que não devem entrar no realizado por representarem a segunda NF do mesmo
 * pedido de entrega futura. Só há exclusão quando o MESMO pedido tem as duas pernas (evidência
 * direta); pernas isoladas contam normalmente.
 */
export function itensEntregaFuturaDuplicados(
  itens: Pick<
    FatItem,
    "filial" | "pedidos" | "entrega_futura" | "numero_nota" | "serie_nota" | "item_seq"
  >[],
  regra: RegraEntregaFutura = "faturamento",
): Set<string> {
  const pernas = new Map<string, Set<PapelEntregaFutura>>();
  for (const i of itens) {
    if (!i.entrega_futura) continue;
    const k = `${i.filial}|${i.pedidos}`;
    const s = pernas.get(k) ?? new Set();
    s.add(i.entrega_futura);
    pernas.set(k, s);
  }
  const descartar = regra === "faturamento" ? "remessa" : "simples_faturamento";
  const fora = new Set<string>();
  for (const i of itens) {
    if (i.entrega_futura !== descartar) continue;
    const s = pernas.get(`${i.filial}|${i.pedidos}`);
    if (s && s.has("remessa") && s.has("simples_faturamento")) fora.add(chaveItem(i));
  }
  return fora;
}

/** Lista as competências (AAAA-MM-01) entre duas datas, inclusive. */
export function competenciasEntre(inicio: string, fim: string): string[] {
  const out: string[] = [];
  let y = Number(inicio.slice(0, 4));
  let m = Number(inicio.slice(5, 7));
  const yf = Number(fim.slice(0, 4));
  const mf = Number(fim.slice(5, 7));
  while (y < yf || (y === yf && m <= mf)) {
    out.push(`${y}-${String(m).padStart(2, "0")}-01`);
    m++;
    if (m === 13) {
      y++;
      m = 1;
    }
  }
  return out;
}
