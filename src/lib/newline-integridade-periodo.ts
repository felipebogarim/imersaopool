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

/** A primeira evidência relevante por competência é a mais recente. */
export function competenciasBloqueadas(
  competencias: readonly string[],
  codigo: number,
  recentes: readonly ExecucaoFinanceira[],
): string[] {
  return competencias.filter((data) => {
    const mes = data.slice(0, 7);
    for (const run of recentes) {
      if (run.tipo === "homologacao" ||
        (run.cod_representante !== null && run.cod_representante !== codigo) ||
        mes < run.competencia_inicio.slice(0, 7) || mes > run.competencia_fim.slice(0, 7)) continue;
      const conf = run.resultado as ResultadoFinanceiro | null | undefined;
      const bate = (rep?: string | number | null) => rep == null || rep === "" || Number(rep) === codigo;
      if (Array.isArray(conf?.divergencias) && conf.divergencias.some((d) => (!d.mes || d.mes.slice(0, 7) === mes) &&
        (!d.div?.length || d.div.some((x) => bate(x.rep))))) return true;
      if (Array.isArray(conf?.bloqueios) && conf.bloqueios.some((x) => bate(x.rep))) return true;
      if (run.status === "erro" || run.status === "executando") return true;
      const leitura = Array.isArray(conf?.meses)
        ? conf.meses.find((m) => m.mes?.slice(0, 7) === mes)
        : undefined;
      if (!leitura) return true;
      if (conf?.modo !== "protegido") return true;
      // O modo protegido só altera carteiras explicitamente confirmadas ou bloqueadas.
      if (leitura.representantes_conciliados?.includes(codigo)) return false;
    }
    return true;
  });
}
