import { describe, expect, it } from "vitest";
import { categoriaErpDosCodigos, resolverCategoriaOficial } from "./categoria-oficial-fonte";
import { montarPerformanceNewline, type BaseUpload } from "./newline-performance";

// Cadastro ERP real da ROVA (consolidador 5026): todas as lojas Black.
const ROVA_NL = [
  {
    codigo: 5026,
    razao: "ROVA ILUMINACAO LTDA",
    fantasia: "ROVA ILUMINACAO",
    consolidador: 5026,
    consolidador_nome: "ROVA ILUMINACAO LTDA",
    status: "A",
    categoria: "Black",
  },
  {
    codigo: 6003,
    razao: "RV SOLUCOES EM ILUMINACAO LTDA",
    fantasia: "ROVA",
    consolidador: 5026,
    consolidador_nome: "ROVA ILUMINACAO LTDA",
    status: "A",
    categoria: "Black",
  },
  {
    codigo: 4832,
    razao: "VILA DAS LAMPADAS LTDA",
    fantasia: "VILA DAS LAMPADAS",
    consolidador: 5026,
    consolidador_nome: "ROVA ILUMINACAO LTDA",
    status: "A",
    categoria: "Black",
  },
  {
    codigo: 77,
    razao: "OUTRO",
    fantasia: null,
    consolidador: 77,
    consolidador_nome: "OUTRO",
    status: "A",
    categoria: "Silver",
  },
];

describe("categoria oficial: fonte única", () => {
  it("ROVA é Black pelo cadastro ERP, mesmo com cadastro PoolFlux e planilha dizendo Gold", () => {
    const r = resolverCategoriaOficial({
      erp: categoriaErpDosCodigos(ROVA_NL, [5026, 6003, 4832]),
      cadastro: "Gold",
      planilha: "Gold",
    });
    expect(r.categoria).toBe("Black");
    expect(r.fonte).toBe("cadastro_erp");
    expect(r.divergencias).toEqual([
      { fonte: "cadastro_poolflux", categoria: "Gold" },
      { fonte: "planilha", categoria: "Gold" },
    ]);
  });

  it("precedência: histórico > ERP > cadastro PoolFlux; planilha nunca decide", () => {
    expect(
      resolverCategoriaOficial({ historico: "Gold", erp: "Black", cadastro: "Silver" }),
    ).toMatchObject({ categoria: "Gold", fonte: "historico" });
    expect(resolverCategoriaOficial({ erp: null, cadastro: "cliente silver" })).toMatchObject({
      categoria: "Silver",
      fonte: "cadastro_poolflux",
    });
    expect(resolverCategoriaOficial({ planilha: "Black" })).toEqual({
      categoria: null,
      fonte: "nao_informada",
      divergencias: [],
    });
  });

  it("códigos de consolidadores diferentes não têm categoria ERP (sem palpite)", () => {
    expect(categoriaErpDosCodigos(ROVA_NL, [5026, 77])).toBeNull();
    expect(categoriaErpDosCodigos(ROVA_NL, [6003])).toBe("Black");
    expect(categoriaErpDosCodigos(ROVA_NL, [])).toBeNull();
  });

  it("linha da Performance Newline usa a categoria oficial e guarda a da planilha à parte", () => {
    const base: BaseUpload = {
      id: "u",
      periodo_label: "2026",
      periodo_inicio: "2026-01-01",
      periodo_fim: "2026-12-31",
      familias: ["PERFIL"],
      rows: [
        {
          razao_social: "ROVA ILUMINACAO LTDA",
          categoria: "Gold",
          ordem: 1,
          metas: { PERFIL: 1000 },
          media: {},
        },
      ],
    };
    const r = montarPerformanceNewline({
      base,
      competencias: ["2026-11-01"],
      agregados: [{ cod_cliente: 6003, competencia: "2026-11-01", familia: "PERFIL", valor: 500 }],
      clientesPF: [
        {
          id: "rova",
          razao_social: "ROVA ILUMINACAO LTDA",
          nome_fantasia: "ROVA",
          codigo_erp: "5026",
          categoria: "Gold",
        },
      ],
      clientesNL: ROVA_NL,
      decisoes: [5026, 6003, 4832].map((c) => ({
        cod_cliente: c,
        client_id: "rova",
        status: "confirmada" as const,
        agrupamento: "grupo_confirmado" as const,
      })),
      modalidade: "realizado",
    });
    const l = r.linhas.find((x) => x.razao_social === "ROVA ILUMINACAO LTDA");
    expect(l?.vinculo.status).toMatch(/confirmad/);
    expect(l?.categoria).toBe("Black");
    expect(l?.categoria_fonte).toBe("cadastro_erp");
    expect(l?.categoria_planilha).toBe("Gold");
  });
});
