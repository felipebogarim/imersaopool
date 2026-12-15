import { mesISO, type OrigemMeta } from "./performance-newline-periodo";

type ItemOficial = {
  familia: string;
  vigenteDesde: string;
  metaMensal: number | null;
  origem: string;
  // Evidência vinculada à versão deste item, jamais inferida pelo comentário ou pela origem.
  aceiteFormal: boolean;
};

type CicloOficial = {
  idCarteiraConfirmado: string | null;
  inicio: string;
  fim: string;
  itens: readonly ItemOficial[];
};

type MetaAplicavel = { valor: number; origem: OrigemMeta };

/** Seleção proposta para homologação. A chamada operacional continua com a precedência atual. */
export function selecionarMetaAplicavel({
  idCarteira,
  familia,
  competencia,
  metaHistorica,
  ciclos,
}: {
  idCarteira: string | null;
  familia: string;
  competencia: string;
  /** Valor da planilha apenas quando esta cobre a competência. */
  metaHistorica: number | null;
  ciclos: readonly CicloOficial[];
}): MetaAplicavel | null {
  const historica =
    metaHistorica !== null && Number.isFinite(metaHistorica) && metaHistorica > 0
      ? { valor: metaHistorica, origem: "planilha" as const }
      : null;
  if (!idCarteira) return historica;

  const mes = mesISO(competencia);
  const vigentes = ciclos.filter(
    (c) => c.idCarteiraConfirmado === idCarteira && mesISO(c.inicio) <= mes && mes <= mesISO(c.fim),
  );
  if (vigentes.length !== 1) return historica;

  const [ciclo] = vigentes;
  const itens = ciclo.itens
    .filter(
      (i) =>
        i.familia === familia &&
        mesISO(ciclo.inicio) <= mesISO(i.vigenteDesde) &&
        mesISO(i.vigenteDesde) <= mes,
    )
    .sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde));
  const [meta, outra] = itens;
  if (!meta || (outra && mesISO(meta.vigenteDesde) === mesISO(outra.vigenteDesde)))
    return historica;
  if (meta.origem !== "gestor" && !(meta.origem === "ia" && meta.aceiteFormal)) return historica;
  if (meta.metaMensal === null || !Number.isFinite(meta.metaMensal) || meta.metaMensal <= 0)
    return historica;
  return { valor: meta.metaMensal, origem: "ciclo" };
}
