export type ExecucaoFinanceira = {
  status: string;
  tipo: string;
  competencia_inicio: string;
  competencia_fim: string;
  cod_representante: number | null;
  resultado?: unknown;
};

type ResultadoFinanceiro = {
  divergencias?: { mes?: string; div?: { rep?: number | string | null }[] }[];
  modo?: string;
  meses?: { mes?: string; representantes_conciliados?: number[] }[];
  bloqueios?: { rep?: number | string | null }[];
};

export type EstadoCompetencia = "conciliado" | "aguardando_certificacao" | "divergente" | "indisponivel";

export const ROTULO_COMPETENCIA: Record<EstadoCompetencia, string> = {
  conciliado: "Conciliado",
  aguardando_certificacao: "Aguardando certificação",
  divergente: "Divergente",
  indisponivel: "Indisponível",
};

/** A primeira evidência relevante por competência é a mais recente. */
export function estadosDasCompetencias(
  competencias: readonly string[],
  codigo: number,
  recentes: readonly ExecucaoFinanceira[],
): { data: string; estado: EstadoCompetencia }[] {
  return competencias.map((data) => ({ data, estado: estadoDaCompetencia(data) }));

  function estadoDaCompetencia(data: string): EstadoCompetencia {
    const mes = data.slice(0, 7);
    for (const run of recentes) {
      if (run.tipo === "homologacao" ||
        (run.cod_representante !== null && run.cod_representante !== codigo) ||
        mes < run.competencia_inicio.slice(0, 7) || mes > run.competencia_fim.slice(0, 7)) continue;
      const conf = run.resultado as ResultadoFinanceiro | null | undefined;
      const bate = (rep?: string | number | null) => rep == null || rep === "" || Number(rep) === codigo;
      if (Array.isArray(conf?.divergencias) && conf.divergencias.some((d) => (!d.mes || d.mes.slice(0, 7) === mes) &&
        (!d.div?.length || d.div.some((x) => bate(x.rep))))) return "divergente";
      if (Array.isArray(conf?.bloqueios) && conf.bloqueios.some((x) => bate(x.rep))) return "divergente";
      if (run.status === "erro" || run.status === "executando") return "indisponivel";
      const leitura = Array.isArray(conf?.meses)
        ? conf.meses.find((m) => m.mes?.slice(0, 7) === mes)
        : undefined;
      if (conf?.modo !== "protegido" && conf?.modo !== "certificacao_historica") {
        return "aguardando_certificacao";
      }
      if (!leitura) return "indisponivel";
      // O modo protegido só altera carteiras explicitamente confirmadas ou bloqueadas.
      if (leitura.representantes_conciliados?.includes(codigo)) return "conciliado";
    }
    return "aguardando_certificacao";
  }
}
