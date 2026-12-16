import { describe, expect, it } from "vitest";
import {
  aptidaoVersaoNewline,
  compararComBase,
  modalidadeDaBase,
  montarPerformanceNewline,
  type BaseUpload,
  type ClienteNL,
  type ClientePF,
} from "./newline-performance";

const FAM = ["PERFIL", "PRO LAMP", "SISTEMAS E MÓDULOS"];
const base: BaseUpload = {
  id: "u1",
  periodo_label: "Jan a Mar 2026",
  periodo_inicio: "2026-01-01",
  periodo_fim: "2026-03-31",
  familias: FAM,
  rows: [
    {
      razao_social: "ALFA LTDA",
      categoria: "Gold",
      ordem: 1,
      metas: { PERFIL: 1000 },
      media: { PERFIL: 300 },
    },
    {
      razao_social: "GRUPO BETA",
      categoria: "Gold",
      ordem: 2,
      metas: { PERFIL: 900 },
      media: { PERFIL: 200 },
    },
    { razao_social: "GAMA", categoria: null, ordem: 3, metas: { PERFIL: 500 }, media: {} },
  ],
};
const pf: ClientePF[] = [
  { id: "a", razao_social: "ALFA LTDA", nome_fantasia: "ALFA", codigo_erp: "1" },
  { id: "b1", razao_social: "GRUPO BETA", nome_fantasia: "BETA", codigo_erp: "2" },
  { id: "g1", razao_social: "GAMA", nome_fantasia: null, codigo_erp: "4" },
  { id: "g2", razao_social: "GAMA", nome_fantasia: null, codigo_erp: "5" },
];
const nl: ClienteNL[] = [
  {
    codigo: 1,
    razao: "ALFA LTDA",
    fantasia: "ALFA",
    consolidador: 1,
    consolidador_nome: "ALFA LTDA",
    status: "A",
    categoria: "Gold",
  },
  {
    codigo: 2,
    razao: "GRUPO BETA",
    fantasia: "BETA",
    consolidador: 2,
    consolidador_nome: "GRUPO BETA",
    status: "A",
    categoria: "Gold",
  },
  {
    codigo: 3,
    razao: "BETA FILIAL",
    fantasia: "BETA",
    consolidador: 2,
    consolidador_nome: "GRUPO BETA",
    status: "I",
    categoria: "Gold",
  },
  {
    codigo: 9,
    razao: "NOVO CLIENTE",
    fantasia: null,
    consolidador: 9,
    consolidador_nome: "NOVO CLIENTE",
    status: "A",
    categoria: "Prata",
  },
];
const comp = ["2026-01-01", "2026-02-01", "2026-03-01"];
const ag = [
  { cod_cliente: 1, competencia: "2026-01-01", familia: "PERFIL" as const, valor: 450 },
  { cod_cliente: 1, competencia: "2026-02-01", familia: "PERFIL" as const, valor: 450 },
  { cod_cliente: 1, competencia: "2026-02-01", familia: null, valor: 77 },
  { cod_cliente: 2, competencia: "2026-01-01", familia: "PERFIL" as const, valor: 300 },
  { cod_cliente: 3, competencia: "2026-03-01", familia: "PERFIL" as const, valor: 300 },
  { cod_cliente: 9, competencia: "2026-03-01", familia: "SISTEMAS E MÓDULOS" as const, valor: 90 },
  { cod_cliente: 9, competencia: "2026-04-01", familia: "PERFIL" as const, valor: 999 },
  { cod_cliente: null, competencia: "2026-01-01", familia: "PERFIL" as const, valor: 5 },
];

describe("montarPerformanceNewline", () => {
  it("usa a modalidade da base e calcula média = acumulado ÷ meses", () => {
    expect(modalidadeDaBase(base)).toBe("media");
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
    });
    const alfa = r.linhas.find((l) => l.razao_social === "ALFA LTDA")!;
    expect(alfa.vinculo.status).toBe("confirmada");
    expect(alfa.media).toEqual({ PERFIL: 300 });
    const semVenda = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: [],
      clientesPF: pf,
      clientesNL: nl,
    });
    expect(semVenda.linhas.find((l) => l.razao_social === "ALFA LTDA")!.media).toEqual({
      PERFIL: 0,
    });
    expect(alfa.realizado).toEqual({});
    expect(alfa.mensal.PERFIL).toEqual({ "2026-01-01": 450, "2026-02-01": 450 });
    expect(alfa.valor_sem_familia).toBe(77);
    expect(alfa.metas).toEqual({ PERFIL: 1000 });
  });

  it("soma automaticamente o consolidador do ERP, sem decisão manual; nomes ambíguos ficam pendentes", () => {
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
    });
    const beta = r.linhas.find((l) => l.razao_social === "GRUPO BETA")!;
    expect(beta.vinculo).toMatchObject({ status: "grupo_confirmado", cod_clientes: [2, 3] });
    expect(beta.consolidador).toBe(2);
    expect(beta.media).toEqual({ PERFIL: 200 });
    // GAMA: dois cadastros PoolFlux (4 e 5) sem cadastro ERP → consolidadores distintos → ambígua.
    expect(r.linhas.find((l) => l.razao_social === "GAMA")!.vinculo.status).toBe("ambigua");
    expect(r.diagnostico.codigos_pendentes).toEqual([]);
  });

  it("decisão antiga de agrupamento (pendente ou individual) não separa o consolidador", () => {
    for (const agrupamento of ["pendente", "individual_confirmado"] as const) {
      const r = montarPerformanceNewline({
        base,
        competencias: comp,
        agregados: ag,
        clientesPF: pf,
        clientesNL: nl,
        decisoes: [{ cod_cliente: 2, status: "confirmada", agrupamento }],
      });
      const beta = r.linhas.find((l) => l.razao_social === "GRUPO BETA")!;
      expect(beta.vinculo).toMatchObject({ status: "grupo_confirmado", cod_clientes: [2, 3] });
    }
  });

  it("cadastros do mesmo consolidador com nomes diferentes caem no mesmo grupo", () => {
    const r = montarPerformanceNewline({
      base: { ...base, rows: [{ ...base.rows[1], razao_social: "BETA FILIAL" }] },
      competencias: comp,
      agregados: ag,
      clientesPF: [{ id: "f", razao_social: "BETA FILIAL", nome_fantasia: null, codigo_erp: "3" }],
      clientesNL: nl,
    });
    const linha = r.linhas.find((l) => l.razao_social === "BETA FILIAL")!;
    expect(linha.vinculo).toMatchObject({ status: "grupo_confirmado", cod_clientes: [2, 3] });
  });

  it("vendas corporativas somam no grupo e ficam identificadas à parte", () => {
    const nlCorp: ClienteNL[] = nl.map((c) =>
      c.codigo === 3 ? { ...c, categoria: "Corporativo", grupo: "Corporativo" } : c,
    );
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nlCorp,
      modalidade: "realizado",
    });
    const beta = r.linhas.find((l) => l.razao_social === "GRUPO BETA")!;
    expect(beta.realizado).toEqual({ PERFIL: 600 });
    expect(beta.corporativo).toEqual({
      cod_clientes: [3],
      realizado: { PERFIL: 300 },
      valor_sem_familia: 0,
      total: 300,
    });
    expect(r.linhas.find((l) => l.razao_social === "ALFA LTDA")!.corporativo).toBeUndefined();
    expect(r.diagnostico.total_corporativo).toBe(300);
  });

  it("cadastro ambíguo reserva o consolidador inteiro, sem soma parcial", () => {
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
      decisoes: [{ cod_cliente: 3, status: "ambigua", agrupamento: "pendente" }],
    });
    const beta = r.linhas.find((l) => l.razao_social === "GRUPO BETA")!;
    expect(beta.vinculo.status).toBe("ambigua");
    expect(r.linhas.some((l) => l.vinculo.cod_clientes.includes(2))).toBe(false);
    expect(r.diagnostico.codigos_pendentes).toEqual([2, 3]);
  });

  it("vínculo marcado explicitamente como ambíguo bloqueia o código", () => {
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
      decisoes: [{ cod_cliente: 1, status: "ambigua", agrupamento: "pendente" }],
    });
    expect(r.linhas.find((l) => l.razao_social === "ALFA LTDA")!.vinculo.status).toBe("ambigua");
  });

  it("soma o grupo confirmado pelo administrador uma única vez", () => {
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
      decisoes: [{ cod_cliente: 2, status: "confirmada", agrupamento: "grupo_confirmado" }],
    });
    const beta = r.linhas.find((l) => l.razao_social === "GRUPO BETA")!;
    expect(beta.vinculo).toMatchObject({ status: "grupo_confirmado", cod_clientes: [2, 3] });
    expect(beta.media).toEqual({ PERFIL: 200 });
    const todos = r.linhas.flatMap((l) => l.vinculo.cod_clientes);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it("acrescenta clientes faturados sem meta e separa valores fora do período, sem família e sem cliente", () => {
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
    });
    const novo = r.linhas.find((l) => l.vinculo.cod_clientes.includes(9))!;
    expect(novo.vinculo.status).toBe("confirmada_sem_meta");
    expect(novo.metas).toEqual({});
    expect(novo.media).toEqual({ "SISTEMAS E MÓDULOS": 30 });
    expect(r.diagnostico.total_newline).toBe(1672);
    expect(r.diagnostico.total_sem_familia).toBe(77);
    expect(r.diagnostico.total_sem_cliente).toBe(5);
    expect(r.diagnostico.total_atribuido).toBe(1590); // ALFA 900 + grupo BETA 600 + novo 90
  });

  it("compara célula a célula apenas linhas com vínculo confiável", () => {
    const r = montarPerformanceNewline({
      base,
      competencias: comp,
      agregados: ag,
      clientesPF: pf,
      clientesNL: nl,
    });
    const c = compararComBase(base, r);
    expect(c.total).toBe(2); // ALFA e o grupo BETA (consolidador); GAMA ambígua fica fora
    expect(c.dentro).toBe(2);
    expect(c.dif_pct).toBe(0);
  });

  it("sem realizado na planilha, compara com meta × atingimento, com folga do arredondamento", () => {
    const baseMeta = {
      id: "u",
      periodo_label: "Jan a Out",
      periodo_inicio: "2026-01-01",
      periodo_fim: "2026-10-31",
      familias: ["PERFIL", "PRO LED"],
      rows: [
        {
          razao_social: "ALFA",
          categoria: null,
          ordem: 1,
          metas: { PERFIL: 1000, "PRO LED": 2000 },
          realizado: {},
          familia_pct: { PERFIL: 0.87, "PRO LED": 0.5 },
        },
      ],
    };
    const res = {
      modalidade: "realizado",
      linhas: [
        {
          razao_social: "ALFA",
          vinculo: { status: "confirmada", cod_clientes: [1], motivo: "" },
          realizado: { PERFIL: 873, "PRO LED": 1200 },
          media: {},
        },
      ],
    } as unknown as Parameters<typeof compararComBase>[1];
    const c = compararComBase(baseMeta, res);
    expect(c.total).toBe(2);
    expect(c.celulas.find((x) => x.familia === "PERFIL")).toMatchObject({
      planilha: 870,
      ok: true,
    });
    expect(c.celulas.find((x) => x.familia === "PRO LED")).toMatchObject({
      planilha: 1000,
      ok: false,
    });
  });

  it("com atingimento em coeficiente de farol, compara a faixa e não o valor estimado", () => {
    const baseFarol = {
      id: "u",
      periodo_label: "Jan a Out",
      periodo_inicio: "2026-01-01",
      periodo_fim: "2026-10-31",
      familias: ["PERFIL", "PRO LED", "PRO LAMP"],
      rows: [
        {
          razao_social: "ALFA",
          categoria: null,
          ordem: 1,
          metas: { PERFIL: 1000, "PRO LED": 1000, "PRO LAMP": 1000 },
          realizado: {},
          familia_pct: { PERFIL: 0.95, "PRO LED": 0.25, "PRO LAMP": 1.1 },
        },
      ],
    };
    const res = {
      modalidade: "media",
      linhas: [
        {
          razao_social: "ALFA",
          vinculo: { status: "confirmada", cod_clientes: [1], motivo: "" },
          realizado: {},
          media: { PERFIL: 990, "PRO LED": 0, "PRO LAMP": 800 },
        },
      ],
    } as unknown as Parameters<typeof compararComBase>[1];
    const c = compararComBase(baseFarol, res);
    expect(c.tipo).toBe("farol");
    expect(c.dif_pct).toBeNull();
    expect(c.celulas.map((x) => [x.familia, x.ok])).toEqual([
      ["PERFIL", true],
      ["PRO LED", true],
      ["PRO LAMP", false],
    ]);
  });
});

describe("aptidaoVersaoNewline", () => {
  const diag = (pend: number) => ({ total_newline: 1000, total_codigos_pendentes: pend });
  it("farol: ≥90% das células na faixa e sem grupos pendentes → apto", () => {
    expect(
      aptidaoVersaoNewline({ tipo: "farol", total: 100, dentro_1pct: 95, dif_pct: null }, diag(0))
        .situacao,
    ).toBe("apto");
  });
  it("grupos pendentes acima de 2% → depende de agrupamentos, mesmo com conferência boa", () => {
    const a = aptidaoVersaoNewline(
      { tipo: "valor", total: 200, dentro_1pct: 198, dif_pct: 0.1 },
      diag(300),
    );
    expect(a.situacao).toBe("depende_de_agrupamentos");
    expect(a.motivos[0]).toMatch(/30% do faturamento/);
  });
  it("sem células para conferir → base insuficiente (não 'não apto')", () => {
    expect(
      aptidaoVersaoNewline({ total: 0, dentro_1pct: 0, dif_pct: null }, diag(0)).situacao,
    ).toBe("base_insuficiente");
    expect(aptidaoVersaoNewline(null, null).situacao).toBe("base_insuficiente");
  });
  it("valor: diferença acima de 3% → não apto; entre 1% e 3% → com ressalvas", () => {
    expect(
      aptidaoVersaoNewline({ tipo: "valor", total: 50, dentro_1pct: 40, dif_pct: 4 }, diag(0))
        .situacao,
    ).toBe("nao_apto");
    expect(
      aptidaoVersaoNewline({ tipo: "valor", total: 50, dentro_1pct: 48, dif_pct: 2 }, diag(0))
        .situacao,
    ).toBe("apto_com_ressalvas");
  });
});

it("atribui os quatro códigos ROVA à linha consolidada mesmo com uma filial anterior", () => {
  const membros = [
    [4832, "VILA DAS LAMPADAS LTDA"],
    [5026, "ROVA ILUMINACAO LTDA"],
    [6001, "ROVA ILUMINACAO LTDA"],
    [6003, "RV SOLUCOES EM ILUMINACAO LTDA"],
  ] as const;
  const linhas = [
    { ordem: 1, razao_social: membros[0][1], categoria: null, metas: { PERFIL: 50 } },
    { ordem: 2, razao_social: membros[1][1], categoria: null, metas: { PERFIL: 30 } },
  ];
  const r = montarPerformanceNewline({
    base: { ...base, rows: linhas },
    competencias: [comp[0]],
    clientesPF: membros.map(([codigo, razao_social]) => ({
      id: String(codigo),
      codigo_erp: String(codigo),
      razao_social,
      nome_fantasia: null,
    })),
    clientesNL: membros.map(([codigo, razao]) => ({
      codigo,
      razao,
      fantasia: null,
      consolidador: 5026,
      consolidador_nome: membros[1][1],
      status: "A",
      categoria: null,
    })),
    decisoes: [{ cod_cliente: 5026, status: "confirmada", agrupamento: "grupo_confirmado" }],
    agregados: membros.map(([cod_cliente]) => ({
      cod_cliente,
      competencia: comp[0],
      familia: "PERFIL",
      valor: 10,
    })),
  });
  expect(r.linhas).toHaveLength(2);
  expect(r.linhas[0].vinculo.status).toBe("conflito");
  expect(r.linhas[1]).toMatchObject({
    vinculo: { status: "grupo_confirmado", cod_clientes: [4832, 5026, 6001, 6003] },
    realizado: { PERFIL: 40 },
    metas: { PERFIL: 30 },
  });
  expect(r.diagnostico.total_atribuido).toBe(40);
});

it("usa o vínculo explícito pela identidade PoolFlux e não reaproveita código ambíguo", () => {
  const r = montarPerformanceNewline({
    base: {
      ...base,
      rows: [{ ordem: 1, razao_social: "CADASTRO VALIDADO", categoria: null, metas: {} }],
    },
    competencias: [comp[0]],
    clientesPF: [
      { id: "cliente", codigo_erp: null, razao_social: "CADASTRO VALIDADO", nome_fantasia: null },
    ],
    clientesNL: nl,
    decisoes: [
      { cod_cliente: 1, client_id: "cliente", status: "confirmada", agrupamento: "pendente" },
      { cod_cliente: 3, status: "ambigua", agrupamento: "pendente" },
    ],
    agregados: [1, 3].map((cod_cliente) => ({
      cod_cliente,
      competencia: comp[0],
      familia: "PERFIL",
      valor: 10,
    })),
  });
  expect(r.linhas).toHaveLength(1);
  expect(r.linhas[0].vinculo.cod_clientes).toEqual([1]);
  expect(r.diagnostico.codigos_pendentes).toEqual([3]);
});
