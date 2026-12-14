import { describe, expect, it } from "vitest";
import { calculateClientBI } from "./performance-bi-engine";
import type { LinhaNewline } from "./newline-performance";
import { linhasBI, versaoVirtual, type PeriodoCalculado } from "./performance-newline-adaptador";
import {
  calcularPerformancePeriodo,
  competenciasDoPeriodo,
  criarResolvedorMetas,
  sanitizarResultado,
} from "./performance-newline-periodo";
import {
  baseMetasDaLinha,
  baseMetasDosPeriodos,
  casarCliente,
  linhaDoCliente,
  metaDoPeriodo,
  periodosDosMeses,
  situacaoDoCliente,
} from "./performance-newline-metas";
import { aplicarNewlineNoBiMetas } from "@/components/performance-metas/use-metas-newline";
import { buildMetasBiFacts, type MetasBiBackendRow } from "./performance-metas-bi";
import { mediaMensalCompras } from "./performance-media-cliente";
import { resolveClientCommercialData } from "./client-commercial-resolver";
import type { ClienteNewline } from "./performance-newline-cliente";

const FAM = ["DECOR NEWLINE", "PERFIL"];
const COMPS = competenciasDoPeriodo("2026-01-01", "2026-10-01");

function linha(p: Partial<LinhaNewline> & { razao_social: string; ordem: number }): LinhaNewline {
  return {
    categoria: "Black",
    metas: {},
    total_meta: null,
    realizado: {},
    media: {},
    mensal: {},
    valor_sem_familia: 0,
    vinculo: { status: "confirmada", cod_clientes: [p.ordem], motivo: "" },
    ...p,
  };
}
const mensal = (v: number) => Object.fromEntries(COMPS.map((c) => [c, v]));

// ROVA: agrupamento confirmado no consolidador 5026 (4832, 5026, 6001, 6003), meta da planilha
// no período inteiro (modalidade "realizado": meta do período distribuída pelos 10 meses).
const ROVA = linha({
  razao_social: "ROVA ILUMINACAO LTDA",
  ordem: 25,
  metas: { "DECOR NEWLINE": 8000, PERFIL: 7000 },
  mensal: { "DECOR NEWLINE": mensal(1000), PERFIL: mensal(50) },
  vinculo: { status: "grupo_confirmado", cod_clientes: [5026, 4832, 6001, 6003], motivo: "" },
});
const PENDENTE = linha({
  razao_social: "CLIENTE PENDENTE LTDA",
  ordem: 26,
  metas: { "DECOR NEWLINE": 1000 },
  mensal: {},
  vinculo: {
    status: "grupo_pendente",
    cod_clientes: [7001, 7002],
    motivo: "agrupamento a decidir",
  },
});
const SEM_META = linha({
  razao_social: "SEM META LTDA",
  ordem: 27,
  mensal: { PERFIL: mensal(10) },
  vinculo: { status: "confirmada_sem_meta", cod_clientes: [8001], motivo: "sem linha no upload" },
});

function periodo(sigilo = false): PeriodoCalculado {
  const linhas = [ROVA, PENDENTE, SEM_META];
  const metaDe = criarResolvedorMetas(
    { periodo_inicio: COMPS[0], periodo_fim: COMPS[9], modalidade: "realizado", familias: FAM },
    [],
    linhas,
  );
  const r = calcularPerformancePeriodo({ linhas, familias: FAM, competencias: COMPS, metaDe });
  return {
    periodo: {
      tipo: "personalizado",
      inicio: COMPS[0],
      fim: COMPS[9],
      rotulo: "Janeiro a Outubro 2026",
    },
    competencias: COMPS,
    resultado: sigilo ? sanitizarResultado(r) : r,
  };
}

describe("cliente na Performance Newline por período", () => {
  it("qualquer código do agrupamento confirmado leva à linha do consolidador", () => {
    const { linhas } = periodo().resultado;
    for (const cod of [4832, 5026, 6001, "6003"]) {
      const a = linhaDoCliente(linhas, {
        codigoErp: cod,
        razaoSocial: "RV SOLUCOES EM ILUMINACAO",
      });
      expect(a?.linha.razao_social).toBe("ROVA ILUMINACAO LTDA");
      expect(a?.criterio).toBe("codigo");
    }
  });

  it("sem código, casa pela razão social e depois pelo nome; não escolhe entre homônimos", () => {
    const { linhas } = periodo().resultado;
    expect(linhaDoCliente(linhas, { razaoSocial: " rova iluminacao ltda " })?.criterio).toBe(
      "razao_social",
    );
    expect(linhaDoCliente(linhas, { razaoSocial: "Rova Iluminação" })?.criterio).toBe("nome");
    const dup = [...linhas, { ...linhas[0], ordem: 99, cod_clientes: [1] }];
    expect(linhaDoCliente(dup, { razaoSocial: "ROVA ILUMINACAO LTDA" })).toBeNull();
    expect(linhaDoCliente(linhas, { codigoErp: 123456, razaoSocial: "OUTRO" })).toBeNull();
  });

  it("homônimos (caso ILLUMIZE): o código distingue; sem código, ambíguo, nunca pela posição", () => {
    const { linhas } = periodo().resultado;
    // linha da planilha-base sem vínculo (ambígua) + linha do cadastro 7788 confirmada sem meta
    const base = { ...linhas[1], razao_social: "ILLUMIZE LTDA", ordem: 50, cod_clientes: [] };
    const nova = { ...linhas[2], razao_social: "ILLUMIZE LTDA", ordem: 71, cod_clientes: [7788] };
    const dup = [...linhas, base, nova];
    const porCodigo = casarCliente(dup, { codigoErp: "7788", razaoSocial: "ILLUMIZE LTDA" });
    expect(porCodigo).toMatchObject({ criterio: "codigo", linha: { ordem: 71 } });
    // os códigos já resolvidos (gráfico por família) levam à mesma linha do indicador geral
    expect(casarCliente(dup, { codigos: [7788], razaoSocial: "ILLUMIZE LTDA" })?.linha).toBe(nova);
    const semCodigo = casarCliente(dup, { razaoSocial: "ILLUMIZE LTDA" });
    expect(semCodigo).toEqual({ linha: null, homonimas: 2 });
    expect(situacaoDoCliente(null, "Jan", 2)).toMatchObject({ tipo: "ambiguo" });
    // a mesma regra nas linhas do BI (formato do gráfico), que carregam os códigos do vínculo
    const rows = [
      { razao_social: "ILLUMIZE LTDA", ordem: 50, cod_clientes: [] },
      { razao_social: "ILLUMIZE LTDA", ordem: 71, cod_clientes: [7788] },
    ];
    expect(linhaDoCliente(rows, { codigos: [7788], razaoSocial: "ILLUMIZE LTDA" })?.linha).toBe(
      rows[1],
    );
    expect(linhaDoCliente(rows, { razaoSocial: "ILLUMIZE LTDA" })).toBeNull();
  });

  it("linhas do BI levam os códigos do vínculo (agrupamento confirmado)", () => {
    const rows = linhasBI(periodo());
    expect(rows[0].cod_clientes).toEqual([5026, 4832, 6001, 6003]);
  });

  it("indicador geral = atingimento do período (Σrealizado/Σmeta), o mesmo do BI e do gráfico", () => {
    const d = periodo();
    const l = linhaDoCliente(d.resultado.linhas, { codigoErp: 5026 })!.linha;
    // 10 × (1000 + 50) / (8000 + 7000)
    expect(l.total.atingimento).toBeCloseTo(10500 / 15000, 10);
    const row = linhasBI(d).find((r) => r.ordem === l.ordem)!;
    const bi = calculateClientBI(versaoVirtual("rep", d), row);
    expect(bi.atingimento_geral_ratio).toBeCloseTo(l.total.atingimento!, 10);
    expect(situacaoDoCliente(l, "Janeiro a Outubro 2026")).toEqual({ tipo: "ok" });
  });

  it("separa vínculo pendente, ausência de meta e cliente fora da carteira", () => {
    const { linhas } = periodo().resultado;
    const rot = "Janeiro a Outubro 2026";
    expect(situacaoDoCliente(linhas[1], rot)).toMatchObject({ tipo: "pendente" });
    // a linha pendente não tem faturamento atribuído; o 0% do motor não é atingimento real
    expect(linhas[1].pendente).toBe(true);
    expect(situacaoDoCliente(linhas[2], rot)).toMatchObject({ tipo: "sem_meta" });
    expect(situacaoDoCliente(null, rot)).toMatchObject({ tipo: "fora_da_carteira" });
  });

  it("base de Metas: média mensal do faturamento oficial e atingimento só com meta válida", () => {
    const d = periodo();
    const [rova, pend, semMeta] = d.resultado.linhas;
    const b = baseMetasDaLinha(d.resultado, rova)!;
    expect(b.media).toEqual({ "DECOR NEWLINE": 1000, PERFIL: 50 });
    expect(b.metas).toEqual({ "DECOR NEWLINE": 800, PERFIL: 700 });
    expect(b.familia_pct["DECOR NEWLINE"]).toBeCloseTo(10000 / 8000, 10);
    expect(mediaMensalCompras(b).total).toBe(1050);
    // pendente não vira faturamento zero
    expect(baseMetasDaLinha(d.resultado, pend)).toBeNull();
    // sem meta: faturamento aparece, atingimento não
    const s = baseMetasDaLinha(d.resultado, semMeta)!;
    expect(s.media.PERFIL).toBe(10);
    expect(s.realizado.PERFIL).toBe(100);
    expect(s.familia_pct).toEqual({});
  });

  it("sigilo: só percentuais, nenhum valor em R$", () => {
    const d = periodo(true);
    const b = baseMetasDaLinha(d.resultado, d.resultado.linhas[0])!;
    expect(b.media).toEqual({});
    expect(b.realizado).toEqual({});
    expect(b.metas).toEqual({});
    expect(b.familia_pct["DECOR NEWLINE"]).toBeCloseTo(1.25, 10);
    const g = metaDoPeriodo(d.resultado, d.resultado.linhas[0], "Jan a Out")!;
    expect(g.metaMensal).toBeNull();
    expect(g.realizadoMensal).toBeNull();
    expect(g.atingimento).toBeCloseTo(0.7, 10);
  });

  it("gauge: meta e realizado do período (meta válida de cada mês), não a meta vigente", () => {
    const d = periodo();
    const [rova, pend, semMeta] = d.resultado.linhas;
    const g = metaDoPeriodo(d.resultado, rova, "Janeiro a Outubro 2026")!;
    // planilha-base: 15.000 no período ÷ 10 meses; realizado com meta: 10.500 ÷ 10
    expect(g).toMatchObject({ meses: 10, metaMensal: 1500, realizadoMensal: 1050 });
    expect(g.atingimento).toBeCloseTo(0.7, 10);
    expect(g.realizadoMensal! / g.metaMensal!).toBeCloseTo(g.atingimento, 10);
    expect(metaDoPeriodo(d.resultado, pend, "x")).toBeNull();
    expect(metaDoPeriodo(d.resultado, semMeta, "x")).toBeNull();
  });

  it("ROVA real (Jan–Out/2026): R$ 19.712,33 de R$ 41.000/mês = 48,08%", () => {
    const n = COMPS.length;
    const l = {
      ...periodo().resultado.linhas[0],
      total: {
        meta: 41000 * n,
        realizado: 197123.3,
        realizado_com_meta: 197123.3,
        atingimento: 197123.3 / (41000 * n),
        farol: null,
      },
    } as (typeof periodo extends () => infer R ? R : never)["resultado"]["linhas"][number];
    const g = metaDoPeriodo({ competencias: COMPS }, l, "Janeiro a Outubro 2026")!;
    expect(g.metaMensal).toBe(41000);
    expect(g.realizadoMensal).toBe(19712.33);
    expect((g.atingimento * 100).toFixed(2)).toBe("48.08");
  });
});

describe("Visão Imersão 2: resolvedor comercial com fonte Newline", () => {
  const cliente = {
    id: "cli-6003",
    razao_social: "RV SOLUCOES EM ILUMINACAO LTDA",
    nome_fantasia: "ROVA",
    categoria: "Black",
    representative_id: "rep-norberto",
    codigo_erp: "6003",
  };
  const sb = {
    from: (t: string) => {
      if (t !== "clients") throw new Error(`não deveria ler ${t} (snapshot/versão)`);
      return { select: () => ({ eq: () => ({ single: async () => ({ data: cliente }) }) }) };
    },
  } as never;

  function busca(d: PeriodoCalculado) {
    return async (_rep: string, alvo: Parameters<typeof linhaDoCliente>[1]) => {
      const a = linhaDoCliente(d.resultado.linhas, alvo);
      const rows = linhasBI(d);
      return {
        dados: { periodo: d.periodo, resultado: d.resultado },
        linha: a?.linha ?? null,
        criterio: a?.criterio ?? null,
        situacao: situacaoDoCliente(a?.linha ?? null, d.periodo.rotulo),
        versao: versaoVirtual("rep-norberto", d),
        row: a ? rows[d.resultado.linhas.indexOf(a.linha)] : null,
      } as unknown as ClienteNewline;
    };
  }

  it("ROVA: indicador geral resolvido pelo vínculo comercial, com a mesma linha do gráfico", async () => {
    const d = periodo();
    const r = await resolveClientCommercialData("cli-6003", {
      customSupabase: sb,
      newline: busca(d),
    });
    expect(r.status).toBe("linked");
    if (r.status !== "linked") return;
    expect(r.source).toBe("newline_periodo");
    expect(r.razaoSocial).toBe("ROVA ILUMINACAO LTDA");
    expect(r.geralPct).toBeCloseTo(70, 8);
    expect(r.pendencia).toBeNull();
    expect(r.periodoLabel).toBe("Janeiro a Outubro 2026");
    expect(r.familias.map((f) => f.familia).sort()).toEqual(["DECOR NEWLINE", "PERFIL"]);
    // o gráfico recebe a identificação da linha (código do cadastro e códigos do agrupamento)
    expect(r.codigoErp).toBe("6003");
    expect(r.codigosNewline).toEqual([5026, 4832, 6001, 6003]);
  });

  it("pendência real: mostra a causa em vez de 'Aguardando vínculo'", async () => {
    const d = periodo();
    const r = await resolveClientCommercialData("cli-6003", {
      customSupabase: sb,
      newline: async (rep, alvo) =>
        busca(d)(rep, { ...alvo, codigoErp: 7001, razaoSocial: "CLIENTE PENDENTE LTDA" }),
    });
    expect(r.status === "linked" && r.geralPct).toBeNull();
    expect(r.status === "linked" && r.pendencia).toMatch(/Vínculo Newline pendente/);
  });

  // Produção: os cadastros da ROVA (4832, 5026, 6001, 6003) vieram do ERP sem representative_id; o
  // representante só é conhecido pelo cod_representante 4623 no vínculo aprovado (newline_rep_map).
  const semRep = {
    from: (t: string) => {
      if (t !== "clients") throw new Error(`não deveria ler ${t} (busca por nome nas planilhas)`);
      const data = { ...cliente, representative_id: null };
      return { select: () => ({ eq: () => ({ single: async () => ({ data }) }) }) };
    },
  } as never;

  it("cadastro sem representative_id: representante pelo código ERP, mesma linha do consolidador", async () => {
    const d = periodo();
    const pedidos: string[] = [];
    const r = await resolveClientCommercialData("cli-6003", {
      customSupabase: semRep,
      representanteDoCodigo: async (id) => (pedidos.push(id), "rep-norberto"),
      newline: async (rep, alvo) => {
        expect(rep).toBe("rep-norberto");
        return busca(d)(rep, alvo);
      },
    });
    expect(pedidos).toEqual(["cli-6003"]);
    expect(r.status === "linked" && r.source).toBe("newline_periodo");
    expect(r.status === "linked" && r.representativeId).toBe("rep-norberto");
    expect(r.status === "linked" && r.geralPct).toBeCloseTo(70, 8);
    expect(r.status === "linked" && r.codigosNewline).toEqual([5026, 4832, 6001, 6003]);
  });

  it("cadastro com representative_id não consulta o vínculo pelo código", async () => {
    const d = periodo();
    const r = await resolveClientCommercialData("cli-6003", {
      customSupabase: sb,
      representanteDoCodigo: async () => {
        throw new Error("não deveria consultar");
      },
      newline: busca(d),
    });
    expect(r.status === "linked" && r.source).toBe("newline_periodo");
  });

  it("falha ao identificar o representante aparece, sem cair na busca por nome", async () => {
    const r = await resolveClientCommercialData("cli-6003", {
      customSupabase: semRep,
      representanteDoCodigo: async () => {
        throw new Error("Acesso negado");
      },
      newline: async () => {
        throw new Error("não deveria consultar");
      },
    });
    expect(r.status === "linked" && r.geralPct).toBeNull();
    expect(r.status === "linked" && r.pendencia).toBe(
      "Falha ao identificar o representante do cliente: Acesso negado",
    );
  });

  it("falha de integração é diferente de ausência de dados", async () => {
    const r = await resolveClientCommercialData("cli-6003", {
      customSupabase: sb,
      newline: async () => {
        throw new Error("timeout");
      },
    });
    expect(r.status === "linked" && r.pendencia).toBe(
      "Falha ao consultar a Performance Newline: timeout",
    );
  });
});

describe("BI Metas com fonte Newline", () => {
  it("meses escolhidos viram períodos contíguos, sem meses futuros", () => {
    expect(periodosDosMeses(["2026-03-01", "2026-01-01", "2026-02-01"], "2026-12-01")).toEqual([
      { tipo: "personalizado", inicio: "2026-01-01", fim: "2026-03-01" },
    ]);
    expect(periodosDosMeses(["2026-01-01", "2026-03-01"], "2026-12-01")).toHaveLength(2);
    expect(periodosDosMeses(["2026-11-01", "2026-12-01", "2027-01-01"], "2026-12-01")).toEqual([
      { tipo: "personalizado", inicio: "2026-11-01", fim: "2026-12-01" },
    ]);
  });

  it("preserva o total do BI Metas e exclui meses futuros do denominador da média", () => {
    const d = periodo();
    const b = baseMetasDosPeriodos([d.resultado], { razaoSocial: "ROVA ILUMINACAO LTDA" }, 10)!;
    expect(b.media["DECOR NEWLINE"]).toBe(1000);
    // 12 meses escolhidos, 10 competências efetivas: média mensal de 1.000.
    const b12 = baseMetasDosPeriodos([d.resultado], { razaoSocial: "ROVA ILUMINACAO LTDA" }, 12)!;
    expect(b12.realizado["DECOR NEWLINE"]).toBe(10000);
    expect(b12.media["DECOR NEWLINE"]).toBe(1000);
    // A mesma competência não pode ser contada duas vezes.
    expect(baseMetasDosPeriodos(
      [d.resultado, d.resultado],
      { razaoSocial: "ROVA ILUMINACAO LTDA" },
      20,
    )).toBeNull();
    // pendente, fora da carteira e sigilo: sem base
    expect(
      baseMetasDosPeriodos([d.resultado], { razaoSocial: "CLIENTE PENDENTE LTDA" }, 10),
    ).toBeNull();
    expect(baseMetasDosPeriodos([d.resultado], { razaoSocial: "NAO EXISTE" }, 10)).toBeNull();
    expect(
      baseMetasDosPeriodos([periodo(true).resultado], { razaoSocial: "ROVA ILUMINACAO LTDA" }, 10),
    ).toBeNull();
  });

  it("troca a base da versão pela do motor só nos representantes Newline", () => {
    const d = periodo();
    const versao = { "DECOR NEWLINE": 999999 };
    const back = (row_id: string): MetasBiBackendRow => ({
      row_id,
      representative_id: null,
      rep_regiao: null,
      cliente_regiao: null,
      cliente_uf: null,
      cliente_cidade: null,
      ciclo_inicio: null,
      ciclo_fim: null,
      metas: {},
      realizado: {},
      media: versao,
      familia_pct: {},
      items: [],
    });
    const clientes = [
      {
        id: "r-rova",
        repId: "rep-nl",
        razao_social: "ROVA ILUMINACAO LTDA",
        repName: "Norberto",
        categoria: "Black",
      },
      {
        id: "r-pend",
        repId: "rep-nl",
        razao_social: "CLIENTE PENDENTE LTDA",
        repName: "Norberto",
        categoria: "Black",
      },
      {
        id: "r-xls",
        repId: "rep-xls",
        razao_social: "EXCEL LTDA",
        repName: "Outro",
        categoria: "Gold",
      },
    ];
    const porRep = new Map([
      ["rep-nl", { repId: "rep-nl", dados: [d as never], rotulo: d.periodo.rotulo }],
    ]);
    const out = aplicarNewlineNoBiMetas(
      clientes.map((c) => back(c.id)),
      clientes,
      porRep,
      10,
    );
    expect(out[0].media).toEqual({ "DECOR NEWLINE": 1000, PERFIL: 50 });
    expect(out[1].media).toEqual({}); // pendente: sem realizado, nunca o da versão
    expect(out[2].media).toBe(versao); // Excel preservado
    const meses = COMPS;
    const facts = buildMetasBiFacts(clientes, out, meses).filter(
      (f) => f.rowId === "r-rova" && f.familia === "DECOR NEWLINE",
    );
    expect(facts[0].realizado).toBe(10000);
  });
});
