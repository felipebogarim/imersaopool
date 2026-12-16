// Painel de metas do cliente: os dois conceitos de período, separados.
// 1. Referência histórica (consulta): de onde vem o atingimento mostrado no gráfico e no dash —
//    média dos últimos 12 meses fechados (padrão), último trimestre fechado ou meses escolhidos.
//    Trocar a referência NÃO muda a meta nem a categoria; é local à tela (não altera o período
//    compartilhado da Performance).
// 2. Período da meta: o semestre para o qual a meta vale (1º jan–jun · 2º jul–dez), exibido como
//    título fixo. Só muda pela renovação semestral.
// Categoria: retrato do estado atual — faturamento real do ano até o último mês fechado —
// independente da referência e da meta.
import {
  periodoDosMeses,
  periodoQueContem,
  rotuloPeriodo,
  somarMeses,
  ultimos12Fechados,
  mesISO,
  type Periodo,
} from "./performance-newline-periodo";
import type { MediaCliente } from "./performance-media-cliente";

export type ReferenciaHistorica =
  | { tipo: "ultimos12" }
  | { tipo: "trimestre" }
  | { tipo: "meses"; meses: string[] };

export const REFERENCIA_PADRAO: ReferenciaHistorica = { tipo: "ultimos12" };

export const ROTULO_TIPO_REFERENCIA: Record<ReferenciaHistorica["tipo"], string> = {
  ultimos12: "Média dos últimos 12 meses",
  trimestre: "Último trimestre fechado",
  meses: "Meses selecionados",
};

/** Último trimestre civil inteiramente fechado antes do mês em andamento. */
export function ultimoTrimestreFechado(mesAtual: string): Periodo {
  const atual = periodoQueContem("trimestre", mesISO(mesAtual));
  return periodoQueContem("trimestre", somarMeses(atual.inicio, -1));
}

/** Período do motor para a referência escolhida (meses futuros ou em andamento não entram). */
export function periodoDaReferencia(ref: ReferenciaHistorica, mesAtual: string): Periodo {
  if (ref.tipo === "trimestre") return ultimoTrimestreFechado(mesAtual);
  if (ref.tipo === "meses") {
    const p = periodoDosMeses(ref.meses.filter((m) => mesISO(m) < mesISO(mesAtual)));
    if (p) return p;
  }
  return ultimos12Fechados(mesAtual);
}

export function rotuloReferencia(ref: ReferenciaHistorica, mesAtual: string): string {
  const p = periodoDaReferencia(ref, mesAtual);
  if (p.tipo === "ultimos12")
    return `Média dos últimos 12 meses (${rotuloPeriodo({ ...p, tipo: "personalizado" })})`;
  if (ref.tipo === "trimestre")
    return `Último trimestre fechado (${rotuloPeriodo({ ...p, tipo: "personalizado" })})`;
  return rotuloPeriodo(p);
}

const MES_CURTO = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** Semestre fixo que contém a competência (YYYY-MM-01). */
export function semestreDaCompetencia(competencia: string): {
  inicio: string;
  fim: string;
  numero: 1 | 2;
  ano: number;
  titulo: string;
  faixa: string;
} {
  const p = periodoQueContem("semestre", competencia);
  const ano = Number(p.inicio.slice(0, 4));
  const numero = Number(p.inicio.slice(5, 7)) <= 6 ? 1 : 2;
  const mi = MES_CURTO[Number(p.inicio.slice(5, 7)) - 1];
  const mf = MES_CURTO[Number(p.fim.slice(5, 7)) - 1];
  return {
    inicio: p.inicio,
    fim: p.fim,
    numero: numero as 1 | 2,
    ano,
    titulo: `${numero}º semestre de ${ano}`,
    faixa: `${mi} a ${mf}/${ano}`,
  };
}

/**
 * Estado atual da categoria (Newline): faturamento real apurado no ano até o último mês fechado.
 * A média é o faturamento ÷ meses apurados; o acumulado é real (não estimado). Os portfólios
 * vêm da mesma apuração (detalhe da média). Sem faturamento: null (sem base).
 */
export function estadoAtualDaCategoria(
  apuracao: { valor: number | null; meses: number; ano: number } | null | undefined,
  portfolios: MediaCliente | null | undefined,
): {
  media: MediaCliente;
  acumulado: { valor: number; meses: number; ano: number; estimado: false };
} | null {
  if (!apuracao || apuracao.valor == null || apuracao.meses < 1) return null;
  const base: MediaCliente = portfolios ?? {
    total: null,
    portfolios: [],
    estimado: false,
    semDado: [],
  };
  return {
    media: { ...base, total: apuracao.valor / apuracao.meses, estimado: false },
    acumulado: { valor: apuracao.valor, meses: apuracao.meses, ano: apuracao.ano, estimado: false },
  };
}
