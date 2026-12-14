// Categoria oficial × período de análise: o atingimento acompanha o período escolhido; a categoria
// oficial (cadastro) não muda com ele, nem com a categoria da linha da planilha, e nunca é gravada.
import { describe, expect, it, vi } from "vitest";
import { resolveClientCommercialData } from "./client-commercial-resolver";
import type { ClienteNewline } from "./performance-newline-cliente";
import { situacaoCategoria } from "./performance-categoria";

const cadastro = {
  id: "cli-5026",
  razao_social: "ROVA ILUMINACAO LTDA",
  nome_fantasia: "ROVA ILUMINACAO",
  categoria: "Black",
  representative_id: null,
  codigo_erp: "5026",
};

function supabaseSoLeitura(update = vi.fn()) {
  return {
    from: (t: string) => {
      if (t !== "clients") throw new Error(`não deveria ler ${t}`);
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: cadastro }) }) }),
        update,
      };
    },
  } as never;
}

const periodoNl = (rotulo: string, atingimento: number, categoriaLinha: string) =>
  (async () =>
    ({
      dados: { periodo: { rotulo } },
      linha: {
        razao_social: "ROVA ILUMINACAO LTDA",
        categoria: categoriaLinha,
        pendente: false,
        cod_clientes: [4832, 5026, 6001, 6003],
        total: { atingimento },
      },
      criterio: "codigo",
      situacao: { tipo: "ok" },
      versao: { id: `newline-periodo:${rotulo}` },
      row: null,
    }) as unknown as ClienteNewline) as never;

describe("categoria oficial é independente do período de análise", () => {
  it("ROVA: Black em qualquer período; atingimento muda; nada é gravado", async () => {
    const update = vi.fn();
    const opts = {
      customSupabase: supabaseSoLeitura(update),
      representanteDoCodigo: async () => "rep-norberto",
    };
    const out = [];
    for (const [rotulo, ating, catLinha] of [
      ["Janeiro a Outubro 2026", 0.4808, "Black"],
      ["Outubro 2026", 0.31, "Gold"],
      ["4º Trimestre 2026", 1.2, "Silver"],
    ] as const) {
      const r = await resolveClientCommercialData("cli-5026", {
        ...opts,
        newline: periodoNl(rotulo, ating, catLinha),
      });
      if (r.status !== "linked") throw new Error("esperava linked");
      out.push(r);
    }
    expect(out.map((r) => r.categoria)).toEqual(["Black", "Black", "Black"]);
    expect(out.map((r) => r.geralPct?.toFixed(2))).toEqual(["48.08", "31.00", "120.00"]);
    expect(out.map((r) => r.periodoLabel)).toEqual([
      "Janeiro a Outubro 2026",
      "Outubro 2026",
      "4º Trimestre 2026",
    ]);
    expect(update).not.toHaveBeenCalled();
  });

  it("simulação pela média abaixo do piso não reclassifica: a categoria cadastrada continua", () => {
    // Média mensal na faixa Gold: a simulação mostra Gold, a categoria oficial segue Black.
    const s = situacaoCategoria(
      "Black",
      { total: 19712.33, portfolios: [], estimado: false, semDado: [] },
      { valor: 197123.3, meses: 10, ano: 2026, estimado: false },
    );
    expect(s.cadastrada).toBe("Black");
    expect(s.enquadrada).toBe("Gold");
    expect(s.estado).toBe("risco_queda");
  });
});
