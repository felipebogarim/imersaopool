// Aceite histórico de metas de IA, comprovado item a item na revisão das metas de Anderson Basso
// (Newline): gravações de origem IA feitas pelo gestor antes da existência dos mínimos em massa.
// Cada entrada é o SHA-256 da versão exata do item (id|família|vigente_desde|meta_mensal|origem|
// comentário). Qualquer alteração posterior do item invalida a entrada: a nova versão precisa ser
// salva pelo gestor. Nenhum valor comercial fica no código, só a impressão da versão aceita.
import { createHash } from "node:crypto";
import type { ItemCicloOficial } from "./performance-newline-metas-oficiais";

const NEWLINE = "c86498e0-be56-4ed4-a362-6cdfbf72eff7";

const ACEITES_HISTORICOS_IA: Readonly<Record<string, ReadonlySet<string>>> = {
  [NEWLINE]: new Set([
    "3ceeaf14452492266ed597fc74d46a539c93443643e55f28c72e6f2de7116b64",
    "933ff54228b967f82d3cf0c952d6386e6332a50bf5570eab5c99ef209feaf284",
    "66c63c05ba3aa91eceb14f409dae91cdc9c53104ca070556cbf66b19885472dd",
    "d11f5cc4b3fc60395c3fcc4b2394dcb63cc8b56e2a7b546686036d6b53676df6",
    "9bd708b621c8d461e99c8fed24375257512045ad5ccad820fc9a364efce7b87a",
    "3a8c99340e2d112966e340b1838f57be88b8e145cbb9bf0b7e263851a70e1873",
    "dd4fa67ab902e333c3f09d86a83a62d5b30ce253b340960e53fb4109aeb3b828",
    "e9bc630ce8f6ddf2313bf47e93ca484b02a4fa674af86308f786cc1999d7837d",
    "d14ccd13b5ce6857d2d68de862e06a21937a918e0e1304a7bdb7feb42c400d14",
    "035502796189a47eb6515bb03cf142c17033ba2de87c07febed6cc0980ed48b6",
  ]),
};

export function versaoDoItem(i: ItemCicloOficial): string {
  const canon = [
    i.id,
    i.familia,
    i.vigente_desde.slice(0, 10),
    Number(i.meta_mensal ?? 0).toFixed(2),
    i.origem,
    (i.comentario_gestor ?? "").trim(),
  ].join("|");
  return createHash("sha256").update(canon).digest("hex");
}

export function temAceiteHistorico(empresa: string, i: ItemCicloOficial): boolean {
  if (i.origem !== "ia" || i.meta_mensal === null) return false;
  return ACEITES_HISTORICOS_IA[empresa]?.has(versaoDoItem(i)) ?? false;
}
