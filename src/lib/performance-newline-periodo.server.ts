import type { NivelAcesso } from "./performance-newline-acesso";
import type { Periodo } from "./performance-newline-periodo";

// As chamadas são restritas a funções de servidor com a empresa e a carteira já autorizadas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function rpcAdmin(db: Db, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

type ItemLido = {
  id: string;
  familia: string;
  vigente_desde: string;
  meta_mensal: number | null;
  origem: string;
  comentario_gestor: string | null;
};
type CicloLido = {
  id: string;
  client_id: string | null;
  vinculo_confirmado_em: string | null;
  renovado_de: string | null;
  cliente_key: string;
  razao_social?: string | null;
  inicio: string;
  fim: string;
  performance_goal_items: ItemLido[] | null;
};

/** Metas oficiais: ciclo pela identidade confirmada e, nele, a hierarquia gestor > IA > mínimo. */
export async function resolvedorOficial(
  base: Parameters<typeof import("./performance-newline-periodo").criarResolvedorMetas>[0],
  ciclos: CicloLido[],
  linhas: import("./newline-performance").LinhaNewline[],
  clientesNL: { codigo: number; consolidador: number }[] | null,
  clientesPF: { id: string; codigo_erp: string | number | null }[] | null,
) {
  const O = await import("./performance-newline-metas-oficiais");
  const brutos = ciclos.map((c) => ({
    id: c.id,
    client_id: c.client_id,
    vinculo_confirmado_em: c.vinculo_confirmado_em,
    renovado_de: c.renovado_de,
    inicio: c.inicio,
    fim: c.fim,
    itens: c.performance_goal_items ?? [],
  }));
  const codigoDoCadastro = new Map<string, number>();
  for (const p of clientesPF ?? []) {
    const cod = Number(String(p.codigo_erp ?? "").trim());
    if (p.id && Number.isInteger(cod) && cod > 0) codigoDoCadastro.set(p.id, cod);
  }
  const identidade = {
    consolidadorDe: new Map(
      (clientesNL ?? []).map((n) => [Number(n.codigo), Number(n.consolidador)]),
    ),
    codigoDoCadastro,
  };
  return O.criarResolvedorMetasOficiais(base, brutos, linhas, identidade);
}

async function calcularResultadoNewlinePeriodo(params: {
  P: typeof import("@/lib/performance-newline-periodo");
  montarPerformanceNewline: typeof import("@/lib/newline-performance").montarPerformanceNewline;
  baseDaCarteira: typeof import("./performance-newline-carteira").baseDaCarteira;
  empresa: string;
  nivel: NivelAcesso;
  cod: number;
  periodo: Periodo;
  competencias: string[];
  mesAtual: string;
  agregados: Awaited<
    ReturnType<typeof import("@/lib/performance-newline-dados").agregadosParalelos>
  >;
  clientesNL: { codigo: number; consolidador: number }[];
  clientesPF: { id: string; codigo_erp: string | number | null; razao_social: string | null }[];
  decisoes: Awaited<
    ReturnType<typeof import("@/lib/newline-vinculos.server").lerDecisoesDeVinculoNewline>
  >;
  ciclos: CicloLido[];
  ultimaAtualizacao: string | null;
}) {
  const {
    P,
    montarPerformanceNewline,
    baseDaCarteira,
    nivel,
    cod,
    periodo,
    competencias,
    mesAtual,
    agregados,
    clientesNL,
    clientesPF,
    decisoes,
    ciclos,
    ultimaAtualizacao,
  } = params;
  const base = baseDaCarteira(ciclos, clientesPF);
  const res = montarPerformanceNewline({
    base,
    competencias,
    agregados,
    clientesPF: clientesPF as never,
    clientesNL: clientesNL as never,
    decisoes: decisoes ?? [],
    modalidade: "realizado",
  });
  const baseMetas = {
    periodo_inicio: base.periodo_inicio,
    periodo_fim: base.periodo_fim,
    modalidade: res.modalidade,
    familias: base.familias,
  };
  const metaDe = await resolvedorOficial(baseMetas, ciclos, res.linhas, clientesNL, clientesPF);
  const resultado = P.calcularPerformancePeriodo({
    linhas: res.linhas,
    familias: base.familias,
    competencias,
    metaDe,
  });
  const sigilo = nivel !== "equipe";
  return {
    fonte: "newline" as const,
    nivel,
    periodo: { ...periodo, rotulo: P.rotuloPeriodo(periodo) },
    competencias,
    mesAtual,
    /** O período inclui o mês em andamento: valores desse mês são prévia não certificada. */
    previa: competencias.includes(mesAtual),
    modalidade: res.modalidade,
    base: {
      periodo_label: base.periodo_label,
      inicio: base.periodo_inicio,
      fim: base.periodo_fim,
    },
    codRepresentante: sigilo ? null : cod,
    ultimaAtualizacao,
    diagnostico: sigilo ? null : res.diagnostico,
    resultado: sigilo ? P.sanitizarResultado(resultado) : resultado,
  };
}

export async function lerPerformanceNewlinePeriodo(
  db: Db,
  empresa: string,
  nivel: NivelAcesso,
  data: Periodo & { representativeId: string },
) {
  const P = await import("@/lib/performance-newline-periodo");
  const { montarPerformanceNewline } = await import("@/lib/newline-performance");
  const { agregadosParalelos } = await import("@/lib/performance-newline-dados");
  const { lerDecisoesDeVinculoNewline } = await import("@/lib/newline-vinculos.server");
  const { baseDaCarteira } = await import("./performance-newline-carteira");

  // Fonte única: a integração. Representante com código Newline ativo usa o faturamento oficial e
  // as metas do módulo Metas; sem código vinculado não há Performance (não há mais planilha).
  const map = await db
    .from("newline_rep_map")
    .select("cod_representante")
    .eq("representative_id", data.representativeId)
    .eq("ativo", true)
    .maybeSingle();
  if (map.error) throw new Error(map.error.message);
  if (!map.data) return { fonte: "manual" as const };
  const cod = Number(map.data.cod_representante);
  const cfg = await db
    .from("newline_config")
    .select("regra_entrega_futura")
    .eq("company_id", empresa)
    .maybeSingle();
  if (cfg.error) throw new Error(cfg.error.message);
  const regra =
    (cfg.data?.regra_entrega_futura as "faturamento" | "remessa" | undefined) ?? "faturamento";

  const hoje = new Date();
  const mesAtual = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const periodo = {
    tipo: data.tipo,
    inicio: P.mesISO(data.inicio),
    fim: P.mesISO(data.fim),
    ...(data.tipo === "meses" && data.meses ? { meses: data.meses.map(P.mesISO).sort() } : {}),
  };
  const competencias = P.competenciasEfetivas(periodo, mesAtual);
  async function verificarConciliacao() {
    if (!competencias.length) return "";
    const execucoes = await db
      .from("newline_sync_runs")
      .select("id,status,tipo,competencia_inicio,competencia_fim,cod_representante,resultado")
      .eq("company_id", empresa)
      .in("status", ["executando", "sucesso", "parcial", "erro"])
      .or(`cod_representante.is.null,cod_representante.eq.${cod}`)
      .lte("competencia_inicio", competencias[competencias.length - 1])
      .gte("competencia_fim", competencias[0])
      .order("finalizado_em", { ascending: false, nullsFirst: true })
      .order("id", { ascending: false })
      .limit(100);
    if (execucoes.error) throw new Error("Integridade do faturamento Newline indisponível.");
    const { estadosDasCompetencias, ROTULO_COMPETENCIA } =
      await import("./newline-integridade-periodo");
    // Mês em andamento: não pode ser certificado antes de fechar; segue como prévia (selo na tela) e
    // nunca entra em decisão de categoria. Meses fechados continuam exigindo certificação.
    const bloqueadas = estadosDasCompetencias(competencias, cod, execucoes.data ?? []).filter(
      ({ data, estado }) => estado !== "conciliado" && data !== mesAtual,
    );
    if (bloqueadas.length) {
      throw new Error(
        bloqueadas
          .map(({ data, estado }) => `${ROTULO_COMPETENCIA[estado]} · ${data.slice(0, 7)}`)
          .join(" / "),
      );
    }
    return JSON.stringify(
      (execucoes.data ?? []).map((run: { id: string; status: string }) => [run.id, run.status]),
    );
  }
  const conciliacao = await verificarConciliacao();

  const [agregados, clientesNL, clientesPF, decisoes, ciclos, ultimaAtualizacao] =
    await Promise.all([
      agregadosParalelos((fn, a) => rpcAdmin(db, fn, a), empresa, cod, competencias, regra),
      rpcAdmin(db, "newline_svc_clientes", { _company: empresa }),
      rpcAdmin(db, "newline_svc_clientes_pf", {
        _representative_id: data.representativeId,
        _cod_representante: cod,
      }),
      // Decisões vigentes de vínculo e agrupamento (com client_id), lidas a cada consulta: um
      // agrupamento confirmado vale no período sem gerar nova planilha ou versão.
      lerDecisoesDeVinculoNewline(db, empresa),
      db
        .from("performance_goal_cycles")
        .select(
          "id, client_id, vinculo_confirmado_em, renovado_de, cliente_key, inicio, fim, " +
            "razao_social, performance_goal_items(id, familia, vigente_desde, meta_mensal, origem, comentario_gestor)",
        )
        .eq("company_id", empresa)
        .eq("representative_id", data.representativeId)
        .then((r: { data: unknown[] | null; error: { message: string } | null }) => {
          if (r.error) throw new Error(r.error.message);
          return (r.data ?? []) as CicloLido[];
        }),
      db
        .from("newline_sync_runs")
        .select("finalizado_em")
        .eq("company_id", empresa)
        .eq("status", "sucesso")
        .order("finalizado_em", { ascending: false })
        .limit(1)
        .then(
          (r: { data: { finalizado_em: string }[] | null }) => r.data?.[0]?.finalizado_em ?? null,
        ),
    ]);

  const out = await calcularResultadoNewlinePeriodo({
    P,
    montarPerformanceNewline,
    baseDaCarteira,
    empresa,
    nivel,
    cod,
    periodo,
    competencias,
    mesAtual,
    agregados,
    clientesNL,
    clientesPF,
    decisoes,
    ciclos,
    ultimaAtualizacao: ultimaAtualizacao as string | null,
  });
  if (conciliacao !== (await verificarConciliacao())) {
    throw new Error(
      "O faturamento foi atualizado durante a leitura. Consulte o período novamente.",
    );
  }
  return out;
}

/**
 * Leitura em lote para a carteira Metas/BI: consulta apenas uma vez os dados compartilhados da
 * empresa (configuração, clientes Newline, decisões de vínculo e runs de sincronização) em vez de
 * repetir N vezes por representante. Mantém isolamento por empresa e nível de acesso por rep.
 */
export type ItemLoteNewline =
  | { ok: true; dados: Awaited<ReturnType<typeof lerPerformanceNewlinePeriodo>> }
  | { ok: false; erro: string };

export async function lerPerformanceNewlineCarteiraLote(
  db: Db,
  empresa: string,
  itens: Array<{ nivel: NivelAcesso; entrada: Periodo & { representativeId: string } }>,
): Promise<Record<string, ItemLoteNewline>> {
  if (!itens.length) return {};
  const P = await import("@/lib/performance-newline-periodo");
  const { montarPerformanceNewline } = await import("@/lib/newline-performance");
  const { agregadosParalelos } = await import("@/lib/performance-newline-dados");
  const { lerDecisoesDeVinculoNewline } = await import("@/lib/newline-vinculos.server");
  const { baseDaCarteira } = await import("./performance-newline-carteira");
  const { estadosDasCompetencias, ROTULO_COMPETENCIA } =
    await import("./newline-integridade-periodo");

  const repIds = [...new Set(itens.map((i) => i.entrada.representativeId))];
  const hoje = new Date();
  const mesAtual = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;

  const preparados = itens.map((item) => {
    const periodo: Periodo = {
      tipo: item.entrada.tipo,
      inicio: P.mesISO(item.entrada.inicio),
      fim: P.mesISO(item.entrada.fim),
      ...(item.entrada.tipo === "meses" && item.entrada.meses
        ? { meses: item.entrada.meses.map(P.mesISO).sort() }
        : {}),
    };
    return {
      ...item,
      periodo,
      competencias: P.competenciasEfetivas(periodo, mesAtual),
    };
  });

  const todasComps = preparados.flatMap((p) => p.competencias).sort();
  const minComp = todasComps[0];
  const maxComp = todasComps[todasComps.length - 1];

  const [mapaRes, cfgRes, clientesNL, decisoes, ultimaAtualizacao, execucoesRes] =
    await Promise.all([
      db
        .from("newline_rep_map")
        .select("representative_id, cod_representante")
        .in("representative_id", repIds)
        .eq("ativo", true),
      db
        .from("newline_config")
        .select("regra_entrega_futura")
        .eq("company_id", empresa)
        .maybeSingle(),
      rpcAdmin(db, "newline_svc_clientes", { _company: empresa }),
      lerDecisoesDeVinculoNewline(db, empresa),
      db
        .from("newline_sync_runs")
        .select("finalizado_em")
        .eq("company_id", empresa)
        .eq("status", "sucesso")
        .order("finalizado_em", { ascending: false })
        .limit(1)
        .then(
          (r: { data: { finalizado_em: string }[] | null }) => r.data?.[0]?.finalizado_em ?? null,
        ),
      minComp && maxComp
        ? db
            .from("newline_sync_runs")
            .select("id,status,tipo,competencia_inicio,competencia_fim,cod_representante,resultado")
            .eq("company_id", empresa)
            .in("status", ["executando", "sucesso", "parcial", "erro"])
            .lte("competencia_inicio", maxComp)
            .gte("competencia_fim", minComp)
            .order("finalizado_em", { ascending: false, nullsFirst: true })
            .order("id", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (mapaRes.error) throw new Error(mapaRes.error.message);
  if (cfgRes.error) throw new Error(cfgRes.error.message);
  if (execucoesRes.error) throw new Error("Integridade do faturamento Newline indisponível.");

  const codPorRep = new Map<string, number>();
  for (const m of (mapaRes.data ?? []) as {
    representative_id: string;
    cod_representante: number;
  }[]) {
    codPorRep.set(m.representative_id, Number(m.cod_representante));
  }
  const regra =
    (cfgRes.data?.regra_entrega_futura as "faturamento" | "remessa" | undefined) ?? "faturamento";
  const execucoes = (execucoesRes.data ?? []) as Array<{
    id: string;
    status: string;
    tipo: string;
    competencia_inicio: string;
    competencia_fim: string;
    cod_representante: number | null;
    resultado: unknown;
  }>;

  const saida: Record<string, ItemLoteNewline> = {};

  await Promise.all(
    preparados.map(async (item) => {
      const repId = item.entrada.representativeId;
      const cod = codPorRep.get(repId);
      if (cod === undefined) {
        saida[repId] = { ok: true, dados: { fonte: "manual" as const } };
        return;
      }
      try {
        const execsRep = execucoes.filter(
          (e) => e.cod_representante === null || Number(e.cod_representante) === cod,
        );
        const bloqueadas = estadosDasCompetencias(item.competencias, cod, execsRep).filter(
          ({ data, estado }) => estado !== "conciliado" && data !== mesAtual,
        );
        if (bloqueadas.length) {
          throw new Error(
            bloqueadas
              .map(({ data, estado }) => `${ROTULO_COMPETENCIA[estado]} · ${data.slice(0, 7)}`)
              .join(" / "),
          );
        }
        const [agregados, clientesPF, ciclos] = await Promise.all([
          agregadosParalelos(
            (fn, a) => rpcAdmin(db, fn, a),
            empresa,
            cod,
            item.competencias,
            regra,
          ),
          rpcAdmin(db, "newline_svc_clientes_pf", {
            _representative_id: repId,
            _cod_representante: cod,
          }),
          db
            .from("performance_goal_cycles")
            .select(
              "id, client_id, vinculo_confirmado_em, renovado_de, cliente_key, inicio, fim, " +
                "razao_social, performance_goal_items(id, familia, vigente_desde, meta_mensal, origem, comentario_gestor)",
            )
            .eq("company_id", empresa)
            .eq("representative_id", repId)
            .then((r: { data: unknown[] | null; error: { message: string } | null }) => {
              if (r.error) throw new Error(r.error.message);
              return (r.data ?? []) as CicloLido[];
            }),
        ]);

        const dados = await calcularResultadoNewlinePeriodo({
          P,
          montarPerformanceNewline,
          baseDaCarteira,
          empresa,
          nivel: item.nivel,
          cod,
          periodo: item.periodo,
          competencias: item.competencias,
          mesAtual,
          agregados,
          clientesNL,
          clientesPF,
          decisoes,
          ciclos,
          ultimaAtualizacao: ultimaAtualizacao as string | null,
        });
        saida[repId] = { ok: true, dados };
      } catch (e) {
        saida[repId] = { ok: false, erro: e instanceof Error ? e.message : String(e) };
      }
    }),
  );

  return saida;
}
