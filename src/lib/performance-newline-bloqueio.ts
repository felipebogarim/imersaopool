// Competências sem atingimento liberado (portão de conciliação e certificação). O servidor recusa o
// período com a mensagem `Rótulo · AAAA-MM` (várias separadas por " / "); aqui ela vira um aviso
// explicativo. Não libera nada: só explica o motivo e sugere um período.
import { rotuloPeriodo, somarMeses, type Periodo } from "./performance-newline-periodo";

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

/**
 * Sugestão quando o único mês bloqueado é o mês em andamento de um período mensal: o mês anterior
 * (fechado). Nos demais casos não há sugestão automática.
 */
export function periodoSugerido(
  periodo: Periodo,
  bloqueadas: readonly CompetenciaBloqueada[],
  mesAtual: string,
): Periodo | null {
  if (periodo.tipo !== "mes" || bloqueadas.length !== 1) return null;
  if (bloqueadas[0].mes !== mesAtual || periodo.inicio !== mesAtual) return null;
  const anterior = somarMeses(mesAtual, -1);
  return { tipo: "mes", inicio: anterior, fim: anterior };
}
