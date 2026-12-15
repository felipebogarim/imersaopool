// Certificação financeira por competência para efetivar decisões de categoria. Só faturamento
// conciliado e certificado autoriza reclassificação oficial (período divergente ou aguardando
// certificação bloqueia). Lê as evidências gravadas em newline_sync_runs com a mesma regra do
// portão da Performance (estadosDasCompetencias): a execução mais recente que cobre o mês decide.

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

export const CERTIFICACAO_IMPLANTADA = true;
export const MOTIVO_SEM_CERTIFICACAO =
  "Certificação histórica do faturamento Newline ainda não implantada";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** Estado de cada competência para um representante, a partir das execuções gravadas. */
export async function estadosDeCertificacao(
  db: Db,
  empresa: string,
  codRepresentante: number | null,
  competencias: readonly string[],
): Promise<CompetenciaCertificada[]> {
  if (!competencias.length) return [];
  if (codRepresentante === null)
    return competencias.map((competencia) => ({ competencia, estado: "indisponivel" }));
  const ordenadas = [...competencias].sort();
  const r = await db
    .from("newline_sync_runs")
    .select("id,status,tipo,competencia_inicio,competencia_fim,cod_representante,resultado")
    .eq("company_id", empresa)
    .in("status", ["executando", "sucesso", "parcial", "erro"])
    .or(`cod_representante.is.null,cod_representante.eq.${codRepresentante}`)
    .lte("competencia_inicio", ordenadas[ordenadas.length - 1])
    .gte("competencia_fim", ordenadas[0])
    .order("finalizado_em", { ascending: false, nullsFirst: true })
    .order("id", { ascending: false })
    .limit(500);
  if (r.error) throw new Error("Integridade do faturamento Newline indisponível.");
  const { estadosDasCompetencias } = await import("./newline-integridade-periodo");
  return estadosDasCompetencias(ordenadas, codRepresentante, r.data ?? []).map(
    ({ data, estado }) => ({ competencia: data, estado }),
  );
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
