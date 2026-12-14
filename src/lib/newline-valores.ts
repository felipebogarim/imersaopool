/** O espelho oficial armazena numeric(18,2). Somar em centavos evita deriva binária. */
export function centavosNewline(valor: number): number {
  const absoluto = Math.abs(valor);
  const inteiro = Math.round(absoluto * 100);
  if (!Number.isSafeInteger(inteiro) || Math.abs(absoluto - inteiro / 100) > 1e-8) {
    throw new Error("Valor Newline fora da precisão monetária suportada.");
  }
  return valor < 0 ? -inteiro : inteiro;
}

export function somarCentavos(a: number, b: number): number {
  const resultado = a + b;
  if (!Number.isSafeInteger(resultado)) throw new Error("Total Newline excede a precisão suportada.");
  return resultado;
}

export function somaNewline(valores: Iterable<number>): number {
  let centavos = 0;
  for (const valor of valores) centavos = somarCentavos(centavos, centavosNewline(valor));
  return centavos / 100;
}

/** Saldo monetário da meta após a soma, sem interpretar ausência como meta zero. */
export function saldoDaMeta(meta: number | null, realizadoElegivel: number) {
  if (meta === null || !(meta > 0)) return null;
  const diferenca = meta - realizadoElegivel;
  const valor = Math.round(Math.abs(diferenca) * 100) / 100;
  return diferenca < 0 ? { falta: 0, excedente: valor } : { falta: valor, excedente: 0 };
}
