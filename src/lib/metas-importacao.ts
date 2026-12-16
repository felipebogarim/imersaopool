// Importação única das metas das planilhas-base para ciclos do módulo Metas (fim do modelo de
// planilhas). Lógica pura: planeja o que importar e o que fica pendente; quem grava é o servidor.
// Regras:
//   - só linhas com vínculo confiável (mesma regra da Performance) e um único cadastro PoolFlux
//     identificado pelo código ERP (preferência ao código do consolidador); nunca por nome;
//   - ciclo no período da planilha (máximo de 12 meses: os últimos 12), meta mensal = meta do
//     período ÷ meses (planilha de média: o valor já é mensal);
//   - metas existentes são respeitadas por competência: só os meses do período sem ciclo do cadastro
//     recebem ciclo novo (um por trecho contínuo, sem cruzar semestre); nos meses já cobertos o ciclo
//     existente prevalece e a diferença entre a planilha e a meta vigente vai para decisão;
//   - itens gravados como do gestor, com comentário de origem, revisáveis no módulo Metas.
import { NEWLINE_FAMILIAS, familiaDoUpload, type NewlineFamilia } from "./newline-fat";
import {
  VINCULO_CONFIAVEL,
  type BaseUpload,
  type LinhaNewline,
  type Modalidade,
} from "./newline-performance";
import { competenciasDoPeriodo, mesISO, somarMeses } from "./performance-newline-periodo";

export const MAX_MESES_CICLO = 12;

export interface CicloExistente {
  client_id: string | null;
  cliente_key: string;
  inicio: string;
  fim: string;
  /** Itens do ciclo (versões por vigente_desde), para comparar com a planilha. */
  itens?: readonly { familia: string; vigente_desde: string; meta_mensal: number | null }[] | null;
}

/** Mês já coberto por ciclo existente em que a planilha diverge da meta vigente. */
export interface DivergenciaMeta {
  razao_social: string;
  competencia: string;
  familia: NewlineFamilia;
  planilha: number | null;
  existente: number | null;
}

export interface CicloAImportar {
  razao_social: string;
  cliente_key: string;
  client_id: string;
  categoria: string | null;
  inicio: string;
  fim: string;
  itens: { familia: NewlineFamilia; meta_mensal: number }[];
}

export interface PendenciaImportacao {
  razao_social: string;
  motivo: string;
}

export interface PlanoImportacao {
  periodo: { inicio: string; fim: string; meses: number; truncado: boolean } | null;
  importar: CicloAImportar[];
  pendentes: PendenciaImportacao[];
  divergencias: DivergenciaMeta[];
  semMeta: number;
}

const arred = (v: number) => Math.round(v * 100) / 100;
const codigo = (v: string | number | null | undefined) => {
  const n = Number(String(v ?? "").replace(/\D/g, ""));
  return Number.isInteger(n) && n > 0 ? n : null;
};

type CadastroPF = {
  id: string;
  codigo_erp: string | number | null;
  categoria?: string | null;
  razao_social?: string | null;
};

function cadastrosPorCodigo<T extends CadastroPF>(cadastros: readonly T[]): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const c of cadastros) {
    const k = codigo(c.codigo_erp);
    if (k) m.set(k, [...(m.get(k) ?? []), c]);
  }
  return m;
}

/**
 * Cadastro PoolFlux de uma linha com vínculo confiável, pelo código ERP (preferência ao cadastro do
 * consolidador; senão, o único cadastro entre os códigos da linha). Nunca por nome.
 */
function cadastroDaLinha<T extends CadastroPF>(
  linha: Pick<LinhaNewline, "vinculo">,
  porCodigo: ReadonlyMap<number, T[]>,
  consolidadorDe: ReadonlyMap<number, number>,
): { cliente: T } | { motivo: string } {
  const cods = linha.vinculo.cod_clientes;
  const consolidadores = new Set(cods.map((c) => consolidadorDe.get(c)));
  if (consolidadores.size !== 1 || consolidadores.has(undefined))
    return { motivo: "códigos de consolidadores diferentes ou sem consolidador" };
  const [cs] = consolidadores as Set<number>;
  const doConsolidador = porCodigo.get(cs) ?? [];
  const candidatos = [
    ...new Map(cods.flatMap((c) => porCodigo.get(c) ?? []).map((c) => [c.id, c])).values(),
  ];
  const cliente =
    doConsolidador.length === 1
      ? doConsolidador[0]
      : candidatos.length === 1
        ? candidatos[0]
        : null;
  if (cliente) return { cliente };
  return {
    motivo: candidatos.length
      ? `${candidatos.length} cadastros PoolFlux para o mesmo grupo: defina qual recebe a meta`
      : "nenhum cadastro PoolFlux com o código ERP do cliente",
  };
}

export interface CicloSemVinculo {
  id: string;
  client_id: string | null;
  vinculo_confirmado_em: string | null;
  cliente_key: string;
  razao_social?: string | null;
  inicio: string;
  fim: string;
}

export interface VinculoDeCiclo {
  cycle_id: string;
  razao_social: string;
  inicio: string;
  fim: string;
  client_id: string;
  /** O ciclo já apontava para este cadastro; só falta confirmar o vínculo. */
  soConfirmar: boolean;
  cadastro_razao_social: string | null;
  codigo_erp: string;
  /** Critério que torna o vínculo seguro (registrado na auditoria de cada vínculo aplicado). */
  criterio: string;
}

/** Ciclo sem vínculo comprovado: fica pendente e vai para a conferência manual. */
export interface BloqueioVinculo extends PendenciaImportacao {
  cycle_id: string;
  ciclo: string;
  inicio: string;
  fim: string;
  /** Cadastro que seria proposto, quando houver (para a conferência manual). */
  client_id_proposto: string | null;
  cadastro_proposto: string | null;
  codigo_erp: string | null;
}

export interface PlanoVinculos {
  /** Vínculos seguros: aplicáveis em lote. */
  vincular: VinculoDeCiclo[];
  /** Bloqueados, com o motivo: permanecem pendentes. */
  pendentes: BloqueioVinculo[];
}

/** Critério do vínculo seguro, a partir do vínculo (confiável) da linha. */
export function criterioDoVinculo(
  vinculo: Pick<LinhaNewline["vinculo"], "status" | "motivo">,
  codigoErp: string,
  cicloJaApontava: boolean,
): string {
  const base =
    vinculo.status === "grupo_confirmado"
      ? `grupo do consolidador ${codigoErp} no ERP; cadastro do próprio consolidador`
      : vinculo.motivo === "vínculo de cliente confirmado no PoolFlux"
        ? `nome exato do cadastro; código ${codigoErp} confirmado no PoolFlux`
        : /individual/.test(vinculo.motivo)
          ? `nome exato do consolidador ${codigoErp}; cadastro individual confirmado`
          : `nome exato de um único cadastro PoolFlux; código ERP ${codigoErp}`;
  return cicloJaApontava ? `${base}; o ciclo já apontava para este cadastro` : base;
}

const MOTIVO_STATUS: Record<string, string> = {
  grupo_pendente: "grupo pendente de confirmação (regra anterior ao consolidador)",
  ambigua: "nome ou cadastro ambíguo",
  provavel: "só o nome coincide com um cliente Newline, sem cadastro PoolFlux",
  nao_encontrada: "nenhum cadastro com o nome exato do ciclo",
  conflito: "consolidador ou código disputado por outra linha, ou reservado por vínculo ambíguo",
};

/**
 * Vínculo dos ciclos existentes do módulo Metas ao cadastro PoolFlux, para a Performance usar suas
 * metas. O ciclo guarda só a razão social: a ligação ciclo → linha é pelo nome exato (normalizado),
 * e o cadastro vem dos códigos ERP da linha. Seguro só quando: linha com vínculo confiável (cadastro
 * único, grupo confirmado ou decisão confirmada), um único cadastro com código ERP válido no Newline,
 * em grupo o cadastro do próprio consolidador, ciclo sem outro cadastro e cadastro não disputado por
 * outro nome de ciclo. O resto fica pendente com o motivo. Ciclo já confirmado não entra.
 */
export function planejarVinculosDeCiclos(args: {
  ciclos: readonly CicloSemVinculo[];
  /** Nome da linha da carteira de cada ciclo (o mesmo de baseDaCarteira). */
  nomeDoCiclo: (c: CicloSemVinculo) => string;
  linhaPorNome: ReadonlyMap<string, Pick<LinhaNewline, "vinculo">>;
  normalizar: (s: string) => string;
  clientesPF: readonly CadastroPF[];
  consolidadorDe: ReadonlyMap<number, number>;
}): PlanoVinculos {
  const porCodigo = cadastrosPorCodigo(args.clientesPF);
  const pfPorId = new Map(args.clientesPF.map((c) => [c.id, c]));
  const vincular: VinculoDeCiclo[] = [];
  const pendentes: BloqueioVinculo[] = [];
  const bloquear = (
    c: CicloSemVinculo,
    nome: string,
    motivo: string,
    proposto: CadastroPF | null = null,
  ) =>
    pendentes.push({
      cycle_id: c.id,
      ciclo: nome,
      razao_social: `${nome} (${c.inicio.slice(0, 7)})`,
      inicio: c.inicio,
      fim: c.fim,
      motivo: `ciclo sem vínculo: ${motivo}`,
      client_id_proposto: proposto?.id ?? null,
      cadastro_proposto: proposto?.razao_social ?? null,
      codigo_erp: proposto?.codigo_erp == null ? null : String(proposto.codigo_erp),
    });

  // Nomes (normalizados) de ciclo já ligados a cada cadastro: confirmados e propostos.
  const nomesDoCadastro = new Map<string, Set<string>>();
  const ligar = (clientId: string, nome: string) =>
    nomesDoCadastro.set(clientId, (nomesDoCadastro.get(clientId) ?? new Set()).add(nome));
  for (const c of args.ciclos)
    if (c.client_id && c.vinculo_confirmado_em)
      ligar(c.client_id, args.normalizar(args.nomeDoCiclo(c)));

  const propostos: { c: CicloSemVinculo; nome: string; v: VinculoDeCiclo }[] = [];
  for (const c of [...args.ciclos].sort((a, b) =>
    (a.cliente_key + a.inicio).localeCompare(b.cliente_key + b.inicio),
  )) {
    if (c.client_id && c.vinculo_confirmado_em) continue;
    const nome = args.nomeDoCiclo(c);
    const linha = args.linhaPorNome.get(args.normalizar(nome));
    if (!linha) {
      bloquear(c, nome, "linha não encontrada");
      continue;
    }
    if (!VINCULO_CONFIAVEL.has(linha.vinculo.status)) {
      bloquear(
        c,
        nome,
        `vínculo da linha não confiável: ${MOTIVO_STATUS[linha.vinculo.status] ?? linha.vinculo.status} (${linha.vinculo.motivo})`,
      );
      continue;
    }
    const escolha = cadastroDaLinha(linha, porCodigo, args.consolidadorDe);
    if ("motivo" in escolha) {
      bloquear(c, nome, escolha.motivo);
      continue;
    }
    const cliente = escolha.cliente;
    const cod = codigo(cliente.codigo_erp);
    if (!cod || !args.consolidadorDe.has(cod)) {
      bloquear(c, nome, "código ERP do cadastro inválido ou ausente no Newline", cliente);
      continue;
    }
    if (linha.vinculo.status === "grupo_confirmado" && args.consolidadorDe.get(cod) !== cod) {
      bloquear(c, nome, "grupo sem cadastro PoolFlux do próprio consolidador", cliente);
      continue;
    }
    if (c.client_id && c.client_id !== cliente.id) {
      bloquear(
        c,
        nome,
        `ciclo aponta para outro cadastro PoolFlux (${pfPorId.get(c.client_id)?.razao_social ?? c.client_id})`,
        cliente,
      );
      continue;
    }
    const v: VinculoDeCiclo = {
      cycle_id: c.id,
      razao_social: nome,
      inicio: c.inicio,
      fim: c.fim,
      client_id: cliente.id,
      soConfirmar: c.client_id === cliente.id,
      cadastro_razao_social: cliente.razao_social ?? null,
      codigo_erp: String(cod),
      criterio: criterioDoVinculo(linha.vinculo, String(cod), c.client_id === cliente.id),
    };
    propostos.push({ c, nome, v });
    ligar(cliente.id, args.normalizar(nome));
  }
  for (const { c, nome, v } of propostos) {
    const nomes = nomesDoCadastro.get(v.client_id)!;
    if (nomes.size > 1)
      bloquear(
        c,
        nome,
        `cadastro disputado por ${nomes.size} nomes de ciclo diferentes`,
        pfPorId.get(v.client_id) ?? null,
      );
    else vincular.push(v);
  }
  return { vincular, pendentes };
}

/**
 * Entre representantes: o mesmo cadastro proposto para ciclos com nomes diferentes (ou já ligado a
 * outro nome) deixa de ser seguro em todos eles.
 */
export function bloquearCadastrosDisputados<T extends { vinculos: PlanoVinculos }>(
  planos: readonly T[],
  normalizar: (s: string) => string,
  confirmados: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): T[] {
  const nomes = new Map<string, Set<string>>();
  for (const [id, ns] of confirmados) nomes.set(id, new Set(ns));
  for (const p of planos)
    for (const v of p.vinculos.vincular)
      nomes.set(v.client_id, (nomes.get(v.client_id) ?? new Set()).add(normalizar(v.razao_social)));
  return planos.map((p) => {
    const disputados = p.vinculos.vincular.filter((v) => (nomes.get(v.client_id)?.size ?? 0) > 1);
    if (!disputados.length) return p;
    return {
      ...p,
      vinculos: {
        vincular: p.vinculos.vincular.filter((v) => !disputados.includes(v)),
        pendentes: [
          ...p.vinculos.pendentes,
          ...disputados.map((v) => ({
            cycle_id: v.cycle_id,
            ciclo: v.razao_social,
            razao_social: `${v.razao_social} (${v.inicio.slice(0, 7)})`,
            inicio: v.inicio,
            fim: v.fim,
            motivo: `ciclo sem vínculo: cadastro disputado por ${nomes.get(v.client_id)!.size} nomes de ciclo (entre representantes)`,
            client_id_proposto: v.client_id,
            cadastro_proposto: v.cadastro_razao_social,
            codigo_erp: v.codigo_erp,
          })),
        ],
      },
    };
  });
}

export function planejarImportacao(args: {
  base: BaseUpload;
  modalidade: Modalidade;
  linhas: readonly Pick<LinhaNewline, "razao_social" | "ordem" | "vinculo">[];
  clientesPF: readonly {
    id: string;
    codigo_erp: string | number | null;
    categoria?: string | null;
  }[];
  consolidadorDe: ReadonlyMap<number, number>;
  ciclosExistentes: readonly CicloExistente[];
}): PlanoImportacao {
  const { base } = args;
  if (!base.periodo_inicio || !base.periodo_fim)
    return {
      periodo: null,
      importar: [],
      pendentes: [{ razao_social: "(planilha)", motivo: "planilha-base sem período" }],
      divergencias: [],
      semMeta: 0,
    };
  const todos = competenciasDoPeriodo(base.periodo_inicio, base.periodo_fim);
  const usados = todos.slice(-MAX_MESES_CICLO);
  const periodo = {
    inicio: usados[0],
    fim: usados[usados.length - 1],
    meses: usados.length,
    truncado: usados.length < todos.length,
  };
  const canonica = new Map<string, NewlineFamilia>();
  for (const f of NEWLINE_FAMILIAS) {
    const fu = familiaDoUpload(base.familias, f);
    if (fu) canonica.set(fu, f);
  }
  const porCodigo = cadastrosPorCodigo(args.clientesPF);
  const linhaDe = new Map(args.linhas.map((l) => [`${l.ordem}|${l.razao_social}`, l]));
  const cobre = (c: CicloExistente, mes: string) => mesISO(c.inicio) <= mes && mes <= mesISO(c.fim);

  const importar: CicloAImportar[] = [];
  const pendentes: PendenciaImportacao[] = [];
  const divergencias: DivergenciaMeta[] = [];
  const linhaDoCiclo = new Map<CicloAImportar, number>();
  let semMeta = 0;
  for (const row of [...base.rows].sort((a, b) => a.ordem - b.ordem)) {
    const pend = (motivo: string) => pendentes.push({ razao_social: row.razao_social, motivo });
    const itens: CicloAImportar["itens"] = [];
    for (const [fu, m] of Object.entries(row.metas ?? {})) {
      if (!(typeof m === "number" && Number.isFinite(m) && m > 0)) continue;
      const f = canonica.get(fu);
      if (!f) continue;
      const mensal = arred(args.modalidade === "media" ? m : m / todos.length);
      if (mensal > 0) itens.push({ familia: f, meta_mensal: mensal });
    }
    if (!itens.length) {
      semMeta++;
      continue;
    }
    const linha = linhaDe.get(`${row.ordem}|${row.razao_social}`);
    if (!linha || !VINCULO_CONFIAVEL.has(linha.vinculo.status)) {
      pend(`vínculo não confiável (${linha?.vinculo.motivo ?? "linha não encontrada"})`);
      continue;
    }
    const escolha = cadastroDaLinha(linha, porCodigo, args.consolidadorDe);
    if ("motivo" in escolha) {
      pend(escolha.motivo);
      continue;
    }
    const { cliente } = escolha;
    const chave = row.razao_social.trim().toUpperCase();
    const doCliente = args.ciclosExistentes.filter(
      (c) => c.client_id === cliente.id || c.cliente_key === chave,
    );
    const livres: string[] = [];
    for (const mes of usados) {
      const cobrindo = doCliente.filter((c) => cobre(c, mes));
      if (!cobrindo.length) {
        livres.push(mes);
        continue;
      }
      const planilha = new Map(itens.map((i) => [i.familia, i.meta_mensal]));
      const existente = new Map<NewlineFamilia, number | null>();
      // Ciclos sobrepostos no mesmo mês: nenhuma meta é tomada como vigente.
      if (cobrindo.length === 1)
        for (const f of NEWLINE_FAMILIAS) {
          const v = (cobrindo[0].itens ?? [])
            .filter((i) => i.familia === f && mesISO(i.vigente_desde) <= mes)
            .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
          if (v) existente.set(f, v.meta_mensal);
        }
      for (const f of NEWLINE_FAMILIAS) {
        const p = planilha.get(f) ?? null;
        const e = existente.get(f) ?? null;
        if (p === null && !e) continue;
        if (p !== null && e !== null && Math.abs(p - e) < 0.005) continue;
        divergencias.push({
          razao_social: row.razao_social.trim(),
          competencia: mes,
          familia: f,
          planilha: p,
          existente: e,
        });
      }
    }
    if (!livres.length) {
      pend("todos os meses do período já têm ciclo de metas (o ciclo existente prevalece)");
      continue;
    }
    // Um ciclo por trecho contínuo de meses livres, sem cruzar o semestre (ciclos do Metas são
    // semestrais).
    let trecho: string[] = [];
    const fechar = () => {
      if (!trecho.length) return;
      const ciclo: CicloAImportar = {
        razao_social: row.razao_social.trim(),
        cliente_key: chave,
        client_id: cliente.id,
        categoria: cliente.categoria ?? null,
        inicio: trecho[0],
        fim: trecho[trecho.length - 1],
        itens,
      };
      importar.push(ciclo);
      linhaDoCiclo.set(ciclo, row.ordem);
      trecho = [];
    };
    const semestre = (m: string) => `${m.slice(0, 4)}-${Number(m.slice(5, 7)) <= 6 ? 1 : 2}`;
    for (const mes of livres) {
      const ant = trecho[trecho.length - 1];
      if (ant && (somarMeses(ant, 1) !== mes || semestre(ant) !== semestre(mes))) fechar();
      trecho.push(mes);
    }
    fechar();
  }
  // Dois registros da planilha para o mesmo cadastro: nenhum é importado (decisão do gestor).
  const linhasDoCadastro = new Map<string, Set<number>>();
  for (const c of importar)
    linhasDoCadastro.set(
      c.client_id,
      (linhasDoCadastro.get(c.client_id) ?? new Set()).add(linhaDoCiclo.get(c)!),
    );
  const avisados = new Set<number>();
  const finais = importar.filter((c) => {
    if ((linhasDoCadastro.get(c.client_id)?.size ?? 0) === 1) return true;
    const ordem = linhaDoCiclo.get(c)!;
    if (avisados.has(ordem)) return false;
    avisados.add(ordem);
    pendentes.push({
      razao_social: c.razao_social,
      motivo: "mais de uma linha da planilha para o mesmo cadastro",
    });
    return false;
  });
  return { periodo, importar: finais, pendentes, divergencias, semMeta };
}

/** Motivo resumido (sem o detalhe entre parênteses) para a contagem dos bloqueados. */
export function motivoResumido(motivo: string): string {
  return motivo
    .replace(/^ciclo sem vínculo: /, "")
    .replace(/\s*\(.*\)\s*$/, "")
    .replace(/ por \d+ nomes/, " por mais de um nome");
}

/** Contagem dos bloqueados por motivo, do mais frequente ao menos frequente. */
export function resumoBloqueios(
  pendentes: readonly Pick<BloqueioVinculo, "motivo">[],
): [string, number][] {
  const m = new Map<string, number>();
  for (const p of pendentes) {
    const k = motivoResumido(p.motivo);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
}

const celulaCsv = (v: string | null | undefined) => {
  const t = String(v ?? "");
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/**
 * Planilha de conferência manual (CSV com ";" e BOM, abre no Excel): ciclos bloqueados com o motivo
 * e, quando houver, o cadastro que seria proposto. Nada é gravado.
 */
export function planilhaConferenciaVinculos(
  planos: readonly { nome: string; codRepresentante: number; vinculos: PlanoVinculos }[],
): string {
  const cab = [
    "representante",
    "cod_representante",
    "cycle_id",
    "cliente_do_ciclo",
    "inicio",
    "fim",
    "motivo_resumido",
    "motivo",
    "client_id_proposto",
    "cadastro_proposto",
    "codigo_erp",
    "decisao",
    "observacao",
  ];
  const linhas = planos.flatMap((p) =>
    p.vinculos.pendentes.map((b) =>
      [
        p.nome,
        String(p.codRepresentante),
        b.cycle_id,
        b.ciclo,
        b.inicio,
        b.fim,
        motivoResumido(b.motivo),
        b.motivo,
        b.client_id_proposto,
        b.cadastro_proposto,
        b.codigo_erp,
        "",
        "",
      ]
        .map(celulaCsv)
        .join(";"),
    ),
  );
  return "\uFEFF" + [cab.join(";"), ...linhas].join("\r\n") + "\r\n";
}

/** Decisão de vínculo/agrupamento Newline como a prévia a leu (newline_client_links). */
export interface DecisaoLida {
  cod_cliente: number;
  status: string | null;
  agrupamento: string | null;
  client_id?: string | null;
}

/** Decisões em forma canônica (ordenadas, campos normalizados): o que a transação confere. */
export function decisoesCanonicas(decisoes: readonly DecisaoLida[]) {
  return [...decisoes]
    .map((d) => ({
      cod_cliente: Number(d.cod_cliente),
      status: d.status ?? null,
      agrupamento: d.agrupamento ?? null,
      client_id: d.client_id ?? null,
    }))
    .sort((a, b) => a.cod_cliente - b.cod_cliente);
}

/**
 * Conteúdo da assinatura da vinculação em lote: os vínculos seguros e TODAS as decisões de
 * agrupamento lidas. Qualquer decisão alterada desde a prévia muda a assinatura e impede o lote.
 */
export function conteudoAssinaturaVinculos(
  planos: readonly { representativeId: string; vinculos: PlanoVinculos }[],
  decisoes: readonly DecisaoLida[],
): string {
  return JSON.stringify([
    planos.map((p) => [
      p.representativeId,
      p.vinculos.vincular.map((v) => [v.cycle_id, v.client_id, v.codigo_erp, v.criterio]),
    ]),
    decisoesCanonicas(decisoes).map((d) => [d.cod_cliente, d.status, d.agrupamento, d.client_id]),
  ]);
}

/** SHA-256 em hexadecimal (Web Crypto: servidor e testes). */
export async function sha256(texto: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Itens do lote enviados à transação (metas_vincular_ciclos_lote), com os dados da auditoria. */
export function itensDoLote(
  planos: readonly { representativeId: string; nome: string; vinculos: PlanoVinculos }[],
) {
  return planos.flatMap((p) =>
    p.vinculos.vincular.map((v) => ({
      cycle_id: v.cycle_id,
      client_id: v.client_id,
      codigo_erp: v.codigo_erp,
      criterio: v.criterio,
      ciclo: v.razao_social,
      cadastro: v.cadastro_razao_social,
      inicio: v.inicio,
      fim: v.fim,
      representative_id: p.representativeId,
      representante: p.nome,
      so_confirmou: v.soConfirmar,
    })),
  );
}
