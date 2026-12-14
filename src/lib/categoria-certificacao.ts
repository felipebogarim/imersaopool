// Certificação financeira por competência para efetivar decisões de categoria. Só faturamento
// conciliado e certificado autoriza reclassificação oficial (período divergente ou aguardando
// certificação bloqueia).
//
// DEPENDÊNCIA: a certificação histórica Newline está no branch auditoria-calculos-newline
// (estadosDasCompetencias, newline-integridade-periodo.ts) e ainda não foi implantada. Até lá,
// `estadosDeCertificacao` devolve "aguardando_certificacao" para toda competência: a prévia mostra
// o cálculo, mas nenhuma revisão oficial pode ser registrada. Ao implantar a certificação, troque
// apenas a implementação desta função pela leitura das evidências certificadas.

export type EstadoCertificacao =
  | "conciliado"
  | "aguardando_certificacao"
  | "divergente"
  | "indisponivel";

export const ROTULO_CERTIFICACAO: Record<EstadoCertificacao, string> = {
  conciliado: "Conciliado e certificado",
  aguardando_certificacao: "Aguardando certificação",
  divergente: "Divergente",
  indisponivel: "Indisponível",
};

export interface CompetenciaCertificada {
  competencia: string;
  estado: EstadoCertificacao;
}

export const CERTIFICACAO_IMPLANTADA = false;
export const MOTIVO_SEM_CERTIFICACAO =
  "Certificação histórica do faturamento Newline ainda não implantada";

/** Estado de cada competência para um representante (ver DEPENDÊNCIA acima). */
export async function estadosDeCertificacao(
  _empresa: string,
  _codRepresentante: number | null,
  competencias: readonly string[],
): Promise<CompetenciaCertificada[]> {
  return competencias.map((competencia) => ({ competencia, estado: "aguardando_certificacao" }));
}

export function resumoCertificacao(estados: readonly CompetenciaCertificada[]): {
  certificado: boolean;
  divergente: boolean;
} {
  return {
    certificado: estados.length > 0 && estados.every((e) => e.estado === "conciliado"),
    divergente: estados.some((e) => e.estado === "divergente"),
  };
}
