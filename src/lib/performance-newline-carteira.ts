// Carteira da Performance Newline sem planilha: as linhas com meta vêm dos ciclos do módulo Metas
// (uma linha por cadastro do ciclo) e os demais clientes entram pelo faturamento da integração
// (montarPerformanceNewline acrescenta quem faturou sem linha). As metas são resolvidas pelos ciclos,
// por identidade (cadastro → código ERP → consolidador), nunca por planilha.
import { NEWLINE_FAMILIAS } from "./newline-fat";
import type { BaseUpload } from "./newline-performance";

export interface CicloDaCarteira {
  client_id: string | null;
  cliente_key: string;
  razao_social?: string | null;
}

export const ID_CARTEIRA_INTEGRACAO = "carteira-integracao";

/** Base sintética (sem metas próprias nem período de planilha) a partir dos ciclos de metas. */
export function baseDaCarteira(
  ciclos: readonly CicloDaCarteira[],
  clientesPF: readonly { id: string; razao_social: string | null }[],
): BaseUpload {
  const nomeDoCadastro = new Map(clientesPF.map((c) => [c.id, c.razao_social]));
  const linhas = new Map<string, string>();
  for (const c of ciclos) {
    // Mesmo cadastro em vários ciclos (renovações): uma linha só.
    const k = c.client_id ? `id:${c.client_id}` : `nome:${c.cliente_key.trim().toUpperCase()}`;
    if (linhas.has(k)) continue;
    const nome =
      (c.client_id ? nomeDoCadastro.get(c.client_id) : null) ?? c.razao_social ?? c.cliente_key;
    linhas.set(k, nome.trim());
  }
  const nomes = [...linhas.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    id: ID_CARTEIRA_INTEGRACAO,
    periodo_label: "Metas do módulo Metas",
    periodo_inicio: null,
    periodo_fim: null,
    familias: [...NEWLINE_FAMILIAS],
    rows: nomes.map((razao_social, i) => ({
      razao_social,
      // Categoria oficial vem do cadastro (ERP/PoolFlux) na montagem; a linha não traz categoria.
      categoria: null,
      ordem: i + 1,
      metas: {},
    })),
  };
}
