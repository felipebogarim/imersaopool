import { describe, expect, it } from "vitest";
import { motivoCelula, vinculoPendenteDaLinha } from "./performance-celula-motivo";

describe("motivoCelula", () => {
  const pend = (s: string) => `Newline: vínculo pendente (${s})`;
  it("versão Newline: distingue consolidador pendente de cliente sem vínculo", () => {
    expect(
      motivoCelula({ status: null, observacao: pend("grupo_pendente"), versaoNewline: true }),
    ).toBe("consolidador_pendente");
    for (const s of ["nao_encontrada", "ambigua", "provavel", "conflito"])
      expect(motivoCelula({ status: null, observacao: pend(s), versaoNewline: true })).toBe(
        "cliente_sem_vinculo",
      );
  });
  it("versão Newline: sem faturamento, sem meta e célula com valor", () => {
    expect(motivoCelula({ status: "sem_compra", versaoNewline: true })).toBe("sem_faturamento");
    expect(motivoCelula({ status: null, observacao: null, versaoNewline: true })).toBe("sem_meta");
    expect(motivoCelula({ status: "otimo", versaoNewline: true })).toBeNull();
  });
  it("planilha manual: ausência continua 'Sem dado' e 0% continua farol", () => {
    expect(motivoCelula({ status: null, versaoNewline: false })).toBe("indisponivel");
    expect(motivoCelula({ status: "sem_compra", versaoNewline: false })).toBeNull();
  });
  it("observação sem o prefixo da Newline não é vínculo pendente", () => {
    expect(vinculoPendenteDaLinha("Edição manual em 10/12")).toBeNull();
  });
});
