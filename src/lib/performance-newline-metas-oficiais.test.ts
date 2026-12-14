import { describe, expect, it } from "vitest";
import { MARCA_MINIMO_MASSA } from "./performance-metas-bulk";
import {
  carteiraDaLinha,
  carteiraDoCiclo,
  criarResolvedorMetasOficiais,
  evidenciasDosCiclos,
  precedenciaOficialAtiva,
  type CicloOficialBruto,
  type ItemCicloOficial,
} from "./performance-newline-metas-oficiais";
import { calcularPerformancePeriodo, criarResolvedorMetas } from "./performance-newline-periodo";
import type { LinhaNewline } from "./newline-performance";

const base = {
  periodo_inicio: "2026-01-01",
  periodo_fim: "2026-10-01",
  modalidade: "media" as const,
  familias: ["Perfil", "Pro Led"],
};
// Grupo oficial 5080 = 4499, 4820, 5080; DIMEL 4580 sozinho.
const identidade = {
  consolidadorDe: new Map([
    [4499, 5080],
    [4820, 5080],
    [5080, 5080],
    [4580, 4580],
  ]),
  codigoDoCadastro: new Map([
    ["uuid-amx", 5080],
    ["uuid-dimel", 4580],
  ]),
};
const linha = (razao: string, status: string, cods: number[], metas = {}) =>
  ({
    razao_social: razao,
    categoria: null,
    ordem: 0,
    metas,
    total_meta: null,
    realizado: {},
    media: {},
    mensal: {},
    valor_sem_familia: 0,
    vinculo: { status, cod_clientes: cods, motivo: "" },
  }) as unknown as LinhaNewline;
const item = (p: Partial<ItemCicloOficial>): ItemCicloOficial => ({
  id: crypto.randomUUID(),
  familia: "PERFIL",
  vigente_desde: "2026-11-01",
  meta_mensal: 2000,
  origem: "gestor",
  comentario_gestor: "",
  ...p,
});
const ciclo = (p: Partial<CicloOficialBruto>): CicloOficialBruto => ({
  id: crypto.randomUUID(),
  client_id: "uuid-amx",
  vinculo_confirmado_em: "2026-12-14T00:00:00Z",
  renovado_de: null,
  inicio: "2026-07-01",
  fim: "2026-12-01",
  itens: [],
  ...p,
});
const resolver = (
  ciclos: CicloOficialBruto[],
  linhas: LinhaNewline[],
  aceite: (i: ItemCicloOficial) => boolean = () => false,
) =>
  criarResolvedorMetasOficiais(
    base,
    ciclos,
    linhas,
    identidade,
    evidenciasDosCiclos(ciclos, aceite),
  );

describe("precedência proposta das metas oficiais", () => {
  it("vale só para a carteira homologada", () => {
    expect(precedenciaOficialAtiva("4b96dd30-8d17-483b-8470-0ba6e6e5d4bc")).toBe(true);
    expect(precedenciaOficialAtiva("outra-carteira")).toBe(false);
  });

  it("jan–out/2026: só a planilha, mesmo com ciclo vinculado", () => {
    const amx = linha("AMX", "grupo_confirmado", [4499, 4820, 5080], { Perfil: 900 });
    const c = ciclo({ itens: [item({ vigente_desde: "2026-07-01", meta_mensal: 5000 })] });
    const r = resolver([c], [amx]);
    expect(r(amx, "Perfil", "2026-08-01")).toEqual({ valor: 900, origem: "planilha" });
    expect(r(amx, "Pro Led", "2026-08-01")).toBeNull();
  });

  it("nov–dez/2026: só meta oficial válida do ciclo vinculado ao grupo completo", () => {
    const amx = linha("AMX", "grupo_confirmado", [4499, 4820, 5080]);
    const c = ciclo({ itens: [item({})] });
    expect(resolver([c], [amx])(amx, "Perfil", "2026-11-01")).toEqual({
      valor: 2000,
      origem: "ciclo",
    });
    // sem confirmação do vínculo no ciclo, ou com parte do grupo na linha: sem meta
    expect(
      resolver([{ ...c, vinculo_confirmado_em: null }], [amx])(amx, "Perfil", "2026-11-01"),
    ).toBeNull();
    const parcial = linha("AMX", "confirmada", [5080]);
    expect(resolver([c], [parcial])(parcial, "Perfil", "2026-11-01")).toBeNull();
    const pendente = linha("AMX", "grupo_pendente", []);
    expect(resolver([c], [pendente])(pendente, "Perfil", "2026-11-01")).toBeNull();
  });

  it("nunca casa ciclo por nome", () => {
    const outra = linha("AMX", "confirmada", [4580]);
    const c = ciclo({ itens: [item({})] });
    expect(resolver([c], [outra])(outra, "Perfil", "2026-11-01")).toBeNull();
  });

  it("jan–jun/2027: só o ciclo correspondente; exceção de vigência fica fora", () => {
    const dimel = linha("DIMEL", "confirmada", [4580]);
    const antigo = ciclo({
      client_id: "uuid-dimel",
      itens: [item({ familia: "PRO LED", vigente_desde: "2027-01-01", meta_mensal: 2000 })],
    });
    const novo = ciclo({
      client_id: "uuid-dimel",
      inicio: "2027-01-01",
      fim: "2027-06-01",
      itens: [item({ familia: "PRO LED", vigente_desde: "2027-01-01", meta_mensal: 3000 })],
    });
    const r = resolver([antigo, novo], [dimel]);
    expect(r(dimel, "Pro Led", "2026-12-01")).toBeNull();
    expect(r(dimel, "Pro Led", "2027-03-01")).toEqual({ valor: 3000, origem: "ciclo" });
    expect(resolver([antigo], [dimel])(dimel, "Pro Led", "2027-01-01")).toBeNull();
  });

  it("distingue gestor, IA com aceite comprovado, herança por renovação e mínimo em massa", () => {
    const amx = linha("AMX", "grupo_confirmado", [4499, 4820, 5080]);
    const ia = item({ familia: "PRO LED", origem: "ia", meta_mensal: 1000 });
    const massa = item({ origem: "ia", comentario_gestor: MARCA_MINIMO_MASSA, meta_mensal: 3000 });
    const c = ciclo({ itens: [ia, massa] });
    expect(resolver([c], [amx])(amx, "Pro Led", "2026-11-01")).toBeNull();
    const aceito = (i: ItemCicloOficial) => i.id === ia.id;
    expect(resolver([c], [amx], aceito)(amx, "Pro Led", "2026-11-01")).toEqual({
      valor: 1000,
      origem: "ciclo",
    });
    // mínimo em massa não conta nem com aceite marcado por engano
    expect(resolver([c], [amx], () => true)(amx, "Perfil", "2026-11-01")).toBeNull();

    const copia = item({
      familia: "PRO LED",
      origem: "ia",
      meta_mensal: 1000,
      vigente_desde: "2027-01-01",
    });
    const alterada = { ...copia, id: crypto.randomUUID(), familia: "PERFIL", meta_mensal: 1500 };
    const renovado = ciclo({
      renovado_de: c.id,
      inicio: "2027-01-01",
      fim: "2027-06-01",
      itens: [copia, alterada],
    });
    const ev = evidenciasDosCiclos([c, renovado], aceito);
    expect(ev.get(copia.id)).toBe("ia_herdado_por_renovacao");
    expect(ev.get(alterada.id)).toBe("sem_aceite");
    expect(ev.get(massa.id)).toBe("minimo_em_massa_pendente");
    // sem a relação renovado_de não há herança
    expect(evidenciasDosCiclos([c, { ...renovado, renovado_de: null }], aceito).get(copia.id)).toBe(
      "sem_aceite",
    );
  });

  it("carteira: linha com o grupo oficial completo e ciclo pelo cadastro confirmado", () => {
    expect(carteiraDaLinha(linha("x", "grupo_confirmado", [5080, 4820, 4499]), identidade)).toBe(
      "erp:5080",
    );
    expect(carteiraDaLinha(linha("x", "grupo_confirmado", [4820, 5080]), identidade)).toBeNull();
    expect(carteiraDaLinha(linha("x", "provavel", [4580]), identidade)).toBeNull();
    expect(
      carteiraDoCiclo({ client_id: "desconhecido", vinculo_confirmado_em: "x" }, identidade),
    ).toBeNull();
  });

  it("duas linhas na mesma carteira: nenhuma recebe a meta", () => {
    const a = linha("DIMEL", "confirmada", [4580]);
    const b = linha("DIMEL LUZ", "confirmada", [4580]);
    const c = ciclo({ client_id: "uuid-dimel", itens: [item({})] });
    expect(resolver([c], [a, b])(a, "Perfil", "2026-11-01")).toBeNull();
  });

  it("o denominador só reúne metas aplicáveis; a regra atual soma o mínimo pelo nome", () => {
    const amx = linha("AMX ILUMINACAO", "grupo_confirmado", [4499, 4820, 5080]);
    amx.mensal = { Perfil: { "2026-11-01": 1500 }, "Pro Led": { "2026-11-01": 700 } };
    const c = ciclo({
      itens: [
        item({ meta_mensal: 2000 }),
        item({
          familia: "PRO LED",
          origem: "ia",
          comentario_gestor: MARCA_MINIMO_MASSA,
          meta_mensal: 3000,
        }),
      ],
    });
    const comps = ["2026-11-01"];
    const atual = calcularPerformancePeriodo({
      linhas: [amx],
      familias: base.familias,
      competencias: comps,
      metaDe: criarResolvedorMetas(
        base,
        [{ cliente_key: "AMX ILUMINACAO", inicio: c.inicio, fim: c.fim, itens: c.itens }],
        [amx],
      ),
    });
    const proposta = calcularPerformancePeriodo({
      linhas: [amx],
      familias: base.familias,
      competencias: comps,
      metaDe: resolver([c], [amx]),
    });
    expect(atual.linhas[0].total.meta).toBe(5000);
    expect(proposta.linhas[0].familias.Perfil.meta).toBe(2000);
    expect(proposta.linhas[0].familias["Pro Led"].meta).toBeNull();
  });
});
