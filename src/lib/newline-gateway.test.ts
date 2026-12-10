import { describe, expect, it, vi } from "vitest";
import {
  JANELA_ASSINATURA_MS,
  NEWLINE_COMPANY_ID,
  assinarChamada,
  assinaturaConfere,
  dentroDaJanela,
  validarChamada,
} from "./newline-gateway";
import { handleNewlineWorkerRequest, type ExecutarRpc } from "./newline-gateway.server";

const SEGREDO = "s".repeat(48);
const AGORA = 1_765_000_000_000;

const item = {
  filial: 1,
  numero_nota: 123,
  serie_nota: "1",
  item_seq: 1,
  pedidos: "P1",
  tipo_pedido: 1,
  tipo_doc: 1,
  situacao: "Normal",
  cod_cliente: 10,
  cnpj: "12345678000190",
  cod_representante: 4300,
  nome_representante: "REP",
  dt_emissao_nf: "2026-11-05",
  competencia: "2026-11-01",
  portfolio: null,
  sub_portfolio: null,
  marca: null,
  familia: "DECOR NEWLINE",
  valor_mercadoria: 100.5,
  valor_total: 120,
  entrega_futura: null,
  origem_alterado_em: null,
};

function requisicao(corpo: string, opts: { ts?: string; sig?: string; segredo?: string } = {}) {
  const ts = opts.ts ?? String(AGORA);
  return new Request("https://app.test/api/public/newline-worker", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-newline-timestamp": ts,
      "x-newline-signature": opts.sig ?? assinarChamada(opts.segredo ?? SEGREDO, ts, corpo),
    },
    body: corpo,
  });
}

function executarFalso(resultado: Awaited<ReturnType<ExecutarRpc>> = { data: 7, error: null }) {
  return vi.fn<ExecutarRpc>(async () => resultado);
}

describe("assinatura do worker Newline", () => {
  it("confere só com o mesmo segredo, horário e corpo", () => {
    const sig = assinarChamada(SEGREDO, "1", "{}");
    expect(assinaturaConfere(SEGREDO, "1", "{}", sig)).toBe(true);
    expect(assinaturaConfere("x".repeat(48), "1", "{}", sig)).toBe(false);
    expect(assinaturaConfere(SEGREDO, "2", "{}", sig)).toBe(false);
    expect(assinaturaConfere(SEGREDO, "1", "{ }", sig)).toBe(false);
    expect(assinaturaConfere(SEGREDO, "1", "{}", "abc")).toBe(false);
  });

  it("aceita só horários dentro da janela", () => {
    expect(dentroDaJanela(String(AGORA), AGORA)).toBe(true);
    expect(dentroDaJanela(String(AGORA - JANELA_ASSINATURA_MS - 1), AGORA)).toBe(false);
    expect(dentroDaJanela(String(AGORA + JANELA_ASSINATURA_MS + 1), AGORA)).toBe(false);
    expect(dentroDaJanela("abc", AGORA)).toBe(false);
  });
});

describe("validação das chamadas", () => {
  it("aceita um lote de itens válido da empresa Newline", () => {
    const r = validarChamada({
      fn: "newline_svc_ingest_itens",
      args: {
        _run: "11111111-1111-4111-8111-111111111111",
        _company: NEWLINE_COMPANY_ID,
        _itens: [item],
      },
    });
    expect(r.ok).toBe(true);
  });

  it("recusa função fora da lista, inclusive outras funções do banco", () => {
    for (const fn of [
      "newline_set_rep_map",
      "has_role",
      "newline_svc_classificar_reps",
      "constructor",
    ]) {
      expect(validarChamada({ fn, args: {} })).toMatchObject({ ok: false });
    }
  });

  it("recusa outra empresa, campo extra, família desconhecida e lote vazio", () => {
    const base = { _run: "11111111-1111-4111-8111-111111111111", _company: NEWLINE_COMPANY_ID };
    const casos = [
      { ...base, _company: "22222222-2222-4222-8222-222222222222", _itens: [item] },
      { ...base, _itens: [{ ...item, extra: 1 }] },
      { ...base, _itens: [{ ...item, familia: "OUTRA" }] },
      { ...base, _itens: [{ ...item, valor_mercadoria: "100" }] },
      { ...base, _itens: [] },
      { ...base, _itens: [item], _x: 1 },
    ];
    for (const args of casos) {
      expect(validarChamada({ fn: "newline_svc_ingest_itens", args }).ok).toBe(false);
    }
  });
});

describe("endpoint do worker", () => {
  const corpo = JSON.stringify({
    fn: "newline_svc_auto_enabled",
    args: { _company: NEWLINE_COMPANY_ID },
  });

  it("executa a chamada assinada e devolve o resultado", async () => {
    const executar = executarFalso();
    const r = await handleNewlineWorkerRequest(requisicao(corpo), {
      segredo: SEGREDO,
      executar,
      agora: () => AGORA,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ data: 7 });
    expect(executar).toHaveBeenCalledWith("newline_svc_auto_enabled", {
      _company: NEWLINE_COMPANY_ID,
    });
  });

  it("fica fechado sem segredo configurado ou com segredo curto", async () => {
    for (const segredo of [undefined, "curto"]) {
      const executar = executarFalso();
      const prev = process.env.NEWLINE_WORKER_SECRET;
      delete process.env.NEWLINE_WORKER_SECRET;
      const r = await handleNewlineWorkerRequest(requisicao(corpo), {
        segredo,
        executar,
        agora: () => AGORA,
      });
      process.env.NEWLINE_WORKER_SECRET = prev;
      if (prev === undefined) delete process.env.NEWLINE_WORKER_SECRET;
      expect(r.status).toBe(503);
      expect(executar).not.toHaveBeenCalled();
    }
  });

  it("recusa assinatura errada, segredo errado e horário fora da janela sem tocar no banco", async () => {
    const casos = [
      requisicao(corpo, { sig: "0".repeat(64) }),
      requisicao(corpo, { segredo: "y".repeat(48) }),
      requisicao(corpo, { ts: String(AGORA - JANELA_ASSINATURA_MS - 1000) }),
      new Request("https://app.test/x", { method: "POST", body: corpo }),
    ];
    for (const req of casos) {
      const executar = executarFalso();
      const r = await handleNewlineWorkerRequest(req, {
        segredo: SEGREDO,
        executar,
        agora: () => AGORA,
      });
      expect(r.status).toBe(401);
      expect(executar).not.toHaveBeenCalled();
    }
  });

  it("recusa chamada assinada com função ou argumentos inválidos", async () => {
    for (const c of [
      { fn: "newline_set_config", args: { _modo: "x" } },
      {
        fn: "newline_svc_auto_enabled",
        args: { _company: "22222222-2222-4222-8222-222222222222" },
      },
    ]) {
      const executar = executarFalso();
      const r = await handleNewlineWorkerRequest(requisicao(JSON.stringify(c)), {
        segredo: SEGREDO,
        executar,
        agora: () => AGORA,
      });
      expect(r.status).toBe(400);
      expect(executar).not.toHaveBeenCalled();
    }
  });

  it("recusa corpo grande demais", async () => {
    const grande = JSON.stringify({ fn: "x", args: { p: "a".repeat(8 * 1024 * 1024) } });
    const executar = executarFalso();
    const r = await handleNewlineWorkerRequest(requisicao(grande), {
      segredo: SEGREDO,
      executar,
      agora: () => AGORA,
    });
    expect(r.status).toBe(413);
    expect(executar).not.toHaveBeenCalled();
  });

  it("devolve o erro do banco como 422 para o worker registrar", async () => {
    const executar = executarFalso({ data: null, error: { message: "falhou", code: "P0001" } });
    const r = await handleNewlineWorkerRequest(requisicao(corpo), {
      segredo: SEGREDO,
      executar,
      agora: () => AGORA,
    });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ code: "P0001" });
  });

  it("confere a empresa de execução, upload e representante citados por id", async () => {
    const OUTRA = "22222222-2222-4222-8222-222222222222";
    const RUN = "33333333-3333-4333-8333-333333333333";
    const UP = "44444444-4444-4444-8444-444444444444";
    const casos: { c: unknown; dono: string | null; status: number }[] = [
      {
        c: { fn: "newline_svc_finish_run", args: { _run: RUN, _status: "sucesso", _resumo: {} } },
        dono: OUTRA,
        status: 403,
      },
      {
        c: { fn: "newline_svc_finish_run", args: { _run: RUN, _status: "sucesso", _resumo: {} } },
        dono: null,
        status: 403,
      },
      { c: { fn: "newline_svc_base_upload", args: { _upload_id: UP } }, dono: OUTRA, status: 403 },
      {
        c: {
          fn: "newline_svc_clientes_pf",
          args: { _representative_id: UP, _cod_representante: 1 },
        },
        dono: OUTRA,
        status: 403,
      },
      {
        c: {
          fn: "newline_svc_store_upload",
          args: {
            _payload: {
              base_upload_id: UP,
              sync_run_id: null,
              gerado_por: null,
              ativar: false,
              rows: [{}],
            },
          },
        },
        dono: OUTRA,
        status: 403,
      },
      {
        c: { fn: "newline_svc_finish_run", args: { _run: RUN, _status: "sucesso", _resumo: {} } },
        dono: NEWLINE_COMPANY_ID,
        status: 200,
      },
    ];
    for (const { c, dono, status } of casos) {
      const executar = executarFalso();
      const r = await handleNewlineWorkerRequest(requisicao(JSON.stringify(c)), {
        segredo: SEGREDO,
        executar,
        empresaDoRegistro: async () => dono,
        agora: () => AGORA,
      });
      expect(r.status).toBe(status);
      expect(executar).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    }
  });
});
