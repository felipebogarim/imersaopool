import { describe, expect, it } from "vitest";
import { planejarImportacao } from "./metas-importacao";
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
        { client_id: "c200", cliente_key: "X", inicio: "2026-03-01", fim: "2026-08-01" },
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
});
