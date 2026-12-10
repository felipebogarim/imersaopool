import { describe, expect, it } from "vitest";
import { LIMITE_LINHAS_API, agregadosPorMes, type Rpc } from "./newline-gerar";

const linha = (competencia: string, cod: number) => ({
  cod_cliente: cod,
  competencia,
  familia: "PERFIL",
  valor: 10,
});

describe("agregadosPorMes", () => {
  it("busca um mês por chamada e junta tudo", async () => {
    const chamadas: Record<string, unknown>[] = [];
    const rpc: Rpc = async (fn, args) => {
      expect(fn).toBe("newline_svc_fat_agregado");
      chamadas.push(args);
      return [linha(String(args._inicio), 1), linha(String(args._inicio), 2)];
    };
    const r = await agregadosPorMes(rpc, "emp", 4224, ["2026-01-01", "2026-02-01"], "faturamento");
    expect(chamadas).toEqual([
      expect.objectContaining({
        _inicio: "2026-01-01",
        _fim: "2026-01-01",
        _cod_representante: 4224,
      }),
      expect.objectContaining({ _inicio: "2026-02-01", _fim: "2026-02-01", _regra: "faturamento" }),
    ]);
    expect(r).toHaveLength(4);
  });

  it("recusa em vez de truncar quando um mês chega ao limite da API", async () => {
    const rpc: Rpc = async (_fn, args) =>
      Array.from({ length: LIMITE_LINHAS_API }, (_, i) => linha(String(args._inicio), i));
    await expect(agregadosPorMes(rpc, "emp", 4224, ["2026-01-01"], "faturamento")).rejects.toThrow(
      /limite de 1000 linhas/,
    );
  });

  it("aceita mês sem faturamento", async () => {
    const rpc: Rpc = async () => null;
    expect(await agregadosPorMes(rpc, "emp", 1, ["2026-01-01"], "remessa")).toEqual([]);
  });
});
