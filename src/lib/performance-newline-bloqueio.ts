// Competências sem atingimento liberado (portão de conciliação e certificação). O servidor recusa o
// período com a mensagem `Rótulo · AAAA-MM` (várias separadas por " / "); aqui ela vira um aviso
// explicativo. Não libera nada: só explica o motivo e sugere um período.
import {
  competenciasDoPeriodo,
  competenciasSelecionadas,
  periodoDosMeses,
  rotuloPeriodo,
  somarMeses,
  type Periodo,
} from "./performance-newline-periodo";

export type CompetenciaBloqueada = {
  rotulo: "Aguardando certificação" | "Divergente" | "Indisponível";
  mes: string; // AAAA-MM-01
};

const PARTE = /^(Aguardando certificação|Divergente|Indisponível) · (\d{4}-\d{2})$/;

/** Competências bloqueadas descritas na mensagem do servidor, ou null se for outro erro. */
export function competenciasBloqueadas(mensagem: string): CompetenciaBloqueada[] | null {
  const partes = mensagem.split(" / ").map((p) => PARTE.exec(p.trim()));
  if (!partes.length || partes.some((p) => !p)) return null;
  return partes.map((p) => ({
    rotulo: p![1] as CompetenciaBloqueada["rotulo"],
    mes: `${p![2]}-01`,
  }));
}

export const MOTIVO_BLOQUEIO: Record<CompetenciaBloqueada["rotulo"], string> = {
  "Aguardando certificação":
    "o faturamento ainda não foi conciliado e certificado item a item contra o ERP; o atingimento só é liberado depois disso",
  Divergente: "a última conciliação encontrou divergência com o ERP",
  Indisponível: "a última atualização falhou ou ainda está em execução",
};

export function rotuloCompetencia(c: CompetenciaBloqueada, mesAtual: string): string {
  const nome = rotuloPeriodo({ tipo: "mes", inicio: c.mes, fim: c.mes });
  return c.mes === mesAtual ? `${nome} (em andamento)` : nome;
}

export interface FaixaBloqueada {
  rotulo: CompetenciaBloqueada["rotulo"];
  inicio: string;
  fim: string;
  meses: number;
}

/** Agrupa meses seguidos com o mesmo motivo (ex.: "Janeiro a Outubro 2026 · 10 meses"). */
export function faixasBloqueadas(bloqueadas: readonly CompetenciaBloqueada[]): FaixaBloqueada[] {
  const ordenadas = [...bloqueadas].sort((a, b) => a.mes.localeCompare(b.mes));
  const faixas: FaixaBloqueada[] = [];
  for (const c of ordenadas) {
    const ult = faixas[faixas.length - 1];
    if (ult && ult.rotulo === c.rotulo && somarMeses(ult.fim, 1) === c.mes) {
      ult.fim = c.mes;
      ult.meses++;
    } else faixas.push({ rotulo: c.rotulo, inicio: c.mes, fim: c.mes, meses: 1 });
  }
  return faixas;
}

export function rotuloFaixa(f: FaixaBloqueada, mesAtual: string): string {
  if (f.meses === 1) return rotuloCompetencia({ rotulo: f.rotulo, mes: f.inicio }, mesAtual);
  return `${rotuloPeriodo({ tipo: "personalizado", inicio: f.inicio, fim: f.fim })} · ${f.meses} meses`;
}

/**
 * Período que já pode ser consultado: o trecho mais recente do período sem nenhum mês bloqueado
 * (até o mês em andamento, que entra como prévia). Se o único mês bloqueado de um período mensal
 * for o mês em andamento, sugere o mês anterior. Em meses escolhidos ou nos últimos 12 meses, sugere
 * os meses do período que já estão liberados. Não libera nada: só aponta o que já está certificado.
 */
export function periodoSugerido(
  periodo: Periodo,
  bloqueadas: readonly CompetenciaBloqueada[],
  mesAtual: string,
): Periodo | null {
  if (
    periodo.tipo === "mes" &&
    bloqueadas.length === 1 &&
    bloqueadas[0].mes === mesAtual &&
    periodo.inicio === mesAtual
  ) {
    const anterior = somarMeses(mesAtual, -1);
    return { tipo: "mes", inicio: anterior, fim: anterior };
  }
  if (periodo.tipo === "meses" || periodo.tipo === "ultimos12") {
    const bloq = new Set(bloqueadas.map((b) => b.mes));
    const sel = competenciasSelecionadas(periodo).filter((c) => c <= mesAtual);
    const livres = sel.filter((c) => !bloq.has(c));
    return livres.length && livres.length < sel.length ? periodoDosMeses(livres) : null;
  }
  const fim = periodo.fim < mesAtual ? periodo.fim : mesAtual;
  if (fim < periodo.inicio) return null;
  const comps = competenciasDoPeriodo(periodo.inicio, fim);
  const bloq = new Set(bloqueadas.map((b) => b.mes));
  let j = comps.length - 1;
  while (j >= 0 && bloq.has(comps[j])) j--;
  if (j < 0) return null;
  let i = j;
  while (i > 0 && !bloq.has(comps[i - 1])) i--;
  if (i === 0 && j === comps.length - 1) return null;
  return comps[i] === comps[j]
    ? { tipo: "mes", inicio: comps[i], fim: comps[j] }
    : { tipo: "personalizado", inicio: comps[i], fim: comps[j] };
}
