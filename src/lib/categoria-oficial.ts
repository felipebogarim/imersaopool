// Categoria comercial OFICIAL do cliente (Silver/Gold/Black): uma classificação registrada, com
// vigência e histórico, nunca um farol de atingimento nem o resultado de uma média projetada.
//
// Revisões oficiais:
// - semestral, vigente a partir de 1º de julho: faturamento real elegível de janeiro a junho; só
//   promove (nunca rebaixa nesta revisão);
// - anual, vigente a partir de 1º de janeiro: faturamento real elegível de janeiro a dezembro do
//   ano encerrado; promove, mantém ou rebaixa.
// O piso de cada categoria é o piso mensal da classificação comercial (PISOS_CATEGORIA) × meses da
// apuração. Só faturamento REAL, completo e certificado efetiva uma decisão: período incompleto,
// faturamento divergente ou não certificado bloqueiam a revisão (o cliente mantém a categoria).
// Lógica pura: não grava nada. Quem registra a decisão é o fluxo formal (histórico com vigência).

import {
  CATEGORIAS,
  PISOS_CATEGORIA,
  categoriaCadastrada,
  type CategoriaNome,
  type PisosCategoria,
} from "./performance-categoria";

export type TipoRevisao = "semestral" | "anual";

export interface FaturamentoApurado {
  /** Faturamento real elegível somado nas competências apuradas (R$). */
  valor: number;
  /** Competências (AAAA-MM-01) com faturamento apurado. */
  competencias: readonly string[];
  /** Conciliado e certificado para uso oficial (nunca estimativa, média ou projeção). */
  certificado: boolean;
  /** Divergência conhecida entre fontes (ex.: conciliação com diferença em aberto). */
  divergente?: boolean;
}

export type ResultadoRevisao = "promovida" | "mantida" | "rebaixada" | "bloqueada";

export type MotivoBloqueio =
  | "periodo_incompleto"
  | "faturamento_nao_certificado"
  | "faturamento_divergente"
  | "sem_categoria_vigente"
  | "abaixo_do_piso_silver";

export interface DecisaoCategoria {
  tipo: TipoRevisao;
  /** Ano de apuração (janeiro a junho ou janeiro a dezembro deste ano). */
  ano: number;
  resultado: ResultadoRevisao;
  motivo: MotivoBloqueio | null;
  categoriaAnterior: CategoriaNome | null;
  /** Categoria que vale a partir de `vigenteDesde` (bloqueada: a anterior, sem mudança). */
  categoriaNova: CategoriaNome | null;
  vigenteDesde: string;
  periodo: { inicio: string; fim: string; meses: number };
  faturamento: number;
  /** Critério aplicado: piso de cada categoria no período (piso mensal × meses). */
  pisosPeriodo: Record<CategoriaNome, number>;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Janela de apuração e data de vigência de uma revisão. */
export function janelaRevisao(tipo: TipoRevisao, ano: number) {
  const meses = tipo === "semestral" ? 6 : 12;
  return {
    inicio: `${ano}-01-01`,
    fim: `${ano}-${pad(meses)}-01`,
    meses,
    competencias: Array.from({ length: meses }, (_, i) => `${ano}-${pad(i + 1)}-01`),
    vigenteDesde: tipo === "semestral" ? `${ano}-07-01` : `${ano + 1}-01-01`,
  };
}

/** Próxima revisão oficial a partir de uma data (AAAA-MM-DD): 1º de julho ou 1º de janeiro. */
export function proximaRevisao(hojeISO: string): {
  tipo: TipoRevisao;
  vigenteDesde: string;
  ano: number;
  apuracao: { inicio: string; fim: string };
} {
  const [a, m] = hojeISO.slice(0, 7).split("-").map(Number);
  // Até junho: a próxima é a semestral (1º/jul do mesmo ano); depois, a anual (1º/jan seguinte).
  const tipo: TipoRevisao = m <= 6 ? "semestral" : "anual";
  const j = janelaRevisao(tipo, a);
  return { tipo, vigenteDesde: j.vigenteDesde, ano: a, apuracao: { inicio: j.inicio, fim: j.fim } };
}

/** Piso de cada categoria no período: piso mensal oficial × meses. */
export function pisosNoPeriodo(meses: number, pisos: PisosCategoria = PISOS_CATEGORIA) {
  return Object.fromEntries(CATEGORIAS.map((c) => [c, pisos[c] * meses])) as Record<
    CategoriaNome,
    number
  >;
}

/** Maior categoria cujo piso do período o faturamento real alcança (null: abaixo de Silver). */
export function categoriaPeloFaturamento(
  valor: number,
  meses: number,
  pisos: PisosCategoria = PISOS_CATEGORIA,
): CategoriaNome | null {
  const p = pisosNoPeriodo(meses, pisos);
  let out: CategoriaNome | null = null;
  for (const c of CATEGORIAS) if (valor >= p[c]) out = c;
  return out;
}

const idx = (c: CategoriaNome | null) => (c ? CATEGORIAS.indexOf(c) : -1);

/**
 * Avalia uma revisão oficial. Não aplica nada: devolve a decisão proposta com os critérios, para
 * o registro formal (com responsável e origem) no histórico de categorias.
 */
export function avaliarRevisaoCategoria(input: {
  tipo: TipoRevisao;
  ano: number;
  categoriaVigente: string | null | undefined;
  faturamento: FaturamentoApurado;
  pisos?: PisosCategoria;
}): DecisaoCategoria {
  const pisos = input.pisos ?? PISOS_CATEGORIA;
  const j = janelaRevisao(input.tipo, input.ano);
  const anterior = categoriaCadastrada(input.categoriaVigente);
  const base = {
    tipo: input.tipo,
    ano: input.ano,
    categoriaAnterior: anterior,
    vigenteDesde: j.vigenteDesde,
    periodo: { inicio: j.inicio, fim: j.fim, meses: j.meses },
    faturamento: input.faturamento.valor,
    pisosPeriodo: pisosNoPeriodo(j.meses, pisos),
  };
  const bloquear = (motivo: MotivoBloqueio): DecisaoCategoria => ({
    ...base,
    resultado: "bloqueada",
    motivo,
    categoriaNova: anterior,
  });

  const apuradas = new Set(input.faturamento.competencias);
  if (j.competencias.some((c) => !apuradas.has(c))) return bloquear("periodo_incompleto");
  if (input.faturamento.divergente) return bloquear("faturamento_divergente");
  if (!input.faturamento.certificado) return bloquear("faturamento_nao_certificado");
  if (!anterior) return bloquear("sem_categoria_vigente");

  const alcancada = categoriaPeloFaturamento(input.faturamento.valor, j.meses, pisos);
  if (input.tipo === "semestral") {
    // Semestral só promove: abaixo do piso vigente, mantém.
    return idx(alcancada) > idx(anterior)
      ? { ...base, resultado: "promovida", motivo: null, categoriaNova: alcancada }
      : { ...base, resultado: "mantida", motivo: null, categoriaNova: anterior };
  }
  // Anual: abaixo do piso Silver não há categoria oficial para enquadrar; decisão formal manual.
  if (!alcancada) return bloquear("abaixo_do_piso_silver");
  const resultado: ResultadoRevisao =
    idx(alcancada) > idx(anterior)
      ? "promovida"
      : idx(alcancada) < idx(anterior)
        ? "rebaixada"
        : "mantida";
  return { ...base, resultado, motivo: null, categoriaNova: alcancada };
}

export const MOTIVO_BLOQUEIO_LABEL: Record<MotivoBloqueio, string> = {
  periodo_incompleto: "Período de apuração incompleto",
  faturamento_nao_certificado: "Faturamento ainda não certificado",
  faturamento_divergente: "Faturamento com divergência em aberto",
  sem_categoria_vigente: "Cliente sem categoria oficial registrada",
  abaixo_do_piso_silver: "Faturamento abaixo do piso Silver: requer decisão formal",
};

/** Situação de apuração para exibição: faturamento real até agora × piso da categoria oficial. */
export interface ApuracaoReal {
  /** Faturamento real elegível já apurado na janela da próxima revisão (null: indisponível). */
  valor: number | null;
  /** Competências com faturamento real apurado. */
  competencias: readonly string[];
  fonte: "newline" | "indisponivel";
  /** Motivo da indisponibilidade ou ressalva (ex.: certificação histórica pendente). */
  ressalva: string | null;
}

export function distanciaAoPiso(
  categoria: CategoriaNome | null,
  valor: number | null,
  meses: number,
  pisos: PisosCategoria = PISOS_CATEGORIA,
): { piso: number; distancia: number } | null {
  if (!categoria || valor == null) return null;
  const piso = pisos[categoria] * meses;
  return { piso, distancia: piso - valor };
}

/**
 * Competências FECHADAS da janela da próxima revisão até hoje (o mês corrente não entra: está em
 * aberto). null quando nenhuma competência da janela já fechou.
 */
export function janelaApuradaAte(
  hojeISO: string,
): { tipo: TipoRevisao; vigenteDesde: string; inicio: string; fim: string; meses: number } | null {
  const r = proximaRevisao(hojeISO);
  const mesHoje = Number(hojeISO.slice(5, 7));
  const ultimoFechado = Math.min(r.tipo === "semestral" ? 6 : 12, mesHoje - 1);
  if (ultimoFechado < 1) return null;
  return {
    tipo: r.tipo,
    vigenteDesde: r.vigenteDesde,
    inicio: r.apuracao.inicio,
    fim: `${r.ano}-${pad(ultimoFechado)}-01`,
    meses: ultimoFechado,
  };
}

/**
 * Apuração real de uma linha da Performance Newline: todo o faturamento oficial conciliado da linha
 * (famílias + valor sem família), nunca média ou projeção. Resultado sigiloso (usuário sem acesso
 * a valores) não tem R$: fica indisponível, com o motivo.
 */
export function apuracaoDaLinhaNewline(
  dados: {
    competencias: readonly string[];
    resultado: { sigiloso?: boolean };
  },
  linha: {
    pendente: boolean;
    total: { realizado: number };
    valor_sem_familia: number;
  } | null,
): ApuracaoReal {
  const indisponivel = (ressalva: string): ApuracaoReal => ({
    valor: null,
    competencias: dados.competencias,
    fonte: "indisponivel",
    ressalva,
  });
  if (dados.resultado.sigiloso) return indisponivel("Valores financeiros restritos ao seu perfil");
  if (!linha) return indisponivel("Cliente sem linha na Performance Newline");
  if (linha.pendente) return indisponivel("Vínculo Newline pendente: faturamento fora dos totais");
  return {
    valor: Math.round((linha.total.realizado + linha.valor_sem_familia) * 100) / 100,
    competencias: dados.competencias,
    fonte: "newline",
    ressalva: "Faturamento oficial conciliado; certificação histórica ainda não implantada",
  };
}

// ------------------------------- Prévia e registro -------------------------------

export interface PreviaCategoria {
  decisao: DecisaoCategoria;
  /** Pode ser registrada como revisão oficial (nunca quando bloqueada). */
  registravel: boolean;
  /** Abaixo do piso Silver com faturamento certificado: só por decisão administrativa formal. */
  exigeDecisaoAdministrativa: boolean;
  /** Assinatura dos fatos da prévia: o registro recalcula e só grava se for idêntica. */
  assinatura: string;
}

export function assinaturaDecisao(d: DecisaoCategoria): string {
  return JSON.stringify([
    d.tipo,
    d.ano,
    d.resultado,
    d.motivo,
    d.categoriaAnterior,
    d.categoriaNova,
    d.vigenteDesde,
    d.periodo.inicio,
    d.periodo.fim,
    Math.round(d.faturamento * 100),
  ]);
}

export function previaDaDecisao(d: DecisaoCategoria): PreviaCategoria {
  return {
    decisao: d,
    registravel: d.resultado !== "bloqueada",
    exigeDecisaoAdministrativa: d.resultado === "bloqueada" && d.motivo === "abaixo_do_piso_silver",
    assinatura: assinaturaDecisao(d),
  };
}

/** Competências fechadas (anteriores ao mês corrente): só elas contam como apuradas. */
export function competenciasFechadas(competencias: readonly string[], mesAtual: string): string[] {
  return competencias.filter((c) => c < mesAtual);
}

export interface RegistroDecisao {
  id: string;
  categoria_anterior: CategoriaNome | null;
  categoria_nova: CategoriaNome;
  tipo_revisao: TipoRevisao | "manual";
  resultado: ResultadoRevisao | "ajuste" | "reversao";
  vigente_desde: string;
  revoga_decisao: string | null;
  decidido_em: string;
}

/**
 * Reversão: só a última decisão do cliente, e só se ninguém a reverteu ainda. Restaura a categoria
 * anterior a ela (nova linha no histórico; nada é apagado).
 */
export function reversaoPermitida(
  historico: readonly RegistroDecisao[],
  decisaoId: string,
): { ok: true; restaura: CategoriaNome } | { ok: false; motivo: string } {
  const ordenado = [...historico].sort((a, b) => (a.decidido_em < b.decidido_em ? 1 : -1));
  const ultima = ordenado[0];
  if (!ultima || ultima.id !== decisaoId)
    return { ok: false, motivo: "Só a decisão mais recente pode ser revertida" };
  if (ultima.resultado === "reversao")
    return { ok: false, motivo: "Esta decisão já é uma reversão; registre nova revisão" };
  if (!ultima.categoria_anterior)
    return { ok: false, motivo: "Decisão sem categoria anterior registrada" };
  return { ok: true, restaura: ultima.categoria_anterior };
}
