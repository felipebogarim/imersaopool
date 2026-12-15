import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectRows, consultarNewline } = vi.hoisted(() => ({
  selectRows: vi.fn(),
  consultarNewline: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => selectRows(table) },
}));
vi.mock("./performance-newline-cliente", () => ({
  versaoNewlineDoBI: consultarNewline,
  linhasDaVersaoNewline: () => null,
}));

import { fetchRows, fetchVersion } from "./use-performance-bi";
import { calculateClientBI } from "./performance-bi-engine";

const version = {
  id: "versao-antiga",
  representative_id: "rep",
  periodo_label: "Janeiro 2026",
  familias: ["PERFIL"],
  familia_participacao_categoria: {},
  categoria_participacao: {},
};
const row = {
  razao_social: "Cliente",
  categoria: "Black",
  familia_pct: { PERFIL: 0.8 },
  total_pct: 0.8,
};

beforeEach(() => {
  vi.clearAllMocks();
  consultarNewline.mockRejectedValue(new Error("Aguardando certificação · 2026-12"));
  selectRows.mockImplementation((table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => Promise.resolve({ data: [row], error: null }),
      maybeSingle: () =>
        Promise.resolve({
          data: table === "rep_performance_uploads" ? version : null,
          error: null,
        }),
    };
    return chain;
  });
});

describe("versão histórica selecionada", () => {
  it("lê os indicadores gravados sem consultar a competência posterior não certificada", async () => {
    const v = await fetchVersion("rep", version.id);
    const rows = await fetchRows(v!.id);
    expect(consultarNewline).not.toHaveBeenCalled();
    expect(v?.periodo_label).toBe("Janeiro 2026");
    expect(calculateClientBI(v!, rows[0]).familias[0].atingimento_ratio).toBe(0.8);
    expect(rows[0].categoria).toBe("Black");
  });

  it("mostra a falha de certificação ao consultar o período Newline atual", async () => {
    await expect(fetchVersion("rep")).rejects.toThrow("Aguardando certificação");
  });

  it("propaga falhas de leitura em vez de tratá-las como ausência", async () => {
    selectRows.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({ data: null, error: new Error("falha de leitura") }),
        }),
      }),
    });
    await expect(fetchRows(version.id)).rejects.toThrow("falha de leitura");
  });
});
