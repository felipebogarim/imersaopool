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
  /** Cadastro PoolFlux proposto, para a conferência ciclo a ciclo. */
  cadastro_razao_social: string | null;
  codigo_erp: string | null;
  /**
   * Prova do vínculo. O ciclo só guarda a razão social: a ligação ciclo → cadastro é sempre pelo
   * nome idêntico; a prova diz o que confirma o lado do cadastro (grupo/código confirmado ou só o
   * nome). Por isso o vínculo é aplicado apenas ciclo a ciclo, com a seleção do gestor.
   */
  prova: string;
}

export interface PlanoVinculos {
  vincular: VinculoDeCiclo[];
  pendentes: PendenciaImportacao[];
}

/**
 * Vínculo dos ciclos existentes do módulo Metas ao cadastro PoolFlux, para a Performance usar suas
 * metas (a precedência oficial só aceita ciclo com cadastro confirmado). A linha de cada ciclo é a
 * da carteira (mesmo nome usado pela Performance): o ciclo guarda só a razão social, então a
 * ligação ciclo → linha é pelo nome idêntico, e o cadastro vem dos códigos ERP da linha. É uma
 * proposta para conferência: nada é vinculado sem a seleção explícita de cada ciclo.
 * Ciclo já vinculado a outro cadastro não é alterado.
 */
/** Rótulo da prova do vínculo proposto (o que além do nome idêntico sustenta o cadastro). */
export function provaDoVinculo(
  vinculo: Pick<LinhaNewline["vinculo"], "status" | "motivo">,
  cicloJaApontava: boolean,
): string {
  const base =
    vinculo.status === "grupo_confirmado"
      ? `nome idêntico ao consolidador; grupo confirmado (${vinculo.motivo})`
      : vinculo.motivo === "vínculo de cliente confirmado no PoolFlux"
        ? "nome idêntico ao cadastro; código confirmado no PoolFlux"
        : /individual/.test(vinculo.motivo)
          ? "nome idêntico ao consolidador; cadastro individual confirmado"
          : "somente nome idêntico ao cadastro (código ERP único)";
  return cicloJaApontava ? `${base}; o ciclo já apontava para este cadastro` : base;
}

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
  const vincular: VinculoDeCiclo[] = [];
  const pendentes: PendenciaImportacao[] = [];
  for (const c of [...args.ciclos].sort((a, b) =>
    (a.cliente_key + a.inicio).localeCompare(b.cliente_key + b.inicio),
  )) {
    if (c.client_id && c.vinculo_confirmado_em) continue;
    const nome = args.nomeDoCiclo(c);
    const rot = `${nome} (${c.inicio.slice(0, 7)})`;
    const linha = args.linhaPorNome.get(args.normalizar(nome));
    if (!linha || !VINCULO_CONFIAVEL.has(linha.vinculo.status)) {
      pendentes.push({
        razao_social: rot,
        motivo: `ciclo sem vínculo: ${linha ? `vínculo da linha não confiável (${linha.vinculo.motivo})` : "linha não encontrada"}`,
      });
      continue;
    }
    const escolha = cadastroDaLinha(linha, porCodigo, args.consolidadorDe);
    if ("motivo" in escolha) {
      pendentes.push({ razao_social: rot, motivo: `ciclo sem vínculo: ${escolha.motivo}` });
      continue;
    }
    if (c.client_id && c.client_id !== escolha.cliente.id) {
      pendentes.push({
        razao_social: rot,
        motivo: "ciclo aponta para outro cadastro PoolFlux: revisar no módulo Metas",
      });
      continue;
    }
    vincular.push({
      cycle_id: c.id,
      razao_social: nome,
      inicio: c.inicio,
      fim: c.fim,
      client_id: escolha.cliente.id,
      soConfirmar: c.client_id === escolha.cliente.id,
      cadastro_razao_social: escolha.cliente.razao_social ?? null,
      codigo_erp: escolha.cliente.codigo_erp == null ? null : String(escolha.cliente.codigo_erp),
      prova: provaDoVinculo(linha.vinculo, c.client_id === escolha.cliente.id),
    });
  }
  return { vincular, pendentes };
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
