// Por que uma célula de família da Performance não mostra atingimento. Nas versões Newline a causa é
// conhecida (a geração grava o vínculo do cliente em `observacao` e só calcula o atingimento quando
// há meta); nas planilhas manuais a ausência continua sendo "Sem dado".

export type MotivoCelula =
  | "sem_faturamento"
  | "sem_meta"
  | "cliente_sem_vinculo"
  | "consolidador_pendente"
  | "indisponivel";

export const MOTIVO_CELULA_TEXTO: Record<MotivoCelula, string> = {
  sem_faturamento: "Sem faturamento",
  sem_meta: "Sem meta",
  cliente_sem_vinculo: "Cliente sem vínculo",
  consolidador_pendente: "Consolidador pendente",
  indisponivel: "Sem dado",
};

export const MOTIVO_CELULA_DETALHE: Record<MotivoCelula, string> = {
  sem_faturamento: "Há meta para a família e nenhum faturamento no período.",
  sem_meta: "A planilha não define meta para esta família neste cliente.",
  cliente_sem_vinculo:
    "O cliente da planilha ainda não foi associado com segurança a um cadastro da Newline.",
  consolidador_pendente:
    "O cliente pertence a um consolidador com vários cadastros que aguarda decisão de agrupamento.",
  indisponivel: "A versão não informa atingimento para esta família.",
};

const PREFIXO_PENDENTE = /^Newline: vínculo pendente \(([^)]*)\)/;

/** Situação de vínculo de uma linha de versão Newline, lida da observação gravada na geração. */
export function vinculoPendenteDaLinha(
  observacao: string | null | undefined,
): "consolidador_pendente" | "cliente_sem_vinculo" | null {
  const m = observacao ? PREFIXO_PENDENTE.exec(observacao) : null;
  if (!m) return null;
  return m[1] === "grupo_pendente" ? "consolidador_pendente" : "cliente_sem_vinculo";
}

/**
 * Motivo de uma célula sem atingimento útil. `status` é o farol calculado da célula (null quando não
 * há percentual). Retorna null quando a célula tem atingimento a mostrar.
 */
export function motivoCelula(args: {
  status: string | null | undefined;
  observacao?: string | null;
  versaoNewline: boolean;
}): MotivoCelula | null {
  if (args.versaoNewline) {
    const pendente = vinculoPendenteDaLinha(args.observacao);
    if (pendente) return pendente;
    if (args.status === "sem_compra") return "sem_faturamento";
    if (args.status) return null;
    // linha com vínculo confiável: a geração calcula toda família com meta (0 sem venda)
    return "sem_meta";
  }
  return args.status ? null : "indisponivel";
}
