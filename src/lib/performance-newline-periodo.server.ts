import type { NivelAcesso } from "./performance-newline-acesso";
import type { Periodo } from "./performance-newline-periodo";

// As chamadas são restritas a funções de servidor com a empresa e a carteira já autorizadas.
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
  inicio: string;
  fim: string;
  performance_goal_items: ItemLido[] | null;
};

/** Precedência oficial (carteiras homologadas): ciclo pela identidade confirmada e item com aceite comprovado. */
export async function resolvedorOficial(
  empresa: string,
  base: Parameters<typeof import("./performance-newline-periodo").criarResolvedorMetas>[0],
  ciclos: CicloLido[],
  linhas: import("./newline-performance").LinhaNewline[],
  clientesNL: { codigo: number; consolidador: number }[] | null,
  clientesPF: { id: string; codigo_erp: string | number | null }[] | null,
) {
  const O = await import("./performance-newline-metas-oficiais");
  const { temAceiteHistorico } = await import("./performance-metas-aceite-historico.server");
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
  const evidencias = O.evidenciasDosCiclos(brutos, (i) => temAceiteHistorico(empresa, i));
  return O.criarResolvedorMetasOficiais(base, brutos, linhas, identidade, evidencias);
}

type BaseSvc = {
  id: string;
  company_id: string;
  representative_id: string;
  periodo_label: string;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  familias: string[];
  rows: {
    razao_social: string;
    categoria: string | null;
    ordem: number;
    metas: Record<string, number>;
    realizado?: Record<string, number>;
    media?: Record<string, number>;
    total_meta?: number | null;
  }[];
};

export async function lerPerformanceNewlinePeriodo(
  db: Db,
  empresa: string,
  nivel: NivelAcesso,
  data: Periodo & { representativeId: string },
) {
  const P = await import("@/lib/performance-newline-periodo");
  const { montarPerformanceNewline, modalidadeDaBase } = await import("@/lib/newline-performance");
  const { agregadosParalelos } = await import("@/lib/performance-newline-dados");
  const { lerDecisoesDeVinculoNewline } = await import("@/lib/newline-vinculos.server");

  const fonte = await db
    .from("performance_data_source")
    .select("fonte, upload_newline_id, upload_manual_id")
    .eq("representative_id", data.representativeId)
    .maybeSingle();
  if (fonte.error) throw new Error(fonte.error.message);
  if (!fonte.data || fonte.data.fonte !== "newline") return { fonte: "manual" as const };
  if (!fonte.data.upload_newline_id)
    throw new Error("Fonte Newline sem versão operacional disponível.");

  // Modalidade decidida na versão Newline ativa (as linhas trazem realizado ou média) e a
  // planilha-base de metas registrada na fonte. O acesso ao representante já foi conferido.
  const ativa = (await rpcAdmin(db, "newline_svc_base_upload", {
    _upload_id: fonte.data.upload_newline_id,
  })) as BaseSvc | null;
  if (!ativa || ativa.company_id !== empresa || ativa.representative_id !== data.representativeId)
    throw new Error("Versão Newline ativa não encontrada");
  const modalidade = modalidadeDaBase(ativa);
  const baseId = fonte.data.upload_manual_id as string | null;
  if (!baseId) throw new Error("Fonte Newline sem planilha-base de metas");
  const base = (await rpcAdmin(db, "newline_svc_base_upload", {
    _upload_id: baseId,
  })) as BaseSvc | null;
  if (!base || base.company_id !== empresa || base.representative_id !== data.representativeId)
    throw new Error("Planilha-base de metas não encontrada");
  if (!base.periodo_inicio || !base.periodo_fim) throw new Error("Planilha-base sem período");

  const map = await db
    .from("newline_rep_map")
    .select("cod_representante")
    .eq("representative_id", data.representativeId)
    .eq("ativo", true)
    .maybeSingle();
  if (map.error) throw new Error(map.error.message);
  if (!map.data) throw new Error("Representante sem código Newline vinculado");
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
  const periodo = { tipo: data.tipo, inicio: P.mesISO(data.inicio), fim: P.mesISO(data.fim) };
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
            "performance_goal_items(id, familia, vigente_desde, meta_mensal, origem, comentario_gestor)",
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

  const res = montarPerformanceNewline({
    base,
    competencias,
    agregados,
    clientesPF: clientesPF ?? [],
    clientesNL: clientesNL ?? [],
    decisoes: decisoes ?? [],
    modalidade,
  });
  const baseMetas = {
    periodo_inicio: base.periodo_inicio,
    periodo_fim: base.periodo_fim,
    modalidade: res.modalidade,
    familias: base.familias,
  };
  const O = await import("./performance-newline-metas-oficiais");
  const metaDe = O.precedenciaOficialAtiva(data.representativeId)
    ? await resolvedorOficial(
        empresa,
        baseMetas,
        ciclos as CicloLido[],
        res.linhas,
        clientesNL,
        clientesPF,
      )
    : P.criarResolvedorMetas(
        baseMetas,
        (ciclos as CicloLido[]).map((c) => ({
          cliente_key: c.cliente_key,
          inicio: c.inicio,
          fim: c.fim,
          itens: c.performance_goal_items ?? [],
        })),
        res.linhas,
      );
  const resultado = P.calcularPerformancePeriodo({
    linhas: res.linhas,
    familias: base.familias,
    competencias,
    metaDe,
  });
  if (conciliacao !== (await verificarConciliacao())) {
    throw new Error(
      "O faturamento foi atualizado durante a leitura. Consulte o período novamente.",
    );
  }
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
    ultimaAtualizacao: ultimaAtualizacao as string | null,
    diagnostico: sigilo ? null : res.diagnostico,
    resultado: sigilo ? P.sanitizarResultado(resultado) : resultado,
  };
}
