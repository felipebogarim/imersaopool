// Integração Newline × Performance — montagem pura de um upload de Performance a partir do
// faturamento real da Newline, usando as metas do upload-base (manual) do PoolFlux.
// Regras: metas continuam no PoolFlux; o realizado vem só de clientes com vínculo confiável;
// cada código de cliente entra em no máximo uma linha; pendências ficam identificadas.
// Agrupamento: o CÓDIGO CONSOLIDADOR do cadastro ERP (VW_DIM_CLIENTES.CONSOLIDADOR) define o grupo.
// Um cliente vinculado a qualquer cadastro do consolidador soma todos os cadastros dele,
// automaticamente; não há decisão manual de "somar ou não". Vendas dos cadastros corporativos
// (grupo/categoria "Corporativo" no ERP) entram no total do grupo e ficam identificadas à parte.
import { NEWLINE_FAMILIAS, familiaDoUpload, normTexto, type NewlineFamilia } from "./newline-fat";

import { centavosNewline, somarCentavos } from "./newline-valores";
import { statusFromRatio } from "./performance-farol";
import { categoriaErpDosCodigos, resolverCategoriaOficial } from "./categoria-oficial-fonte";

export type Modalidade = "realizado" | "media";

export interface BaseRow {
  razao_social: string;
  categoria: string | null;
  ordem: number;
  metas: Record<string, number>;
  realizado?: Record<string, number>;
  media?: Record<string, number>;
  /** Atingimento por família da planilha (1 = 100%), quando ela traz percentual em vez do realizado. */
  familia_pct?: Record<string, number> | null;
  total_meta?: number | null;
}
export interface BaseUpload {
  id: string;
  periodo_label: string;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  familias: string[];
  rows: BaseRow[];
}
export interface ClientePF {
  id: string;
  razao_social: string | null;
  nome_fantasia: string | null;
  codigo_erp: string | null;
  categoria?: string | null;
}
export interface ClienteNL {
  codigo: number;
  razao: string | null;
  fantasia: string | null;
  consolidador: number;
  consolidador_nome: string | null;
  status: string | null;
  categoria: string | null;
  /** GRUPO_CLIENTE do ERP (G1, G2+, Corporativo...), quando a fonte o traz. */
  grupo?: string | null;
  /** Cadastro corporativo já marcado na fonte (coluna derivada no banco). */
  corporativo?: boolean | null;
}

/** Cadastro corporativo do ERP: grupo ou categoria "Corporativo" (ou a marca já derivada no banco). */
export function cadastroCorporativo(
  c: { categoria?: string | null; grupo?: string | null; corporativo?: boolean | null } | undefined,
) {
  if (!c) return false;
  if (c.corporativo != null) return c.corporativo === true;
  return normTexto(c.grupo) === "CORPORATIVO" || normTexto(c.categoria) === "CORPORATIVO";
}

/** Vendas corporativas contidas no realizado da linha (já somadas ao total; base para filtro). */
export interface VendasCorporativas {
  cod_clientes: number[];
  realizado: Record<string, number>;
  valor_sem_familia: number;
  total: number;
}
export type Agrupamento = "grupo_confirmado" | "individual_confirmado" | "pendente";
export interface LinkDecisao {
  cod_cliente: number;
  client_id?: string | null;
  status: "confirmada" | "provavel" | "ambigua" | "pendente" | "sem_cadastro";
  agrupamento: Agrupamento;
}
/** Agregado do faturamento (já sem itens ausentes na origem e sem a 2ª perna de entrega futura). */
export interface Agregado {
  cod_cliente: number | null;
  competencia: string; // AAAA-MM-01
  familia: NewlineFamilia | null;
  valor: number;
}

export type StatusVinculo =
  | "confirmada"
  | "grupo_confirmado"
  | "confirmada_sem_meta"
  | "grupo_pendente"
  | "ambigua"
  | "provavel"
  | "nao_encontrada"
  | "conflito";
export const VINCULO_CONFIAVEL: ReadonlySet<StatusVinculo> = new Set([
  "confirmada",
  "grupo_confirmado",
  "confirmada_sem_meta",
]);

export interface LinhaNewline {
  razao_social: string;
  /**
   * Categoria da linha: a OFICIAL (cadastro ERP do consolidador ou cadastro PoolFlux) quando o
   * vínculo é confiável; sem vínculo confiável, a da planilha, marcada em `categoria_fonte`.
   */
  categoria: string | null;
  categoria_fonte?: "cadastro_erp" | "cadastro_poolflux" | "planilha" | "nao_informada";
  /** Categoria trazida pela planilha-base (nunca oficial; só para comparação). */
  categoria_planilha?: string | null;
  ordem: number;
  metas: Record<string, number>;
  total_meta: number | null;
  realizado: Record<string, number>;
  media: Record<string, number>;
  mensal: Record<string, Record<string, number>>; // familia -> competencia -> valor
  valor_sem_familia: number;
  /** Parte do realizado vinda de cadastros corporativos do grupo (ausente quando não há). */
  corporativo?: VendasCorporativas;
  /** Código consolidador do ERP que define o grupo da linha (null: sem vínculo). */
  consolidador?: number | null;
  vinculo: { status: StatusVinculo; cod_clientes: number[]; motivo: string };
}
export interface ResultadoNewline {
  modalidade: Modalidade;
  competencias: string[];
  familias: string[];
  linhas: LinhaNewline[];
  diagnostico: {
    total_newline: number;
    total_atribuido: number;
    total_sem_familia: number;
    total_sem_cliente: number;
    total_codigos_pendentes: number;
    codigos_pendentes: number[];
    /** Faturamento de cadastros corporativos atribuído a linhas (com e sem família; já somado). */
    total_corporativo: number;
    familias_fora_do_upload: string[];
    linhas_por_status: Record<string, number>;
  };
}

const arred = (v: number) => Math.round(v * 100) / 100;

/** Modalidade do upload-base: média quando as linhas trazem média e nenhum realizado. */
export function modalidadeDaBase(base: BaseUpload): Modalidade {
  let temMedia = false;
  let temReal = false;
  for (const r of base.rows) {
    if (r.realizado && Object.keys(r.realizado).length) temReal = true;
    if (r.media && Object.keys(r.media).length) temMedia = true;
  }
  return temMedia && !temReal ? "media" : "realizado";
}

export function montarPerformanceNewline(args: {
  base: BaseUpload;
  competencias: string[];
  agregados: Agregado[];
  clientesPF: ClientePF[];
  clientesNL: ClienteNL[];
  decisoes?: LinkDecisao[];
  modalidade?: Modalidade;
}): ResultadoNewline {
  const { base, competencias } = args;
  if (!competencias.length) throw new Error("Período sem competências");
  const modalidade = args.modalidade ?? modalidadeDaBase(base);
  const meses = new Set(competencias);

  // índices
  const nl = new Map(args.clientesNL.map((c) => [c.codigo, c]));
  const membros = new Map<number, number[]>();
  for (const c of args.clientesNL) {
    const l = membros.get(c.consolidador) ?? [];
    if (!l.includes(c.codigo)) l.push(c.codigo);
    membros.set(c.consolidador, l);
  }
  const consoPorNome = new Map<string, Set<number>>();
  for (const [cs, ms] of membros) {
    if (ms.length < 2) continue;
    const nome = normTexto(nl.get(cs)?.consolidador_nome ?? nl.get(ms[0])?.consolidador_nome);
    if (!nome) continue;
    const s = consoPorNome.get(nome) ?? new Set();
    s.add(cs);
    consoPorNome.set(nome, s);
  }
  const pfPorNome = new Map<string, Set<number>>();
  const pfPorCodigo = new Map<number, ClientePF>();
  for (const c of args.clientesPF) {
    const cod = Number(String(c.codigo_erp ?? "").replace(/\D/g, ""));
    if (!cod) continue;
    pfPorCodigo.set(cod, c);
    for (const n of new Set([normTexto(c.razao_social), normTexto(c.nome_fantasia)])) {
      if (!n) continue;
      const s = pfPorNome.get(n) ?? new Set();
      s.add(cod);
      pfPorNome.set(n, s);
    }
  }
  const decisao = new Map((args.decisoes ?? []).map((d) => [d.cod_cliente, d]));
  const pfPorId = new Map(args.clientesPF.map((c) => [c.id, c]));
  const explicitosPorNome = new Map<string, Set<number>>();
  for (const d of decisao.values()) {
    if (d.status !== "confirmada" || !d.client_id) continue;
    const cliente = pfPorId.get(d.client_id);
    if (!cliente) continue;
    pfPorCodigo.set(d.cod_cliente, cliente);
    for (const nome of [normTexto(cliente.razao_social), normTexto(cliente.nome_fantasia)]) {
      if (!nome) continue;
      const codigos = explicitosPorNome.get(nome) ?? new Set<number>();
      codigos.add(d.cod_cliente);
      explicitosPorNome.set(nome, codigos);
    }
  }

  // valores por código
  const porCodigo = new Map<number, { fam: Map<string, Map<string, number>>; semFam: number }>();
  let totalNL = 0;
  let semFamilia = 0;
  let semCliente = 0;
  const familiasFora = new Set<string>();
  for (const a of args.agregados) {
    if (!meses.has(a.competencia)) continue;
    const valor = centavosNewline(a.valor);
    totalNL = somarCentavos(totalNL, valor);
    if (a.cod_cliente === null) {
      semCliente = somarCentavos(semCliente, valor);
      continue;
    }
    const e = porCodigo.get(a.cod_cliente) ?? { fam: new Map(), semFam: 0 };
    porCodigo.set(a.cod_cliente, e);
    const fu = a.familia ? familiaDoUpload(base.familias, a.familia) : null;
    if (!a.familia || !fu) {
      if (a.familia && !fu) familiasFora.add(a.familia);
      e.semFam = somarCentavos(e.semFam, valor);
      semFamilia = somarCentavos(semFamilia, valor);
      continue;
    }
    const m = e.fam.get(fu) ?? new Map();
    m.set(a.competencia, somarCentavos(m.get(a.competencia) ?? 0, valor));
    e.fam.set(fu, m);
  }

  const usados = new Set<number>();
  const reservadosPendentes = new Set<number>(
    [...decisao.values()].filter((d) => d.status === "ambigua").map((d) => d.cod_cliente),
  );

  const consolidadorDe = (codigo: number) => nl.get(codigo)?.consolidador ?? codigo;
  const membrosDe = (cs: number) => [...(membros.get(cs) ?? [cs])].sort((a, b) => a - b);

  function vincular(nome: string): LinhaNewline["vinculo"] & { consolidador: number | null } {
    const n = normTexto(nome);
    const explicitos = explicitosPorNome.get(n);
    const cands = [...(explicitos ?? pfPorNome.get(n) ?? [])];
    const semGrupo = (v: LinhaNewline["vinculo"]) => ({ ...v, consolidador: null });
    // Só um "ambigua" explícito bloqueia o código. "pendente" é o estado padrão da tabela de vínculos.
    for (const c of cands) {
      const d = decisao.get(c);
      if (d && d.status === "ambigua")
        return semGrupo({
          status: "ambigua",
          cod_clientes: [],
          motivo: `vínculo do código ${c} marcado como ${d.status}`,
        });
    }
    // O grupo é o consolidador do ERP: dos cadastros que casam pelo código (cadastro PoolFlux ou
    // vínculo confirmado) e do nome exato do próprio consolidador. Sem similaridade de nome.
    const consolidadores = new Set<number>([
      ...cands.map(consolidadorDe),
      ...(consoPorNome.get(n) ?? []),
    ]);
    if (consolidadores.size > 1)
      return semGrupo({
        status: "ambigua",
        cod_clientes: [],
        motivo: `nome corresponde a ${consolidadores.size} consolidadores (${[...consolidadores]
          .sort((a, b) => a - b)
          .join(", ")})`,
      });
    if (consolidadores.size === 1) {
      const [cs] = [...consolidadores];
      const ms = membrosDe(cs);
      const bloqueado = ms.find((m) => decisao.get(m)?.status === "ambigua");
      if (bloqueado !== undefined) {
        ms.forEach((m) => reservadosPendentes.add(m));
        return semGrupo({
          status: "ambigua",
          cod_clientes: [],
          motivo: `consolidador ${cs} contém vínculo ambíguo (código ${bloqueado})`,
        });
      }
      if (ms.length > 1)
        return {
          status: "grupo_confirmado",
          cod_clientes: ms,
          motivo: `consolidador ${cs} do ERP (${ms.length} cadastros)`,
          consolidador: cs,
        };
      return {
        status: "confirmada",
        cod_clientes: ms,
        motivo: explicitos
          ? "vínculo de cliente confirmado no PoolFlux"
          : "nome → cadastro PoolFlux com código ERP único",
        consolidador: cs,
      };
    }
    const porNomeNL = args.clientesNL.filter(
      (c) => normTexto(c.razao) === n || normTexto(c.fantasia) === n,
    );
    if (porNomeNL.length === 1)
      return semGrupo({
        status: "provavel",
        cod_clientes: [],
        motivo: `só o nome coincide com o código ${porNomeNL[0].codigo} (sem cadastro PoolFlux)`,
      });
    return semGrupo({
      status: "nao_encontrada",
      cod_clientes: [],
      motivo: "sem cadastro correspondente",
    });
  }

  function valores(cods: number[]) {
    const realizado: Record<string, number> = {};
    const media: Record<string, number> = {};
    const mensal: Record<string, Record<string, number>> = {};
    let semFam = 0;
    const corp = { cods: [] as number[], fam: {} as Record<string, number>, semFam: 0, total: 0 };
    for (const c of cods) {
      const e = porCodigo.get(c);
      if (!e) continue;
      const ehCorp = cadastroCorporativo(nl.get(c));
      if (ehCorp) {
        corp.cods.push(c);
        corp.semFam = somarCentavos(corp.semFam, e.semFam);
        corp.total = somarCentavos(corp.total, e.semFam);
      }
      semFam = somarCentavos(semFam, e.semFam);
      for (const [f, m] of e.fam) {
        for (const [comp, v] of m) {
          mensal[f] = mensal[f] ?? {};
          mensal[f][comp] = somarCentavos(mensal[f][comp] ?? 0, v);
          realizado[f] = somarCentavos(realizado[f] ?? 0, v);
          if (ehCorp) {
            corp.fam[f] = somarCentavos(corp.fam[f] ?? 0, v);
            corp.total = somarCentavos(corp.total, v);
          }
        }
      }
    }
    const corporativo: VendasCorporativas | undefined = corp.cods.length
      ? {
          cod_clientes: corp.cods,
          realizado: Object.fromEntries(Object.entries(corp.fam).map(([f, v]) => [f, v / 100])),
          valor_sem_familia: corp.semFam / 100,
          total: corp.total / 100,
        }
      : undefined;
    for (const f of Object.keys(realizado)) {
      media[f] = realizado[f] / (100 * competencias.length);
      realizado[f] /= 100;
      for (const comp of Object.keys(mensal[f])) mensal[f][comp] /= 100;
    }
    return { realizado, media, mensal, semFam: semFam / 100, corporativo };
  }

  const linhas: LinhaNewline[] = [];
  const baseOrdenada = [...base.rows].sort((a, b) => a.ordem - b.ordem);
  const propostas = baseOrdenada.map((row) => {
    const { consolidador, ...vinculo } = vincular(row.razao_social);
    return { row, vinculo: vinculo as LinhaNewline["vinculo"], consolidador };
  });
  // Cada consolidador entra em uma única linha. Se várias linhas da carteira caem no mesmo
  // consolidador, fica a que tem o nome do próprio consolidador (grupo canônico, mesmo que uma filial
  // apareça antes); sem uma única canônica, todas ficam em conflito e o grupo é reservado.
  const nomeCanonico = (cs: number) =>
    normTexto(nl.get(cs)?.consolidador_nome ?? nl.get(membrosDe(cs)[0])?.consolidador_nome);
  const porConsolidador = new Map<number, typeof propostas>();
  for (const p of propostas) {
    if (p.consolidador == null || !VINCULO_CONFIAVEL.has(p.vinculo.status)) continue;
    porConsolidador.set(p.consolidador, [...(porConsolidador.get(p.consolidador) ?? []), p]);
  }
  for (const [cs, ps] of porConsolidador) {
    if (ps.length === 1) continue;
    const canonicas = ps.filter((p) => normTexto(p.row.razao_social) === nomeCanonico(cs));
    const vencedora = canonicas.length === 1 ? canonicas[0] : null;
    if (!vencedora) membrosDe(cs).forEach((m) => reservadosPendentes.add(m));
    for (const p of ps) {
      if (p === vencedora) continue;
      p.vinculo = {
        status: "conflito",
        cod_clientes: [],
        motivo: `consolidador ${cs} em mais de uma linha da carteira`,
      };
      p.consolidador = null;
    }
  }
  for (const proposta of propostas) {
    const v = proposta.vinculo;
    if (!VINCULO_CONFIAVEL.has(v.status)) continue;
    if (v.cod_clientes.some((c) => usados.has(c) || reservadosPendentes.has(c))) {
      proposta.vinculo = {
        status: "conflito",
        cod_clientes: [],
        motivo: "código atribuído a outra linha ou reservado por vínculo ambíguo",
      };
      proposta.consolidador = null;
    } else v.cod_clientes.forEach((c) => usados.add(c));
  }
  for (const { row: r, vinculo: v, consolidador } of propostas) {
    const confiavel = VINCULO_CONFIAVEL.has(v.status);
    const val = confiavel
      ? valores(v.cod_clientes)
      : { realizado: {}, media: {}, mensal: {}, semFam: 0, corporativo: undefined };
    if (confiavel) {
      // vínculo confiável sem venda numa família com meta: o realizado real é zero (farol "sem compra")
      for (const [f, m] of Object.entries(r.metas ?? {})) {
        if (m > 0 && val.realizado[f] === undefined) {
          (val.realizado as Record<string, number>)[f] = 0;
          (val.media as Record<string, number>)[f] = 0;
        }
      }
    }
    const oficial = confiavel
      ? resolverCategoriaOficial({
          erp: categoriaErpDosCodigos(args.clientesNL, v.cod_clientes),
          cadastro: v.cod_clientes.map((c) => pfPorCodigo.get(c)?.categoria).find(Boolean) ?? null,
        })
      : null;
    linhas.push({
      razao_social: r.razao_social,
      categoria: oficial?.categoria ?? r.categoria,
      categoria_fonte:
        oficial?.categoria && oficial.fonte !== "historico" && oficial.fonte !== "nao_informada"
          ? oficial.fonte
          : r.categoria
            ? "planilha"
            : "nao_informada",
      categoria_planilha: r.categoria,
      ordem: r.ordem,
      metas: r.metas ?? {},
      total_meta: r.total_meta ?? null,
      realizado: modalidade === "realizado" ? val.realizado : {},
      media: modalidade === "media" ? val.media : {},
      mensal: val.mensal,
      valor_sem_familia: val.semFam,
      ...(val.corporativo ? { corporativo: val.corporativo } : {}),
      consolidador: confiavel ? consolidador : null,
      vinculo: v,
    });
  }

  // clientes com faturamento e sem linha no upload-base (sem meta)
  let ordem = baseOrdenada.reduce((m, r) => Math.max(m, r.ordem), 0);
  // Faturados sem linha na carteira: uma linha por consolidador do ERP, com os cadastros livres dele.
  const extrasPorConsolidador = new Map<number, number[]>();
  for (const c of [...porCodigo.keys()].sort((a, b) => a - b)) {
    if (usados.has(c) || reservadosPendentes.has(c)) continue;
    const cs = consolidadorDe(c);
    // Consolidador com cadastro marcado como ambíguo fica inteiro reservado (sem soma parcial).
    if (membrosDe(cs).some((m) => decisao.get(m)?.status === "ambigua")) {
      membrosDe(cs).forEach((m) => reservadosPendentes.add(m));
      continue;
    }
    extrasPorConsolidador.set(cs, [...(extrasPorConsolidador.get(cs) ?? []), c]);
  }
  for (const [cs, cods] of [...extrasPorConsolidador].sort((a, b) => a[0] - b[0])) {
    const val = valores(cods);
    if (!Object.keys(val.realizado).length && !val.semFam) continue;
    cods.forEach((c) => usados.add(c));
    const principal = cods.includes(cs) ? cs : cods[0];
    const pf = pfPorCodigo.get(cs) ?? pfPorCodigo.get(principal);
    const cad = nl.get(cs) ?? nl.get(principal);
    const grupo = cods.length > 1;
    linhas.push({
      razao_social:
        pf?.razao_social ||
        (grupo ? nl.get(principal)?.consolidador_nome : null) ||
        cad?.razao ||
        `CLIENTE NEWLINE ${principal}`,
      ...(() => {
        const o = resolverCategoriaOficial({
          erp: categoriaErpDosCodigos(args.clientesNL, cods),
          cadastro: pf?.categoria ?? null,
        });
        return {
          categoria: o.categoria,
          categoria_fonte:
            o.fonte === "cadastro_erp" || o.fonte === "cadastro_poolflux"
              ? o.fonte
              : ("nao_informada" as const),
          categoria_planilha: null,
        };
      })(),
      ordem: ++ordem,
      metas: {},
      total_meta: null,
      realizado: modalidade === "realizado" ? val.realizado : {},
      media: modalidade === "media" ? val.media : {},
      mensal: val.mensal,
      valor_sem_familia: val.semFam,
      ...(val.corporativo ? { corporativo: val.corporativo } : {}),
      consolidador: nl.has(principal) ? cs : null,
      vinculo: {
        status: "confirmada_sem_meta",
        cod_clientes: cods,
        motivo: grupo
          ? `faturado pelo representante; consolidador ${cs} do ERP (${cods.length} cadastros), sem meta`
          : "faturado pelo representante; sem linha/meta no upload-base",
      },
    });
  }

  let atribuido = 0;
  let corporativoAtribuido = 0;
  for (const l of linhas)
    corporativoAtribuido = somarCentavos(
      corporativoAtribuido,
      Math.round((l.corporativo?.total ?? 0) * 100),
    );
  for (const l of linhas)
    for (const c of l.vinculo.cod_clientes) {
      const e = porCodigo.get(c);
      if (e)
        for (const m of e.fam.values())
          for (const v of m.values()) atribuido = somarCentavos(atribuido, v);
    }
  const pendentes = [...reservadosPendentes]
    .filter((c) => !usados.has(c) && porCodigo.has(c))
    .sort((a, b) => a - b);
  let totPend = 0;
  for (const c of pendentes) {
    const e = porCodigo.get(c)!;
    for (const m of e.fam.values()) for (const v of m.values()) totPend = somarCentavos(totPend, v);
  }
  const porStatus: Record<string, number> = {};
  for (const l of linhas) porStatus[l.vinculo.status] = (porStatus[l.vinculo.status] ?? 0) + 1;

  return {
    modalidade,
    competencias,
    familias: base.familias,
    linhas,
    diagnostico: {
      total_newline: totalNL / 100,
      total_atribuido: atribuido / 100,
      total_sem_familia: semFamilia / 100,
      total_sem_cliente: semCliente / 100,
      total_codigos_pendentes: totPend / 100,
      codigos_pendentes: pendentes,
      total_corporativo: corporativoAtribuido / 100,
      familias_fora_do_upload: [...familiasFora],
      linhas_por_status: porStatus,
    },
  };
}

/** Compara, célula a célula, o upload-base (planilha) com o resultado Newline. */
/** Faixa do farol para um atingimento (mesmos limites de performance_private.farol_from_ratio). */
/** Faixa do farol: a regra única de performance-farol (sem cópia local das faixas). */
export function faixaFarol(ratio: number): string {
  return statusFromRatio(ratio) ?? "sem_compra";
}

/**
 * Coeficientes que a importação grava quando a planilha só traz a cor do farol (não é atingimento
 * medido; ver performance-bi-engine). Com eles a comparação é por faixa, nunca por valor estimado.
 */
const COEFICIENTE_FAROL: Record<string, string> = {
  "0.25": "abaixo_meta",
  "0.6": "pode_melhorar",
  "0.8": "proximo",
  "0.95": "otimo",
  "1.1": "excelente",
};
const chaveCoef = (p: number) => String(Math.round(p * 100) / 100);

/** true quando todos os percentuais da planilha são coeficientes de farol. */
export function percentuaisSaoFarol(base: BaseUpload): boolean {
  const vals = base.rows.flatMap((r) => Object.values(r.familia_pct ?? {}));
  return vals.length > 0 && vals.every((p) => chaveCoef(p) in COEFICIENTE_FAROL);
}

export type TipoComparacao = "valor" | "percentual" | "farol";

export function compararComBase(base: BaseUpload, res: ResultadoNewline, tolerancia = 0.01) {
  const campo = res.modalidade === "media" ? "media" : "realizado";
  const porNome = new Map(res.linhas.map((l) => [normTexto(l.razao_social), l]));
  const farol = percentuaisSaoFarol(base);
  const celulas: {
    razao_social: string;
    familia: string;
    planilha: number;
    newline: number;
    dif: number;
    ok: boolean;
    faixa_planilha?: string;
    faixa_newline?: string;
  }[] = [];
  let tipo: TipoComparacao = "valor";
  for (const r of base.rows) {
    const l = porNome.get(normTexto(r.razao_social));
    if (!l || !VINCULO_CONFIAVEL.has(l.vinculo.status)) continue;
    const valores = (l[campo] as Record<string, number>) ?? {};
    const vals = (r[campo] ?? {}) as Record<string, number>;
    if (Object.keys(vals).length) {
      // Planilha com o valor (realizado ou média): comparação direta.
      for (const [f, pv] of Object.entries(vals)) {
        if (typeof pv !== "number" || !Number.isFinite(pv)) continue;
        const nv = valores[f] ?? 0;
        const dif = nv - pv;
        celulas.push({
          razao_social: r.razao_social,
          familia: f,
          planilha: pv,
          newline: nv,
          dif: arred(dif),
          ok: Math.abs(dif) <= Math.max(1, Math.abs(pv) * tolerancia),
        });
      }
      continue;
    }
    // Sem valor na planilha: compara com meta × atingimento. Se o atingimento for coeficiente de
    // farol, compara a faixa (o valor estimado serve só de referência).
    for (const [f, pct] of Object.entries(r.familia_pct ?? {})) {
      const meta = r.metas?.[f];
      if (typeof pct !== "number" || !Number.isFinite(pct) || typeof meta !== "number" || meta <= 0)
        continue;
      const pv = meta * pct;
      const nv = valores[f] ?? 0;
      const dif = nv - pv;
      if (farol) {
        tipo = "farol";
        const fp = COEFICIENTE_FAROL[chaveCoef(pct)];
        const fnRaw = faixaFarol(nv / meta);
        // a cor "abaixo da meta" da planilha cobre também quem não comprou
        const fn = fnRaw === "sem_compra" ? "abaixo_meta" : fnRaw;
        celulas.push({
          razao_social: r.razao_social,
          familia: f,
          planilha: arred(pv),
          newline: nv,
          dif: arred(dif),
          ok: fp === fn,
          faixa_planilha: fp,
          faixa_newline: fnRaw,
        });
      } else {
        tipo = "percentual";
        celulas.push({
          razao_social: r.razao_social,
          familia: f,
          planilha: arred(pv),
          newline: nv,
          dif: arred(dif),
          // folga do arredondamento do percentual: meio ponto percentual da meta
          ok: Math.abs(dif) <= Math.max(1, Math.abs(pv) * tolerancia, meta * 0.005),
        });
      }
    }
  }
  const tp = celulas.reduce((s, c) => s + c.planilha, 0);
  const tn = celulas.reduce((s, c) => s + c.newline, 0);
  return {
    tipo,
    celulas,
    total: celulas.length,
    dentro: celulas.filter((c) => c.ok).length,
    total_planilha: arred(tp),
    total_newline: arred(tn),
    // com farol, o total da planilha é só referência (coeficientes), não valor medido
    dif_pct: tp && tipo !== "farol" ? Math.round(((tn - tp) / tp) * 10000) / 100 : null,
  };
}

export { NEWLINE_FAMILIAS };

export type AptidaoNewline =
  | "apto"
  | "apto_com_ressalvas"
  | "depende_de_agrupamentos"
  | "base_insuficiente"
  | "nao_apto";

export const APTIDAO_TEXTO: Record<AptidaoNewline, string> = {
  apto: "Apto",
  apto_com_ressalvas: "Apto com ressalvas",
  depende_de_agrupamentos: "Depende de agrupamentos",
  base_insuficiente: "Base de comparação insuficiente",
  nao_apto: "Não apto",
};

/** Limite do faturamento em consolidadores sem decisão para uma versão ser considerada apta. */
export const LIMITE_PENDENTE_APTIDAO = 0.02;

/**
 * Aptidão financeira de uma versão Newline, a partir da conferência com a planilha-base e do
 * diagnóstico gravados na geração. Valores: diferença total (≤1% apto, ≤3% com ressalvas);
 * farol: concordância de faixa célula a célula (≥90% apto, ≥80% com ressalvas). Mais de 2% do
 * faturamento em consolidadores pendentes impede a aptidão, qualquer que seja a conferência.
 */
export function aptidaoVersaoNewline(
  comparacao: {
    tipo?: string | null;
    total?: number | null;
    dentro_1pct?: number | null;
    dif_pct?: number | null;
  } | null,
  diagnostico: { total_newline?: number | null; total_codigos_pendentes?: number | null } | null,
): {
  situacao: AptidaoNewline;
  pct_celulas: number | null;
  pct_pendente: number;
  motivos: string[];
} {
  const total = comparacao?.total ?? 0;
  const dentro = comparacao?.dentro_1pct ?? 0;
  const dif = comparacao?.dif_pct ?? null;
  const farol = comparacao?.tipo === "farol";
  const pctOk = total ? dentro / total : null;
  const pend = diagnostico?.total_newline
    ? (diagnostico.total_codigos_pendentes ?? 0) / diagnostico.total_newline
    : 0;
  const motivos: string[] = [];
  if (pend > LIMITE_PENDENTE_APTIDAO)
    motivos.push(
      `${Math.round(pend * 1000) / 10}% do faturamento está em consolidadores sem decisão de agrupamento`,
    );
  let situacao: AptidaoNewline;
  if (total < 5) {
    situacao = "base_insuficiente";
    motivos.unshift(
      "A planilha-base não traz realizado nem atingimento suficiente para conferir a versão",
    );
  } else {
    const confere = farol ? pctOk! >= 0.8 : dif !== null && Math.abs(dif) <= 3;
    const pleno = farol ? pctOk! >= 0.9 : dif !== null && Math.abs(dif) <= 1 && pctOk! >= 0.9;
    if (!confere) {
      situacao = "nao_apto";
      motivos.unshift(
        farol
          ? `Só ${Math.round(pctOk! * 100)}% das células na mesma faixa de farol da planilha`
          : `Diferença de ${dif ?? "—"}% em relação à planilha`,
      );
    } else if (pend > LIMITE_PENDENTE_APTIDAO) situacao = "depende_de_agrupamentos";
    else if (pleno) situacao = "apto";
    else {
      situacao = "apto_com_ressalvas";
      motivos.unshift(
        farol
          ? `${Math.round(pctOk! * 100)}% das células na mesma faixa de farol`
          : `Diferença de ${dif}% em relação à planilha`,
      );
    }
  }
  return { situacao, pct_celulas: pctOk, pct_pendente: pend, motivos };
}
