import { describe, expect, it } from "vitest";
import { planejarImportacao, planejarVinculosDeCiclos, provaDoVinculo } from "./metas-importacao";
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

  describe("vínculo dos ciclos existentes ao cadastro", () => {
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
    const planejar = (ciclos: ReturnType<typeof ciclo>[]) =>
      planejarVinculosDeCiclos({
        ciclos,
        nomeDoCiclo: (c) => c.razao_social ?? c.cliente_key,
        linhaPorNome: new Map([
          ["GRUPO A", linha("GRUPO A", 1, "grupo_confirmado", [100, 101])],
          ["B", linha("B", 2, "confirmada", [200])],
          ["PEND", linha("PEND", 3, "grupo_pendente", [])],
          ["SEMCAD", linha("SEMCAD", 4, "confirmada", [300])],
        ]),
        normalizar: norm,
        clientesPF: pf,
        consolidadorDe,
      });

    it("vincula pelo código ERP da linha (cadastro do consolidador no grupo)", () => {
      const p = planejar([ciclo("1", "GRUPO A"), ciclo("2", "B", "c200")]);
      const porId = [...p.vincular].sort((x, y) => x.cycle_id.localeCompare(y.cycle_id));
      expect(porId.map((v) => [v.cycle_id, v.client_id, v.soConfirmar])).toEqual([
        ["1", "c100", false],
        ["2", "c200", true],
      ]);
      expect(p.pendentes).toEqual([]);
      // a prova sempre explicita que o ciclo se liga ao cadastro pelo nome
      expect(porId[0].prova).toMatch(/^nome idêntico ao consolidador; grupo confirmado/);
      expect(porId[1].prova).toMatch(/o ciclo já apontava para este cadastro$/);
      expect(porId[0].codigo_erp).toBe("100");
    });

    it("prova: só nome, código confirmado e cadastro individual", () => {
      expect(
        provaDoVinculo(
          { status: "confirmada", motivo: "nome → cadastro PoolFlux com código ERP único" },
          false,
        ),
      ).toBe("somente nome idêntico ao cadastro (código ERP único)");
      expect(
        provaDoVinculo(
          { status: "confirmada", motivo: "vínculo de cliente confirmado no PoolFlux" },
          false,
        ),
      ).toBe("nome idêntico ao cadastro; código confirmado no PoolFlux");
      expect(
        provaDoVinculo(
          { status: "confirmada", motivo: "consolidador 5 confirmado como cadastro individual" },
          false,
        ),
      ).toBe("nome idêntico ao consolidador; cadastro individual confirmado");
    });

    it("não toca ciclo já confirmado nem ciclo apontando para outro cadastro; sem identificação fica pendente", () => {
      const p = planejar([
        ciclo("1", "B", "c200", "2026-12-01T00:00:00Z"),
        ciclo("2", "B", "c100"),
        ciclo("3", "PEND"),
        ciclo("4", "SEMCAD"),
        ciclo("5", "NAO EXISTE"),
      ]);
      expect(p.vincular).toEqual([]);
      expect(p.pendentes.map((x) => x.motivo)).toEqual([
        "ciclo aponta para outro cadastro PoolFlux: revisar no módulo Metas",
        expect.stringContaining("linha não encontrada"),
        expect.stringContaining("vínculo da linha não confiável"),
        expect.stringContaining("nenhum cadastro PoolFlux"),
      ]);
    });
  });
});
