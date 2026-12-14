// Fonte única da categoria OFICIAL de um cliente (Silver/Gold/Black), usada por Metas, Performance,
// Visão Imersão 2, Relatório Executivo e portal.
//
// Precedência (a primeira presente vale):
// 1. histórico formal de decisões de categoria (revisão anual registrada ou decisão do gestor);
// 2. cadastro do ERP Newline do CONSOLIDADOR do cliente (classificação oficial sincronizada);
// 3. cadastro do cliente no PoolFlux.
// Nunca vem de planilha de metas, relatório, média, projeção ou atingimento: esses valores são no
// máximo "categoria estimada" e aparecem separados. Divergências entre cadastros são reportadas,
// nunca corrigidas aqui (nada é gravado).
import { categoriaCadastrada, type CategoriaNome } from "./performance-categoria";

export type FonteCategoriaOficial =
  | "historico"
  | "cadastro_erp"
  | "cadastro_poolflux"
  | "nao_informada";

export const FONTE_CATEGORIA_LABEL: Record<FonteCategoriaOficial, string> = {
  historico: "histórico de decisões",
  cadastro_erp: "cadastro ERP Newline",
  cadastro_poolflux: "cadastro PoolFlux",
  nao_informada: "sem categoria oficial",
};

export interface CategoriaOficialResolvida {
  categoria: CategoriaNome | null;
  fonte: FonteCategoriaOficial;
  /** Outras fontes com categoria diferente da oficial (só informativo). */
  divergencias: { fonte: FonteCategoriaOficial | "planilha"; categoria: string }[];
}

export function resolverCategoriaOficial(f: {
  historico?: string | null;
  erp?: string | null;
  cadastro?: string | null;
  /** Categoria trazida por planilha/relatório: nunca usada, só comparada. */
  planilha?: string | null;
}): CategoriaOficialResolvida {
  const candidatas: [FonteCategoriaOficial, string | null | undefined][] = [
    ["historico", f.historico],
    ["cadastro_erp", f.erp],
    ["cadastro_poolflux", f.cadastro],
  ];
  let categoria: CategoriaNome | null = null;
  let fonte: FonteCategoriaOficial = "nao_informada";
  for (const [k, v] of candidatas) {
    const c = categoriaCadastrada(v);
    if (c) {
      categoria = c;
      fonte = k;
      break;
    }
  }
  const divergencias: CategoriaOficialResolvida["divergencias"] = [];
  if (categoria) {
    for (const [k, v] of [...candidatas, ["planilha", f.planilha] as const]) {
      if (k === fonte) continue;
      const c = categoriaCadastrada(v);
      if (c && c !== categoria) divergencias.push({ fonte: k, categoria: c });
    }
  }
  return { categoria, fonte, divergencias };
}

/**
 * Categoria do cadastro ERP para um conjunto de códigos Newline de uma mesma linha comercial: a do
 * registro do consolidador (único). Códigos de consolidadores diferentes, ou consolidador sem
 * categoria reconhecível: null (nunca um palpite por nome ou maioria).
 */
export function categoriaErpDosCodigos(
  clientesNL: readonly { codigo: number; consolidador: number | null; categoria: string | null }[],
  codigos: readonly number[],
): string | null {
  if (!codigos.length) return null;
  const porCodigo = new Map(clientesNL.map((c) => [Number(c.codigo), c]));
  const consolidadores = new Set(
    codigos.map((c) => Number(porCodigo.get(Number(c))?.consolidador ?? c)),
  );
  if (consolidadores.size !== 1) return null;
  const [cons] = [...consolidadores];
  return categoriaCadastrada(porCodigo.get(cons)?.categoria) ?? null;
}
