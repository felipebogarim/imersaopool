// Precedência proposta das metas oficiais (ciclos da plataforma) na Performance Newline por período.
// Lógica pura, aplicada só às carteiras homologadas (CARTEIRAS_PRECEDENCIA_OFICIAL); as demais
// continuam com criarResolvedorMetas (regra atual). Diferenças em relação à regra atual:
//   - o ciclo só vale pela identidade confirmada (client_id do ciclo → consolidador Newline), nunca
//     pelo nome; a linha precisa conter o grupo oficial completo do consolidador;
//   - só conta item salvo pelo gestor, ou de IA com aceite comprovado para a mesma versão do item;
//     mínimo aplicado em massa (marca "aguardando revisão") nunca conta;
//   - item com início fora do intervalo do ciclo nunca conta, nem é transportado para outro ciclo.
// Nos meses do período da planilha-base, a planilha continua sendo a única fonte (inalterado).
import { MARCA_MINIMO_MASSA } from "./performance-metas-bulk";
import { selecionarMetaAplicavel } from "./performance-newline-metas-aplicaveis";
import {
  competenciasDoPeriodo,
  type BaseMetas,
  type ResolvedorMetas,
} from "./performance-newline-periodo";
import { familiaDoUpload, NEWLINE_FAMILIAS, type NewlineFamilia } from "./newline-fat";
import { VINCULO_CONFIAVEL, type LinhaNewline } from "./newline-performance";

/**
 * Carteiras com a precedência oficial homologada. Fora delas vale a regra atual: ativar a regra
 * para outra carteira sem vincular e homologar seus ciclos retiraria metas já usadas hoje.
 * Anderson Basso (Newline, 4939): 7 ciclos vinculados e 38 metas conferidas em 14/12/2026.
 */
export const CARTEIRAS_PRECEDENCIA_OFICIAL: ReadonlySet<string> = new Set([
  "4b96dd30-8d17-483b-8470-0ba6e6e5d4bc",
]);

export function precedenciaOficialAtiva(representativeId: string): boolean {
  return CARTEIRAS_PRECEDENCIA_OFICIAL.has(representativeId);
}

export type EvidenciaAceite =
  | "salvo_pelo_gestor"
  | "ia_aceite_historico"
  | "ia_herdado_por_renovacao"
  | "minimo_em_massa_pendente"
  | "sem_aceite";

export const EVIDENCIA_APLICAVEL: ReadonlySet<EvidenciaAceite> = new Set([
  "salvo_pelo_gestor",
  "ia_aceite_historico",
  "ia_herdado_por_renovacao",
]);

export interface ItemCicloOficial {
  id: string;
  familia: string;
  vigente_desde: string;
  meta_mensal: number | null;
  origem: string;
  comentario_gestor: string | null;
}
export interface CicloOficialBruto {
  id: string;
  client_id: string | null;
  vinculo_confirmado_em: string | null;
  renovado_de: string | null;
  inicio: string;
  fim: string;
  itens: ItemCicloOficial[];
}

/** Classifica um item. `aceiteHistorico` diz se a versão exata do item tem aceite registrado. */
export function evidenciaDoItem(
  item: Pick<ItemCicloOficial, "origem" | "comentario_gestor">,
  aceiteHistorico: boolean,
): EvidenciaAceite {
  if ((item.comentario_gestor ?? "").trim() === MARCA_MINIMO_MASSA)
    return "minimo_em_massa_pendente";
  if (item.origem === "gestor") return "salvo_pelo_gestor";
  if (item.origem === "ia" && aceiteHistorico) return "ia_aceite_historico";
  return "sem_aceite";
}

const mesmaVersao = (a: ItemCicloOficial, b: ItemCicloOficial) =>
  a.familia === b.familia &&
  a.origem === b.origem &&
  Number(a.meta_mensal) === Number(b.meta_mensal) &&
  (a.comentario_gestor ?? "").trim() === (b.comentario_gestor ?? "").trim();

/**
 * Evidência de cada item. Um item de IA de um ciclo renovado herda o aceite somente quando o ciclo de
 * origem (renovado_de) tem, aceito, um item da mesma família com mesmo valor, origem e comentário.
 */
export function evidenciasDosCiclos(
  ciclos: readonly CicloOficialBruto[],
  aceiteHistorico: (item: ItemCicloOficial) => boolean,
): Map<string, EvidenciaAceite> {
  const ev = new Map<string, EvidenciaAceite>();
  const porId = new Map(ciclos.map((c) => [c.id, c]));
  const ordenados = [...ciclos].sort((a, b) => a.inicio.localeCompare(b.inicio));
  for (const c of ordenados) {
    const origem = c.renovado_de ? porId.get(c.renovado_de) : undefined;
    for (const i of c.itens) {
      let e = evidenciaDoItem(i, aceiteHistorico(i));
      if (e === "sem_aceite" && i.origem === "ia" && origem) {
        const herdado = origem.itens.some(
          (o) => mesmaVersao(o, i) && EVIDENCIA_APLICAVEL.has(ev.get(o.id) ?? "sem_aceite"),
        );
        if (herdado) e = "ia_herdado_por_renovacao";
      }
      ev.set(i.id, e);
    }
  }
  return ev;
}

export interface IdentidadeNewline {
  /** Código ERP Newline → código do consolidador oficial. */
  consolidadorDe: ReadonlyMap<number, number>;
  /** Cadastro PoolFlux (UUID) → código ERP. */
  codigoDoCadastro: ReadonlyMap<string, number>;
}

/** Membros oficiais por consolidador. */
function membrosPorConsolidador(id: IdentidadeNewline): Map<number, number[]> {
  const m = new Map<number, number[]>();
  for (const [codigo, cs] of id.consolidadorDe) {
    const l = m.get(cs) ?? [];
    l.push(codigo);
    m.set(cs, l);
  }
  for (const l of m.values()) l.sort((a, b) => a - b);
  return m;
}

/**
 * Carteira da linha: o consolidador cujo grupo oficial completo está na linha, com vínculo confiável.
 * Linha com parte do grupo, com códigos de consolidadores diferentes ou sem vínculo: null.
 */
export function carteiraDaLinha(
  linha: Pick<LinhaNewline, "vinculo">,
  id: IdentidadeNewline,
  membros = membrosPorConsolidador(id),
): string | null {
  if (!VINCULO_CONFIAVEL.has(linha.vinculo.status)) return null;
  const cods = [...linha.vinculo.cod_clientes].sort((a, b) => a - b);
  if (!cods.length) return null;
  const css = new Set(cods.map((c) => id.consolidadorDe.get(c)));
  if (css.size !== 1) return null;
  const [cs] = css;
  if (cs === undefined) return null;
  const grupo = membros.get(cs) ?? [];
  if (grupo.length !== cods.length || grupo.some((c, i) => c !== cods[i])) return null;
  return `erp:${cs}`;
}

/** Carteira do ciclo: somente com vínculo confirmado a um cadastro com código ERP oficial. */
export function carteiraDoCiclo(
  c: Pick<CicloOficialBruto, "client_id" | "vinculo_confirmado_em">,
  id: IdentidadeNewline,
): string | null {
  if (!c.client_id || !c.vinculo_confirmado_em) return null;
  const cod = id.codigoDoCadastro.get(c.client_id);
  const cs = cod === undefined ? undefined : id.consolidadorDe.get(cod);
  return cs === undefined ? null : `erp:${cs}`;
}

/** Resolvedor proposto, com a mesma assinatura do atual (criarResolvedorMetas). */
export function criarResolvedorMetasOficiais(
  base: BaseMetas,
  ciclos: readonly CicloOficialBruto[],
  linhas: Pick<LinhaNewline, "razao_social" | "vinculo">[],
  id: IdentidadeNewline,
  evidencias: ReadonlyMap<string, EvidenciaAceite>,
): ResolvedorMetas {
  const baseComps = new Set(competenciasDoPeriodo(base.periodo_inicio, base.periodo_fim));
  const nBase = baseComps.size;
  const membros = membrosPorConsolidador(id);
  // Duas linhas na mesma carteira: o ciclo não identifica qual delas recebe a meta.
  const carteiraPorLinha = new Map<object, string | null>();
  const contagem = new Map<string, number>();
  for (const l of linhas) {
    const k = carteiraDaLinha(l, id, membros);
    carteiraPorLinha.set(l, k);
    if (k) contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  const famUpload = (f: string) =>
    (NEWLINE_FAMILIAS as readonly string[]).includes(f)
      ? familiaDoUpload(base.familias, f as NewlineFamilia)
      : null;
  const oficiais = ciclos.map((c) => ({
    idCarteiraConfirmado: carteiraDoCiclo(c, id),
    inicio: c.inicio,
    fim: c.fim,
    itens: c.itens.flatMap((i) => {
      const familia = famUpload(i.familia);
      if (!familia) return [];
      const ev = evidencias.get(i.id) ?? "sem_aceite";
      return [
        {
          familia,
          vigenteDesde: i.vigente_desde,
          metaMensal: i.meta_mensal === null ? null : Number(i.meta_mensal),
          // Mínimo em massa nunca é tratado como decisão do gestor.
          origem: ev === "minimo_em_massa_pendente" ? "minimo_em_massa" : i.origem,
          aceiteFormal: EVIDENCIA_APLICAVEL.has(ev),
        },
      ];
    }),
  }));

  return (linha, familia, comp) => {
    if (baseComps.has(comp)) {
      const m = linha.metas?.[familia];
      if (typeof m === "number" && Number.isFinite(m) && m > 0)
        return { valor: base.modalidade === "media" ? m : m / nBase, origem: "planilha" };
      return null;
    }
    const k = carteiraPorLinha.get(linha) ?? null;
    if (!k || contagem.get(k) !== 1) return null;
    return selecionarMetaAplicavel({
      idCarteira: k,
      familia,
      competencia: comp,
      metaHistorica: null,
      ciclos: oficiais,
    });
  };
}
