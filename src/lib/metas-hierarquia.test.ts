import { describe, expect, it } from "vitest";
import {
  MARCA_IA_CONVITE_MASSA,
  MARCA_MINIMO_MASSA,
  classeDoItem,
  metaPorHierarquia,
  registroIa,
} from "./metas-hierarquia";
import {
  criarResolvedorMetasOficiais,
  type CicloOficialBruto,
  type ItemCicloOficial,
} from "./performance-newline-metas-oficiais";
import { calcularPerformancePeriodo } from "./performance-newline-periodo";
import { temAceiteHistorico, versaoDoItem } from "./performance-metas-aceite-historico.server";
import type { LinhaNewline } from "./newline-performance";
import { statusRevisao } from "./performance-metas-bulk";

const i = (origem: string, valor: number | null, desde: string, comentario = "") => ({
  vigente_desde: desde,
  meta_mensal: valor,
  origem,
  comentario_gestor: comentario,
});

describe("hierarquia das metas: gestor > IA registrada > mínimo em massa", () => {
  it("1/11. gestor prevalece sobre IA, inclusive sobre IA posterior", () => {
    const itens = [
      i("ia", 900, "2026-07-01"),
      i("gestor", 1200, "2026-09-01"),
      i("ia", 700, "2026-11-01"),
    ];
    expect(metaPorHierarquia(itens, "2026-12-01")).toMatchObject({ fonte: "gestor", valor: 1200 });
  });

  it("2. IA registrada entra sem revisão manual (painel e convite em massa)", () => {
    expect(metaPorHierarquia([i("ia", 900, "2026-07-01")], "2026-08-01")).toMatchObject({
      fonte: "ia",
      valor: 900,
    });
    const convite = i("ia", 950, "2026-07-01", MARCA_IA_CONVITE_MASSA);
    expect(metaPorHierarquia([convite], "2026-08-01")).toMatchObject({ fonte: "ia", valor: 950 });
    expect(registroIa(convite)).toBe("convite_massa");
    expect(registroIa(i("ia", 1, "2026-07-01"))).toBe("painel");
  });

  it("5. sugestão do representante gravada pelo gestor é decisão do gestor", () => {
    expect(classeDoItem({ origem: "representante" })).toBe("gestor");
    expect(
      metaPorHierarquia(
        [i("ia", 900, "2026-07-01"), i("representante", 1100, "2026-07-01")],
        "2026-07-01",
      ),
    ).toMatchObject({ fonte: "gestor", valor: 1100 });
  });

  it("8. mínimo em massa só na falta de gestor e de IA individual; nunca é decisão do gestor", () => {
    const minimo = i("ia", 3000, "2026-07-01", MARCA_MINIMO_MASSA);
    expect(classeDoItem(minimo)).toBe("minimo_massa");
    expect(metaPorHierarquia([minimo], "2026-08-01")).toMatchObject({ fonte: "minimo_massa" });
    expect(metaPorHierarquia([minimo, i("ia", 900, "2026-07-01")], "2026-08-01")).toMatchObject({
      fonte: "ia",
    });
    expect(metaPorHierarquia([minimo, i("gestor", 1, "2026-07-01")], "2026-08-01")).toMatchObject({
      fonte: "gestor",
    });
  });

  it("9. meta padrão nunca é aplicada", () => {
    expect(classeDoItem({ origem: "padrao" })).toBe("padrao");
    expect(metaPorHierarquia([i("padrao", 5000, "2026-07-01")], "2026-08-01")).toBeNull();
  });

  it("padrão salvo é usado apenas pela Performance, sem superar gestor ou aceitar origem desconhecida", () => {
    const padrao = i("padrao", 5000, "2026-07-01");
    expect(metaPorHierarquia([padrao], "2026-08-01")).toBeNull();
    expect(metaPorHierarquia([padrao], "2026-08-01", { incluirPadraoSalvo: true })).toMatchObject({
      fonte: "padrao",
      valor: 5000,
    });
    expect(
      metaPorHierarquia([padrao, i("gestor", 6000, "2026-07-01")], "2026-08-01", {
        incluirPadraoSalvo: true,
      }),
    ).toMatchObject({ fonte: "gestor", valor: 6000 });
    expect(
      metaPorHierarquia([i("desconhecida", 5000, "2026-07-01")], "2026-08-01", {
        incluirPadraoSalvo: true,
      }),
    ).toBeNull();
  });

  it("10. revisão posterior vale só a partir da sua competência", () => {
    const itens = [i("ia", 900, "2026-07-01"), i("gestor", 1200, "2026-10-01")];
    expect(metaPorHierarquia(itens, "2026-09-01")).toMatchObject({ fonte: "ia", valor: 900 });
    expect(metaPorHierarquia(itens, "2026-10-01")).toMatchObject({ fonte: "gestor", valor: 1200 });
    // nova revisão do gestor substitui a anterior a partir do seu mês
    const dupla = [...itens, i("gestor", 1500, "2026-12-01")];
    expect(metaPorHierarquia(dupla, "2026-11-01")).toMatchObject({ valor: 1200 });
    expect(metaPorHierarquia(dupla, "2026-12-01")).toMatchObject({ valor: 1500 });
  });

  it("item sem valor não é decisão; decisão do gestor com zero não recai na IA", () => {
    expect(
      metaPorHierarquia(
        [i("ia", 900, "2026-07-01"), i("gestor", null, "2026-08-01")],
        "2026-09-01",
      ),
    ).toMatchObject({ fonte: "ia" });
    expect(
      metaPorHierarquia([i("ia", 900, "2026-07-01"), i("gestor", 0, "2026-08-01")], "2026-09-01"),
    ).toMatchObject({ fonte: "gestor", valor: 0 });
  });
});

// ---------------------------------------------------------------- Performance (resolvedor oficial)

const base = {
  periodo_inicio: null,
  periodo_fim: null,
  modalidade: "realizado" as const,
  familias: ["Perfil", "Pro Led", "Decor Studio"],
};
const identidade = {
  consolidadorDe: new Map([
    [10, 10],
    [11, 10],
    [20, 20],
  ]),
  codigoDoCadastro: new Map([
    ["cad-grupo", 10],
    ["cad-solo", 20],
  ]),
};
const linha = (razao: string, cods: number[], status = "confirmada") =>
  ({
    razao_social: razao,
    categoria: null,
    ordem: 0,
    metas: {},
    total_meta: null,
    realizado: {},
    media: {},
    mensal: {
      Perfil: { "2026-11-01": 100, "2026-12-01": 100 },
      "Pro Led": { "2026-11-01": 50, "2026-12-01": 50 },
      "Decor Studio": { "2026-11-01": 10, "2026-12-01": 10 },
    },
    valor_sem_familia: 0,
    vinculo: { status, cod_clientes: cods, motivo: "" },
  }) as unknown as LinhaNewline;
const item = (p: Partial<ItemCicloOficial>): ItemCicloOficial => ({
  id: crypto.randomUUID(),
  familia: "PERFIL",
  vigente_desde: "2026-07-01",
  meta_mensal: 1000,
  origem: "ia",
  comentario_gestor: "",
  ...p,
});
const ciclo = (p: Partial<CicloOficialBruto>): CicloOficialBruto => ({
  id: crypto.randomUUID(),
  client_id: "cad-solo",
  vinculo_confirmado_em: "2026-12-16T00:00:00Z",
  renovado_de: null,
  inicio: "2026-07-01",
  fim: "2026-12-01",
  itens: [],
  ...p,
});
const comps = ["2026-11-01", "2026-12-01"];

describe("Performance com a hierarquia oficial", () => {
  it("padrões salvos geram farol mensal e em seleções para clientes individuais e grupos", () => {
    const solo = linha("SOLO", [20]);
    const grupo = linha("GRUPO", [10, 11], "grupo_confirmado");
    const ciclos = [
      ciclo({
        client_id: "cad-solo",
        itens: [item({ origem: "padrao", meta_mensal: 200, vigente_desde: "2026-10-01" })],
      }),
      ciclo({
        client_id: "cad-grupo",
        itens: [item({ origem: "padrao", meta_mensal: 100, vigente_desde: "2026-10-01" })],
      }),
    ];
    const metaDe = criarResolvedorMetasOficiais(base, ciclos, [solo, grupo], identidade);
    for (const competencias of [
      ["2026-10-01"],
      ["2026-11-01"],
      ["2026-10-01", "2026-11-01"],
      ["2026-10-01", "2026-12-01"],
    ]) {
      const resultado = calcularPerformancePeriodo({
        linhas: [solo, grupo],
        familias: ["Perfil"],
        competencias,
        metaDe,
      });
      expect(resultado.linhas[0].familias.Perfil.meta).toBe(200 * competencias.length);
      expect(resultado.linhas[1].familias.Perfil.meta).toBe(100 * competencias.length);
      expect(resultado.linhas[0].familias.Perfil.farol).not.toBeNull();
      expect(resultado.linhas[1].familias.Perfil.farol).not.toBeNull();
      expect(resultado.totais.total.meta).toBe(300 * competencias.length);
    }
    // Não inventa meta anterior à vigência nem para linhas sem identidade confiável.
    expect(metaDe(solo, "Perfil", "2026-09-01")).toBeNull();
    const semVinculo = linha("PENDENTE", [], "grupo_pendente");
    expect(
      criarResolvedorMetasOficiais(
        base,
        ciclos,
        [semVinculo],
        identidade,
      )(semVinculo, "Perfil", "2026-11-01"),
    ).toBeNull();
  });
  it("3/4/15. revisão parcial: famílias revisadas usam o gestor, as demais seguem com IA", () => {
    const solo = linha("SOLO", [20]);
    const c = ciclo({
      itens: [
        item({ familia: "PERFIL", origem: "ia", meta_mensal: 200 }),
        item({
          familia: "PERFIL",
          origem: "gestor",
          meta_mensal: 250,
          vigente_desde: "2026-10-01",
        }),
        item({ familia: "PRO LED", origem: "ia", meta_mensal: 100 }),
        item({
          familia: "DECOR STUDIO",
          origem: "ia",
          meta_mensal: 20,
          comentario_gestor: MARCA_IA_CONVITE_MASSA,
        }),
      ],
    });
    const r = calcularPerformancePeriodo({
      linhas: [solo],
      familias: base.familias,
      competencias: comps,
      metaDe: criarResolvedorMetasOficiais(base, [c], [solo], identidade),
    });
    const l = r.linhas[0];
    expect(l.familias.Perfil.meta).toBe(500);
    expect(l.familias.Perfil.fontes_meta).toEqual({ gestor: 2 });
    expect(l.familias["Pro Led"].meta).toBe(200);
    expect(l.familias["Pro Led"].fontes_meta).toEqual({ ia: 2 });
    expect(l.familias["Decor Studio"].meta).toBe(40);
    // todas as famílias participam do total
    expect(l.total.meta).toBe(740);
    expect(l.total.fontes_meta).toEqual({ gestor: 2, ia: 4 });
    expect(r.clientes_sem_meta).toBe(0);
  });

  it("12. renovação preserva valor e natureza (IA segue IA, gestor segue gestor)", () => {
    const solo = linha("SOLO", [20]);
    const antigo = ciclo({
      inicio: "2026-01-01",
      fim: "2026-06-01",
      itens: [item({ vigente_desde: "2026-01-01" })],
    });
    const novo = ciclo({
      renovado_de: antigo.id,
      itens: [
        item({ vigente_desde: "2026-07-01", meta_mensal: 1000 }),
        item({
          familia: "PRO LED",
          origem: "gestor",
          vigente_desde: "2026-07-01",
          meta_mensal: 400,
        }),
      ],
    });
    const metaDe = criarResolvedorMetasOficiais(base, [antigo, novo], [solo], identidade);
    expect(metaDe(solo, "Perfil", "2026-11-01")).toEqual({
      valor: 1000,
      origem: "ciclo",
      fonte: "ia",
    });
    expect(metaDe(solo, "Pro Led", "2026-11-01")).toEqual({
      valor: 400,
      origem: "ciclo",
      fonte: "gestor",
    });
  });

  it("16. cliente com vários cadastros: meta pelo consolidador oficial (grupo completo)", () => {
    const grupo = linha("GRUPO", [10, 11], "grupo_confirmado");
    const c = ciclo({ client_id: "cad-grupo", itens: [item({})] });
    const metaDe = criarResolvedorMetasOficiais(base, [c], [grupo], identidade);
    expect(metaDe(grupo, "Perfil", "2026-11-01")).toMatchObject({ valor: 1000, fonte: "ia" });
    const parcial = linha("GRUPO", [10]);
    expect(
      criarResolvedorMetasOficiais(
        base,
        [c],
        [parcial],
        identidade,
      )(parcial, "Perfil", "2026-11-01"),
    ).toBeNull();
  });

  it("17. meta não muda de representante: só os ciclos da carteira consultada contam", () => {
    const solo = linha("SOLO", [20]);
    // a Performance do representante B recebe só os ciclos de B (nenhum para SOLO): sem meta
    expect(
      criarResolvedorMetasOficiais(base, [], [solo], identidade)(solo, "Perfil", "2026-11-01"),
    ).toBeNull();
  });

  it("6/7. sugestão isolada do representante e sugestão da IA só gerada não entram", () => {
    // elas ficam em performance_goal_rep_suggestions / performance_goal_ai_suggestions, não em itens:
    // ciclo sem itens de meta não tem meta aplicada, mesmo com sugestões registradas à parte
    const solo = linha("SOLO", [20]);
    const c = ciclo({ itens: [] });
    expect(
      criarResolvedorMetasOficiais(base, [c], [solo], identidade)(solo, "Perfil", "2026-11-01"),
    ).toBeNull();
    expect(statusRevisao([], "2026-11-01")).toEqual({
      revisadas: 0,
      ia: 0,
      iaPainel: 0,
      emMassa: 0,
    });
  });

  it("18. ciclo sem vínculo confirmado continua protegido (sem meta)", () => {
    const solo = linha("SOLO", [20]);
    const c = ciclo({ vinculo_confirmado_em: null, itens: [item({})] });
    expect(
      criarResolvedorMetasOficiais(base, [c], [solo], identidade)(solo, "Perfil", "2026-11-01"),
    ).toBeNull();
  });

  it("19. os itens de IA homologados do Anderson Basso continuam valendo", () => {
    const solo = linha("SOLO", [20]);
    const it = item({});
    // a evidência histórica continua reconhecida, mas a meta vale de qualquer forma pela hierarquia
    expect(temAceiteHistorico("outra-empresa", it)).toBe(false);
    expect(versaoDoItem(it)).toHaveLength(64);
    const metaDe = criarResolvedorMetasOficiais(base, [ciclo({ itens: [it] })], [solo], identidade);
    expect(metaDe(solo, "Perfil", "2026-11-01")).toMatchObject({ valor: 1000, fonte: "ia" });
  });

  it("20. leitura pura: nenhum ciclo ou item é criado ou modificado", () => {
    const solo = linha("SOLO", [20]);
    const c = ciclo({ itens: [item({}), item({ origem: "gestor", vigente_desde: "2026-10-01" })] });
    const antes = JSON.stringify(c);
    const metaDe = criarResolvedorMetasOficiais(base, [Object.freeze(c)], [solo], identidade);
    for (const comp of comps) metaDe(solo, "Perfil", comp);
    expect(JSON.stringify(c)).toBe(antes);
  });
});
