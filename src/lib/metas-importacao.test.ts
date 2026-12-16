import { describe, expect, it } from "vitest";
import {
  bloquearCadastrosDisputados,
  conteudoAssinaturaVinculos,
  itensDoLote,
  sha256,
  planejarImportacao,
  planejarVinculosDeCiclos,
  planilhaConferenciaVinculos,
  resumoBloqueios,
} from "./metas-importacao";
import type { BaseUpload } from "./newline-performance";

const base = (rows: BaseUpload["rows"], ini = "2026-01-01", fim = "2026-06-01"): BaseUpload => ({
  id: "b",
  periodo_label: "1º semestre",
  periodo_inicio: ini,
  periodo_fim: fim,
  familias: ["Perfil", "Pro Led"],
  rows,
});
const linha = (razao: string, ordem: number, status: string, cods: number[]) => ({
  razao_social: razao,
  ordem,
  vinculo: { status: status as never, cod_clientes: cods, motivo: "m" },
});
const consolidadorDe = new Map([
  [100, 100],
  [101, 100],
  [200, 200],
  [300, 300],
]);
const pf = [
  { id: "c100", codigo_erp: "100", categoria: "Gold" },
  { id: "c101", codigo_erp: "101", categoria: null },
  { id: "c200", codigo_erp: "200", categoria: "Silver" },
];

describe("importação das metas das planilhas para o módulo Metas", () => {
  it("meta mensal = meta do período ÷ meses; cadastro do consolidador no grupo; família canônica", () => {
    const p = planejarImportacao({
      base: base([
        {
          razao_social: "GRUPO A",
          categoria: null,
          ordem: 1,
          metas: { Perfil: 6000, "Pro Led": 0 },
        },
      ]),
      modalidade: "realizado",
      linhas: [linha("GRUPO A", 1, "grupo_confirmado", [100, 101])],
      clientesPF: pf,
      consolidadorDe,
      ciclosExistentes: [],
    });
    expect(p.importar).toEqual([
      {
        razao_social: "GRUPO A",
        cliente_key: "GRUPO A",
        client_id: "c100",
        categoria: "Gold",
        inicio: "2026-01-01",
        fim: "2026-06-01",
        itens: [{ familia: "PERFIL", meta_mensal: 1000 }],
      },
    ]);
  });
  it("planilha de média: valor já é mensal", () => {
    const p = planejarImportacao({
      base: base([{ razao_social: "B", categoria: null, ordem: 1, metas: { Perfil: 700 } }]),
      modalidade: "media",
      linhas: [linha("B", 1, "confirmada", [200])],
      clientesPF: pf,
      consolidadorDe,
      ciclosExistentes: [],
    });
    expect(p.importar[0].itens).toEqual([{ familia: "PERFIL", meta_mensal: 700 }]);
  });
  it("pendências: vínculo não confiável, sem cadastro, ciclo sobreposto, cadastro repetido", () => {
    const p = planejarImportacao({
      base: base([
        { razao_social: "PEND", categoria: null, ordem: 1, metas: { Perfil: 600 } },
        { razao_social: "SEMCAD", categoria: null, ordem: 2, metas: { Perfil: 600 } },
        { razao_social: "TEMCICLO", categoria: null, ordem: 3, metas: { Perfil: 600 } },
        { razao_social: "DUP1", categoria: null, ordem: 4, metas: { Perfil: 600 } },
        { razao_social: "DUP2", categoria: null, ordem: 5, metas: { Perfil: 600 } },
        { razao_social: "SEMMETA", categoria: null, ordem: 6, metas: {} },
      ]),
      modalidade: "realizado",
      linhas: [
        linha("PEND", 1, "grupo_pendente", []),
        linha("SEMCAD", 2, "confirmada", [300]),
        linha("TEMCICLO", 3, "confirmada", [200]),
        linha("DUP1", 4, "confirmada", [100]),
        linha("DUP2", 5, "confirmada", [100]),
        linha("SEMMETA", 6, "confirmada", [100]),
      ],
      clientesPF: pf.filter((c) => c.id !== "c101"),
      consolidadorDe,
      ciclosExistentes: [
        { client_id: "c200", cliente_key: "X", inicio: "2026-01-01", fim: "2026-06-01" },
      ],
    });
    expect(p.importar).toEqual([]);
    expect(p.semMeta).toBe(1);
    expect(p.pendentes.map((x) => x.razao_social).sort()).toEqual(
      ["DUP1", "DUP2", "PEND", "SEMCAD", "TEMCICLO"].sort(),
    );
  });
  it("período maior que 12 meses: ciclo com os últimos 12, meta dividida pelo período inteiro", () => {
    const p = planejarImportacao({
      base: base(
        [{ razao_social: "B", categoria: null, ordem: 1, metas: { Perfil: 1400 } }],
        "2025-12-01",
        "2026-12-01",
      ),
      modalidade: "realizado",
      linhas: [linha("B", 1, "confirmada", [200])],
      clientesPF: pf,
      consolidadorDe,
      ciclosExistentes: [],
    });
    expect(p.periodo).toEqual({
      inicio: "2026-01-01",
      fim: "2026-12-01",
      meses: 12,
      truncado: true,
    });
    expect(p.importar[0].itens[0].meta_mensal).toBe(107.69);
  });

  describe("metas existentes por competência", () => {
    const row = {
      razao_social: "B",
      categoria: null,
      ordem: 1,
      metas: { Perfil: 10000, "Pro Led": 5000 },
    };
    const julDez = {
      client_id: "c200",
      cliente_key: "OUTRO NOME",
      inicio: "2026-07-01",
      fim: "2026-12-01",
      itens: [
        { familia: "PERFIL", vigente_desde: "2026-07-01", meta_mensal: 800 },
        { familia: "PERFIL", vigente_desde: "2026-09-01", meta_mensal: 1000 },
        { familia: "DECOR STUDIO", vigente_desde: "2026-07-01", meta_mensal: 300 },
      ],
    };
    const planejar = (ciclos: Parameters<typeof planejarImportacao>[0]["ciclosExistentes"]) =>
      planejarImportacao({
        base: base([row], "2026-01-01", "2026-10-01"),
        modalidade: "realizado",
        linhas: [linha("B", 1, "confirmada", [200])],
        clientesPF: pf,
        consolidadorDe,
        ciclosExistentes: ciclos,
      });

    it("importa só jan–jun; jul–out ficam com o ciclo existente e as diferenças vão para decisão", () => {
      const p = planejar([julDez]);
      expect(p.pendentes).toEqual([]);
      expect(p.importar.map((c) => [c.inicio, c.fim])).toEqual([["2026-01-01", "2026-06-01"]]);
      expect(p.importar[0].itens).toEqual([
        { familia: "PERFIL", meta_mensal: 1000 },
        { familia: "PRO LED", meta_mensal: 500 },
      ]);
      const jul = p.divergencias
        .filter((d) => d.competencia === "2026-07-01")
        .map((d) => [d.familia, d.planilha, d.existente])
        .sort();
      expect(jul).toEqual(
        [
          ["DECOR STUDIO", null, 300],
          ["PERFIL", 1000, 800],
          ["PRO LED", 500, null],
        ].sort(),
      );
      // a partir de setembro a versão vigente de PERFIL é 1000 = planilha: sem diferença
      expect(
        p.divergencias.some((d) => d.competencia === "2026-09-01" && d.familia === "PERFIL"),
      ).toBe(false);
      expect(new Set(p.divergencias.map((d) => d.competencia))).toEqual(
        new Set(["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01"]),
      );
    });

    it("meses livres não contíguos ou em semestres diferentes viram ciclos separados", () => {
      const p = planejar([
        { client_id: "c200", cliente_key: "B", inicio: "2026-03-01", fim: "2026-04-01", itens: [] },
      ]);
      expect(p.importar.map((c) => [c.inicio, c.fim])).toEqual([
        ["2026-01-01", "2026-02-01"],
        ["2026-05-01", "2026-06-01"],
        ["2026-07-01", "2026-10-01"],
      ]);
    });

    it("período todo coberto: nada é importado e a linha fica pendente", () => {
      const p = planejar([
        { ...julDez, inicio: "2026-01-01", fim: "2026-06-01", itens: [] },
        julDez,
      ]);
      expect(p.importar).toEqual([]);
      expect(p.pendentes[0].motivo).toMatch(/todos os meses/);
    });

    it("duas linhas com o mesmo nome para o mesmo cadastro continuam pendentes", () => {
      const p = planejarImportacao({
        base: base([
          { razao_social: "JM", categoria: null, ordem: 1, metas: { Perfil: 600 } },
          { razao_social: "JM", categoria: null, ordem: 2, metas: { Perfil: 300 } },
        ]),
        modalidade: "realizado",
        linhas: [linha("JM", 1, "confirmada", [200]), linha("JM", 2, "confirmada", [200])],
        clientesPF: pf,
        consolidadorDe,
        ciclosExistentes: [],
      });
      expect(p.importar).toEqual([]);
      expect(p.pendentes).toHaveLength(2);
    });
  });

  describe("vinculação automática dos ciclos existentes (só os seguros)", () => {
    const ciclo = (
      id: string,
      key: string,
      client_id: string | null = null,
      conf: string | null = null,
    ) => ({
      id,
      client_id,
      vinculo_confirmado_em: conf,
      cliente_key: key,
      razao_social: key,
      inicio: "2026-07-01",
      fim: "2026-12-01",
    });
    const norm = (x: string) => x.trim().toUpperCase();
    const linhas = new Map([
      ["GRUPO A", linha("GRUPO A", 1, "grupo_confirmado", [100, 101])],
      ["B", linha("B", 2, "confirmada", [200])],
      ["PEND", linha("PEND", 3, "grupo_pendente", [])],
      ["AMB", linha("AMB", 5, "ambigua", [])],
      ["PROV", linha("PROV", 6, "provavel", [])],
      ["SEMCAD", linha("SEMCAD", 4, "confirmada", [300])],
      ["B FANTASIA", linha("B FANTASIA", 8, "confirmada", [200])],
    ]);
    const planejar = (ciclos: ReturnType<typeof ciclo>[]) =>
      planejarVinculosDeCiclos({
        ciclos,
        nomeDoCiclo: (c) => c.razao_social ?? c.cliente_key,
        linhaPorNome: linhas,
        normalizar: norm,
        clientesPF: [...pf, { id: "c999", codigo_erp: "999", razao_social: "X" }],
        consolidadorDe,
      });

    it("seguro: nome exato + cadastro único com ERP válido; grupo confirmado no cadastro do consolidador", () => {
      const p = planejar([ciclo("1", "GRUPO A"), ciclo("2", "B", "c200"), ciclo("3", "B")]);
      expect(p.pendentes).toEqual([]);
      const v = [...p.vincular].sort((x, y) => x.cycle_id.localeCompare(y.cycle_id));
      expect(v.map((x) => [x.cycle_id, x.client_id, x.codigo_erp, x.soConfirmar])).toEqual([
        ["1", "c100", "100", false],
        ["2", "c200", "200", true],
        ["3", "c200", "200", false],
      ]);
      expect(v[0].criterio).toBe("grupo do consolidador 100 no ERP; cadastro do próprio consolidador");
      expect(v[1].criterio).toMatch(/o ciclo já apontava para este cadastro$/);
      expect(v[2].criterio).toBe("nome exato de um único cadastro PoolFlux; código ERP 200");
    });

    it("bloqueia: grupo pendente, ambíguo, só nome Newline, sem linha, sem cadastro, outro cadastro, já confirmado", () => {
      const p = planejar([
        ciclo("1", "B", "c200", "2026-12-01T00:00:00Z"), // já confirmado: não entra
        ciclo("2", "B", "c100"),
        ciclo("3", "PEND"),
        ciclo("4", "SEMCAD"),
        ciclo("5", "NAO EXISTE"),
        ciclo("6", "AMB"),
        ciclo("7", "PROV"),
      ]);
      expect(p.vincular).toEqual([]);
      const m = Object.fromEntries(p.pendentes.map((x) => [x.cycle_id, x.motivo]));
      expect(Object.keys(m).sort()).toEqual(["2", "3", "4", "5", "6", "7"]);
      expect(m["2"]).toMatch(/ciclo aponta para outro cadastro PoolFlux/);
      expect(m["3"]).toMatch(/grupo pendente de confirmação/);
      expect(m["4"]).toMatch(/nenhum cadastro PoolFlux/);
      expect(m["5"]).toMatch(/linha não encontrada/);
      expect(m["6"]).toMatch(/ambíguo/);
      expect(m["7"]).toMatch(/só o nome coincide/);
      expect(p.pendentes.find((x) => x.cycle_id === "2")?.client_id_proposto).toBe("c200");
    });

    it("bloqueia grupo cujo cadastro não é o do consolidador", () => {
      const p = planejarVinculosDeCiclos({
        ciclos: [ciclo("1", "GRUPO A")],
        nomeDoCiclo: (c) => c.razao_social ?? c.cliente_key,
        linhaPorNome: linhas,
        normalizar: norm,
        clientesPF: pf.filter((c) => c.id !== "c100"), // só a filial 101 tem cadastro
        consolidadorDe,
      });
      expect(p.vincular).toEqual([]);
      expect(p.pendentes[0].motivo).toMatch(/próprio consolidador/);
      expect(p.pendentes[0].client_id_proposto).toBe("c101");
    });

    it("bloqueia cadastro disputado por nomes de ciclo diferentes (ou já ligado a outro nome)", () => {
      const p = planejar([ciclo("1", "B"), ciclo("2", "B FANTASIA")]);
      expect(p.vincular).toEqual([]);
      expect(p.pendentes.map((x) => x.motivo)).toEqual([
        expect.stringMatching(/disputado por 2 nomes/),
        expect.stringMatching(/disputado por 2 nomes/),
      ]);
      const q = planejar([ciclo("1", "OUTRO NOME", "c200", "2026-12-01"), ciclo("2", "B")]);
      expect(q.vincular).toEqual([]);
      expect(q.pendentes[0].motivo).toMatch(/disputado/);
    });

    it("entre representantes: mesmo cadastro com nomes diferentes deixa de ser seguro", () => {
      const a = { nome: "A", codRepresentante: 1, vinculos: planejar([ciclo("1", "B")]) };
      const b = { nome: "B", codRepresentante: 2, vinculos: planejar([ciclo("2", "B FANTASIA")]) };
      const [ra, rb] = bloquearCadastrosDisputados([a, b], norm);
      expect(ra.vinculos.vincular).toEqual([]);
      expect(rb.vinculos.pendentes[0].motivo).toMatch(/entre representantes/);
      // mesmo nome em representantes diferentes continua seguro
      const c = { ...b, vinculos: planejar([ciclo("3", "B")]) };
      expect(bloquearCadastrosDisputados([a, c], norm)[1].vinculos.vincular).toHaveLength(1);
    });

    it("prévia: resumo por motivo e planilha de conferência manual", () => {
      const v = planejar([ciclo("3", "PEND"), ciclo("4", "PEND"), ciclo("5", "NAO; EXISTE")]);
      expect(resumoBloqueios(v.pendentes)).toEqual([
        ["vínculo da linha não confiável: grupo pendente de confirmação", 2],
        ["linha não encontrada", 1],
      ]);
      const csv = planilhaConferenciaVinculos([{ nome: "Rep", codRepresentante: 9, vinculos: v }]);
      const ls = csv
        .replace(/^\uFEFF/, "")
        .trim()
        .split("\r\n");
      expect(ls).toHaveLength(4);
      expect(ls[0]).toMatch(/^representante;cod_representante;cycle_id;cliente_do_ciclo/);
      expect(ls.some((l) => l.includes('"NAO; EXISTE"'))).toBe(true);
    });
  });
  describe("concorrência do lote de vínculos", () => {
    const vinculos = {
      vincular: [
        {
          cycle_id: "c1",
          razao_social: "B",
          inicio: "2026-07-01",
          fim: "2026-12-01",
          client_id: "c200",
          soConfirmar: false,
          cadastro_razao_social: "B",
          codigo_erp: "200",
          criterio: "nome exato de um único cadastro PoolFlux; código ERP 200",
        },
      ],
      pendentes: [],
    };
    const planos = [{ representativeId: "r1", nome: "Rep", vinculos }];
    const dec = [
      {
        cod_cliente: 200,
        status: "confirmada",
        agrupamento: "individual_confirmado",
        client_id: null,
      },
      { cod_cliente: 100, status: "confirmada", agrupamento: "grupo_confirmado", client_id: null },
    ];

    it("assinatura muda com qualquer decisão de agrupamento (alterada, nova ou removida), não com a ordem", async () => {
      const a = await sha256(conteudoAssinaturaVinculos(planos, dec));
      expect(a).toMatch(/^[0-9a-f]{64}$/);
      expect(await sha256(conteudoAssinaturaVinculos(planos, [...dec].reverse()))).toBe(a);
      const alterada = [{ ...dec[0] }, { ...dec[1], agrupamento: "pendente" }];
      expect(await sha256(conteudoAssinaturaVinculos(planos, alterada))).not.toBe(a);
      const nova = [...dec, { cod_cliente: 300, status: "ambigua", agrupamento: null }];
      expect(await sha256(conteudoAssinaturaVinculos(planos, nova))).not.toBe(a);
      expect(await sha256(conteudoAssinaturaVinculos(planos, dec.slice(1)))).not.toBe(a);
      const cadastro = [{ ...dec[0], client_id: "c200" }, dec[1]];
      expect(await sha256(conteudoAssinaturaVinculos(planos, cadastro))).not.toBe(a);
    });

    it("itens do lote levam ciclo, cadastro, ERP e critério para a auditoria", () => {
      expect(itensDoLote(planos)).toEqual([
        expect.objectContaining({
          cycle_id: "c1",
          client_id: "c200",
          codigo_erp: "200",
          criterio: expect.stringContaining("nome exato"),
          representante: "Rep",
          so_confirmou: false,
        }),
      ]);
    });
  });
});
