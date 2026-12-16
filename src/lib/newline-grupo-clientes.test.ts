import { describe, expect, it } from "vitest";
import { montarGruposClientes } from "./newline-grupo-clientes";

describe("cadastros e decisões de agrupamento Newline", () => {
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
    expect(dados.map((x) => [x.codigo, x.situacao, x.membros])).toEqual([
      ["001", "grupo_confirmado", 2],
      ["002", "grupo_confirmado", 2],
      ["003", "pendente", 1],
    ]);
    expect(dados[1]).toMatchObject({ cnpj: "00123456000100", representantes: ["Rep"] });
    const alterado = montarGruposClientes(
      cadastros,
      [{ cod_cliente: "001", agrupamento: "individual_confirmado" }],
      [],
      [],
      [],
      [],
    );
    expect(alterado[0].situacao).toBe("individual_confirmado");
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
