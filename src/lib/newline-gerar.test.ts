import { describe, expect, it } from "vitest";
import { LIMITE_LINHAS_API, agregadosPorMes, gerarUploadNewline, type Rpc } from "./newline-gerar";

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

describe("gerarUploadNewline com planilha só de meta e farol", () => {
  it("escolhe a média mensal quando é ela que reproduz os faróis da planilha", async () => {
    const meses = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"];
    const rpc: Rpc = async (fn, args) => {
      switch (fn) {
        case "newline_svc_base_upload":
          return {
            id: "base",
            company_id: "emp",
            representative_id: "rep",
            origem: "importacao_deterministica",
            ativo: true,
            periodo_label: "Jan a Out",
            periodo_inicio: "2026-01-01",
            periodo_fim: "2026-10-31",
            familias: ["PERFIL", "PRO LED"],
            rows: [
              {
                razao_social: "ALFA",
                categoria: null,
                ordem: 1,
                metas: { PERFIL: 1000, "PRO LED": 500 },
                realizado: {},
                media: {},
              },
            ],
          };
        case "newline_q_linhas_upload":
          return [{ razao_social: "ALFA", familia_pct: { PERFIL: 0.95, "PRO LED": 0.25 } }];
        case "newline_svc_fat_agregado":
          // R$ 980/mês em PERFIL e R$ 50/mês em PRO LED: média ótima e abaixo; acumulado excelente
          return meses.includes(String(args._inicio).slice(5, 7))
            ? [
                { cod_cliente: 1, competencia: args._inicio, familia: "PERFIL", valor: 980 },
                { cod_cliente: 1, competencia: args._inicio, familia: "PRO LED", valor: 50 },
              ]
            : [];
        case "newline_svc_clientes":
          return [
            {
              codigo: 1,
              razao: "ALFA",
              fantasia: null,
              consolidador: 1,
              consolidador_nome: "ALFA",
            },
          ];
        case "newline_svc_clientes_pf":
          return [{ id: "c1", razao_social: "ALFA", nome_fantasia: null, codigo_erp: "1" }];
        case "newline_svc_decisoes":
          return [];
        default:
          throw new Error(`chamada inesperada: ${fn}`);
      }
    };
    const r = await gerarUploadNewline(rpc, {
      companyId: "emp",
      representativeId: "rep",
      codRepresentante: 4939,
      baseUploadId: "base",
      somenteComparar: true,
    });
    expect(r.modalidade).toBe("media");
    expect(r.comparacao.tipo).toBe("farol");
    expect(r.comparacao.dentro_1pct).toBe(2);
    expect(r.comparacao.criterio_modalidade).toMatch(/media: 100%/);
    expect(r.upload_id).toBeNull();
  });
});
