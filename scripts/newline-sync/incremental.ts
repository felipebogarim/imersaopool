import { createHash } from "node:crypto";
import { chaveItem, type FatItem } from "../../src/lib/newline-fat";

/** Só ignora o timestamp de carga: qualquer mudança comercial invalida a competência. */
export function assinaturaCompetencia(itens: FatItem[]) {
  const ordered = [...itens].sort((a, b) => chaveItem(a).localeCompare(chaveItem(b)));
  return createHash("sha256").update(JSON.stringify(ordered.map(({ origem_alterado_em, ...item }) => item))).digest("hex");
}

export function mesesAlterados(rows: { competencia: string }[]) {
  const meses = new Set<string>();
  for (const { competencia } of rows) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) {
      throw new Error("Competência inválida retornada pela Newline");
    }
    meses.add(competencia);
  }
  return [...meses].sort();
}
