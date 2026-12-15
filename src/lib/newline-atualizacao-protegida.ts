// Atualização protegida da base Newline, pedida pelo botão "Atualizar dados" da Performance
// (newline_sync_runs com resultado.modo = "protegido"). Mesmos princípios do incremental: snapshot
// mensal lido da view, nenhuma baixa por ausência e conferência dentro da transação. Cada carteira
// (representante) × mês é aplicada à parte por newline_svc_apply_month_rep: a carteira com divergência
// fica como estava e as demais avançam. O worker do VPS chama executarAtualizacaoProtegida.

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

export interface ItemSnapshot {
  cod_representante: number | null;
  valor_mercadoria: number;
  [k: string]: unknown;
}

export interface RunProtegida {
  id: string;
  company_id: string;
  competencia_inicio: string;
  competencia_fim: string;
  resultado?: unknown;
}

export interface DepsProtegida {
  rpc: Rpc;
  /** Lê da view todos os itens normalizados de um mês (sem filtro de representante). */
  extrairMes: (ini: string, fim: string) => Promise<{ itens: ItemSnapshot[]; lidas: number }>;
  log?: (evento: string, dados: Record<string, unknown>) => void;
}

export function ehRunProtegida(run: { tipo?: string; resultado?: unknown }): boolean {
  return (
    run.tipo === "manual" &&
    (run.resultado as { modo?: unknown } | null | undefined)?.modo === "protegido"
  );
}

/** Meses [ini, fim] (AAAA-MM-DD) cobertos pela execução. */
export function mesesDaExecucao(inicio: string, fim: string): [string, string][] {
  const out: [string, string][] = [];
  let y = Number(inicio.slice(0, 4));
  let m = Number(inicio.slice(5, 7));
  const fimMes = fim.slice(0, 7);
  for (;;) {
    const mm = String(m).padStart(2, "0");
    if (`${y}-${mm}` > fimMes) break;
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    out.push([`${y}-${mm}-01`, `${y}-${mm}-${String(ultimo).padStart(2, "0")}`]);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export interface ResultadoProtegida {
  status: "sucesso" | "parcial" | "erro";
  resumo: {
    linhas_lidas: number;
    itens_gravados: number;
    itens_alterados: number;
    itens_ausentes: number;
    clientes_gravados: number;
    uploads_regenerados: number;
    erros: string[];
    resultado: {
      modo: "protegido";
      meses: { mes: string; itens: number; carteiras: number; bloqueadas: number; representantes_conciliados: number[] }[];
      divergencias: { mes: string; div: { rep: number; motivo: string }[] }[];
    };
  };
}

export async function executarAtualizacaoProtegida(
  deps: DepsProtegida,
  run: RunProtegida,
): Promise<ResultadoProtegida> {
  const erros: string[] = [];
  const resumo: ResultadoProtegida["resumo"] = {
    linhas_lidas: 0,
    itens_gravados: 0,
    itens_alterados: 0,
    itens_ausentes: 0,
    clientes_gravados: 0,
    uploads_regenerados: 0,
    erros,
    resultado: { modo: "protegido", meses: [], divergencias: [] },
  };
  let mesesLidos = 0;
  let parcial = false;
  const meses = mesesDaExecucao(run.competencia_inicio, run.competencia_fim);
  for (const [ini, fim] of meses) {
    const mes = ini.slice(0, 7);
    let snap: { itens: ItemSnapshot[]; lidas: number };
    try {
      snap = await deps.extrairMes(ini, fim);
    } catch (e) {
      parcial = true;
      erros.push(
        `${mes}: leitura da origem falhou (${(e as Error).message}); dados anteriores mantidos`,
      );
      continue;
    }
    mesesLidos++;
    resumo.linhas_lidas += snap.lidas;
    const porRep = new Map<number, ItemSnapshot[]>();
    let semRep = 0;
    for (const i of snap.itens) {
      if (i.cod_representante === null || i.cod_representante === undefined) {
        semRep++;
        continue;
      }
      const l = porRep.get(i.cod_representante) ?? [];
      l.push(i);
      porRep.set(i.cod_representante, l);
    }
    if (semRep) {
      parcial = true;
      erros.push(`${mes}: ${semRep} item(ns) sem representante na origem não aplicados`);
    }
    // Carteiras com itens ativos no banco também são conferidas (detecta exclusões na origem).
    const totais = ((await deps.rpc("newline_svc_totais", {
      _company: run.company_id,
      _inicio: ini,
      _fim: fim,
    })) ?? []) as { cod_representante: number | null; competencia: string }[];
    for (const t of totais)
      if (
        t.cod_representante !== null &&
        String(t.competencia).slice(0, 7) === mes &&
        !porRep.has(t.cod_representante)
      )
        porRep.set(t.cod_representante, []);

    const div: { rep: number; motivo: string }[] = [];
    const conciliados: number[] = [];
    for (const rep of [...porRep.keys()].sort((a, b) => a - b)) {
      try {
        const r = (await deps.rpc("newline_svc_apply_month_rep", {
          _run: run.id,
          _company: run.company_id,
          _inicio: ini,
          _fim: fim,
          _cod_representante: rep,
          _itens: porRep.get(rep),
        })) as { cod_representante?: number; inseridos?: number; alterados?: number } | null;
        if (r?.cod_representante !== rep) throw new Error("Conciliação sem confirmação da carteira");
        conciliados.push(rep);
        resumo.itens_gravados += r?.inseridos ?? 0;
        resumo.itens_alterados += r?.alterados ?? 0;
      } catch (e) {
        const motivo = (e as Error).message;
        div.push({ rep, motivo });
        deps.log?.("carteira_bloqueada", { run: run.id, mes, rep, motivo });
      }
    }
    if (div.length) {
      parcial = true;
      resumo.resultado.divergencias.push({ mes, div });
      erros.push(`${mes}: ${div.length} carteira(s) mantida(s) sem atualizar por divergência`);
    }
    resumo.resultado.meses.push({
      mes,
      itens: snap.itens.length,
      carteiras: porRep.size,
      bloqueadas: div.length,
      representantes_conciliados: conciliados,
    });
  }
  const status = mesesLidos === 0 ? "erro" : parcial ? "parcial" : "sucesso";
  return { status, resumo };
}
