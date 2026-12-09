import { describe, expect, it } from "vitest";
import {
  chaveItem,
  competenciasEntre,
  familiaNewline,
  itensEntregaFuturaDuplicados,
  normalizarFaturamento,
  type FatLinhaOrigem,
} from "./newline-fat";

const linha = (p: Partial<FatLinhaOrigem>): FatLinhaOrigem => ({
  FILIAL: 100,
  NUMERO_NOTA: 1,
  SERIE_NOTA: "1",
  ITN_IN_SEQUENCIA: 1,
  PED_IN_CODIGO: "10",
  TIPO_PEDIDO: 100,
  TIPO_DOC: 700,
  NOT_CH_SITUACAO: "Normal",
  COD_CLIENTE: 3511,
  CNPJ: "04.220.944/0001-25",
  CODIGO_REPRESENTANTE: 4939,
  NOME_REPRESENTANTE: "REP",
  DT_EMISSAO_NF: "2026-03-15T00:00:00.000Z",
  PORTIFOLIO: "PRO LAMP",
  SUB_PORTIFOLIO: null,
  DESC_MARCA: "NEWLINE",
  VALOR_MERCADORIA: 100,
  VALOR_TOTAL: 112,
  DT_ALTERACAO: null,
  ...p,
});

describe("familiaNewline", () => {
  it("mapeia as sete famílias e não classifica o restante", () => {
    expect(familiaNewline("DECOR", "STUDIOLUCE")).toBe("DECOR STUDIO");
    expect(familiaNewline("DECOR", "NEWLINE")).toBe("DECOR NEWLINE");
    expect(familiaNewline("SISTEMAS E MODULOS", null)).toBe("SISTEMAS E MÓDULOS");
    expect(familiaNewline("PERFIL VAZIO", null)).toBe("PERFIL");
    expect(familiaNewline("PERFIL LED", null)).toBe("PERFIL");
    expect(familiaNewline("FITAS", null)).toBe("FITAS E FONTES");
    expect(familiaNewline("FONTES/DRIVERS", null)).toBe("FITAS E FONTES");
    expect(familiaNewline("PRO LED", null)).toBe("PRO LED");
    expect(familiaNewline("ACESSORIOS", null)).toBeNull();
    expect(familiaNewline("AREA EXTERNA", null)).toBeNull();
    expect(familiaNewline(null, null)).toBeNull();
  });
});

describe("normalizarFaturamento", () => {
  it("deduplica o item de NF ligado a dois pedidos e mantém os dois pedidos", () => {
    const r = normalizarFaturamento([
      linha({ PED_IN_CODIGO: "20" }),
      linha({ PED_IN_CODIGO: "10" }),
      linha({ ITN_IN_SEQUENCIA: 2, VALOR_MERCADORIA: "50.5" }),
    ]);
    expect(r.itens).toHaveLength(2);
    expect(r.duplicadas).toBe(1);
    const i1 = r.itens.find((i) => i.item_seq === 1)!;
    expect(i1.pedidos).toBe("10,20");
    expect(i1.valor_mercadoria).toBe(100);
    expect(i1.competencia).toBe("2026-03-01");
    expect(i1.cnpj).toBe("04220944000125");
    expect(r.itens.find((i) => i.item_seq === 2)!.valor_mercadoria).toBe(50.5);
  });

  it("descarta NF fora de Normal/Impressa e é idempotente", () => {
    const entrada = [linha({}), linha({ NUMERO_NOTA: 2, NOT_CH_SITUACAO: "Cancelada" })];
    const a = normalizarFaturamento(entrada);
    const b = normalizarFaturamento([...entrada, ...entrada]);
    expect(a.descartadas_situacao).toBe(1);
    expect(b.itens.map(chaveItem)).toEqual(a.itens.map(chaveItem));
  });
});

describe("entrega futura", () => {
  it("só exclui a segunda perna quando o mesmo pedido tem as duas NFs", () => {
    const { itens } = normalizarFaturamento([
      linha({ NUMERO_NOTA: 1, PED_IN_CODIGO: "236001", TIPO_PEDIDO: 236, TIPO_DOC: 623 }),
      linha({ NUMERO_NOTA: 2, PED_IN_CODIGO: "236001", TIPO_PEDIDO: 236, TIPO_DOC: 517 }),
      linha({ NUMERO_NOTA: 3, PED_IN_CODIGO: "227001", TIPO_PEDIDO: 227, TIPO_DOC: 723 }),
    ]);
    const fora = itensEntregaFuturaDuplicados(itens, "faturamento");
    expect([...fora]).toEqual(["100|2|1|1"]);
    expect([...itensEntregaFuturaDuplicados(itens, "remessa")]).toEqual(["100|1|1|1"]);
  });
});

it("competenciasEntre", () => {
  expect(competenciasEntre("2025-11-01", "2026-02-28")).toEqual([
    "2025-11-01",
    "2025-12-01",
    "2026-01-01",
    "2026-02-01",
  ]);
});
