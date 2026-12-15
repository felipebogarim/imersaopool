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

describe("política: gravações bloqueadas", () => {
  for (const metodo of ["POST", "PATCH", "PUT", "DELETE"]) {
    it(`${metodo} em tabela é recusado nos dois caminhos`, () => {
      expect(
        req({ metodo, url: "/rest/v1/clients", cabecalhos: priv, corpo: corpo({}) }),
      ).toMatchObject({ tipo: "recusar", status: 403 });
      expect(
        req({
          ouvinte: "navegador",
          metodo,
          url: "/rest/v1/clients",
          cabecalhos: usr,
          corpo: corpo({}),
        }),
      ).toMatchObject({ tipo: "recusar", status: 403 });
    });
  }
  it("funções de gravação e administrativas ficam fora da lista", () => {
    for (const fn of [
      "save_performance_goals",
      "registrar_decisao_categoria",
      "newline_solicitar_atualizacao",
      "newline_svc_create_run",
      "newline_svc_ingest_itens",
      "newline_svc_apply_month_rep",
      "log_security_event",
      "admin_list_users",
      "exec_sql_readonly",
    ]) {
      expect(
        req({ metodo: "POST", url: `/rest/v1/rpc/${fn}`, cabecalhos: priv, corpo: corpo({}) }).tipo,
      ).toBe("recusar");
      expect(
        req({
          ouvinte: "navegador",
          metodo: "POST",
          url: `/rest/v1/rpc/${fn}`,
          cabecalhos: usr,
          corpo: corpo({}),
        }).tipo,
      ).toBe("recusar");
    }
  });
  it("função liberada vira GET (transação somente leitura no PostgREST)", () => {
    const d = req({
      metodo: "POST",
      url: "/rest/v1/rpc/newline_svc_clientes",
      cabecalhos: priv,
      corpo: corpo({ _company: EMPRESA }),
    });
    expect(d).toMatchObject({ tipo: "encaminhar", metodo: "GET", caminho: "privilegiado" });
    expect((d as { url: string }).url).toBe(
      `/rest/v1/rpc/newline_svc_clientes?_company=${EMPRESA}`,
    );
  });
  it("auth administrativa, cadastro, troca de senha e Edge Functions são recusados", () => {
    expect(
      req({ ouvinte: "navegador", metodo: "GET", url: "/auth/v1/admin/users", cabecalhos: usr })
        .tipo,
    ).toBe("recusar");
    expect(
      req({
        ouvinte: "navegador",
        metodo: "POST",
        url: "/auth/v1/signup",
        cabecalhos: { apikey: PUBLICA },
      }).tipo,
    ).toBe("recusar");
    expect(
      req({ ouvinte: "navegador", metodo: "PUT", url: "/auth/v1/user", cabecalhos: usr }).tipo,
    ).toBe("recusar");
    expect(
      req({ ouvinte: "navegador", metodo: "POST", url: "/auth/v1/factors", cabecalhos: usr }).tipo,
    ).toBe("recusar");
    expect(req({ metodo: "POST", url: "/functions/v1/qualquer", cabecalhos: priv }).tipo).toBe(
      "recusar",
    );
    expect(req({ metodo: "GET", url: "/auth/v1/admin/users", cabecalhos: priv }).tipo).toBe(
      "recusar",
    );
    expect(
      req({
        ouvinte: "navegador",
        metodo: "POST",
        url: "/storage/v1/object/arquivos/x.pdf",
        cabecalhos: usr,
      }).tipo,
    ).toBe("recusar");
    expect(
      req({ ouvinte: "navegador", metodo: "GET", url: "/realtime/v1/websocket", cabecalhos: usr })
        .tipo,
    ).toBe("recusar");
    expect(
      req({ ouvinte: "navegador", metodo: "POST", url: "/graphql/v1", cabecalhos: usr }).tipo,
    ).toBe("recusar");
  });
  it("Prefer só mantém contagem; schema diferente de public é recusado", () => {
    const d = req({
      url: "/rest/v1/clients?select=id",
      cabecalhos: { ...priv, prefer: "count=exact, tx=commit, return=representation" },
    });
    expect((d as { cabecalhos: Record<string, string> }).cabecalhos.prefer).toBe("count=exact");
    expect(
      req({ url: "/rest/v1/clients", cabecalhos: { ...priv, "accept-profile": "newline_private" } })
        .tipo,
    ).toBe("recusar");
  });
});

describe("política: isolamento da empresa", () => {
  it("injeta o filtro da empresa no caminho privilegiado", () => {
    const d = req({
      url: `/rest/v1/clients?select=id&company_id=eq.${OUTRA}`,
      cabecalhos: priv,
    }) as { url: string };
    const q = new URL(d.url, "http://x").searchParams.getAll("company_id");
    expect(q).toEqual([`eq.${OUTRA}`, `eq.${EMPRESA}`]); // AND: a outra empresa nunca volta
    const u = req({
      ouvinte: "navegador",
      url: "/rest/v1/profiles_empresa?select=*",
      cabecalhos: usr,
    }) as { url: string };
    // caminho do usuário: só RLS (sem filtro injetado, para não esconder linhas globais)
    expect(u.url).not.toContain("company_id");
  });
  it("caminho privilegiado: tabela fora da lista, sem company_id ou embutido estranho é recusado", () => {
    expect(req({ url: "/rest/v1/user_roles?select=*", cabecalhos: priv }).tipo).toBe("recusar");
    expect(req({ url: "/rest/v1/newline_config?select=*", cabecalhos: priv }).tipo).toBe("recusar"); // sem company_id na introspecção
    expect(req({ url: "/rest/v1/clients?select=id,profiles(*)", cabecalhos: priv }).tipo).toBe(
      "recusar",
    );
    expect(
      req({
        url: "/rest/v1/performance_goal_cycles?select=id,itens:performance_goal_items!fk(id)",
        cabecalhos: priv,
      }).tipo,
    ).toBe("encaminhar");
  });
  it("argumentos de outra empresa são recusados antes de chegar ao banco", () => {
    expect(
      req({
        metodo: "POST",
        url: "/rest/v1/rpc/newline_svc_clientes",
        cabecalhos: priv,
        corpo: corpo({ _company: OUTRA }),
      }),
    ).toMatchObject({ tipo: "recusar", status: 403 });
    expect(
      req({
        metodo: "POST",
        url: "/rest/v1/rpc/newline_svc_totais",
        cabecalhos: priv,
        corpo: corpo({ _company: EMPRESA, _inicio: "2026-11-01", _fim: "2026-11-30", _extra: 1 }),
      }).tipo,
    ).toBe("recusar");
    expect(
      req({
        ouvinte: "navegador",
        metodo: "POST",
        url: "/rest/v1/rpc/has_role",
        cabecalhos: usr,
        corpo: corpo({ _user_id: REP_OUTRA, _role: "admin" }),
      }).tipo,
    ).toBe("recusar");
  });
  it("identificadores viram verificações de escopo feitas pelo proxy", () => {
    const d = req({
      metodo: "POST",
      url: "/rest/v1/rpc/newline_svc_clientes_pf",
      cabecalhos: priv,
      corpo: corpo({ _representative_id: REP_OK, _cod_representante: 4939 }),
    }) as { verificacoes: unknown[] };
    expect(d.verificacoes).toEqual([
      { escopo: "representante", valores: [REP_OK] },
      { escopo: "cod_rep", valores: [4939] },
    ]);
  });
  it("embutidos do select são reconhecidos", () => {
    expect(embutidos("id,nome,itens:performance_goal_items!fk(id,x),clients(id)")).toEqual([
      "performance_goal_items",
      "clients",
    ]);
    expect(embutidos("id,...companies(*),clients(...profiles(*))")).toEqual([
      "companies",
      "clients",
      "profiles",
    ]);
  });
  it("caminho privilegiado: embutido via spread fora da lista é recusado", () => {
    expect(req({ url: "/rest/v1/clients?select=...companies(*)", cabecalhos: priv }).tipo).toBe(
      "recusar",
    );
    expect(req({ url: "/rest/v1/clients?select=id,companies(*)", cabecalhos: priv }).tipo).toBe(
      "recusar",
    );
    expect(
      req({ url: "/rest/v1/clients?select=id,empresa:companies!fk(*)", cabecalhos: priv }).tipo,
    ).toBe("recusar");
    // Spread mesmo de recurso da lista fechada é recusado no privilegiado:
    // funde as colunas na linha principal e não há chave de filtro de
    // empresa comprovável para ele sem PostgREST real (falha fechada).
    for (const select of [
      "id,...performance_goal_items(id)",
      "id,itens:...performance_goal_items(id)",
      "id,performance_goal_items(id,...clients(id))",
    ])
      expect(
        req({
          url: `/rest/v1/performance_goal_cycles?select=${encodeURIComponent(select)}`,
          cabecalhos: priv,
        }).tipo,
        select,
      ).toBe("recusar");
  });
  it("RPC privilegiada: select com embutido fora da lista é recusado", () => {
    const rpc = (select: string) =>
      req({
        metodo: "POST",
        url: `/rest/v1/rpc/newline_svc_clientes?select=${encodeURIComponent(select)}`,
        cabecalhos: priv,
        corpo: corpo({ _company: EMPRESA }),
      }).tipo;
    expect(rpc("*,companies(*)")).toBe("recusar");
    expect(rpc("*,...companies(*)")).toBe("recusar");
    expect(rpc("id,nome")).toBe("encaminhar");
    // Embutido em resultado de função privilegiada: recusado (sem filtro de
    // empresa comprovável no resultado; nenhum uso legítimo conhecido).
    expect(rpc("id,performance_goal_items(id)")).toBe("recusar");
  });
});

describe("política: order por embutido no caminho privilegiado", () => {
  const tabela = (query: string) =>
    req({ url: `/rest/v1/clients?select=id&${query}`, cabecalhos: priv });
  it("tabela: order por recurso fora da lista é recusado (parênteses, ponto e chave)", () => {
    for (const q of [
      `order=${encodeURIComponent("companies(nome).asc")}`,
      `order=${encodeURIComponent("companies.nome.asc")}`,
      `order=${encodeURIComponent("nome.asc,companies(nome).desc")}`,
      "companies.order=nome.asc",
      "clients.companies.order=nome.asc",
    ])
      expect(tabela(q), q).toMatchObject({ tipo: "recusar", status: 403 });
  });
  it("tabela: order simples e por embutido presente no select é encaminhado", () => {
    expect(tabela("order=nome.asc,created_at.desc.nullslast")).toMatchObject({
      tipo: "encaminhar",
      caminho: "privilegiado",
    });
    // Order por embutido exige o embutido no select: é nele que o filtro de
    // empresa é injetado, escopando também a ordenação.
    const comEmbutido = (query: string) =>
      req({
        url: `/rest/v1/clients?select=id,representatives(id)&${query}`,
        cabecalhos: priv,
      });
    for (const q of [
      `order=${encodeURIComponent("representatives(nome).asc")}`,
      `order=${encodeURIComponent("representatives.nome.desc")}`,
      "representatives.order=nome.asc",
    ])
      expect(comEmbutido(q), q).toMatchObject({ tipo: "encaminhar", caminho: "privilegiado" });
    for (const q of [
      `order=${encodeURIComponent("representatives(nome).asc")}`,
      "representatives.order=nome.asc",
    ])
      expect(tabela(q), q).toMatchObject({ tipo: "recusar", status: 403 });
    // Alias do select resolve para o recurso permitido; alias desconhecido, não.
    expect(
      req({
        url: `/rest/v1/performance_goal_cycles?select=id,itens:performance_goal_items(id)&order=${encodeURIComponent("itens(criado_em).asc")}`,
        cabecalhos: priv,
      }).tipo,
    ).toBe("encaminhar");
    expect(tabela(`order=${encodeURIComponent("empresa(nome).asc")}`).tipo).toBe("recusar");
  });
  it("tabela: sintaxe de order não reconhecida falha fechada", () => {
    for (const q of [
      `order=${encodeURIComponent("dados->>nome.asc")}`,
      `order=${encodeURIComponent('"nome".asc')}`,
      "order=",
    ])
      expect(tabela(q), q).toMatchObject({ tipo: "recusar", status: 403 });
  });
  it("RPC privilegiada: order por embutido é recusado; simples passa", () => {
    const rpc = (order: string) =>
      req({
        metodo: "POST",
        url: `/rest/v1/rpc/newline_svc_clientes?order=${encodeURIComponent(order)}`,
        cabecalhos: priv,
        corpo: corpo({ _company: EMPRESA }),
      });
    expect(rpc("companies(nome).asc")).toMatchObject({ tipo: "recusar", status: 403 });
    expect(rpc("companies.nome.asc")).toMatchObject({ tipo: "recusar", status: 403 });
    expect(rpc("nome.asc")).toMatchObject({ tipo: "encaminhar", caminho: "privilegiado" });
    expect(rpc("clients(nome).asc")).toMatchObject({ tipo: "recusar", status: 403 });
    // <embutido>.order em RPC já era parâmetro não permitido.
    expect(
      req({
        metodo: "POST",
        url: "/rest/v1/rpc/newline_svc_clientes?clients.order=nome.asc",
        cabecalhos: priv,
        corpo: corpo({ _company: EMPRESA }),
      }),
    ).toMatchObject({ tipo: "recusar", status: 403 });
  });
});

describe("política: filtro de empresa nos embutidos (caminho privilegiado)", () => {
  const params = (d: unknown) =>
    new URL((d as { url: string }).url, "http://x").searchParams;
  it("embutido permitido ganha company_id injetado, além do da tabela principal", () => {
    const d = req({
      url: "/rest/v1/performance_goal_cycles?select=id,performance_goal_items(id)",
      cabecalhos: priv,
    });
    expect(d).toMatchObject({ tipo: "encaminhar", caminho: "privilegiado" });
    expect(params(d).getAll("company_id")).toEqual([`eq.${EMPRESA}`]);
    expect(params(d).getAll("performance_goal_items.company_id")).toEqual([`eq.${EMPRESA}`]);
  });
  it("filtro do cliente pedindo outra empresa no embutido fica em AND com o injetado", () => {
    const d = req({
      url: `/rest/v1/clients?select=*,representatives(*)&representatives.company_id=neq.${EMPRESA}`,
      cabecalhos: priv,
    });
    expect(d).toMatchObject({ tipo: "encaminhar" });
    expect(params(d).getAll("representatives.company_id")).toEqual([
      `neq.${EMPRESA}`,
      `eq.${EMPRESA}`,
    ]);
  });
  it("alias, !inner e aninhado injetam pelo caminho do embutido", () => {
    const alias = req({
      url: "/rest/v1/performance_goal_cycles?select=id,itens:performance_goal_items(id)",
      cabecalhos: priv,
    });
    expect(params(alias).getAll("itens.company_id")).toEqual([`eq.${EMPRESA}`]);
    const inner = req({
      url: "/rest/v1/rep_performance_rows?select=*,rep_performance_uploads!inner(representative_id)",
      cabecalhos: priv,
    });
    expect(inner).toMatchObject({ tipo: "encaminhar" });
    expect(params(inner).getAll("rep_performance_uploads.company_id")).toEqual([`eq.${EMPRESA}`]);
    const aninhado = req({
      url: "/rest/v1/performance_goal_cycles?select=id,performance_goal_items(id,clients(id))",
      cabecalhos: priv,
    });
    expect(params(aninhado).getAll("performance_goal_items.company_id")).toEqual([
      `eq.${EMPRESA}`,
    ]);
    expect(params(aninhado).getAll("performance_goal_items.clients.company_id")).toEqual([
      `eq.${EMPRESA}`,
    ]);
  });
  it("filtro legítimo em coluna do embutido presente no select passa escopado", () => {
    const d = req({
      url: "/rest/v1/performance_goal_cycles?select=id,performance_goal_items(id)&performance_goal_items.status=eq.ativo",
      cabecalhos: priv,
    });
    expect(d).toMatchObject({ tipo: "encaminhar" });
    expect(params(d).getAll("performance_goal_items.company_id")).toEqual([`eq.${EMPRESA}`]);
  });
  it("filtro em embutido fora do select, desconhecido ou dentro de or= é recusado", () => {
    for (const url of [
      `/rest/v1/clients?select=id&representatives.company_id=neq.${EMPRESA}`,
      `/rest/v1/clients?select=id,representatives(id)&companies.company_id=eq.${OUTRA}`,
      `/rest/v1/clients?select=id,representatives(id)&or=${encodeURIComponent(
        `(representatives.company_id.neq.${EMPRESA},nome.eq.x)`,
      )}`,
      "/rest/v1/clients?select=id,representatives(id)&representatives.limit=5&companies.limit=5",
    ])
      expect(req({ url, cabecalhos: priv }), url).toMatchObject({
        tipo: "recusar",
        status: 403,
      });
  });
  it("embutido sem company_id na introspecção é recusado", () => {
    expect(
      req({ url: "/rest/v1/clients?select=id,newline_config(*)", cabecalhos: priv }),
    ).toMatchObject({ tipo: "recusar", status: 403 });
  });
});

describe("política: separação navegador × backend", () => {
  it("token técnico é recusado no ouvinte do navegador", () => {
    expect(req({ ouvinte: "navegador", url: "/rest/v1/clients", cabecalhos: priv }).tipo).toBe(
      "recusar",
    );
    expect(
      req({
        ouvinte: "navegador",
        url: "/rest/v1/clients",
        cabecalhos: { apikey: PUBLICA, authorization: `Bearer ${TOKEN}` },
      }).tipo,
    ).toBe("recusar");
  });
  it("sem o token técnico o backend só atende como usuário (nunca privilegiado)", () => {
    const d = req({ url: "/rest/v1/clients", cabecalhos: usr });
    expect(d).toMatchObject({ tipo: "encaminhar", caminho: "usuario" });
    expect(
      req({
        url: "/rest/v1/clients",
        cabecalhos: { apikey: TOKEN, authorization: `Bearer ${JWT_OK}` },
      }).tipo,
    ).toBe("recusar");
  });
  it("JWT de service_role, usuário fora da lista e acesso anônimo são recusados", () => {
    expect(
      req({
        ouvinte: "navegador",
        url: "/rest/v1/clients",
        cabecalhos: { apikey: PUBLICA, authorization: `Bearer ${jwt({ role: "service_role" })}` },
      }).tipo,
    ).toBe("recusar");
    expect(
      req({
        ouvinte: "navegador",
        url: "/rest/v1/clients",
        cabecalhos: {
          apikey: PUBLICA,
          authorization: `Bearer ${jwt({ role: "authenticated", email: "outro@x.test", sub: SUB })}`,
        },
      }).tipo,
    ).toBe("recusar");
    expect(
      req({ ouvinte: "navegador", url: "/rest/v1/clients", cabecalhos: { apikey: PUBLICA } }),
    ).toMatchObject({ tipo: "recusar", status: 401 });
    expect(
      req({
        ouvinte: "navegador",
        metodo: "POST",
        url: "/auth/v1/token?grant_type=password",
        cabecalhos: { apikey: PUBLICA },
        corpo: corpo({ email: "outro@x.test", password: "x" }),
      }).tipo,
    ).toBe("recusar");
    expect(
      req({
        ouvinte: "navegador",
        metodo: "POST",
        url: "/auth/v1/token?grant_type=password",
        cabecalhos: { apikey: PUBLICA },
        corpo: corpo({ email: USUARIO, password: "x" }),
      }).tipo,
    ).toBe("encaminhar");
  });
  it("origem do navegador fora da lista é recusada; sessão técnica só local", () => {
    expect(
      req({
        ouvinte: "navegador",
        url: "/rest/v1/clients",
        cabecalhos: { ...usr, origin: "https://evil.test" },
      }).tipo,
    ).toBe("recusar");
    expect(
      req({
        ouvinte: "navegador",
        metodo: "OPTIONS",
        url: "/rest/v1/clients",
        cabecalhos: { origin: "http://localhost:8095" },
      }).tipo,
    ).toBe("preflight");
    expect(req({ ouvinte: "navegador", url: "/__homolog/sessao", remoto: "10.0.0.5" }).tipo).toBe(
      "recusar",
    );
    expect(req({ ouvinte: "backend", url: "/__homolog/sessao", cabecalhos: {} }).tipo).toBe(
      "recusar",
    );
  });
});

describe("política: logout sempre local", () => {
  it("qualquer scope do cliente (global/others/ausente/repetido) vira local no upstream", () => {
    for (const busca of ["?scope=global", "?scope=others", "", "?scope=global&scope=others"]) {
      const d = req({
        ouvinte: "navegador",
        metodo: "POST",
        url: `/auth/v1/logout${busca}`,
        cabecalhos: usr,
      }) as { tipo: string; auth: string; url: string };
      expect(d.tipo).toBe("encaminhar");
      expect(d.auth).toBe("logout");
      // Nunca revoga sessões do usuário técnico em produção (scope global).
      expect(new URL(d.url, "http://x").searchParams.getAll("scope")).toEqual(["local"]);
    }
  });
});
