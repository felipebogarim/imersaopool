// Metas de representantes com fonte Newline: o realizado, o atingimento e os faróis vêm do motor
// por período da Performance (faturamento oficial conciliado, agrupamentos confirmados e vínculos
// com client_id), nunca da última versão gravada. Representantes Excel seguem com as versões.
import { useQuery } from "@tanstack/react-query";
import {
  carregarPeriodoNewline,
  fonteDoRepresentante,
  type DadosPeriodo,
} from "@/lib/performance-newline-cliente";
import { lerPeriodo, mesAtualISO } from "@/lib/performance-newline-selecao";
import {
  baseMetasDosPeriodos,
  linhaDoCliente,
  periodosDosMeses,
  situacaoDoCliente,
  type BaseMetasNewline,
} from "@/lib/performance-newline-metas";
import type { LinhaPeriodo, Periodo } from "@/lib/performance-newline-periodo";
import type { MetasBiBackendRow } from "@/lib/performance-metas-bi";

export type NewlineDoRep =
  | { repId: string; dados: DadosPeriodo[]; rotulo: string }
  | { repId: string; erro: string };

/**
 * Resultado do motor por representante Newline. `meses`: meses escolhidos (BI Metas); sem eles, o
 * período escolhido na Performance de cada representante. Representante Excel não entra no mapa.
 */
export function useNewlineDosReps(repIds: readonly string[], meses?: readonly string[] | null) {
  const ids = [...new Set(repIds)].sort();
  return useQuery({
    queryKey: ["performance-metas", "newline", ids, meses ?? "periodo-performance"],
    enabled: ids.length > 0,
    queryFn: async () => {
      const out = new Map<string, NewlineDoRep>();
      await Promise.all(
        ids.map(async (repId) => {
          const f = await fonteDoRepresentante(repId);
          if (!f || f.fonte !== "newline") return;
          const periodos: Periodo[] = meses
            ? periodosDosMeses(meses, mesAtualISO())
            : [lerPeriodo(repId)];
          try {
            const dados = await Promise.all(periodos.map((p) => carregarPeriodoNewline(repId, p)));
            if (dados.some((d) => !d)) return; // o servidor indicou fonte manual
            const ds = dados as DadosPeriodo[];
            out.set(repId, {
              repId,
              dados: ds,
              rotulo: ds.map((d) => d.periodo.rotulo).join(" + ") || "sem meses com faturamento",
            });
          } catch (e) {
            out.set(repId, { repId, erro: e instanceof Error ? e.message : String(e) });
          }
        }),
      );
      return out;
    },
  });
}

/** Linha do cliente no período único do representante (carteira e página individual). */
export function linhaNewlineDaCarteira(
  nl: NewlineDoRep | undefined,
  razaoSocial: string,
  ordem?: number | null,
): { linha: LinhaPeriodo | null; dados: DadosPeriodo } | null {
  if (!nl || "erro" in nl || nl.dados.length !== 1) return null;
  const d = nl.dados[0];
  return {
    linha: linhaDoCliente(d.resultado.linhas, { razaoSocial, ordem })?.linha ?? null,
    dados: d,
  };
}

export function situacaoNewlineDaCarteira(
  nl: NewlineDoRep | undefined,
  razaoSocial: string,
  ordem?: number | null,
): string | null {
  if (!nl) return null;
  if ("erro" in nl) return `Falha ao consultar a Performance Newline: ${nl.erro}`;
  const r = linhaNewlineDaCarteira(nl, razaoSocial, ordem);
  if (!r) return null;
  const s = situacaoDoCliente(r.linha, r.dados.periodo.rotulo);
  return s.tipo === "ok" ? null : s.texto;
}

/**
 * BI Metas: troca a base gravada (versão/snapshot) pela base do motor nos meses escolhidos, para
 * clientes de representantes Newline. Sem base (pendente, fora da carteira, falha ou sigilo), o
 * realizado fica vazio, nunca o valor da versão antiga.
 */
export function aplicarNewlineNoBiMetas(
  backend: readonly MetasBiBackendRow[],
  clientes: readonly {
    id: string;
    repId: string | null;
    razao_social: string;
    ordem?: number | null;
  }[],
  porRep: Map<string, NewlineDoRep> | undefined,
  nMeses: number,
): MetasBiBackendRow[] {
  if (!porRep || porRep.size === 0) return [...backend];
  const cliente = new Map(clientes.map((c) => [c.id, c]));
  return backend.map((b) => {
    const c = cliente.get(b.row_id);
    const nl = c?.repId ? porRep.get(c.repId) : undefined;
    if (!c || !nl) return b;
    const base: BaseMetasNewline | null =
      "erro" in nl
        ? null
        : baseMetasDosPeriodos(
            nl.dados.map((d) => d.resultado),
            { razaoSocial: c.razao_social, ordem: c.ordem },
            nMeses,
          );
    return {
      ...b,
      metas: base?.metas ?? {},
      realizado: {},
      media: base?.media ?? {},
      familia_pct: base?.familia_pct ?? {},
    };
  });
}
