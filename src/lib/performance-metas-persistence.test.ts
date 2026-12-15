import { MARCA_MINIMO_MASSA } from "./performance-metas-bulk";
import { describe, expect, it } from "vitest";
import { buildInitialDrafts, buildSavePayload, setMetaOficial } from "./performance-metas";
import {
  baseFromBackend,
  competenciasDoCiclo,
  cycleInfo,
  groupRepSuggestionHistory,
  gestorRpcArgs,
  hydrateDrafts,
  mediaMensalCliente,
  repView,
  type GoalsState,
} from "./performance-metas-persistence";

// Valores sintéticos: nenhum dado financeiro real de cliente.
const state: GoalsState = {
  cycle: { id: "c1", inicio: "2026-11-01", fim: "2027-04-01", client_id: "x" },
  items: [
    { familia: "PERFIL", meta_mensal: 1200, origem: "gestor", comentario_gestor: "obra" },
    { familia: "PRO LED", meta_mensal: 500, origem: "ia", comentario_gestor: "" },
  ],
  rep_suggestions: [
    {
      familia: "PERFIL",
      valor: 900,
      justificativa: "queda",
      updated_at: "2026-11-24T09:30:00Z",
    },
  ],
  ai_suggestions: [
    {
      familia: "PERFIL",
      valor: 1100,
      justificativa: "j",
      tag: "imersao",
      origem: "modelo",
      confianca: "alta",
      participacao: "0.4000",
      created_at: "2026-11-24T10:00:00Z",
      base: {
        resumo: "Cliente em expansão.",
        fontes: ["imersao", "historico"],
        imersao: { entrevistas: 2, relatorios: 1, ultima: "2026-10-12" },
        historico: { periodos: 4 },
      },
    },
    // registro antigo da fase de protótipo: não aparece
    { familia: "PRO LED", valor: 10, justificativa: "x", tag: "imersao", origem: "simulacao" },
  ],
  base: {
    realizado: { PERFIL: 600 },
    media: { "PRO LAMP": 300 },
    familia_pct: { "PRO LED": 0.5, PERFIL: 0.6 },
    metas: { "PRO LED": 800, PERFIL: 1000 },
  },
};

describe("performance-metas-persistence", () => {
  it("base financeira: realizado → média → atingimento × meta do upload (estimado)", () => {
    const b = baseFromBackend(state.base);
    expect(b.PERFIL).toEqual({ valor: 600, fonte: "realizado" });
    expect(b["PRO LAMP"]).toEqual({ valor: 300, fonte: "media" });
    expect(b["PRO LED"]).toEqual({ valor: 400, fonte: "estimado" });
    expect(b["DECOR NEWLINE"]).toBeUndefined();
    expect(baseFromBackend(undefined)).toEqual({});
  });

  it("média mensal do cliente: coluna MÉDIA, com base disponível como reserva", () => {
    // PRO LAMP média 300 + PERFIL (sem média) realizado 600 + PRO LED estimado 0,5 × 800
    expect(mediaMensalCliente(state.base)).toBe(1300);
    expect(mediaMensalCliente({ realizado: { PERFIL: 19_200 }, media: { PERFIL: 21_000 } })).toBe(
      21_000,
    );
    expect(mediaMensalCliente(undefined)).toBeNull();
  });

  it("hidrata pela competência: usa a meta agendada que vale nela", () => {
    const st = {
      ...state,
      agendadas: [
        { familia: "PERFIL", meta_mensal: 1500, vigente_desde: "2027-01-01" },
        { familia: "PERFIL", meta_mensal: 1800, vigente_desde: "2027-03-01" },
      ],
    };
    const perfil = (c?: string) =>
      hydrateDrafts(buildInitialDrafts("Gold"), st, c).find((x) => x.familia === "PERFIL")
        ?.metaOficial;
    expect(perfil()).toBe(1200);
    expect(perfil("2026-12-01")).toBe(1200);
    expect(perfil("2027-01-01")).toBe(1500);
    expect(perfil("2027-04-01")).toBe(1800);
  });

  it("hidrata os rascunhos com o que está gravado", () => {
    const d = hydrateDrafts(buildInitialDrafts("Gold"), state);
    const perfil = d.find((x) => x.familia === "PERFIL");
    expect(perfil).toMatchObject({
      metaOficial: 1200,
      origem: "gestor",
      comentarioGestor: "obra",
      sugestaoRep: 900,
      justificativaRep: "queda",
      sugestaoRepEnviadaEm: "2026-11-24T09:30:00Z",
    });
    expect(perfil?.sugestaoIa).toMatchObject({
      valor: 1100,
      justificativa: "j",
      tag: "imersao",
      fundamento:
        "Imersão 12/10/26: 2 entrevista(s), 1 relatório(s) de campo · 4 período(s) de histórico",
    });
    expect(perfil?.sugestaoIa).toMatchObject({
      confianca: "alta",
      participacao: 0.4,
      resumo: "Cliente em expansão.",
      geradaEm: "2026-11-24T10:00:00Z",
    });
    expect(d.find((x) => x.familia === "PRO LED")?.sugestaoIa).toBeNull();
    const decor = d.find((x) => x.familia === "DECOR NEWLINE");
    expect(decor?.origem).toBe("padrao");
    expect(decor?.metaOficial).toBe(decor?.referencia);
  });

  it("visão do representante: atingimento pronto, sem base financeira nem IA", () => {
    const v = repView(state);
    expect(v.atingimento.PERFIL).toEqual({ ratio: 0.5, fonte: "realizado" });
    expect(v.atingimento["PRO LED"]).toEqual({ ratio: 0.8, fonte: "estimado" });
    const json = JSON.stringify(v);
    expect(json).not.toMatch(
      /comentario_gestor|ai_suggestions|agendadas|"base"|familia_pct|client_id/,
    );
    expect(json).not.toMatch(/"origem"/);
  });

  it("mantém as metas do Portal sem reconstruir o atingimento Newline de um snapshot", () => {
    const v = repView(state, "Gold", { PERFIL: 0.75 }, true);
    expect(v.atingimento).toEqual({});
    expect(v.items).toEqual(repView(state, "Gold").items);
  });

  it("visão do representante: sem metas gravadas pela gestão, usa meta padrão da categoria", () => {
    const emptyState: GoalsState = {
      cycle: null,
      items: [],
      rep_suggestions: [],
      ai_suggestions: [],
      base: {
        realizado: { "DECOR NEWLINE": 1250 },
        familia_pct: { "DECOR STUDIO": 0.85 },
      },
    };
    const v = repView(emptyState, "Silver");
    expect(v.items).toHaveLength(7);
    expect(v.items.find((i) => i.familia === "DECOR NEWLINE")?.meta_mensal).toBe(1000);
    expect(v.items.find((i) => i.familia === "DECOR STUDIO")?.meta_mensal).toBe(1500);
    expect(v.atingimento["DECOR NEWLINE"]).toEqual({ ratio: 1.25, fonte: "realizado" });
    expect(v.atingimento["DECOR STUDIO"]).toEqual({ ratio: 0.85, fonte: "estimado" });
  });

  it("agrupa o histórico de sugestões por envio e remove campos internos", () => {
    const history = groupRepSuggestionHistory([
      {
        changed_at: "2026-11-24T10:00:00Z",
        familia: "PERFIL",
        dados_novos: { valor: "1200.00", justificativa: "Novo projeto", company_id: "privado" },
      },
      {
        changed_at: "2026-11-24T10:00:00Z",
        familia: "PRO LED",
        dados_novos: { valor: 800, justificativa: "Reposição" },
      },
      {
        changed_at: "2026-11-20T09:00:00Z",
        familia: "INVALIDA",
        dados_novos: { valor: 1 },
      },
    ]);
    expect(history).toEqual([
      {
        sent_at: "2026-11-24T10:00:00Z",
        items: [
          { familia: "PERFIL", valor: 1200, justificativa: "Novo projeto" },
          { familia: "PRO LED", valor: 800, justificativa: "Reposição" },
        ],
      },
    ]);
    expect(JSON.stringify(history)).not.toContain("company_id");
  });

  it("argumentos da RPC do gestor", () => {
    const d = setMetaOficial(hydrateDrafts(buildInitialDrafts("Gold"), state), "PERFIL", 1300);
    const p = buildSavePayload(d, "gestor", ["PERFIL"]);
    if (p.perfil !== "gestor") throw new Error("perfil");
    const args = gestorRpcArgs(p);
    expect(args.metas).toEqual([
      expect.objectContaining({ familia: "PERFIL", meta_mensal: 1300, origem: "gestor" }),
    ]);
    expect(args).not.toHaveProperty("sugestoes_ia");
  });

  it("salvar no painel = revisão do gestor: IA ou representante adotados viram meta do gestor", () => {
    const base = hydrateDrafts(buildInitialDrafts("Gold"), state);
    const payload = {
      perfil: "gestor" as const,
      metas: [
        {
          familia: "PERFIL",
          meta_oficial: 900,
          comentario_gestor: "",
          origem: "ia",
          referencia: null,
        },
        {
          familia: "PRO LED",
          meta_oficial: 800,
          comentario_gestor: "cliente em expansão",
          origem: "representante",
          referencia: null,
        },
        {
          familia: "PRO LAMP",
          meta_oficial: 500,
          comentario_gestor: "",
          origem: "padrao",
          referencia: 500,
        },
        {
          familia: "DECOR STUDIO",
          meta_oficial: 700,
          comentario_gestor: MARCA_MINIMO_MASSA,
          origem: "ia",
          referencia: null,
        },
      ],
    } as Extract<ReturnType<typeof buildSavePayload>, { perfil: "gestor" }>;
    expect(base.length).toBe(7);
    const m = gestorRpcArgs(payload).metas;
    expect(m.map((x) => x.origem)).toEqual(["gestor", "gestor", "padrao", "gestor"]);
    expect(m[0].comentario_gestor).toBe("Valor adotado da sugestão da IA pelo gestor.");
    expect(m[1].comentario_gestor).toBe(
      "cliente em expansão Valor adotado da sugestão do representante pelo gestor.",
    );
    expect(m[2].comentario_gestor).toBe("");
    expect(m[3].comentario_gestor).toBe("Valor adotado da sugestão da IA pelo gestor.");
    // salvar de novo não repete a nota
    const again = gestorRpcArgs({
      ...payload,
      metas: [{ ...payload.metas[0], comentario_gestor: m[0].comentario_gestor }],
    }).metas[0];
    expect(again.comentario_gestor).toBe("Valor adotado da sugestão da IA pelo gestor.");
  });

  it("competências: semestre vigente + próximo semestre, padrão no início do próximo", () => {
    const c = { id: "c", inicio: "2026-07-01", fim: "2026-12-01" };
    const r = competenciasDoCiclo(c, null, new Date(2026, 10, 25));
    expect(r.meses).toHaveLength(12);
    expect(r.meses[0]).toBe("2026-07-01");
    expect(r.meses[6]).toBe("2027-01-01");
    expect(r.meses[11]).toBe("2027-06-01");
    expect(r.padrao).toBe("2027-01-01");
    // próximo semestre já programado
    const prox = { id: "p", inicio: "2027-01-01", fim: "2027-06-01" };
    expect(competenciasDoCiclo(c, prox, new Date(2026, 10, 25)).meses).toHaveLength(12);
    expect(competenciasDoCiclo(c, prox, new Date(2026, 10, 25)).padrao).toBe("2027-01-01");
    // sem ciclo: semestre corrente + próximo
    const novo = competenciasDoCiclo(null, null, new Date(2026, 10, 23));
    expect(novo.meses[0]).toBe("2026-07-01");
    expect(novo.meses).toHaveLength(12);
    expect(novo.padrao).toBe("2027-01-01");
    // 1º semestre: padrão jul do mesmo ano
    const s1 = { id: "s", inicio: "2027-01-01", fim: "2027-06-01" };
    expect(competenciasDoCiclo(s1, null, new Date(2027, 1, 3)).padrao).toBe("2027-07-01");
    // ciclo legado fora do calendário (nov/26–abr/27): jan/27 está no ciclo
    const leg = { id: "l", inicio: "2026-11-01", fim: "2027-04-01" };
    const rl = competenciasDoCiclo(leg, null, new Date(2026, 10, 25));
    expect(rl.padrao).toBe("2027-01-01");
    expect(rl.meses).toContain("2027-07-01");
  });

  it("ciclo semestral: rótulo, próximo semestre e vencimento", () => {
    const c = { id: "c", inicio: "2026-07-01", fim: "2026-12-01" };
    expect(cycleInfo(c, new Date(2026, 10, 10))).toEqual({
      label: "2º semestre 2026 (jul/26 – dez/26)",
      meses: 6,
      vencido: false,
      proximoLabel: "1º semestre 2027",
    });
    expect(cycleInfo(c, new Date(2027, 0, 2)).vencido).toBe(true);
    const s1 = cycleInfo({ id: "s", inicio: "2027-01-01", fim: "2027-06-01" });
    expect(s1.label).toBe("1º semestre 2027 (jan/27 – jun/27)");
    expect(s1.proximoLabel).toBe("2º semestre 2027");
    // ciclo legado fora do calendário: só o intervalo
    expect(cycleInfo({ id: "x", inicio: "2026-11-01", fim: "2027-04-01" }).label).toBe(
      "nov/26 – abr/27",
    );
  });
});
