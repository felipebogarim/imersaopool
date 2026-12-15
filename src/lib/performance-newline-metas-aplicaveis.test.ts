import { describe, expect, it } from "vitest";
import { selecionarMetaAplicavel } from "./performance-newline-metas-aplicaveis";

const gestor = {
  familia: "PERFIL",
  vigenteDesde: "2026-11-01",
  metaMensal: 120,
  origem: "gestor",
  aceiteFormal: false,
};
const ciclo = {
  idCarteiraConfirmado: "erp:4580",
  inicio: "2026-07-01",
  fim: "2026-12-01",
  itens: [gestor],
};
const contexto = {
  idCarteira: "erp:4580",
  familia: "PERFIL",
  competencia: "2026-11-01",
  metaHistorica: 100,
  ciclos: [ciclo],
};

describe("seleção proposta de metas oficiais", () => {
  it("usa meta do gestor somente dentro da vigência e preserva a planilha anterior", () => {
    expect(selecionarMetaAplicavel(contexto)).toEqual({ valor: 120, origem: "ciclo" });
    expect(selecionarMetaAplicavel({ ...contexto, competencia: "2026-10-01" })).toEqual({
      valor: 100,
      origem: "planilha",
    });
  });

  it("descarta início em janeiro de um ciclo fechado em dezembro", () => {
    expect(
      selecionarMetaAplicavel({
        ...contexto,
        competencia: "2027-01-01",
        metaHistorica: null,
        ciclos: [{ ...ciclo, itens: [{ ...gestor, vigenteDesde: "2027-01-01" }] }],
      }),
    ).toBeNull();
  });

  it("exige aceite explícito de IA e evita reativar o item anterior do gestor", () => {
    const ia = { ...gestor, vigenteDesde: "2026-12-01", origem: "ia", metaMensal: 150 };
    const dezembro = { ...contexto, competencia: "2026-12-01", metaHistorica: null };
    expect(
      selecionarMetaAplicavel({ ...dezembro, ciclos: [{ ...ciclo, itens: [gestor, ia] }] }),
    ).toBeNull();
    expect(
      selecionarMetaAplicavel({
        ...dezembro,
        ciclos: [{ ...ciclo, itens: [gestor, { ...ia, aceiteFormal: true }] }],
      }),
    ).toEqual({ valor: 150, origem: "ciclo" });
  });

  it("recusa identidade pendente, ciclos sobrepostos e empate de vigência", () => {
    expect(
      selecionarMetaAplicavel({ ...contexto, idCarteira: null, metaHistorica: null }),
    ).toBeNull();
    expect(
      selecionarMetaAplicavel({ ...contexto, ciclos: [ciclo, ciclo], metaHistorica: null }),
    ).toBeNull();
    expect(
      selecionarMetaAplicavel({
        ...contexto,
        metaHistorica: null,
        ciclos: [{ ...ciclo, itens: [gestor, { ...gestor, metaMensal: 200 }] }],
      }),
    ).toBeNull();
  });

  it("preserva R$ 3.000 no ciclo correto e deixa R$ 2.000 fora do ciclo para revisão", () => {
    const dezembro = {
      ...ciclo,
      itens: [{ ...gestor, familia: "DECOR STUDIO", vigenteDesde: "2027-01-01", metaMensal: 2000 }],
    };
    const janeiro = {
      ...ciclo,
      inicio: "2027-01-01",
      fim: "2027-06-01",
      itens: [{ ...gestor, familia: "DECOR STUDIO", vigenteDesde: "2027-01-01", metaMensal: 3000 }],
    };
    const consulta = {
      ...contexto,
      familia: "DECOR STUDIO",
      competencia: "2027-01-01",
      metaHistorica: null,
    };
    expect(selecionarMetaAplicavel({ ...consulta, ciclos: [dezembro, janeiro] })).toEqual({
      valor: 3000,
      origem: "ciclo",
    });
    expect(selecionarMetaAplicavel({ ...consulta, ciclos: [dezembro] })).toBeNull();
    expect(
      selecionarMetaAplicavel({ ...consulta, idCarteira: null, ciclos: [dezembro, janeiro] }),
    ).toBeNull();
  });

  it("não antecipa um valor visualizado em novembro com início registrado para janeiro", () => {
    const item = {
      ...gestor,
      familia: "FITAS E FONTES",
      vigenteDesde: "2027-01-01",
      metaMensal: 7000,
    };
    const consulta = {
      ...contexto,
      familia: "FITAS E FONTES",
      ciclos: [{ ...ciclo, itens: [item] }],
      metaHistorica: null,
    };
    expect(selecionarMetaAplicavel(consulta)).toBeNull();
    expect(selecionarMetaAplicavel({ ...consulta, competencia: "2027-01-01" })).toBeNull();
  });
});
