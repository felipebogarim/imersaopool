// Consulta somente leitura das versões históricas de planilha na Performance (a fonte oficial é a
// integração Newline). A escolha vale só para o representante em que foi feita.

export interface VersaoHistorica {
  id: string;
  periodo_label: string | null;
  created_at: string;
  substituida_em?: string | null;
}

export type EscolhaHistorica = { repId: string; id: string } | null;

/** Versão histórica efetivamente selecionada para o representante atual (ou null = Newline). */
export function versaoHistoricaAtiva(
  escolha: EscolhaHistorica,
  repId: string,
  versoes: readonly VersaoHistorica[],
): VersaoHistorica | null {
  if (!escolha || escolha.repId !== repId) return null;
  return versoes.find((v) => v.id === escolha.id) ?? null;
}

export function rotuloVersaoHistorica(v: VersaoHistorica): string {
  const data = new Date(v.created_at).toLocaleDateString("pt-BR", { timeZone: "UTC" });
  return `${v.periodo_label ?? "Sem período"} — versão de ${data}${v.substituida_em ? " (substituída)" : ""}`;
}
