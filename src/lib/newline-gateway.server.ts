import {
  NEWLINE_COMPANY_ID,
  SEGREDO_MINIMO,
  referenciasDaChamada,
  TAMANHO_MAXIMO_CORPO,
  assinaturaConfere,
  dentroDaJanela,
  validarChamada,
  type ChamadaWorker,
} from "./newline-gateway";

export type ExecutarRpc = (
  fn: ChamadaWorker,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;

/** Empresa dona do registro (null se não existe). */
export type EmpresaDoRegistro = (tabela: string, id: string) => Promise<string | null>;

interface Dependencias {
  segredo?: string;
  executar?: ExecutarRpc;
  banco?: () => Promise<BancoConsultas>;
  empresaDoRegistro?: EmpresaDoRegistro;
  agora?: () => number;
}

/** Acesso mínimo a tabelas usado pelas consultas administrativas (supabaseAdmin no servidor). */
export interface BancoConsultas {
  selecionar(
    tabela: string,
    colunas: string,
    filtros: Record<string, string | number | boolean | null>,
    pagina: { de: number; ate: number },
  ): Promise<Record<string, unknown>[]>;
  inserir(tabela: string, linha: Record<string, unknown>): Promise<void>;
}

const PAGINA = 1000;

/** Lê todas as linhas, página a página (a API devolve no máximo 1.000 por chamada). */
async function todas(
  db: BancoConsultas,
  tabela: string,
  colunas: string,
  filtros: Record<string, string | number | boolean | null>,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let de = 0; ; de += PAGINA) {
    const parte = await db.selecionar(tabela, colunas, filtros, { de, ate: de + PAGINA - 1 });
    out.push(...parte);
    if (parte.length < PAGINA) return out;
    if (de > 200_000) throw new Error(`${tabela}: volume acima do esperado`);
  }
}

type Consulta = (db: BancoConsultas, args: Record<string, unknown>) => Promise<unknown>;

/**
 * Consultas administrativas do worker, sempre restritas à empresa Newline (o `_company` é validado
 * como literal antes de chegar aqui). Só a última grava: cria o vínculo de um código ainda sem
 * vínculo, nunca altera um existente.
 */
export const CONSULTAS: Partial<Record<ChamadaWorker, Consulta>> = {
  newline_q_representantes: (db) =>
    todas(db, "representatives", "id,nome,representacao", { company_id: NEWLINE_COMPANY_ID }),
  newline_q_vinculos: async (db) => ({
    codigos: await todas(db, "newline_rep_codigos", "cod_representante,nome,tipo", {
      company_id: NEWLINE_COMPANY_ID,
    }),
    vinculos: await todas(
      db,
      "newline_rep_map",
      "cod_representante,representative_id,ativo,criterio",
      {
        company_id: NEWLINE_COMPANY_ID,
      },
    ),
  }),
  newline_q_uploads: async (db) => ({
    uploads: await todas(
      db,
      "rep_performance_uploads",
      "id,representative_id,origem,periodo_label,periodo_inicio,periodo_fim,substituida_em,created_at",
      { company_id: NEWLINE_COMPANY_ID },
    ),
    fontes: await todas(
      db,
      "performance_data_source",
      "representative_id,fonte,upload_manual_id,upload_newline_id",
      { company_id: NEWLINE_COMPANY_ID },
    ),
  }),
  newline_q_clientes_pf: (db) =>
    todas(db, "clients", "representative_id,codigo_erp,cod_representante", {
      company_id: NEWLINE_COMPANY_ID,
    }),
  // Empresa do upload conferida antes (referenciasDaChamada).
  newline_q_linhas_upload: (db, a) =>
    todas(db, "rep_performance_rows", "razao_social,ordem,familia_pct", {
      upload_id: a._upload_id as string,
    }),
  newline_q_vincular: async (db, a) => {
    const cod = a._cod_representante as number;
    const rep = a._representative_id as string;
    const [codigo] = await db.selecionar(
      "newline_rep_codigos",
      "tipo",
      { company_id: NEWLINE_COMPANY_ID, cod_representante: cod },
      { de: 0, ate: 0 },
    );
    if (!codigo) throw new Error(`código ${cod} não classificado`);
    if (codigo.tipo !== "representante") throw new Error(`código ${cod} não é representante`);
    const doCodigo = await db.selecionar(
      "newline_rep_map",
      "representative_id",
      { company_id: NEWLINE_COMPANY_ID, cod_representante: cod },
      { de: 0, ate: 0 },
    );
    if (doCodigo.length) throw new Error(`código ${cod} já tem vínculo: nada alterado`);
    const doRep = await db.selecionar(
      "newline_rep_map",
      "cod_representante",
      { representative_id: rep, ativo: true },
      { de: 0, ate: 0 },
    );
    if (doRep.length) throw new Error("representante já vinculado a outro código: nada alterado");
    await db.inserir("newline_rep_map", {
      company_id: NEWLINE_COMPANY_ID,
      cod_representante: cod,
      representative_id: rep,
      ativo: true,
      criterio: a._criterio,
    });
    return { vinculado: true, cod_representante: cod, representative_id: rep };
  },
};

async function bancoAdmin(): Promise<BancoConsultas> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // As tabelas da Newline ainda não estão na tipagem gerada.
  const db = supabaseAdmin as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        match: (f: Record<string, unknown>) => {
          range: (
            de: number,
            ate: number,
          ) => Promise<{
            data: Record<string, unknown>[] | null;
            error: { message: string } | null;
          }>;
        };
      };
      insert: (l: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    };
  };
  return {
    async selecionar(tabela, colunas, filtros, pagina) {
      const { data, error } = await db
        .from(tabela)
        .select(colunas)
        .match(filtros)
        .range(pagina.de, pagina.ate);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    async inserir(tabela, linha) {
      const { error } = await db.from(tabela).insert(linha);
      if (error) throw new Error(error.message);
    },
  };
}

const resposta = (status: number, corpo: Record<string, unknown>) =>
  Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Atende o worker Newline. Recusa (sem tocar no banco) quando o segredo não está configurado, a
 * assinatura ou o horário não conferem, o corpo é grande demais, a função não está na lista ou os
 * argumentos não têm o formato esperado. O conteúdo recebido nunca vai para log.
 */
export async function handleNewlineWorkerRequest(
  request: Request,
  deps: Dependencias = {},
): Promise<Response> {
  const segredo = deps.segredo ?? process.env.NEWLINE_WORKER_SECRET;
  if (!segredo || segredo.length < SEGREDO_MINIMO) {
    return resposta(503, { error: "integração Newline não habilitada neste ambiente" });
  }
  const declarado = Number(request.headers.get("content-length") ?? "0");
  if (declarado > TAMANHO_MAXIMO_CORPO) return resposta(413, { error: "corpo grande demais" });

  const timestamp = request.headers.get("x-newline-timestamp") ?? "";
  const assinatura = (request.headers.get("x-newline-signature") ?? "").toLowerCase();
  const corpo = await request.text();
  if (corpo.length > TAMANHO_MAXIMO_CORPO) return resposta(413, { error: "corpo grande demais" });
  if (!dentroDaJanela(timestamp, (deps.agora ?? Date.now)())) {
    return resposta(401, { error: "não autorizado" });
  }
  if (!assinaturaConfere(segredo, timestamp, corpo, assinatura)) {
    return resposta(401, { error: "não autorizado" });
  }

  let json: unknown;
  try {
    json = JSON.parse(corpo);
  } catch {
    return resposta(400, { error: "JSON inválido" });
  }
  const v = validarChamada(json);
  if (!v.ok) return resposta(400, { error: v.erro });

  const empresaDoRegistro =
    deps.empresaDoRegistro ??
    (async (tabela, id) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await (
        supabaseAdmin as unknown as {
          from: (t: string) => {
            select: (c: string) => {
              eq: (
                k: string,
                v: string,
              ) => {
                maybeSingle: () => Promise<{
                  data: { company_id: string } | null;
                  error: { message: string } | null;
                }>;
              };
            };
          };
        }
      )
        .from(tabela)
        .select("company_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.company_id ?? null;
    });
  for (const ref of referenciasDaChamada(v.fn, v.args)) {
    if ((await empresaDoRegistro(ref.tabela, ref.id)) !== NEWLINE_COMPANY_ID) {
      return resposta(403, { error: `${v.fn}: registro fora da empresa Newline` });
    }
  }

  const executar =
    deps.executar ??
    (async (fn, args) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // A tipagem gerada ainda não conhece as funções newline_svc_*.
      const r = await (
        supabaseAdmin.rpc as unknown as (
          f: string,
          a: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>
      )(fn, args);
      return { data: r.data, error: r.error };
    });

  const consulta = CONSULTAS[v.fn];
  if (consulta) {
    try {
      const data = await consulta(await (deps.banco ?? bancoAdmin)(), v.args);
      return resposta(200, { data });
    } catch (e) {
      const msg = (e as Error).message.slice(0, 200);
      console.error("newline-worker", v.fn, msg);
      return resposta(422, { error: `${v.fn}: ${msg}`, code: null });
    }
  }

  const r = await executar(v.fn, v.args);
  if (r.error) {
    console.error("newline-worker", v.fn, r.error.code ?? "", r.error.message.slice(0, 200));
    return resposta(422, { error: `${v.fn}: ${r.error.message}`, code: r.error.code ?? null });
  }
  return resposta(200, { data: r.data ?? null });
}
