// Importação única das metas das planilhas-base para ciclos do módulo Metas (fim do modelo de
// planilhas). Lógica pura: planeja o que importar e o que fica pendente; quem grava é o servidor.
// Regras:
//   - só linhas com vínculo confiável (mesma regra da Performance) e um único cadastro PoolFlux
//     identificado pelo código ERP (preferência ao código do consolidador); nunca por nome;
//   - ciclo no período da planilha (máximo de 12 meses: os últimos 12), meta mensal = meta do
//     período ÷ meses (planilha de média: o valor já é mensal);
//   - cadastro que já tem ciclo sobreposto ao período não é tocado (o ciclo existente prevalece);
//   - itens gravados como do gestor, com comentário de origem, revisáveis no módulo Metas.
import { NEWLINE_FAMILIAS, familiaDoUpload, type NewlineFamilia } from "./newline-fat";
import {
  VINCULO_CONFIAVEL,
  type BaseUpload,
  type LinhaNewline,
  type Modalidade,
} from "./newline-performance";
import { competenciasDoPeriodo, mesISO } from "./performance-newline-periodo";

export const MAX_MESES_CICLO = 12;

export interface CicloExistente {
  client_id: string | null;
  cliente_key: string;
  inicio: string;
  fim: string;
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
  semMeta: number;
}

const arred = (v: number) => Math.round(v * 100) / 100;
const codigo = (v: string | number | null | undefined) => {
  const n = Number(String(v ?? "").replace(/\D/g, ""));
  return Number.isInteger(n) && n > 0 ? n : null;
};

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
  const porCodigo = new Map<number, typeof args.clientesPF>();
  for (const c of args.clientesPF) {
    const k = codigo(c.codigo_erp);
    if (k) porCodigo.set(k, [...(porCodigo.get(k) ?? []), c]);
  }
  const linhaDe = new Map(args.linhas.map((l) => [`${l.ordem}|${l.razao_social}`, l]));
  const sobrepoe = (c: CicloExistente) =>
    mesISO(c.inicio) <= periodo.fim && periodo.inicio <= mesISO(c.fim);

  const importar: CicloAImportar[] = [];
  const pendentes: PendenciaImportacao[] = [];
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
    const cods = linha.vinculo.cod_clientes;
    const consolidadores = new Set(cods.map((c) => args.consolidadorDe.get(c)));
    if (consolidadores.size !== 1 || consolidadores.has(undefined)) {
      pend("códigos de consolidadores diferentes ou sem consolidador");
      continue;
    }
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
    if (!cliente) {
      pend(
        candidatos.length
          ? `${candidatos.length} cadastros PoolFlux para o mesmo grupo: defina qual recebe a meta`
          : "nenhum cadastro PoolFlux com o código ERP do cliente",
      );
      continue;
    }
    const chave = row.razao_social.trim().toUpperCase();
    if (
      args.ciclosExistentes.some(
        (c) => (c.client_id === cliente.id || c.cliente_key === chave) && sobrepoe(c),
      )
    ) {
      pend("já possui ciclo de metas no período (o ciclo existente prevalece)");
      continue;
    }
    importar.push({
      razao_social: row.razao_social.trim(),
      cliente_key: chave,
      client_id: cliente.id,
      categoria: cliente.categoria ?? null,
      inicio: periodo.inicio,
      fim: periodo.fim,
      itens,
    });
  }
  // Dois registros da planilha para o mesmo cadastro: nenhum é importado (decisão do gestor).
  const contagem = new Map<string, number>();
  for (const c of importar) contagem.set(c.client_id, (contagem.get(c.client_id) ?? 0) + 1);
  const finais = importar.filter((c) => {
    if ((contagem.get(c.client_id) ?? 0) === 1) return true;
    pendentes.push({
      razao_social: c.razao_social,
      motivo: "mais de uma linha da planilha para o mesmo cadastro",
    });
    return false;
  });
  return { periodo, importar: finais, pendentes, semMeta };
}
