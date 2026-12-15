// Carteira da Performance Newline sem planilha: as linhas com meta vêm dos ciclos do módulo Metas
// (uma linha por cadastro do ciclo) e os demais clientes entram pelo faturamento da integração
// (montarPerformanceNewline acrescenta quem faturou sem linha). As metas são resolvidas pelos ciclos,
// por identidade (cadastro → código ERP → consolidador), nunca por planilha.
import { NEWLINE_FAMILIAS, normTexto } from "./newline-fat";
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
  // Uma linha por nome (a mesma normalização do vínculo por nome). Renovações do mesmo cadastro e
  // ciclos do mesmo cliente com e sem cadastro vinculado viram uma linha só: a linha é vinculada
  // pelo nome, então duas linhas iguais disputavam o mesmo código ("código atribuído a outra
  // linha", "grupo confirmado em mais de uma linha") e o cliente saía dos indicadores.
  const linhas = new Map<string, string>();
  for (const c of ciclos) {
    const nome = (
      (c.client_id ? nomeDoCadastro.get(c.client_id) : null) ??
      c.razao_social ??
      c.cliente_key
    ).trim();
    const k = normTexto(nome);
    if (!k || linhas.has(k)) continue;
    linhas.set(k, nome);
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
