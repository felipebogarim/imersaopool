import { describe, expect, it, vi } from "vitest";
import { calculateRepresentativeBI } from "./performance-bi-engine";
import { montarPerformanceNewline } from "./newline-performance";
import { calculateRepresentativeMetrics } from "./performance-metrics";
import type { LinhaNewline } from "./newline-performance";
import {
  calcularPerformancePeriodo,
  criarResolvedorMetas,
  sanitizarResultado,
} from "./performance-newline-periodo";
import {
  ehVersaoNewline,
  linhasBI,
  linhasExportacao,
  versaoVirtual,
  type PeriodoCalculado,
} from "./performance-newline-adaptador";
import {
  ehRunProtegida,
  executarAtualizacaoProtegida,
  mesesDaExecucao,
} from "./newline-atualizacao-protegida";
import { validarChamada } from "./newline-gateway";
import { nivelDeAcesso } from "./performance-newline-acesso";

const FAM = ["DECOR NEWLINE", "PRO LED", "PERFIL"];

function linha(p: Partial<LinhaNewline> & { razao_social: string; ordem: number }): LinhaNewline {
  return {
    categoria: "Gold",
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

// Carteira com pesos de meta bem diferentes: a média simples dos percentuais (regra antiga do BI sem
// valores) difere da fórmula oficial Σrealizado / Σmeta.
const linhas = [
  linha({
    razao_social: "Grande",
    ordem: 1,
    metas: { "PRO LED": 9000, PERFIL: 1000 },
    mensal: { "PRO LED": { "2026-01-01": 8000 }, PERFIL: { "2026-01-01": 100 } },
  }),
  linha({
    razao_social: "Pequena",
    ordem: 2,
    // PERFIL a 5000% da meta: acima do limite plausível de percentual do BI (10×)
    metas: { "DECOR NEWLINE": 500, PERFIL: 1 },
    mensal: { "DECOR NEWLINE": { "2026-01-01": 600 }, PERFIL: { "2026-01-01": 50 } },
  }),
  linha({
    razao_social: "Pendente",
    ordem: 3,
    metas: { "PRO LED": 5000 },
    vinculo: { status: "grupo_pendente", cod_clientes: [], motivo: "grupo" },
  }),
];
const base = {
  periodo_inicio: "2026-01-01",
  periodo_fim: "2026-01-31",
  modalidade: "media" as const,
  familias: FAM,
};

function calculado(sigilo: boolean): PeriodoCalculado {
  const r = calcularPerformancePeriodo({
    linhas,
    familias: FAM,
    competencias: ["2026-01-01"],
    metaDe: criarResolvedorMetas(base, [], linhas),
  });
  return {
    periodo: { tipo: "mes", inicio: "2026-01-01", fim: "2026-01-01", rotulo: "Janeiro 2026" },
    competencias: ["2026-01-01"],
    resultado: sigilo ? sanitizarResultado(r) : r,
  };
}

describe("Performance, BI e exportações no mesmo período", () => {
  it("BI e relatório dão o mesmo atingimento do painel (Σrealizado / Σmeta)", () => {
    const d = calculado(false);
    const painel = d.resultado.totais.total.atingimento as number;
    expect(painel).toBeCloseTo((8000 + 100 + 600 + 50) / (9000 + 1000 + 500 + 1), 10);
    const v = versaoVirtual("rep-1", d);
    expect(ehVersaoNewline(v.id)).toBe(true);
    expect(v.periodo_label).toBe("Janeiro 2026");
    const bi = calculateRepresentativeBI(v, linhasBI(d));
    expect(bi.atingimento_geral_ratio).toBeCloseTo(painel, 10);
    expect(bi.clientes_pendentes).toBe(1);
    const { rowsRelatorio, atingimento } = linhasExportacao(d);
    expect(atingimento.__total__).toBeCloseTo(painel, 10);
    const rel = calculateRepresentativeMetrics(
      rowsRelatorio.map((r) => ({ ...r, total_pct: r.total_pct ?? null })),
      FAM,
    );
    expect(rel.metrics.real_achievement).toBeCloseTo(painel, 10);
    // a regra antiga (média simples dos percentuais) daria outro número
    const simples = (8000 / 9000 + 100 / 1000 + 600 / 500) / 3;
    expect(Math.abs(simples - painel)).toBeGreaterThan(0.05);
  });

  it("sem valores (fora da equipe): mesmos atingimentos e faróis, nenhum valor em R$", () => {
    const cheio = calculado(false).resultado;
    const d = calculado(true);
    expect(d.resultado.totais.total.atingimento).toBeCloseTo(
      cheio.totais.total.atingimento as number,
      6,
    );
    for (const [i, l] of d.resultado.linhas.entries())
      for (const f of FAM) {
        expect(l.familias[f].farol).toBe(cheio.linhas[i].familias[f].farol);
        if (l.familias[f].atingimento !== null)
          expect(l.familias[f].atingimento).toBeCloseTo(
            cheio.linhas[i].familias[f].atingimento as number,
            6,
          );
      }
    const bi = calculateRepresentativeBI(versaoVirtual("rep-1", d), linhasBI(d));
    expect(bi.atingimento_geral_ratio).toBeCloseTo(cheio.totais.total.atingimento as number, 6);
    // BI e relatório recebem pontos relativos, nunca R$: a soma das metas é 1 milhão de pontos
    const exp = linhasExportacao(d);
    const relS = calculateRepresentativeMetrics(
      exp.rowsRelatorio.map((r) => ({ ...r, total_pct: r.total_pct ?? null })),
      FAM,
    );
    expect(relS.metrics.real_achievement).toBeCloseTo(cheio.totais.total.atingimento as number, 6);
    expect(exp.atingimento.__total__).toBeCloseTo(cheio.totais.total.atingimento as number, 6);
    expect(exp.rows.every((r) => r.realizado === null && Object.keys(r.metas).length === 0)).toBe(
      true,
    );
    expect(exp.totals.grand).toBe(0);
    // nenhuma meta em R$: a soma dos pesos da carteira é 1 milhão de pontos
    const pesos = d.resultado.linhas
      .filter((l) => !l.pendente)
      .flatMap((l) => FAM.map((f) => l.familias[f].meta ?? 0));
    expect(pesos.reduce((a, b) => a + b, 0)).toBeCloseTo(1_000_000, 0);
  });
});

describe("atualização protegida (worker)", () => {
  const run = {
    id: "00000000-0000-4000-8000-000000000001",
    company_id: "c86498e0-be56-4ed4-a362-6cdfbf72eff7",
    competencia_inicio: "2026-11-01",
    competencia_fim: "2026-12-31",
  };
  const item = (rep: number | null, v = 10) => ({ cod_representante: rep, valor_mercadoria: v });

  it("só o modo protegido pedido pela Performance usa este caminho", () => {
    expect(ehRunProtegida({ tipo: "manual", resultado: { modo: "protegido" } })).toBe(true);
    expect(ehRunProtegida({ tipo: "manual", resultado: {} })).toBe(false);
    expect(ehRunProtegida({ tipo: "automatica", resultado: { modo: "protegido" } })).toBe(false);
    expect(mesesDaExecucao("2026-11-01", "2027-01-31")).toEqual([
      ["2026-11-01", "2026-11-30"],
      ["2026-12-01", "2026-12-31"],
      ["2027-01-01", "2027-01-31"],
    ]);
  });

  it("carteira divergente fica como estava e as demais avançam (parcial)", async () => {
    const chamadas: { fn: string; rep?: unknown; n?: number }[] = [];
    const rpc = vi.fn(async (fn: string, a: Record<string, unknown>) => {
      if (fn === "newline_svc_totais")
        return [{ cod_representante: 9999, competencia: a._inicio, itens: 1, valor: 5 }];
      chamadas.push({ fn, rep: a._cod_representante, n: (a._itens as unknown[]).length });
      if ([4939, 9999].includes(Number(a._cod_representante))) {
        throw new Error("Itens ativos ausentes na origem");
      }
      return { cod_representante: a._cod_representante, inseridos: 1, alterados: 0 };
    });
    const r = await executarAtualizacaoProtegida(
      { rpc, extrairMes: async () => ({ itens: [item(4939), item(4623), item(4623)], lidas: 3 }) },
      run,
    );
    expect(r.status).toBe("parcial");
    // 3 carteiras por mês: duas da origem e a 9999 (só no banco: confere exclusão na origem)
    expect(chamadas.filter((c) => c.fn === "newline_svc_apply_month_rep")).toHaveLength(6);
    expect(chamadas.find((c) => c.rep === 9999)?.n).toBe(0);
    expect(r.resumo.itens_gravados).toBe(2);
    expect(r.resumo.itens_ausentes).toBe(0);
    expect(r.resumo.resultado.meses.map((m) => m.representantes_conciliados)).toEqual([
      [4623],
      [4623],
    ]);
    expect(r.resumo.resultado.divergencias).toEqual([
      {
        mes: "2026-11",
        div: [4939, 9999].map((rep) => ({ rep, motivo: "Itens ativos ausentes na origem" })),
      },
      {
        mes: "2026-12",
        div: [4939, 9999].map((rep) => ({ rep, motivo: "Itens ativos ausentes na origem" })),
      },
    ]);
  });

  it("tudo conferido: sucesso; origem ilegível: dados mantidos e erro/parcial", async () => {
    const ok = vi.fn(async (fn: string, a: Record<string, unknown>) =>
      fn === "newline_svc_totais"
        ? []
        : { cod_representante: a._cod_representante, inseridos: 0, alterados: 2 },
    );
    const r = await executarAtualizacaoProtegida(
      { rpc: ok, extrairMes: async () => ({ itens: [item(1)], lidas: 1 }) },
      run,
    );
    expect(r.status).toBe("sucesso");
    expect(r.resumo.itens_alterados).toBe(4);
    const falha = await executarAtualizacaoProtegida(
      { rpc: ok, extrairMes: async () => Promise.reject(new Error("ECONNRESET")) },
      run,
    );
    expect(falha.status).toBe("erro");
    expect(falha.resumo.erros[0]).toMatch(/dados anteriores mantidos/);
    let n = 0;
    const meio = await executarAtualizacaoProtegida(
      {
        rpc: ok,
        extrairMes: async () =>
          n++ === 0 ? { itens: [item(null)], lidas: 1 } : { itens: [], lidas: 0 },
      },
      run,
    );
    expect(meio.status).toBe("parcial");
    expect(meio.resumo.erros[0]).toMatch(/sem representante/);
  });

  it("o canal do worker aceita a aplicação por carteira e recusa argumentos fora do formato", () => {
    const ok = validarChamada({
      fn: "newline_svc_apply_month_rep",
      args: {
        _run: run.id,
        _company: run.company_id,
        _inicio: "2026-11-01",
        _fim: "2026-11-30",
        _cod_representante: 4939,
        _itens: [],
      },
    });
    expect(ok.ok).toBe(true);
    const ruim = validarChamada({
      fn: "newline_svc_apply_month_rep",
      args: {
        _run: run.id,
        _company: run.company_id,
        _inicio: "2026-11-01",
        _fim: "2026-11-30",
        _itens: [],
      },
    });
    expect(ruim.ok).toBe(false);
  });
});

describe("permissões da Performance Newline", () => {
  const rep = { company_id: "emp-1", user_id: "u-rep" };
  it("administração e gestão: valores e botão; outros da empresa: só leitura", () => {
    expect(nivelDeAcesso({ equipe: true, externo: false, empresa: "emp-1" }, rep, "u-g")).toBe(
      "equipe",
    );
    expect(nivelDeAcesso({ equipe: false, externo: false, empresa: "emp-1" }, rep, "u-x")).toBe(
      "leitura",
    );
  });
  it("representante externo só vê a própria carteira, sem valores", () => {
    expect(nivelDeAcesso({ equipe: false, externo: true, empresa: null }, rep, "u-rep")).toBe(
      "leitura",
    );
    expect(() =>
      nivelDeAcesso({ equipe: false, externo: true, empresa: null }, rep, "u-outro"),
    ).toThrow("Acesso negado");
    // mesmo com papel de gestor marcado, o vínculo externo prevalece
    expect(nivelDeAcesso({ equipe: true, externo: true, empresa: "emp-1" }, rep, "u-rep")).toBe(
      "leitura",
    );
  });
  it("outra empresa ou sem empresa selecionada: recusado", () => {
    expect(() =>
      nivelDeAcesso({ equipe: true, externo: false, empresa: "emp-2" }, rep, "u-g"),
    ).toThrow();
    expect(() =>
      nivelDeAcesso({ equipe: true, externo: false, empresa: null }, rep, "u-g"),
    ).toThrow();
  });
});

describe("decisões de agrupamento refletidas no período (caso ROVA, Norberto)", () => {
  const membros = [
    [4832, "VILA DAS LAMPADAS LTDA"],
    [5026, "ROVA ILUMINACAO LTDA"],
    [6001, "ROVA ILUMINACAO LTDA"],
    [6003, "RV SOLUCOES EM ILUMINACAO LTDA"],
  ] as const;
  const comps = ["2026-01-01", "2026-02-01"];
  const baseRova = {
    id: "b",
    periodo_label: "Jan-Fev 2026",
    periodo_inicio: "2026-01-01",
    periodo_fim: "2026-02-28",
    familias: ["PERFIL"],
    rows: [
      { ordem: 1, razao_social: "ROVA ILUMINACAO LTDA", categoria: null, metas: { PERFIL: 100 } },
    ],
  };
  function periodo(agrupamento: "grupo_confirmado" | "pendente") {
    const res = montarPerformanceNewline({
      base: baseRova,
      competencias: comps,
      clientesPF: [],
      clientesNL: membros.map(([codigo, razao]) => ({
        codigo,
        razao,
        fantasia: null,
        consolidador: 5026,
        consolidador_nome: "ROVA ILUMINACAO LTDA",
        status: "A",
        categoria: null,
      })),
      decisoes: [{ cod_cliente: 5026, status: "confirmada", agrupamento }],
      agregados: membros.flatMap(([cod_cliente]) =>
        comps.map((competencia) => ({ cod_cliente, competencia, familia: "PERFIL", valor: 25 })),
      ),
      modalidade: "media",
    });
    const r = calcularPerformancePeriodo({
      linhas: res.linhas,
      familias: ["PERFIL"],
      competencias: comps,
      metaDe: criarResolvedorMetas(
        { ...baseRova, modalidade: "media", familias: ["PERFIL"] },
        [],
        res.linhas,
      ),
    });
    return {
      periodo: {
        tipo: "personalizado" as const,
        inicio: comps[0],
        fim: comps[1],
        rotulo: "Jan-Fev",
      },
      competencias: comps,
      resultado: r,
    };
  }

  it("grupo confirmado: os quatro códigos somam na linha consolidada em todas as telas", () => {
    const d = periodo("grupo_confirmado");
    const l = d.resultado.linhas[0];
    expect(l.pendente).toBe(false);
    expect(l.total.realizado).toBe(200); // 4 códigos × 2 meses × 25
    expect(l.total.atingimento).toBeCloseTo(1, 10); // meta média 100/mês × 2 meses
    const bi = calculateRepresentativeBI(versaoVirtual("norberto", d), linhasBI(d));
    expect(bi.atingimento_geral_ratio).toBeCloseTo(1, 10);
    expect(linhasExportacao(d).rows).toHaveLength(1);
  });

  it("sem decisão manual (pendente): o consolidador do ERP soma o grupo do mesmo jeito", () => {
    const d = periodo("pendente");
    expect(d.resultado.linhas[0].pendente).toBe(false);
    expect(d.resultado.linhas[0].total.realizado).toBe(200);
    expect(d.resultado.clientes_pendentes).toBe(0);
    expect(linhasExportacao(d).rows).toHaveLength(1);
  });

  it("sem acesso financeiro: a resposta não carrega nenhum valor em R$", () => {
    const d = periodo("grupo_confirmado");
    const s = sanitizarResultado(d.resultado);
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/"realizado":200\b/);
    expect(s.linhas[0].total.meta).toBeCloseTo(1_000_000, 0);
    expect(s.linhas[0].valor_sem_familia).toBe(0);
  });
});

describe("vendas corporativas no período (consolidador do ERP)", () => {
  const comps = ["2026-01-01"];
  const clientesNL = [
    {
      codigo: 10,
      razao: "LOJA MATRIZ",
      fantasia: null,
      consolidador: 10,
      consolidador_nome: "LOJA MATRIZ",
      status: "A",
      categoria: "Gold",
    },
    {
      codigo: 11,
      razao: "HOTEL CLIENTE",
      fantasia: null,
      consolidador: 10,
      consolidador_nome: "LOJA MATRIZ",
      status: "A",
      categoria: "Corporativo",
    },
  ];
  const base = {
    id: "b",
    periodo_label: "Jan 2026",
    periodo_inicio: "2026-01-01",
    periodo_fim: "2026-01-31",
    familias: ["PERFIL"],
    rows: [{ ordem: 1, razao_social: "LOJA MATRIZ", categoria: null, metas: { PERFIL: 100 } }],
  };
  function periodo() {
    const res = montarPerformanceNewline({
      base,
      competencias: comps,
      clientesPF: [],
      clientesNL,
      agregados: [
        { cod_cliente: 10, competencia: comps[0], familia: "PERFIL", valor: 70 },
        { cod_cliente: 11, competencia: comps[0], familia: "PERFIL", valor: 30 },
      ],
      modalidade: "realizado",
    });
    return calcularPerformancePeriodo({
      linhas: res.linhas,
      familias: ["PERFIL"],
      competencias: comps,
      metaDe: criarResolvedorMetas(
        { ...base, modalidade: "realizado", familias: ["PERFIL"] },
        [],
        res.linhas,
      ),
    });
  }

  it("o total do grupo inclui o corporativo, identificado à parte", () => {
    const l = periodo().linhas[0];
    expect(l.total.realizado).toBe(100);
    expect(l.consolidador).toBe(10);
    expect(l.corporativo).toMatchObject({
      cod_clientes: [11],
      total: 30,
      realizado: { PERFIL: 30 },
    });
  });

  it("sem acesso a R$, a parte corporativa não é enviada", () => {
    const s = sanitizarResultado(periodo());
    expect(s.linhas[0].corporativo).toBeUndefined();
    expect(JSON.stringify(s)).not.toMatch(/"total":30\b/);
  });
});
