import { describe, expect, it } from "vitest";
import { baseDaCarteira } from "./performance-newline-carteira";
import { montarPerformanceNewline } from "./newline-performance";
import {
  criarResolvedorMetasOficiais,
  evidenciasDosCiclos,
} from "./performance-newline-metas-oficiais";
import { calcularPerformancePeriodo } from "./performance-newline-periodo";

const COMP = "2026-11-01";
const pf = [
  {
    id: "c1",
    razao_social: "ACME LTDA",
    nome_fantasia: null,
    codigo_erp: "100",
    categoria: "Gold",
  },
];
const nl = [
  {
    codigo: 100,
    razao: "ACME LTDA",
    fantasia: null,
    consolidador: 100,
    consolidador_nome: "ACME LTDA",
    status: "ATIVO",
    categoria: "Gold",
  },
];
const ciclo = {
  id: "k1",
  client_id: "c1",
  vinculo_confirmado_em: "2026-01-10T00:00:00Z",
  renovado_de: null,
  cliente_key: "ACME LTDA",
  razao_social: "ACME LTDA",
  inicio: "2026-07-01",
  fim: "2026-12-01",
  itens: [
    {
      id: "i1",
      familia: "PERFIL",
      vigente_desde: "2026-07-01",
      meta_mensal: 1000,
      origem: "gestor",
      comentario_gestor: "Importada da planilha-base",
    },
  ],
};

describe("carteira da integração (sem planilha)", () => {
  it("uma linha por cadastro dos ciclos, sem metas nem período de planilha", () => {
    const b = baseDaCarteira([ciclo, { ...ciclo, cliente_key: "acme ltda" }], pf);
    expect(b.periodo_inicio).toBeNull();
    expect(b.rows).toEqual([{ razao_social: "ACME LTDA", categoria: null, ordem: 1, metas: {} }]);
    expect(b.familias).toContain("PERFIL");
  });

  it("ciclo com e sem cadastro vinculado do mesmo cliente vira uma linha só", () => {
    const b = baseDaCarteira(
      [ciclo, { ...ciclo, client_id: null, cliente_key: "ACME  LTDA ", razao_social: null }],
      pf,
    );
    expect(b.rows.map((r) => r.razao_social)).toEqual(["ACME LTDA"]);
  });

  it("realizado da integração e meta do ciclo por identidade; quem faturou sem ciclo entra sem meta", () => {
    const base = baseDaCarteira([ciclo], pf);
    const res = montarPerformanceNewline({
      base,
      competencias: [COMP],
      agregados: [
        { cod_cliente: 100, competencia: COMP, familia: "PERFIL", valor: 500 },
        { cod_cliente: 200, competencia: COMP, familia: "PRO LED", valor: 70 },
      ],
      clientesPF: pf,
      clientesNL: [
        ...nl,
        { ...nl[0], codigo: 200, razao: "OUTRO", consolidador: 200, consolidador_nome: "OUTRO" },
      ],
      modalidade: "realizado",
    });
    const acme = res.linhas.find((l) => l.razao_social === "ACME LTDA")!;
    expect(acme.vinculo.status).toBe("confirmada");
    expect(acme.realizado.PERFIL).toBe(500);
    expect(acme.categoria_fonte).not.toBe("planilha");
    expect(res.linhas.some((l) => l.vinculo.status === "confirmada_sem_meta")).toBe(true);

    const metaDe = criarResolvedorMetasOficiais(
      { periodo_inicio: null, periodo_fim: null, modalidade: "realizado", familias: base.familias },
      [ciclo],
      res.linhas,
      {
        consolidadorDe: new Map([
          [100, 100],
          [200, 200],
        ]),
        codigoDoCadastro: new Map([["c1", 100]]),
      },
      evidenciasDosCiclos([ciclo], () => false),
    );
    expect(metaDe(acme, "PERFIL", COMP)).toEqual({ valor: 1000, origem: "ciclo" });
    const r = calcularPerformancePeriodo({
      linhas: res.linhas,
      familias: base.familias,
      competencias: [COMP],
      metaDe,
    });
    expect(r.totais.total.meta).toBe(1000);
  });
});
