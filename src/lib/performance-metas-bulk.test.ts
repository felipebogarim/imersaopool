import { describe, expect, it } from "vitest";
import { CANONICAL_FAMILIES } from "@/lib/client-bi-familias";
import type { GoalsState } from "@/lib/performance-metas-persistence";
import {
  aiFillForMissing,
  bulkCategoria,
  bulkResumo,
  bulkRowStatus,
  comentarioRevisado,
  MARCA_MINIMO_MASSA,
  competenciasMassa,
  minimosParaFaltantes,
  statusRevisao,
  statusRevisaoCliente,
} from "./performance-metas-bulk";
import { MARCA_IA_CONVITE_MASSA } from "./metas-hierarquia";

const cycle = { id: "c1", inicio: "2026-11-01", fim: "2027-04-01" } as GoalsState["cycle"];

const state = (over: Partial<GoalsState>): GoalsState => ({
  cycle,
  items: [],
  rep_suggestions: [],
  ai_suggestions: [],
  ...over,
});

const ai = (familia: string, valor: number) => ({
  familia,
  valor,
  justificativa: "x",
  tag: "imersao" as const,
  origem: "modelo" as const,
});

describe("convite em massa — avaliação das metas", () => {
  it("completo só com ciclo e os 7 portfólios gravados", () => {
    const all = state({
      items: CANONICAL_FAMILIES.map((familia) => ({ familia, meta_mensal: 1000 })),
    });
    expect(bulkCategoria(bulkRowStatus("a", all))).toBe("completo");
    const semCiclo = { ...all, cycle: null };
    expect(bulkCategoria(bulkRowStatus("a", semCiclo))).toBe("parcial");
  });

  it("parcial lista o que falta e quais têm IA; meta nula conta como faltando", () => {
    const s = bulkRowStatus(
      "a",
      state({
        items: [
          { familia: "DECOR NEWLINE", meta_mensal: 3000 },
          { familia: "PRO LED", meta_mensal: null },
        ],
        ai_suggestions: [ai("PRO LED", 1500), { ...ai("PERFIL", 900), origem: "simulacao" }],
      }),
    );
    expect(bulkCategoria(s)).toBe("parcial");
    expect(s.faltando).toHaveLength(6);
    expect(s.faltandoComIa).toEqual(["PRO LED"]);
  });

  it("sem estado = pendente; erro prevalece; resumo agrupa", () => {
    const p = bulkRowStatus("p", null);
    expect(bulkCategoria(p)).toBe("pendente");
    const e = { ...p, rowId: "e", erro: "sem permissão" };
    expect(bulkResumo([p, e])).toEqual({ completo: [], parcial: [], pendente: ["p"], erro: ["e"] });
  });

  it("preenche só os faltantes com a sugestão IA (origem ia)", () => {
    const fill = aiFillForMissing(
      state({
        items: [{ familia: "DECOR NEWLINE", meta_mensal: 3000 }],
        ai_suggestions: [ai("DECOR NEWLINE", 9999), ai("PRO LED", 1500)],
      }),
    );
    expect(fill).toEqual([
      expect.objectContaining({ familia: "PRO LED", meta_mensal: 1500, origem: "ia" }),
    ]);
  });
});

describe("metas mínimas em massa", () => {
  const MIN = [
    { categoria: "Black", familia: "PERFIL", minimo: 3000 },
    { categoria: "Black", familia: "PRO LED", minimo: 3000 },
    { categoria: "Black", familia: "FITAS E FONTES", minimo: 6000 },
    { categoria: "Gold", familia: "PERFIL", minimo: 2000 },
  ];

  it("preenche só portfólios sem meta, com o mínimo da categoria cadastrada", () => {
    const metas = minimosParaFaltantes(
      { items: [{ familia: "PERFIL", meta_mensal: 9000 }], agendadas: [] },
      "BLACK",
      MIN,
    );
    expect(metas.map((m) => [m.familia, m.meta_mensal])).toEqual([
      ["PRO LED", 3000],
      ["FITAS E FONTES", 6000],
    ]);
    expect(
      metas.every((m) => m.origem === "ia" && m.comentario_gestor === MARCA_MINIMO_MASSA),
    ).toBe(true);
  });

  it("meta programada (agendada) também conta como definida; categoria desconhecida não grava", () => {
    expect(
      minimosParaFaltantes(
        {
          items: [],
          agendadas: [{ familia: "PERFIL", meta_mensal: 2500, vigente_desde: "2027-01-01" }],
        },
        "Gold",
        MIN,
      ),
    ).toEqual([]);
    expect(minimosParaFaltantes(null, "Consumidor Final", MIN)).toEqual([]);
  });

  it("mínimo em massa anterior é reaplicado (não conta como revisado)", () => {
    const metas = minimosParaFaltantes(
      {
        items: CANONICAL_FAMILIES.map((familia) => ({
          familia,
          meta_mensal: 1,
          origem: "ia" as const,
          comentario_gestor: MARCA_MINIMO_MASSA,
        })),
        agendadas: [],
      },
      "Black",
      MIN,
    );
    expect(metas.length).toBe(MIN.filter((m) => m.categoria === "Black").length);
  });

  it("grava na competência vigente agora (e no próximo semestre já programado)", () => {
    const hoje = new Date(2026, 10, 25);
    const jul = { id: "c", inicio: "2026-07-01", fim: "2026-12-01" };
    expect(competenciasMassa(jul, null, hoje)).toEqual(["2026-11-01"]);
    expect(competenciasMassa(null, null, hoje)).toEqual(["2026-11-01"]);
    const prox = { id: "p", inicio: "2027-01-01", fim: "2027-06-01" };
    expect(competenciasMassa(jul, prox, hoje)).toEqual(["2026-11-01", "2027-01-01"]);
  });

  it("status: gestor, IA em uso (painel), mínimo provisório; salvar no painel remove a marca", () => {
    const s = statusRevisao([
      { familia: "PERFIL", meta_mensal: 3000, origem: "ia", comentario_gestor: MARCA_MINIMO_MASSA },
      { familia: "PRO LED", meta_mensal: 4000, origem: "ia", comentario_gestor: "" },
      { familia: "DECOR STUDIO", meta_mensal: 1000, origem: "gestor", comentario_gestor: "ok" },
      { familia: "PRO LAMP", meta_mensal: null, origem: "gestor" },
    ]);
    // IA registrada sem revisão: em uso (válida), mas não é decisão do gestor (não fica verde)
    expect(s).toEqual({ revisadas: 1, ia: 1, iaPainel: 1, emMassa: 1 });
    expect(comentarioRevisado(MARCA_MINIMO_MASSA)).toBe("");
    expect(comentarioRevisado("ajuste")).toBe("ajuste");
  });

  it("vale a última versão de cada portfólio", () => {
    expect(
      statusRevisao([
        {
          familia: "PERFIL",
          meta_mensal: 3000,
          origem: "ia",
          comentario_gestor: MARCA_MINIMO_MASSA,
          vigente_desde: "2026-07-01",
        },
        {
          familia: "PERFIL",
          meta_mensal: 5000,
          origem: "gestor",
          comentario_gestor: "",
          vigente_desde: "2027-01-01",
        },
      ]),
    ).toEqual({ revisadas: 1, ia: 0, iaPainel: 0, emMassa: 0 });
  });

  it("revisão parcial: 2 portfólios do gestor e 5 com IA; representante adotado é do gestor", () => {
    const itens = CANONICAL_FAMILIES.map((familia, k) => ({
      familia,
      meta_mensal: 1000 + k,
      origem: k === 0 ? "gestor" : k === 1 ? "representante" : "ia",
      comentario_gestor: k >= 2 ? MARCA_IA_CONVITE_MASSA : "",
      vigente_desde: "2026-07-01",
    }));
    expect(statusRevisao(itens, "2026-12-01")).toEqual({
      revisadas: 2,
      ia: 5,
      iaPainel: 0,
      emMassa: 0,
    });
  });

  it("estado na competência: revisão de outubro não vale em agosto; IA posterior não derruba o gestor", () => {
    const itens = [
      { familia: "PERFIL", meta_mensal: 900, origem: "ia", vigente_desde: "2026-07-01" },
      { familia: "PERFIL", meta_mensal: 1200, origem: "gestor", vigente_desde: "2026-10-01" },
      { familia: "PERFIL", meta_mensal: 800, origem: "ia", vigente_desde: "2026-11-01" },
      { familia: "PRO LED", meta_mensal: 500, origem: "padrao", vigente_desde: "2026-07-01" },
    ];
    expect(statusRevisao(itens, "2026-08-01")).toEqual({
      revisadas: 0,
      ia: 1,
      iaPainel: 1,
      emMassa: 0,
    });
    expect(statusRevisao(itens, "2026-12-01")).toEqual({
      revisadas: 1,
      ia: 0,
      iaPainel: 0,
      emMassa: 0,
    });
  });
});

describe("revisão do cliente entre ciclos", () => {
  const hoje = new Date(2026, 10, 25);
  const it7 = (vig: string) =>
    CANONICAL_FAMILIES.map((familia) => ({
      familia,
      meta_mensal: 3000,
      origem: "gestor",
      vigente_desde: vig,
    }));

  it("semestre futuro com 1 portfólio não esconde as 7 revisadas do ciclo vigente", () => {
    const r = statusRevisaoCliente(
      [
        { inicio: "2026-11-01", fim: "2027-04-01", items: it7("2027-01-01") },
        {
          inicio: "2027-07-01",
          fim: "2027-12-01",
          items: [
            { familia: "PERFIL", meta_mensal: 4000, origem: "gestor", vigente_desde: "2027-07-01" },
          ],
        },
      ],
      hoje,
    );
    expect(r.revisadas).toBe(7);
  });

  it("ciclo vencido não conta quando há ciclo em vigor; sem nenhum em vigor usa o último", () => {
    const antigo = { inicio: "2025-07-01", fim: "2025-12-01", items: it7("2025-07-01") };
    const atual = { inicio: "2026-07-01", fim: "2026-12-01", items: it7("2026-07-01").slice(0, 2) };
    expect(statusRevisaoCliente([antigo, atual], hoje).revisadas).toBe(2);
    expect(statusRevisaoCliente([antigo], hoje).revisadas).toBe(7);
  });
});
