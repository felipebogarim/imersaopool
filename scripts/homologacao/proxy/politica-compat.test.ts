// Política do proxy da homologação (decisões puras, dados fictícios).
import { describe, expect, it } from "vitest";
import { decidir, embutidos } from "./politica.mjs";
import {
  EMPRESA,
  OUTRA,
  REP_OK,
  REP_OUTRA,
  UPLOAD_OK,
  SEGREDO,
  TOKEN,
  PUBLICA,
  USUARIO,
  SUB,
  b64,
  jwt,
  JWT_OK,
} from "./ficticios";

const cfgBase = {
  empresa: EMPRESA,
  chavePublica: PUBLICA,
  tokenBackend: TOKEN,
  usuariosPermitidos: new Set([USUARIO]),
  colunasEmpresa: new Set([
    "representatives",
    "clients",
    "performance_goal_cycles",
    "performance_goal_items",
    "rep_performance_rows",
    "rep_performance_uploads",
    "newline_rep_map",
    "profiles_empresa",
  ]),
  origensPermitidas: new Set(["http://localhost:8095"]),
};
const priv = { apikey: TOKEN, authorization: `Bearer ${TOKEN}` };
const usr = { apikey: PUBLICA, authorization: `Bearer ${JWT_OK}` };
const req = (
  o: Partial<{
    ouvinte: string;
    metodo: string;
    url: string;
    cabecalhos: Record<string, string>;
    corpo: Buffer | null;
    remoto: string;
  }>,
) =>
  decidir(
    {
      ouvinte: "backend",
      metodo: "GET",
      url: "/",
      cabecalhos: {},
      corpo: null,
      remoto: "127.0.0.1",
      ...o,
    },
    cfgBase,
  );
const corpo = (o: object) => Buffer.from(JSON.stringify(o));

describe("política: compatibilidade com a app", () => {
  it("função fora da lista responde como função inexistente (PGRST202)", () => {
    expect(
      req({
        ouvinte: "navegador",
        metodo: "POST",
        url: "/rest/v1/rpc/categoria_oficial_vigente",
        cabecalhos: usr,
        corpo: corpo({}),
      }),
    ).toMatchObject({ tipo: "recusar", status: 404, codigo: "PGRST202" });
  });
  it("objeto público ou URL assinada sem cabeçalhos é leitura anônima; gravação não", () => {
    expect(
      req({ ouvinte: "navegador", url: "/storage/v1/object/public/logos/a.png" }),
    ).toMatchObject({ tipo: "encaminhar", caminho: "usuario" });
    expect(
      req({ ouvinte: "navegador", url: "/storage/v1/object/sign/docs/a.pdf?token=x" }).tipo,
    ).toBe("encaminhar");
    expect(
      req({ ouvinte: "navegador", metodo: "POST", url: "/storage/v1/object/public/logos/a.png" })
        .tipo,
    ).toBe("recusar");
    expect(
      req({ ouvinte: "navegador", url: "/storage/v1/object/authenticated/x/a.png" }).tipo,
    ).toBe("recusar");
  });
});
