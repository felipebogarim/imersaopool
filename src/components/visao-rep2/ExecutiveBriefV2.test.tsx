import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BriefHeaderV2 } from "./ExecutiveBriefV2";

describe("resumo comercial da Visão Imersão 2", () => {
  it("não mostra falta de vínculo, semestre fixo ou venda histórica enquanto carrega", () => {
    const html = renderToStaticMarkup(createElement(BriefHeaderV2, {
      nome: "Cliente Exemplo",
      mode: "imersao",
      atingimentoPct: 123,
      carregandoComercial: true,
    }));
    expect(html).toContain("Carregando dados comerciais");
    expect(html).not.toContain("Aguardando vínculo");
    expect(html).not.toContain("1º Semestre 2026");
    expect(html).not.toContain("123,0%");
  });

  it("mantém a categoria e a trava de certificação sem inventar período", () => {
    const html = renderToStaticMarkup(createElement(BriefHeaderV2, {
      nome: "Cliente Exemplo",
      mode: "imersao",
      categoria: "Black",
      atingimentoPct: null,
      motivoSemAtingimento: "Aguardando certificação · 2026-12",
    }));
    expect(html).toContain("Black");
    expect(html).toContain("Aguardando certificação · 2026-12");
    expect(html).not.toContain("1º Semestre 2026");
  });
});
