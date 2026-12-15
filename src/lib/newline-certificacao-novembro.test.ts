import { describe, expect, it } from "vitest";
import { estadosDasCompetencias, type ExecucaoFinanceira } from "./newline-integridade-periodo";

// Formato exato gravado pelo roteiro de certificação histórica (novembro/2026, Basso e Norberto).
const certificacao = (rep: number, sha256: string): ExecucaoFinanceira => ({
  status: "sucesso",
  tipo: "manual",
  competencia_inicio: "2026-11-01",
  competencia_fim: "2026-11-30",
  cod_representante: rep,
  resultado: {
    modo: "certificacao_historica",
    sha256,
    extraido_em: "2026-12-15T02:31:49.812+00:00",
    meses: [{ mes: "2026-11", representantes_conciliados: [rep] }],
  },
});
const basso = certificacao(
  4939,
  "a8b60bdf9ca5aeb2e9e7a788c1baef724b216d47f5e2747dbc6f86b8858a8c1d",
);
const norberto = certificacao(
  4623,
  "32796335c19124187b6453c20c223aacdfafd8be6d4236d0b20405935dbd4b17",
);
const runs = [basso, norberto];
const ano = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`);

describe("certificação de novembro/2026", () => {
  it("libera somente novembro para Basso e Norberto", () => {
    for (const rep of [4939, 4623]) {
      const estados = estadosDasCompetencias(ano, rep, runs);
      expect(estados.filter((e) => e.estado === "conciliado").map((e) => e.data)).toEqual([
        "2026-11-01",
      ]);
      expect(
        estados
          .filter((e) => e.data !== "2026-11-01")
          .every((e) => e.estado === "aguardando_certificacao"),
      ).toBe(true);
    }
  });

  it("a certificação de um representante não libera outro", () => {
    expect(estadosDasCompetencias(["2026-11-01"], 4623, [basso])[0].estado).toBe(
      "aguardando_certificacao",
    );
    expect(estadosDasCompetencias(["2026-11-01"], 5080, runs)[0].estado).toBe(
      "aguardando_certificacao",
    );
  });

  it("período anual misto continua bloqueado pelos meses não certificados", () => {
    const bloqueadas = estadosDasCompetencias(ano.slice(9, 12), 4939, runs).filter(
      (e) => e.estado !== "conciliado",
    );
    expect(bloqueadas.map((e) => e.data)).toEqual(["2026-10-01", "2026-12-01"]);
  });

  it("execução posterior com erro ou divergência em novembro volta a bloquear", () => {
    const erro: ExecucaoFinanceira = {
      ...basso,
      status: "erro",
      cod_representante: null,
      resultado: {},
    };
    expect(estadosDasCompetencias(["2026-11-01"], 4939, [erro, ...runs])[0].estado).toBe(
      "indisponivel",
    );
  });
});
