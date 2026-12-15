// "Atualizar dados" da Performance: estado da última execução Newline e o período que uma
// solicitação cobre. Lógica pura; a solicitação é gravada em newline-atualizacao.functions.ts e
// atendida pelo worker existente (fila newline_sync_runs).

export type StatusRun = "solicitada" | "executando" | "sucesso" | "parcial" | "erro" | "cancelada";

export interface RunResumo {
  id: string;
  tipo: string;
  status: StatusRun;
  solicitado_em: string;
  iniciado_em: string | null;
  finalizado_em: string | null;
  competencia_inicio: string;
  competencia_fim: string;
  erros?: unknown;
  resultado?: unknown;
}

export type FaseAtualizacao =
  | "ociosa"
  | "solicitada"
  | "executando"
  | "concluida"
  | "parcial"
  | "falhou";

export interface EstadoAtualizacao {
  fase: FaseAtualizacao;
  /** Execução que define o estado (a ativa ou a última finalizada). */
  run: RunResumo | null;
  /** Fim da última execução concluída com sucesso: é o "atualizado em" da tela. */
  ultimaAtualizacao: string | null;
  /** Há execução pendente ou em andamento: não se pode pedir outra. */
  ocupado: boolean;
  /** Explicação curta para parcial/falha. */
  detalhe: string | null;
  /** Meses com divergência na última execução parcial (AAAA-MM). */
  mesesDivergentes: string[];
  /** Códigos de representante com divergência na última execução parcial. */
  representantesDivergentes: number[];
}

const ATIVOS = new Set<StatusRun>(["solicitada", "executando"]);

function errosTexto(erros: unknown): string[] {
  return Array.isArray(erros) ? erros.map((e) => String(e)).filter(Boolean) : [];
}

function divergencias(resultado: unknown): { meses: string[]; reps: number[] } {
  const meses = new Set<string>();
  const reps = new Set<number>();
  const lista = (resultado as { divergencias?: unknown } | null)?.divergencias;
  if (Array.isArray(lista)) {
    for (const d of lista as { mes?: unknown; div?: unknown }[]) {
      if (typeof d?.mes === "string") meses.add(d.mes);
      if (Array.isArray(d?.div))
        for (const x of d.div as { rep?: unknown }[]) {
          const r = Number(x?.rep);
          if (Number.isFinite(r) && r > 0) reps.add(r);
        }
    }
  }
  return { meses: [...meses].sort(), reps: [...reps].sort((a, b) => a - b) };
}

/** Estado a partir das execuções recentes da empresa (qualquer ordem). */
export function estadoAtualizacao(runs: RunResumo[]): EstadoAtualizacao {
  const validas = runs.filter((r) => r.status !== "cancelada");
  const porSolicitacao = [...validas].sort((a, b) =>
    b.solicitado_em.localeCompare(a.solicitado_em),
  );
  const ultimaOk =
    validas
      .filter((r) => r.status === "sucesso" && r.finalizado_em)
      .map((r) => r.finalizado_em as string)
      .sort()
      .pop() ?? null;
  const ativa = porSolicitacao.find((r) => ATIVOS.has(r.status)) ?? null;
  const base = {
    ultimaAtualizacao: ultimaOk,
    detalhe: null,
    mesesDivergentes: [],
    representantesDivergentes: [],
  };
  if (ativa)
    return {
      ...base,
      fase: ativa.status === "executando" ? "executando" : "solicitada",
      run: ativa,
      ocupado: true,
    };
  const ultima =
    [...validas]
      .filter((r) => r.finalizado_em)
      .sort((a, b) => (b.finalizado_em as string).localeCompare(a.finalizado_em as string))[0] ??
    null;
  if (!ultima) return { ...base, fase: "ociosa", run: null, ocupado: false };
  if (ultima.status === "sucesso")
    return { ...base, fase: "concluida", run: ultima, ocupado: false };
  const erros = errosTexto(ultima.erros);
  const div = divergencias(ultima.resultado);
  return {
    ...base,
    fase: ultima.status === "parcial" ? "parcial" : "falhou",
    run: ultima,
    ocupado: false,
    detalhe:
      erros.slice(0, 3).join(" · ") ||
      (ultima.status === "parcial"
        ? "Conferência com divergência em parte da base"
        : "A execução terminou com erro"),
    mesesDivergentes: div.meses,
    representantesDivergentes: div.reps,
  };
}

/**
 * Meses que uma atualização sob demanda cobre: o anterior e o atual (os meses ainda abertos para
 * emissão e correção de notas). Meses antigos são cobertos pela conferência diária de integridade.
 */
export function periodoAtualizacao(hoje: Date): { inicio: string; fim: string } {
  const y = hoje.getUTCFullYear();
  const m = hoje.getUTCMonth();
  const ini = new Date(Date.UTC(y, m - 1, 1));
  const fim = new Date(Date.UTC(y, m + 1, 0));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { inicio: iso(ini), fim: iso(fim) };
}

export const TEXTO_FASE: Record<FaseAtualizacao, string> = {
  ociosa: "Atualizar dados",
  solicitada: "Atualização solicitada",
  executando: "Atualizando",
  concluida: "Atualizado",
  parcial: "Atualização parcial",
  falhou: "Atualização falhou",
};
