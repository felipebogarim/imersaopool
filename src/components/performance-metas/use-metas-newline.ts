// Metas de representantes com fonte Newline: o realizado, o atingimento e os faróis vêm do motor
// por período da Performance (faturamento oficial conciliado, agrupamentos confirmados e vínculos
// com client_id), nunca da última versão gravada. Representantes Excel seguem com as versões.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  carregarPeriodoNewline,
  carregarPeriodosNewlineLote,
  fonteVerificada,
  sincronizarContextoCacheNewline,
  type DadosPeriodo,
} from "@/lib/performance-newline-cliente";
import { useMetasViewer } from "./use-metas-viewer";
import { lerPeriodo, mesAtualISO, useVersaoDosPeriodos } from "@/lib/performance-newline-selecao";
import { indicadoresDaLinha } from "@/lib/indicadores-comerciais";
import { mediaMensalCompras, type MediaCliente } from "@/lib/performance-media-cliente";
import {
  baseMetasDaLinha,
  linhaDoCliente,
  baseMetasDosPeriodos,
  casarCliente,
  periodosDosMeses,
  situacaoDoCliente,
  type BaseMetasNewline,
} from "@/lib/performance-newline-metas";
import type { LinhaPeriodo, Periodo } from "@/lib/performance-newline-periodo";
import type { MetasBiBackendRow } from "@/lib/performance-metas-bi";
import {
  apuracaoDaLinhaNewline,
  janelaEstadoCategoria,
  type ApuracaoReal,
} from "@/lib/categoria-oficial";

export type NewlineDoRep =
  | { repId: string; dados: DadosPeriodo[]; rotulo: string }
  | { repId: string; erro: string };

/**
 * Resultado do motor por representante Newline. `meses`: meses escolhidos (BI Metas); sem eles, o
 * período escolhido na Performance de cada representante. Representante Excel não entra no mapa.
 */
export function useNewlineDosReps(
  repIds: readonly string[],
  meses?: readonly string[] | null,
  /** Período fixo desta tela (ex.: referência histórica das metas), no lugar do da Performance. */
  periodoFixo?: Periodo | null,
) {
  const ids = [...new Set(repIds)].sort();
  // Re-renderiza ao trocar o período em qualquer tela (o filtro desta página ou a Performance).
  useVersaoDosPeriodos();
  // O período de cada representante entra na chave: trocar o período na Performance recalcula.
  const periodosDaPerformance = periodoFixo
    ? `fixo:${periodoFixo.tipo}:${periodoFixo.inicio}:${periodoFixo.fim}:${(periodoFixo.meses ?? []).join(",")}`
    : meses
      ? "meses-escolhidos"
      : ids.map((id) => {
          const p = lerPeriodo(id);
          return `${p.tipo}:${p.inicio}:${p.fim}`;
        });
  const viewer = useMetasViewer();
  return useQuery({
    queryKey: [
      "performance-metas",
      "newline",
      viewer.cacheScope,
      ids,
      meses ?? periodosDaPerformance,
    ],
    enabled: ids.length > 0 && !viewer.loading,
    // Trocar a referência fixa desta tela não desmonta o painel (edição em curso preservada).
    placeholderData: periodoFixo ? keepPreviousData : undefined,
    queryFn: async () => {
      sincronizarContextoCacheNewline(viewer.cacheScope);
      const out = new Map<string, NewlineDoRep>();
      // Caso padrão da carteira e do BI (1 período por representante): 1 única requisição em lote.
      if (!meses || meses.length <= 1) {
        const entradas = ids.map((repId) => ({
          repId,
          periodo: periodoFixo
            ? periodoFixo
            : meses?.length === 1
              ? periodosDosMeses(meses, mesAtualISO())[0]
              : lerPeriodo(repId),
        }));
        const lote = await carregarPeriodosNewlineLote(entradas);
        for (const [repId, r] of lote) {
          if (r.ok) {
            if (!r.dados) continue;
            out.set(repId, {
              repId,
              dados: [r.dados],
              rotulo: r.dados.periodo.rotulo || "sem meses com faturamento",
            });
          } else {
            out.set(repId, { repId, erro: r.erro });
          }
        }
        return out;
      }

      await Promise.all(
        ids.map(async (repId) => {
          const periodos: Periodo[] = periodosDosMeses(meses, mesAtualISO());
          try {
            // Falha ao verificar a fonte vira erro visível, nunca a versão da planilha em silêncio.
            const f = await fonteVerificada(repId);
            if (!f || f.fonte !== "newline") return;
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

const indiceLinhasPorNome = new WeakMap<DadosPeriodo, Map<string, LinhaPeriodo[]>>();

function obterIndiceLinhas(d: DadosPeriodo): Map<string, LinhaPeriodo[]> {
  let idx = indiceLinhasPorNome.get(d);
  if (idx) return idx;
  idx = new Map();
  for (const l of d.resultado.linhas) {
    const k = l.razao_social.trim().toUpperCase();
    const lista = idx.get(k);
    if (lista) lista.push(l);
    else idx.set(k, [l]);
  }
  indiceLinhasPorNome.set(d, idx);
  return idx;
}

/**
 * Linha do cliente no período único do representante (carteira e página individual). A linha da
 * versão só tem a razão social: homônimos ficam ambíguos (`homonimas`), sem escolha pela posição.
 */
export function linhaNewlineDaCarteira(
  nl: NewlineDoRep | undefined,
  razaoSocial: string,
): { linha: LinhaPeriodo | null; dados: DadosPeriodo; homonimas: number } | null {
  if (!nl || "erro" in nl || nl.dados.length !== 1) return null;
  const d = nl.dados[0];
  const chave = razaoSocial.trim().toUpperCase();
  if (chave) {
    const exatas = obterIndiceLinhas(d).get(chave);
    if (exatas?.length === 1) return { linha: exatas[0], dados: d, homonimas: 0 };
    if (exatas && exatas.length > 1) return { linha: null, dados: d, homonimas: exatas.length };
  }
  const r = casarCliente(d.resultado.linhas, { razaoSocial });
  return {
    linha: r?.linha ?? null,
    dados: d,
    homonimas: r && !r.linha ? r.homonimas : 0,
  };
}

export function situacaoNewlineDaCarteira(
  nl: NewlineDoRep | undefined,
  razaoSocial: string,
): string | null {
  if (!nl) return null;
  if ("erro" in nl) return `Falha ao consultar a Performance Newline: ${nl.erro}`;
  const r = linhaNewlineDaCarteira(nl, razaoSocial);
  if (!r) return null;
  const s = situacaoDoCliente(r.linha, r.dados.periodo.rotulo, r.homonimas);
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
            { razaoSocial: c.razao_social },
            nMeses,
          );
    // Período único (o da carteira): indicadores oficiais da linha, idênticos aos da Performance.
    const unico = !("erro" in nl) && nl.dados.length === 1 ? nl.dados[0] : null;
    const linha =
      unico && !(unico.resultado as { sigiloso?: boolean }).sigiloso
        ? (linhaDoCliente(unico.resultado.linhas, { razaoSocial: c.razao_social })?.linha ?? null)
        : null;
    const oficialNewline =
      unico && linha && !linha.pendente
        ? Object.fromEntries(
            indicadoresDaLinha(unico.resultado.familias, linha).familias.map((f) => [
              f.familia,
              { meta: f.meta, realizadoComMeta: f.realizadoComMeta },
            ]),
          )
        : unico
          ? null
          : undefined;
    return {
      ...b,
      metas: base?.metas ?? {},
      realizado: {},
      realizadoNewlinePeriodo: base?.realizado ?? null,
      oficialNewline,
      media: base?.media ?? {},
      familia_pct: base?.familia_pct ?? {},
    };
  });
}

/**
 * Faturamento real do cliente na janela da próxima revisão oficial de categoria (competências
 * fechadas; em janeiro, o ano anterior fechado), independente do período de análise escolhido. Só representantes Newline; Excel: null
 * (a planilha não traz faturamento real mês a mês para certificar a classificação).
 */
export function useApuracaoCategoria(repId: string | null, razaoSocial: string | null) {
  const janela = janelaEstadoCategoria(new Date().toISOString().slice(0, 10));
  return useQuery({
    queryKey: ["performance-metas", "apuracao-categoria", repId, razaoSocial, janela?.fim ?? null],
    enabled: !!repId && !!razaoSocial,
    queryFn: async (): Promise<{
      janela: typeof janela;
      apuracao: ApuracaoReal;
      /** Média mensal por portfólio na mesma janela (detalhe do estado atual da categoria). */
      portfolios: MediaCliente | null;
    } | null> => {
      if (!repId || !razaoSocial) return null;
      const f = await fonteVerificada(repId);
      if (!f || f.fonte !== "newline") return null;
      const d = await carregarPeriodoNewline(repId, {
        tipo: "personalizado",
        inicio: janela.inicio,
        fim: janela.fim,
      });
      if (!d) return null;
      const r = casarCliente(d.resultado.linhas, { razaoSocial });
      const linha = r && r.linha ? r.linha : null;
      const base = linha ? baseMetasDaLinha(d.resultado, linha) : null;
      return {
        janela,
        apuracao: apuracaoDaLinhaNewline(
          d as unknown as Parameters<typeof apuracaoDaLinhaNewline>[0],
          linha,
        ),
        portfolios: base ? mediaMensalCompras(base, false) : null,
      };
    },
  });
}
