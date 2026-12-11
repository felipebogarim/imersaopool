import { describe, expect, it } from "vitest";
import {
  efeitoPorRepresentante,
  recomendarAgrupamento,
  type GrupoParaDecisao,
} from "./newline-agrupamento-recomendacao";

const grupo = (membros: GrupoParaDecisao["membros"], impacta = false): GrupoParaDecisao => ({
  consolidador: 1,
  consolidador_nome: "GRUPO",
  valor: membros.reduce((s, m) => s + m.valor, 0),
  impacta_performance: impacta,
  membros,
});
const m = (codigo: number, cnpj: string | null, valor: number, representante = "REP A") => ({
  codigo,
  razao: `C${codigo}`,
  cnpj,
  representante,
  valor,
});

describe("recomendarAgrupamento", () => {
  it("matriz e filial (mesma raiz de CNPJ) → somar", () => {
    const r = recomendarAgrupamento(
      grupo([m(1, "12345678000190", 100), m(2, "12.345.678/0002-71", 50)]),
    );
    expect(r.sugestao).toBe("somar");
    expect(r.motivos[0]).toMatch(/mesma empresa/);
  });

  it("empresas distintas sem linha de planilha → individual", () => {
    const r = recomendarAgrupamento(
      grupo([m(1, "12345678000190", 100), m(2, "99999999000100", 50)]),
    );
    expect(r.sugestao).toBe("individual");
  });

  it("empresas distintas com linha de planilha com o nome do grupo → revisar", () => {
    const r = recomendarAgrupamento(
      grupo([m(1, "12345678000190", 100), m(2, "99999999000100", 50)], true),
    );
    expect(r.sugestao).toBe("revisar");
  });

  it("pessoa física no grupo (agência + profissional) → revisar, nunca individual", () => {
    const r = recomendarAgrupamento(grupo([m(1, "12345678000190", 100), m(2, "12345678901", 50)]));
    expect(r.sugestao).toBe("revisar");
    expect(r.motivos.join(" ")).toMatch(/pessoa física/);
  });

  it("ignora cadastros sem faturamento", () => {
    const r = recomendarAgrupamento(
      grupo([m(1, "12345678000190", 100), m(2, "12345678000270", 30), m(3, "12345678901", 0)]),
    );
    expect(r.sugestao).toBe("somar");
  });
});

describe("efeitoPorRepresentante", () => {
  it("soma o faturamento por representante, maior primeiro", () => {
    const e = efeitoPorRepresentante(
      grupo([m(1, null, 10, "A"), m(2, null, 50, "B"), m(3, null, 15, "A"), m(4, null, 0, "C")]),
    );
    expect(e).toEqual([
      { representante: "B", valor: 50, cadastros: 1 },
      { representante: "A", valor: 25, cadastros: 2 },
    ]);
  });
});
