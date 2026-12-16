import { describe, expect, it } from "vitest";
import { montarPerformanceNewline, type BaseUpload, type ClienteNL } from "./newline-performance";
import {
  conferirPerformanceComCorporativo,
  reconciliarPorConsolidador,
  type NotaConsolidada,
} from "./newline-reconciliacao";

const FAM = ["PERFIL"];
const comp = ["2026-01-01", "2026-02-01", "2026-03-01"];
const nl: ClienteNL[] = [
  {
    codigo: 2,
    razao: "GRUPO BETA",
    fantasia: "BETA",
    consolidador: 2,
    consolidador_nome: "GRUPO BETA",
    status: "A",
    categoria: "Gold",
  },
  {
    codigo: 3,
    razao: "BETA FILIAL",
    fantasia: "BETA",
    consolidador: 2,
    consolidador_nome: "GRUPO BETA",
    status: "A",
    categoria: "Corporativo",
  },
];
const baseRep = (comMeta: boolean): BaseUpload => ({
  id: "u",
  periodo_label: "Jan a Mar 2026",
  periodo_inicio: "2026-01-01",
  periodo_fim: "2026-03-31",
  familias: FAM,
  rows: comMeta
    ? [
        {
          razao_social: "GRUPO BETA",
          categoria: "Gold",
          ordem: 1,
          metas: { PERFIL: 900 },
          media: {},
        },
      ]
    : [],
});
// Notas com o representante registrado: A até fev (troca de carteira), B a partir de mar.
const notas = [
  { rep: 10, cod_cliente: 2, competencia: "2026-01-01", valor: 300 },
  { rep: 10, cod_cliente: 3, competencia: "2026-02-01", valor: 100 },
  { rep: 20, cod_cliente: 3, competencia: "2026-03-01", valor: 300 },
  { rep: 20, cod_cliente: 2, competencia: "2026-03-01", valor: 50.25 },
];
const performanceDo = (rep: number, comMeta: boolean) =>
  montarPerformanceNewline({
    base: baseRep(comMeta),
    competencias: comp,
    agregados: notas
      .filter((n) => n.rep === rep)
      .map((n) => ({
        cod_cliente: n.cod_cliente,
        competencia: n.competencia,
        familia: "PERFIL" as const,
        valor: n.valor,
      })),
    clientesPF: [],
    clientesNL: nl,
    modalidade: "realizado",
  });
const realizadoDoGrupo = (r: ReturnType<typeof performanceDo>, cs: number) =>
  r.linhas
    .filter((l) => l.consolidador === cs || l.vinculo.cod_clientes.some((c) => c === 2 || c === 3))
    .reduce(
      (t, l) =>
        t +
        Object.values(l.realizado ?? {}).reduce((s, v) => s + Number(v ?? 0), 0) +
        Number(l.valor_sem_familia ?? 0),
      0,
    );

describe("reconciliação corporativo × representante", () => {
  it("total corporativo soma todas as notas do grupo; partes por representante da nota", () => {
    const corp = reconciliarPorConsolidador(
      notas.map<NotaConsolidada>((n) => ({
        consolidador: 2,
        cod_representante: n.rep,
        corporativo: n.cod_cliente === 3,
        valor: n.valor,
      })),
    ).get(2)!;
    expect(corp.total).toBe(750.25);
    expect(corp.total_corporativo).toBe(400);
    expect(corp.partes).toEqual([
      { cod_representante: 10, valor: 400, valor_corporativo: 100 },
      { cod_representante: 20, valor: 350.25, valor_corporativo: 300 },
    ]);
    expect(corp.reconciliado).toBe(true);
  });

  it("nota sem representante fica numa parte própria e o total continua reconciliado", () => {
    const corp = reconciliarPorConsolidador([
      { consolidador: 7, cod_representante: 10, valor: 0.1 },
      { consolidador: 7, cod_representante: null, valor: 0.2 },
    ]).get(7)!;
    expect(corp.total).toBe(0.3);
    expect(corp.partes.map((p) => p.cod_representante)).toEqual([null, 10]);
    expect(corp.reconciliado).toBe(true);
  });

  it("Performance de cada representante soma só as próprias notas e reconcilia com o corporativo", () => {
    const a = performanceDo(10, true);
    const b = performanceDo(20, false);
    // A meta continua no representante do ciclo (A); B não recebe meta por faturar o grupo.
    const linhaA = a.linhas.find((l) => l.consolidador === 2)!;
    expect(linhaA.metas).toEqual({ PERFIL: 900 });
    expect(b.linhas.every((l) => !Object.keys(l.metas ?? {}).length)).toBe(true);
    const corp = reconciliarPorConsolidador(
      notas.map((n) => ({ consolidador: 2, cod_representante: n.rep, valor: n.valor })),
    ).get(2)!;
    const conf = conferirPerformanceComCorporativo(
      corp,
      new Map([
        [10, realizadoDoGrupo(a, 2)],
        [20, realizadoDoGrupo(b, 2)],
      ]),
    );
    expect(realizadoDoGrupo(a, 2)).toBe(400);
    expect(realizadoDoGrupo(b, 2)).toBe(350.25);
    expect(conf).toEqual({ ok: true, diferenca: 0, divergencias: [] });
  });

  it("acusa nota contada em dois representantes (duplicidade)", () => {
    const corp = reconciliarPorConsolidador([
      { consolidador: 2, cod_representante: 10, valor: 400 },
      { consolidador: 2, cod_representante: 20, valor: 300 },
    ]).get(2)!;
    const conf = conferirPerformanceComCorporativo(
      corp,
      new Map([
        [10, 700],
        [20, 300],
      ]),
    );
    expect(conf.ok).toBe(false);
    expect(conf.diferenca).toBe(-300);
    expect(conf.divergencias).toEqual([
      { cod_representante: 10, corporativo: 400, performance: 700 },
    ]);
  });
});
