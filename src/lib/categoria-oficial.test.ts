import { describe, expect, it } from "vitest";
import {
  avaliarRevisaoCategoria,
  apuracaoDaLinhaNewline,
  competenciasFechadas,
  previaDaDecisao,
  reversaoPermitida,
  distanciaAoPiso,
  janelaApuradaAte,
  janelaRevisao,
  proximaRevisao,
  type FaturamentoApurado,
} from "./categoria-oficial";

const meses = (n: number, ano = 2026) =>
  Array.from({ length: n }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}-01`);
const fat = (valor: number, n: number, extra: Partial<FaturamentoApurado> = {}) => ({
  valor,
  competencias: meses(n),
  certificado: true,
  ...extra,
});

describe("categoria oficial: avaliação anual (jan–dez)", () => {
  it("janela anual jan–dez, vigente em 1º/jan seguinte", () => {
    expect(janelaRevisao("anual", 2026)).toMatchObject({
      inicio: "2026-01-01",
      fim: "2026-12-01",
      meses: 12,
      vigenteDesde: "2027-01-01",
    });
  });

  it("próxima revisão é sempre a anual, também no primeiro semestre (ciclo de metas semestral não muda isso)", () => {
    for (const hoje of ["2026-03-15", "2026-06-30", "2026-07-01", "2026-12-13"]) {
      expect(proximaRevisao(hoje)).toMatchObject({
        tipo: "anual",
        vigenteDesde: "2027-01-01",
        apuracao: { inicio: "2026-01-01", fim: "2026-12-01" },
      });
    }
  });

  it("primeiro semestre acima do piso Gold não promove: falta o ano completo", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Silver",
      faturamento: fat(6000 * 12, 6),
    });
    expect(d).toMatchObject({
      resultado: "bloqueada",
      motivo: "periodo_incompleto",
      categoriaNova: "Silver",
    });
    expect(d.pisosPeriodo).toEqual({ Silver: 36000, Gold: 72000, Black: 240000 });
  });

  it("anual com o ano completo pode rebaixar", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Gold",
      faturamento: fat(3000 * 12, 12),
    });
    expect(d).toMatchObject({ resultado: "rebaixada", categoriaNova: "Silver" });
  });

  it("promoção anual: Gold com o ano acima do piso Black sobe para Black", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Gold",
      faturamento: fat(20000 * 12, 12),
    });
    expect(d).toMatchObject({
      resultado: "promovida",
      categoriaNova: "Black",
      vigenteDesde: "2027-01-01",
    });
  });

  it("manutenção anual: Silver dentro da faixa Silver mantém", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Silver",
      faturamento: fat(4000 * 12, 12),
    });
    expect(d).toMatchObject({ resultado: "mantida", categoriaNova: "Silver" });
  });

  it("rebaixamento anual: Black com o ano na faixa Gold desce para Gold", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Black",
      faturamento: fat(10000 * 12, 12),
    });
    expect(d).toMatchObject({ resultado: "rebaixada", categoriaNova: "Gold" });
  });

  it("período incompleto bloqueia (o cliente mantém a categoria vigente)", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Black",
      faturamento: fat(10000 * 10, 10),
    });
    expect(d).toMatchObject({
      resultado: "bloqueada",
      motivo: "periodo_incompleto",
      categoriaNova: "Black",
    });
  });

  it("faturamento não certificado ou divergente bloqueia, mesmo com valor suficiente", () => {
    const naoCert = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Silver",
      faturamento: fat(999999, 12, { certificado: false }),
    });
    expect(naoCert).toMatchObject({
      resultado: "bloqueada",
      motivo: "faturamento_nao_certificado",
      categoriaNova: "Silver",
    });
    const div = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Gold",
      faturamento: fat(999999, 12, { divergente: true }),
    });
    expect(div.motivo).toBe("faturamento_divergente");
  });

  it("abaixo do piso Silver na anual não inventa categoria: pede decisão formal", () => {
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "Silver",
      faturamento: fat(100, 12),
    });
    expect(d).toMatchObject({ resultado: "bloqueada", motivo: "abaixo_do_piso_silver" });
  });

  it("ROVA: Black oficial; atingimento de meta não entra; faturamento parcial só informa distância", () => {
    // Jan–out/2026 real (Performance Newline): R$ 197.123,22; meta do período não importa aqui.
    const d = avaliarRevisaoCategoria({
      tipo: "anual",
      ano: 2026,
      categoriaVigente: "BLACK",
      faturamento: fat(197123.22, 10),
    });
    expect(d).toMatchObject({ resultado: "bloqueada", categoriaNova: "Black" });
    expect(distanciaAoPiso("Black", 197123.22, 12)).toEqual({
      piso: 240000,
      distancia: 240000 - 197123.22,
    });
  });
});

describe("apuração real para a faixa de categoria", () => {
  it("janela: só competências fechadas da próxima revisão", () => {
    expect(janelaApuradaAte("2026-12-13")).toEqual({
      tipo: "anual",
      vigenteDesde: "2027-01-01",
      inicio: "2026-01-01",
      fim: "2026-11-01",
      meses: 11,
    });
    expect(janelaApuradaAte("2026-08-02")?.fim).toBe("2026-07-01");
    expect(janelaApuradaAte("2026-04-10")).toMatchObject({
      tipo: "anual",
      fim: "2026-03-01",
      vigenteDesde: "2027-01-01",
    });
    expect(janelaApuradaAte("2027-01-05")).toBeNull();
  });

  it("linha Newline: faturamento real total; sigilo e pendência não mostram R$", () => {
    const d = { competencias: meses(10), resultado: {} };
    const l = { pendente: false, total: { realizado: 197123.22 }, valor_sem_familia: 100 };
    expect(apuracaoDaLinhaNewline(d, l)).toMatchObject({ valor: 197223.22, fonte: "newline" });
    expect(apuracaoDaLinhaNewline({ ...d, resultado: { sigiloso: true } }, l).valor).toBeNull();
    expect(apuracaoDaLinhaNewline(d, { ...l, pendente: true }).fonte).toBe("indisponivel");
    expect(apuracaoDaLinhaNewline(d, null).valor).toBeNull();
  });
});

describe("prévia, registro e reversão", () => {
  it("prévia bloqueada não é registrável; abaixo de Silver pede decisão administrativa", () => {
    const bloq = previaDaDecisao(
      avaliarRevisaoCategoria({
        tipo: "anual",
        ano: 2026,
        categoriaVigente: "Gold",
        faturamento: fat(100, 12),
      }),
    );
    expect(bloq).toMatchObject({ registravel: false, exigeDecisaoAdministrativa: true });
    const ok = previaDaDecisao(
      avaliarRevisaoCategoria({
        tipo: "anual",
        ano: 2026,
        categoriaVigente: "Gold",
        faturamento: fat(300000, 12),
      }),
    );
    expect(ok.registravel).toBe(true);
    // assinatura muda se o faturamento recalculado mudar (registro recusa prévia desatualizada)
    const outro = previaDaDecisao({ ...ok.decisao, faturamento: 300000.01 });
    expect(outro.assinatura).not.toBe(ok.assinatura);
  });

  it("competências fechadas: o mês corrente nunca conta como apurado", () => {
    expect(competenciasFechadas(meses(12), "2026-12-01")).toHaveLength(11);
  });

  it("reversão: só a última, nunca reversão de reversão, restaura a anterior", () => {
    const h = [
      {
        id: "d1",
        categoria_anterior: "Gold" as const,
        categoria_nova: "Black" as const,
        tipo_revisao: "anual" as const,
        resultado: "promovida" as const,
        vigente_desde: "2027-01-01",
        revoga_decisao: null,
        decidido_em: "2027-01-02T10:00:00Z",
      },
    ];
    expect(reversaoPermitida(h, "d1")).toEqual({ ok: true, restaura: "Gold" });
    const h2 = [
      ...h,
      {
        ...h[0],
        id: "d2",
        resultado: "reversao" as const,
        categoria_anterior: "Black" as const,
        categoria_nova: "Gold" as const,
        revoga_decisao: "d1",
        decidido_em: "2027-01-03T10:00:00Z",
      },
    ];
    expect(reversaoPermitida(h2, "d1").ok).toBe(false);
    expect(reversaoPermitida(h2, "d2").ok).toBe(false);
  });
});
