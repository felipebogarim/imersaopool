import { metaPorHierarquia, type FonteMeta } from "./metas-hierarquia";
import { mesISO, type OrigemMeta } from "./performance-newline-periodo";

type ItemOficial = {
  familia: string;
  vigenteDesde: string;
  metaMensal: number | null;
  /** Origem técnica gravada (gestor, ia, representante, padrao). */
  origem: string;
  /** Comentário do item: distingue o mínimo em massa e o convite em massa. */
  comentario?: string | null;
};

type CicloOficial = {
  idCarteiraConfirmado: string | null;
  inicio: string;
  fim: string;
  itens: readonly ItemOficial[];
};

type MetaAplicavel = { valor: number; origem: OrigemMeta; fonte?: FonteMeta };

/**
 * Meta aplicada a uma carteira (consolidador) numa família e competência: só o ciclo vigente com
 * vínculo confirmado; dentro dele, a hierarquia (gestor > IA > mínimo em massa > padrão salvo),
 * com itens que começam dentro do ciclo. Sem ciclo aplicável, vale a meta histórica (planilha).
 */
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
  const escolhida = metaPorHierarquia(
    ciclo.itens
      .filter((i) => i.familia === familia && mesISO(ciclo.inicio) <= mesISO(i.vigenteDesde))
      .map((i) => ({
        vigente_desde: i.vigenteDesde,
        meta_mensal: i.metaMensal,
        origem: i.origem,
        comentario_gestor: i.comentario ?? null,
      })),
    mes,
    { incluirPadraoSalvo: true },
  );
  if (!escolhida) return historica;
  // Decisão em vigor com valor zero (ou inválido): sem meta, sem recair em fonte inferior.
  if (!(escolhida.valor > 0)) return historica;
  return { valor: escolhida.valor, origem: "ciclo", fonte: escolhida.fonte };
}
