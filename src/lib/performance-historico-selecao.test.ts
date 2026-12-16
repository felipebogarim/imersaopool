import { describe, expect, it } from "vitest";
import { rotuloVersaoHistorica, versaoHistoricaAtiva } from "./performance-historico-selecao";

const versoes = [
  {
    id: "v1",
    periodo_label: "1º semestre 2026",
    created_at: "2026-07-10T12:00:00Z",
    substituida_em: "2026-08-01T00:00:00Z",
  },
  {
    id: "v2",
    periodo_label: "Julho 2026",
    created_at: "2026-08-01T12:00:00Z",
    substituida_em: null,
  },
];

describe("seleção de versão histórica na Performance", () => {
  it("sem escolha, a tela segue na integração Newline", () => {
    expect(versaoHistoricaAtiva(null, "rep", versoes)).toBeNull();
  });
  it("a escolha vale só para o representante em que foi feita", () => {
    expect(versaoHistoricaAtiva({ repId: "rep", id: "v1" }, "rep", versoes)?.id).toBe("v1");
    expect(versaoHistoricaAtiva({ repId: "rep", id: "v1" }, "outro", versoes)).toBeNull();
  });
  it("versão inexistente (ou de outro representante) não é usada", () => {
    expect(versaoHistoricaAtiva({ repId: "rep", id: "x" }, "rep", versoes)).toBeNull();
  });
  it("rótulo identifica período, data e versão substituída", () => {
    expect(rotuloVersaoHistorica(versoes[0])).toBe(
      "1º semestre 2026 — versão de 10/07/2026 (substituída)",
    );
    expect(rotuloVersaoHistorica(versoes[1])).toBe("Julho 2026 — versão de 01/08/2026");
  });
});
