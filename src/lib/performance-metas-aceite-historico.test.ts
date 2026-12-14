import { describe, expect, it } from "vitest";
import { temAceiteHistorico, versaoDoItem } from "./performance-metas-aceite-historico.server";

const NEWLINE = "c86498e0-be56-4ed4-a362-6cdfbf72eff7";
const item = {
  id: "00000000-0000-0000-0000-000000000001",
  familia: "PERFIL",
  vigente_desde: "2026-11-01",
  meta_mensal: 1000,
  origem: "ia",
  comentario_gestor: "",
};

describe("aceite histórico vinculado à versão do item", () => {
  it("a impressão muda com qualquer campo da versão", () => {
    const v = versaoDoItem(item);
    expect(versaoDoItem({ ...item, meta_mensal: 1001 })).not.toBe(v);
    expect(versaoDoItem({ ...item, vigente_desde: "2027-01-01" })).not.toBe(v);
    expect(versaoDoItem({ ...item, comentario_gestor: "x" })).not.toBe(v);
    expect(versaoDoItem({ ...item, vigente_desde: "2026-11-01T00:00:00" })).toBe(v);
  });

  it("não reconhece item fora do registro, de outra origem ou de outra empresa", () => {
    expect(temAceiteHistorico(NEWLINE, item)).toBe(false);
    expect(temAceiteHistorico(NEWLINE, { ...item, origem: "gestor" })).toBe(false);
    expect(temAceiteHistorico("outra", item)).toBe(false);
  });
});
