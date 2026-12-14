import { describe, it, expect } from "vitest";
import { parseVisaoImersao2File, buildVisaoImersao2ViewModel } from "./visao-imersao-2-import";
import {
  matchPerformanceRow,
  normalizeCommercialName,
  stripCorporateSuffixes,
} from "./client-commercial-resolver";

// Exemplos sintéticos e versionados em código; não dependem de drops locais do Orca.
function relatorioSintetico(
  client: { name: string; trade_name?: string },
  aliases: { trade_name?: string; documento?: string } = {},
) {
  const body = {
    schema: "visao_imersao_2_data_v1",
    block: "visao_imersao_2",
    client: {
      ...client,
      representative: "Representante Exemplo",
      location: "Salvador, BA",
      visit_date: "2026-01-10",
    },
    ...aliases,
    brands_observed: [],
    families_analyzed: [],
    perspectives: [],
    quotes: [],
    signals: [],
  };
  const fence = "```";
  return [
    "# Relatório de imersão",
    "",
    fence + "json visao_imersao_2",
    JSON.stringify(body),
    fence,
  ].join("\n");
}

describe("Visao Imersao 2 - Parser e Vinculo Comercial", () => {
  it("preserva razão social, nome fantasia e dados da visita", () => {
    const name = "DISTRIBUIDORA EXEMPLO DE ILUMINAÇÃO LTDA";
    const tradeName = "ILUMINAÇÃO EXEMPLO";
    const data = parseVisaoImersao2File(relatorioSintetico({ name, trade_name: tradeName }));

    expect(data.client.name).toBe(name);
    expect(data.client.trade_name).toBe(tradeName);
    expect(data.trade_name).toBe(tradeName);
    expect(data.client.representative).toBe("Representante Exemplo");
    expect(data.client.location).toBe("Salvador, BA");

    const vm = buildVisaoImersao2ViewModel(data);
    expect(vm.metadata.client_name).toBe(name);
    expect(vm.metadata.client_trade_name).toBe(tradeName);
    expect(vm.metadata.representative_name).toBe("Representante Exemplo");
  });

  it("normaliza o nome fantasia e o documento do bloco para o cliente", () => {
    const name = "COMÉRCIO DE MATERIAL ELÉTRICO EXEMPLO";
    const tradeName = "COMÉRCIO EXEMPLO";
    const documento = "00.000.000/0000-00"; // Identificador sintético; o parser preserva o formato.
    const data = parseVisaoImersao2File(
      relatorioSintetico({ name }, { trade_name: tradeName, documento }),
    );

    expect(data.client.name).toBe(name);
    expect(data.client.trade_name).toBe(tradeName);
    expect(data.client.documento).toBe(documento);
    expect(data.client.cnpj).toBe(documento);
    expect(data.client.representative).toBe("Representante Exemplo");
    expect(data.client.location).toBe("Salvador, BA");

    const vm = buildVisaoImersao2ViewModel(data);
    expect(vm.metadata.client_name).toBe(name);
    expect(vm.metadata.client_trade_name).toBe(tradeName);
  });

  it("reconhece correspondencia entre razao social, trade_name e linha de performance", () => {
    const client = {
      razao_social: "RSS DISTRIBUIDORA DE MATERIAL ELETRICO E SERVICOS LTDA",
      nome_fantasia: "ALL LED BAHIA",
    };

    // 1. Linha na planilha do representante com o nome fantasia
    expect(matchPerformanceRow("ALL LED BAHIA", client)).toBe(true);
    expect(matchPerformanceRow("All Led Bahia", client)).toBe(true);
    expect(matchPerformanceRow("ALL LED", client)).toBe(true);

    // 2. Linha na planilha com a razão social sem LTDA
    expect(matchPerformanceRow("RSS DISTRIBUIDORA DE MATERIAL ELETRICO E SERVICOS", client)).toBe(
      true,
    );
    expect(matchPerformanceRow("RSS DISTRIBUIDORA", client)).toBe(true);

    // 3. Normalização e remoção de sufixos
    expect(normalizeCommercialName("RSS DISTRIBUIDORA DE MATERIAL ELÉTRICO E SERVIÇOS LTDA.")).toBe(
      "RSS DISTRIBUIDORA DE MATERIAL ELETRICO E SERVICOS LTDA",
    );
    expect(stripCorporateSuffixes("RSS DISTRIBUIDORA DE MATERIAL ELÉTRICO E SERVIÇOS LTDA.")).toBe(
      "RSS DISTRIBUIDORA DE MATERIAL ELETRICO E SERVICOS",
    );
  });
});

describe("parseVisaoImersao2File sem bloco client (parceiro)", () => {
  it("aceita client null e deriva o cliente do parceiro", () => {
    const body = JSON.stringify({
      schema: "visao_imersao_2_data_v1",
      block: "visao_imersao_2",
      client: null,
      partner: { name: "POLO Arquitetura", kind: "Arquiteto", city: "Curitiba" },
      brands_observed: [],
      families_analyzed: [],
      perspectives: [],
      quotes: [],
      signals: [],
    });
    const md = "# Relatório POLO\n\n```json visao_imersao_2\n" + body + "\n```\n";
    const data = parseVisaoImersao2File(md);
    expect(data.client.name).toBe("POLO Arquitetura");
    expect(data.client.location).toBe("Curitiba");
    expect(data.partner.kind).toBe("Arquiteto");
  });
});
