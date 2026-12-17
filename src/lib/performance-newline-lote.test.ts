import { describe, expect, it } from "vitest";
import {
  lerPerformanceNewlineCarteiraLote,
  lerPerformanceNewlinePeriodo,
} from "./performance-newline-periodo.server";
import { MARCA_MINIMO_MASSA } from "./metas-hierarquia";

const EMPRESA = "c86498e0-be56-4ed4-a362-6cdfbf72eff7";
const REP_NL = "11111111-1111-1111-1111-111111111111";
const REP_SIGILO = "22222222-2222-2222-2222-222222222222";
const REP_MANUAL = "33333333-3333-3333-3333-333333333333";

function criarMockDb() {
  const repMap = [
    { representative_id: REP_NL, cod_representante: 101, ativo: true },
    { representative_id: REP_SIGILO, cod_representante: 102, ativo: true },
  ];
  const syncRuns = [
    {
      id: "run-1",
      status: "sucesso",
      tipo: "manual",
      competencia_inicio: "2026-10-01",
      competencia_fim: "2026-12-01",
      cod_representante: null,
      finalizado_em: "2026-12-16T10:00:00Z",
      resultado: {
        modo: "protegido",
        meses: [{ mes: "2026-10", representantes_conciliados: [101, 102] }],
      },
    },
  ];
  const cycles = [
    {
      id: "cyc-1",
      company_id: EMPRESA,
      representative_id: REP_NL,
      client_id: "cli-1",
      vinculo_confirmado_em: "2026-10-01T00:00:00Z",
      renovado_de: null,
      cliente_key: "CLIENTE ALFA LTDA",
      razao_social: "CLIENTE ALFA LTDA",
      inicio: "2026-07-01",
      fim: "2026-12-01",
      performance_goal_items: [
        {
          id: "it-1",
          familia: "Decor Newline",
          vigente_desde: "2026-10-01",
          meta_mensal: 10000,
          origem: "gestor",
          comentario_gestor: null,
        },
        {
          id: "it-2",
          familia: "Pro LED",
          vigente_desde: "2026-10-01",
          meta_mensal: 5000,
          origem: "ia",
          comentario_gestor: null,
        },
        {
          id: "it-3",
          familia: "Perfil",
          vigente_desde: "2026-10-01",
          meta_mensal: 2000,
          origem: "ia",
          comentario_gestor: MARCA_MINIMO_MASSA,
        },
      ],
    },
    {
      id: "cyc-2",
      company_id: EMPRESA,
      representative_id: REP_SIGILO,
      client_id: "cli-2",
      vinculo_confirmado_em: "2026-10-01T00:00:00Z",
      renovado_de: null,
      cliente_key: "CLIENTE BETA LTDA",
      razao_social: "CLIENTE BETA LTDA",
      inicio: "2026-07-01",
      fim: "2026-12-01",
      performance_goal_items: [
        {
          id: "it-4",
          familia: "Decor Newline",
          vigente_desde: "2026-10-01",
          meta_mensal: 8000,
          origem: "gestor",
          comentario_gestor: null,
        },
      ],
    },
  ];

  function queryBuilder(table: string) {
    const filters: Record<string, unknown> = {};
    const inFilters: Record<string, unknown[]> = {};
    let singleMode = false;
    const qb = {
      select: () => qb,
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return qb;
      },
      in: (col: string, vals: unknown[]) => {
        inFilters[col] = vals;
        return qb;
      },
      or: () => qb,
      lte: () => qb,
      gte: () => qb,
      order: () => qb,
      limit: () => qb,
      range: () => qb,
      maybeSingle: () => {
        singleMode = true;
        return resolver();
      },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(resolver()).then(resolve),
    };

    function resolver() {
      let rows: unknown[] = [];
      if (table === "newline_rep_map") {
        rows = repMap.filter(
          (r) =>
            (!filters.representative_id || r.representative_id === filters.representative_id) &&
            (!inFilters.representative_id ||
              inFilters.representative_id.includes(r.representative_id)),
        );
      } else if (table === "newline_config") {
        rows = [{ regra_entrega_futura: "faturamento" }];
      } else if (table === "newline_sync_runs") {
        rows = syncRuns;
      } else if (table === "newline_client_links") {
        rows = [
          {
            cod_cliente: 1001,
            client_id: "cli-1",
            status: "confirmada",
            agrupamento: "individual_confirmado",
          },
          {
            cod_cliente: 1002,
            client_id: "cli-2",
            status: "confirmada",
            agrupamento: "individual_confirmado",
          },
        ];
      } else if (table === "performance_goal_cycles") {
        rows = cycles.filter(
          (c) => !filters.representative_id || c.representative_id === filters.representative_id,
        );
      }
      return { data: singleMode ? (rows[0] ?? null) : rows, error: null };
    }
    return qb;
  }

  return {
    from: (table: string) => queryBuilder(table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "newline_svc_clientes") {
        return {
          data: [
            { codigo: 1001, consolidador: 1001 },
            { codigo: 1002, consolidador: 1002 },
          ],
          error: null,
        };
      }
      if (fn === "newline_svc_clientes_pf") {
        if (args._representative_id === REP_NL) {
          return {
            data: [{ id: "cli-1", codigo_erp: "1001", razao_social: "CLIENTE ALFA LTDA" }],
            error: null,
          };
        }
        return {
          data: [{ id: "cli-2", codigo_erp: "1002", razao_social: "CLIENTE BETA LTDA" }],
          error: null,
        };
      }
      if (fn === "newline_svc_fat_agregado") {
        const cod = args._cod_representante === 101 ? 1001 : 1002;
        const comp = String(args._inicio);
        return {
          data: [
            { cod_cliente: cod, competencia: comp, familia: "Decor Newline", valor: 600000 },
            { cod_cliente: cod, competencia: comp, familia: "Pro LED", valor: 250000 },
          ],
          error: null,
        };
      }
      return { data: [], error: null };
    },
  };
}

describe("comparação funcional: consulta em lote vs. individual", () => {
  it("produz resultado idêntico por cliente, família, representante, competência e sigilo", async () => {
    const db = criarMockDb();
    const periodo = { tipo: "mes" as const, inicio: "2026-10-01", fim: "2026-10-01" };

    const [indNl, indSigilo, indManual] = await Promise.all([
      lerPerformanceNewlinePeriodo(db, EMPRESA, "equipe", { ...periodo, representativeId: REP_NL }),
      lerPerformanceNewlinePeriodo(db, EMPRESA, "leitura", {
        ...periodo,
        representativeId: REP_SIGILO,
      }),
      lerPerformanceNewlinePeriodo(db, EMPRESA, "equipe", {
        ...periodo,
        representativeId: REP_MANUAL,
      }),
    ]);

    const lote = await lerPerformanceNewlineCarteiraLote(db, EMPRESA, [
      { nivel: "equipe", entrada: { ...periodo, representativeId: REP_NL } },
      { nivel: "leitura", entrada: { ...periodo, representativeId: REP_SIGILO } },
      { nivel: "equipe", entrada: { ...periodo, representativeId: REP_MANUAL } },
    ]);

    expect(lote[REP_NL]).toEqual({ ok: true, dados: indNl });
    expect(lote[REP_SIGILO]).toEqual({ ok: true, dados: indSigilo });
    expect(lote[REP_MANUAL]).toEqual({ ok: true, dados: indManual });
  });
});
