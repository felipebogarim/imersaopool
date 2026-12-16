import { describe, expect, it } from "vitest";
import { consolidadoresDe, montarGruposClientes } from "./newline-grupo-clientes";

describe("composição dos consolidadores Newline", () => {
  it("mantém cada loja, associa a decisão pelo consolidador e atualiza a partir das fontes", () => {
    const cadastros = [
      {
        codigo: "002",
        razao: "Loja 2",
        cnpj: "00123456000100",
        consolidador: "001",
        consolidador_nome: "Grupo",
      },
      {
        codigo: "001",
        razao: "Matriz",
        cnpj: "00123456000290",
        consolidador: "001",
        consolidador_nome: "Grupo",
      },
      {
        codigo: "003",
        razao: "Individual",
        cnpj: null,
        consolidador: "003",
        consolidador_nome: "Individual",
      },
    ];
    const dados = montarGruposClientes(
      cadastros,
      [{ cod_cliente: "001", agrupamento: "grupo_confirmado" }],
      [{ codigo_erp: "002", cod_representante: "07", representative_id: null }],
      [{ cod_representante: "07", nome: "Rep" }],
      [],
      [],
    );
    expect(dados.map((x) => [x.codigo, x.membros, x.corporativo])).toEqual([
      ["001", 2, false],
      ["002", 2, false],
      ["003", 1, false],
    ]);
    expect(dados[1]).toMatchObject({ cnpj: "00123456000100", representantes: ["Rep"] });
  });
  it("marca o corporativo pelo grupo ou categoria do ERP e conta no consolidador", () => {
    const dados = montarGruposClientes(
      [
        {
          codigo: 1,
          razao: "Loja",
          cnpj: null,
          consolidador: 1,
          consolidador_nome: "Loja",
          categoria: "Gold",
        },
        {
          codigo: 2,
          razao: "Hotel",
          cnpj: null,
          consolidador: 1,
          consolidador_nome: "Loja",
          categoria: "Corporativo",
        },
        {
          codigo: 3,
          razao: "Obra",
          cnpj: null,
          consolidador: 1,
          consolidador_nome: "Loja",
          grupo: "Corporativo",
          categoria: "Inativo",
        },
      ],
      [{ cod_cliente: 1, agrupamento: "individual_confirmado", observacao: "nota" }],
      [],
      [],
      [],
      [{ membros: [{ codigo: 2, representante: null, valor: 30 }] }],
    );
    expect(dados.map((x) => [x.codigo, x.corporativo, x.corporativosNoGrupo, x.valor])).toEqual([
      ["1", false, 2, null],
      ["2", true, 2, 30],
      ["3", true, 2, null],
    ]);
    expect(dados[0].observacao).toBe("nota");
  });
  it("apresenta todas as fontes de representante sem escolher arbitrariamente", () => {
    const dados = montarGruposClientes(
      [{ codigo: 1, razao: "Cliente", cnpj: null, consolidador: 1, consolidador_nome: "Cliente" }],
      [],
      [{ codigo_erp: "1", cod_representante: "2", representative_id: null }],
      [{ cod_representante: 2, nome: "Maria" }],
      [],
      [{ membros: [{ codigo: 1, representante: "Ana" }] }],
    );
    expect(dados[0].representantes).toEqual(["Ana", "Maria"]);
  });
});

describe("consolidadoresDe", () => {
  it("agrupa por consolidador (2+ cadastros), consolidador primeiro e parte corporativa somada", () => {
    const linhas = montarGruposClientes(
      [
        {
          codigo: 2,
          razao: "Hotel",
          cnpj: null,
          consolidador: 1,
          consolidador_nome: "Loja",
          categoria: "Corporativo",
        },
        {
          codigo: 1,
          razao: "Loja",
          cnpj: null,
          consolidador: 1,
          consolidador_nome: "Loja",
          categoria: "Gold",
        },
        {
          codigo: 3,
          razao: "Só",
          cnpj: null,
          consolidador: 3,
          consolidador_nome: "Só",
          categoria: "Gold",
        },
      ],
      [],
      [],
      [],
      [],
      [
        {
          membros: [
            { codigo: 1, representante: "Ana", valor: 70 },
            { codigo: 2, representante: "Ana", valor: 30 },
          ],
        },
      ],
    );
    const [g, ...resto] = consolidadoresDe(linhas);
    expect(resto).toHaveLength(0);
    expect(g).toMatchObject({
      codigo: "1",
      nome: "Loja",
      corporativos: 1,
      valor: 100,
      valorCorporativo: 30,
      representantes: ["Ana"],
      porRepresentante: null,
      reconciliado: null,
    });
    expect(g.membros.map((m) => m.codigo)).toEqual(["1", "2"]);
  });

  it("divide o faturado do grupo pelo representante da nota e confere que soma o total", () => {
    const cad = (codigo: number) => ({
      codigo,
      razao: `C${codigo}`,
      cnpj: null,
      consolidador: 1,
      consolidador_nome: "Grupo",
    });
    const linhas = montarGruposClientes(
      [cad(1), cad(2)],
      [],
      [],
      [{ cod_representante: 10, nome: "Ana" }],
      [],
      [
        {
          membros: [
            {
              codigo: 1,
              representante: null,
              valor: 70.1,
              por_representante: [
                { cod_representante: 10, valor: 50 },
                { cod_representante: 20, valor: "20.1" },
              ],
            },
            {
              codigo: 2,
              representante: null,
              valor: 30.2,
              por_representante: [
                { cod_representante: 20, valor: 30 },
                { cod_representante: null, valor: 0.2 },
              ],
            },
          ],
        },
      ],
    );
    const [g] = consolidadoresDe(linhas);
    expect(g.valor).toBeCloseTo(100.3, 10);
    expect(g.porRepresentante).toEqual([
      { cod_representante: 20, representante: "Representante 20", valor: 50.1 },
      { cod_representante: 10, representante: "Ana", valor: 50 },
      { cod_representante: null, representante: "Sem representante", valor: 0.2 },
    ]);
    expect(g.reconciliado).toBe(true);
  });
});
