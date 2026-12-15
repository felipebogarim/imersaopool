// Decisão pura (sem rede) de cada requisição recebida pelo proxy da homologação.
// Retorna: { tipo: "recusar", status, motivo } | { tipo: "encaminhar", caminho, metodo, url, cabecalhos,
// corpo, verificacoes } | { tipo: "preflight" } | { tipo: "sessao" }.
import { timingSafeEqual } from "node:crypto";
import { AUTH, FUNCOES, PREFER_ACEITOS, STORAGE, TABELAS_PRIVILEGIADAS } from "./regras.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const IDENT = /^[a-z_][a-z0-9_]*$/;
const PARAMS_RPC_RESULTADO = new Set(["select", "order", "limit", "offset"]);

const recusar = (status, motivo, codigo) => ({ tipo: "recusar", status, motivo, codigo });
// Função fora da lista: responde como o PostgREST responde a função inexistente (PGRST202), para que
// a app use o mesmo caminho de "função ainda não implantada" que já trata em produção.
const funcaoBloqueada = (fn) =>
  recusar(
    404,
    `Could not find the function public.${fn} (bloqueada na homologação somente leitura)`,
    "PGRST202",
  );

export function iguaisSeguro(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Payload de um JWT sem verificar assinatura (quem verifica é o Supabase). null se não for JWT. */
export function payloadJwt(token) {
  const partes = String(token ?? "").split(".");
  if (partes.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Nomes dos recursos embutidos em um select do PostgREST.
 * Cobre alias:tabela!dica(...), tabela!inner(...) e o spread ...tabela(...)
 * (inclusive aninhado). Sem reconhecer o spread, ...companies(*) passava
 * fora da lista fechada no caminho privilegiado.
 */
export function embutidos(select) {
  const nomes = [];
  const re =
    /(?:^|(?<=[,(]))\s*(?:\.\.\.\s*)?(?:[a-zA-Z_][\w]*\s*:\s*)?(?:\.\.\.\s*)?([a-zA-Z_][\w]*)(?:![\w]+)*\s*\(/g;
  let m;
  while ((m = re.exec(select ?? ""))) nomes.push(m[1]);
  return nomes;
}

/**
 * Primeiro recurso embutido fora da lista fechada, ou null.
 * Falha fechada: qualquer "(" que não corresponda a um embutido reconhecido
 * (sintaxe desconhecida, alias entre aspas, função no select) é recusado no
 * caminho privilegiado, em vez de ser encaminhado sem conferência.
 */
function embutidoNaoPermitido(selects) {
  for (const select of selects) {
    if (!select) continue;
    const nomes = embutidos(select);
    const aberturas = (String(select).match(/\(/g) ?? []).length;
    if (aberturas !== nomes.length) return "(sintaxe de select não reconhecida)";
    for (const nome of nomes) if (!TABELAS_PRIVILEGIADAS.has(nome)) return nome;
  }
  return null;
}

/** Alias -> recurso dos embutidos de um select (alias:tabela(...)); sem alias, o nome é a tabela. */
function aliasesEmbutidos(selects) {
  const aliases = new Map();
  const re =
    /(?:^|(?<=[,(]))\s*(?:\.\.\.\s*)?(?:([a-zA-Z_][\w]*)\s*:\s*)?(?:\.\.\.\s*)?([a-zA-Z_][\w]*)(?:![\w]+)*\s*\(/g;
  for (const select of selects) {
    let m;
    while ((m = re.exec(select ?? ""))) if (m[1]) aliases.set(m[1], m[2]);
  }
  return aliases;
}

const recursoPermitido = (nome, aliases) =>
  TABELAS_PRIVILEGIADAS.has(nome) ||
  (aliases.has(nome) && TABELAS_PRIVILEGIADAS.has(aliases.get(nome)));

/**
 * Primeiro recurso fora da lista fechada citado num `order`, ou null.
 * Sem isto, order=companies(nome).asc (ou companies.nome.asc) fazia o
 * PostgREST juntar e ordenar por recurso fora da lista no caminho
 * privilegiado, mesmo com o select conferido. Aceita order simples
 * (coluna[.asc|desc][.nullsfirst|nullslast]) e por embutido permitido
 * (recurso(coluna)... ou recurso.coluna..., inclusive pelo alias do select);
 * qualquer outra sintaxe (JSON, aspas, cast) falha fechada, como no select.
 * Ordenar por embutido só é aceito se o embutido estiver no select: é o
 * filtro de empresa injetado nesse embutido (ver embutidosComCaminho) que
 * escopa também a ordenação; sem embutido no select não há onde injetar.
 */
function ordemNaoPermitida(orders, selects, caminhosEmbutidos = null) {
  const aliases = aliasesEmbutidos(selects);
  const direcao = "(?:\.(?:asc|desc))?(?:\.(?:nullsfirst|nullslast))?";
  const embutidoParen = new RegExp(`^([a-z_][a-z0-9_]*)\\([a-z_][a-z0-9_]*\\)${direcao}$`);
  const simples = new RegExp(`^[a-z_][a-z0-9_]*${direcao}$`);
  const embutidoPonto = new RegExp(`^([a-z_][a-z0-9_]*)\.[a-z_][a-z0-9_]*${direcao}$`);
  for (const order of orders) {
    // Vírgulas dentro de parênteses não separam termos.
    const termos = [];
    let atual = "";
    let profundidade = 0;
    for (const c of String(order ?? "")) {
      if (c === "(") profundidade++;
      if (c === ")") profundidade--;
      if (c === "," && profundidade === 0) {
        termos.push(atual);
        atual = "";
      } else atual += c;
    }
    termos.push(atual);
    for (const bruto of termos) {
      const termo = bruto.trim();
      const paren = embutidoParen.exec(termo);
      if (paren) {
        if (!recursoPermitido(paren[1], aliases)) return paren[1];
        if (caminhosEmbutidos && !caminhosEmbutidos.has(paren[1])) return paren[1];
        continue;
      }
      if (simples.test(termo)) continue;
      const ponto = embutidoPonto.exec(termo);
      if (ponto) {
        if (!recursoPermitido(ponto[1], aliases)) return ponto[1];
        if (caminhosEmbutidos && !caminhosEmbutidos.has(ponto[1])) return ponto[1];
        continue;
      }
      return "(sintaxe de order não reconhecida)";
    }
  }
  return null;
}

/**
 * Recurso fora da lista citado numa chave <embutido>.order (ordenar as linhas
 * do embutido), ou null. Cada segmento do caminho precisa estar na lista
 * fechada (ou ser alias de recurso dela no select).
 */
function chaveOrderNaoPermitida(params, selects, caminhosEmbutidos = null) {
  const aliases = aliasesEmbutidos(selects);
  for (const chave of params.keys()) {
    if (!chave.endsWith(".order")) continue;
    const caminho = chave.slice(0, -".order".length);
    for (const segmento of caminho.split("."))
      if (!IDENT.test(segmento) || !recursoPermitido(segmento, aliases)) return segmento;
    if (caminhosEmbutidos && !caminhosEmbutidos.has(caminho)) return caminho;
  }
  return null;
}

/** Itens de um select separados por vírgulas fora de parênteses. */
function itensSelect(select) {
  const itens = [];
  let atual = "";
  let profundidade = 0;
  for (const c of String(select ?? "")) {
    if (c === "(") profundidade++;
    if (c === ")") profundidade--;
    if (c === "," && profundidade === 0) {
      itens.push(atual);
      atual = "";
    } else atual += c;
  }
  if (atual.trim()) itens.push(atual);
  return itens;
}

/**
 * Embutidos de um select com o caminho usado nos parâmetros do PostgREST:
 * [{ caminho: "itens" | "performance_goal_items.clients", recurso, spread }].
 * O segmento do caminho é o alias quando há alias, senão o recurso — é essa
 * a chave de filtro do PostgREST (alias.coluna, pai.filho.coluna), inclusive
 * com !inner. Pressupõe select já conferido por embutidoNaoPermitido (todo
 * "(" é embutido reconhecido da lista fechada); item não reconhecido aqui é
 * ignorado porque aquela conferência já o recusou antes.
 */
function embutidosComCaminho(selects) {
  const achados = [];
  const visitar = (select, prefixo) => {
    for (const bruto of itensSelect(select)) {
      let item = bruto.trim();
      let spread = item.startsWith("...");
      if (spread) item = item.slice(3).trim();
      let alias = null;
      const comAlias = /^([a-zA-Z_][\w]*)\s*:\s*(.+)$/.exec(item);
      if (comAlias && !comAlias[2].startsWith(":")) {
        alias = comAlias[1];
        item = comAlias[2].trim();
        if (item.startsWith("...")) { spread = true; item = item.slice(3).trim(); }
      }
      const m = /^([a-zA-Z_][\w]*)(?:![\w]+)*\s*\(([\s\S]*)\)$/.exec(item);
      if (!m) continue;
      const segmento = alias ?? m[1];
      const caminho = prefixo ? `${prefixo}.${segmento}` : segmento;
      achados.push({ caminho, recurso: m[1], spread });
      visitar(m[2], caminho);
    }
  };
  for (const select of selects) visitar(select, "");
  return achados;
}

/**
 * Filtro em embutido que não pode ser escopado, ou null. No caminho
 * privilegiado, todo parâmetro com ponto (embutido.coluna, pai.filho.coluna,
 * embutido.not.coluna, embutido.limit/offset) precisa apontar para um
 * embutido presente no select — é nele que o proxy injeta
 * <caminho>.company_id=eq.<empresa> em AND, então nem um filtro do cliente
 * pedindo outra empresa (representatives.company_id=neq.<empresa>) volta com
 * linha de outra empresa. Filtro em embutido dentro de or=/and= é recusado:
 * a semântica de junção ali não é comprovável sem PostgREST real.
 */
function filtroEmbutidoNaoPermitido(params, caminhosEmbutidos) {
  for (const [chave, valor] of params) {
    if (["select", "order", "limit", "offset"].includes(chave)) continue;
    const logica = /^(?:not\.)?(?:or|and)$/.exec(chave);
    if (logica) {
      if (/(?:^|[(,])\s*[a-z_][a-z0-9_]*\.[a-z_]/i.test(valor)) return chave;
      continue;
    }
    if (!chave.includes(".")) continue; // filtro da tabela principal, já escopada
    const segmentos = chave.split(".");
    let caminho;
    if (["order", "limit", "offset"].includes(segmentos.at(-1)))
      caminho = segmentos.slice(0, -1).join(".");
    else if (segmentos.at(-2) === "not") caminho = segmentos.slice(0, -2).join(".");
    else caminho = segmentos.slice(0, -1).join(".");
    if (!caminhosEmbutidos.has(caminho)) return chave;
  }
  return null;
}

function valorRpc(v) {
  if (Array.isArray(v)) return `{${v.map((x) => String(x)).join(",")}}`;
  if (v !== null && typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Valida argumentos de uma função contra a especificação e devolve verificações de escopo. */
function validarArgs(spec, args, ctx) {
  const verificacoes = [];
  for (const k of Object.keys(args))
    if (!(k in spec)) return { erro: `argumento não permitido: ${k}` };
  for (const [k, tipoBruto] of Object.entries(spec)) {
    const opcional = tipoBruto.endsWith("?");
    const tipo = opcional ? tipoBruto.slice(0, -1) : tipoBruto;
    const v = args[k];
    if (v === undefined || v === null) {
      if (opcional) continue;
      return { erro: `argumento obrigatório ausente: ${k}` };
    }
    switch (tipo) {
      case "empresa":
        if (v !== ctx.empresa) return { erro: `empresa fora da homologação em ${k}` };
        break;
      case "usuario":
        if (!ctx.sub || v !== ctx.sub) return { erro: `usuário diferente do token em ${k}` };
        break;
      case "data":
        if (typeof v !== "string" || !DATA.test(v)) return { erro: `data inválida em ${k}` };
        break;
      case "texto":
        if (typeof v !== "string" || v.length > 200) return { erro: `texto inválido em ${k}` };
        break;
      case "cod_rep":
        if (!Number.isInteger(Number(v)) || Number(v) <= 0)
          return { erro: `código inválido em ${k}` };
        verificacoes.push({ escopo: "cod_rep", valores: [Number(v)] });
        break;
      case "representante":
      case "upload":
      case "cliente":
      case "linha":
        if (typeof v !== "string" || !UUID.test(v))
          return { erro: `identificador inválido em ${k}` };
        verificacoes.push({ escopo: tipo, valores: [v.toLowerCase()] });
        break;
      case "linhas": {
        const lista = Array.isArray(v) ? v : null;
        if (
          !lista ||
          lista.length > 500 ||
          !lista.every((x) => typeof x === "string" && UUID.test(x))
        )
          return { erro: `lista inválida em ${k}` };
        if (lista.length)
          verificacoes.push({ escopo: "linha", valores: lista.map((x) => x.toLowerCase()) });
        break;
      }
      default:
        return { erro: `tipo desconhecido ${tipo}` };
    }
  }
  return { verificacoes };
}

function filtrarCabecalhos(h, { comCorpo }) {
  const out = {};
  if (h.accept) out.accept = h.accept;
  if (h.range) out.range = h.range;
  if (h["range-unit"]) out["range-unit"] = h["range-unit"];
  if (h["x-client-info"]) out["x-client-info"] = String(h["x-client-info"]).slice(0, 100);
  if (comCorpo && h["content-type"]) out["content-type"] = h["content-type"];
  return out;
}

function preferPermitido(prefer) {
  if (!prefer) return { ok: true };
  const partes = String(prefer)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const aceitas = partes.filter((p) => PREFER_ACEITOS.test(p));
  return { ok: true, valor: aceitas.join(", ") || null };
}

/**
 * @param {object} r requisição: { ouvinte, metodo, url, cabecalhos (minúsculos), corpo (Buffer|null), remoto }
 * @param {object} cfg { empresa, chavePublica, tokenBackend, usuariosPermitidos:Set, colunasEmpresa:Set, origensPermitidas:Set }
 */
export function decidir(r, cfg) {
  const metodo = String(r.metodo || "").toUpperCase();
  let u;
  try {
    u = new URL(r.url, "http://proxy.local");
  } catch {
    return recusar(400, "URL inválida");
  }
  const caminhoUrl = u.pathname;
  const h = r.cabecalhos ?? {};

  if (r.ouvinte === "navegador" && metodo === "OPTIONS") {
    return cfg.origensPermitidas.has(h.origin ?? "")
      ? { tipo: "preflight" }
      : recusar(403, "origem não permitida");
  }
  if (r.ouvinte === "navegador" && caminhoUrl === "/__homolog/sessao") {
    if (metodo !== "GET") return recusar(405, "método não permitido");
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(r.remoto ?? ""))
      return recusar(403, "só local");
    return { tipo: "sessao" };
  }
  if (r.ouvinte === "navegador" && h.origin && !cfg.origensPermitidas.has(h.origin))
    return recusar(403, "origem não permitida");

  // Objetos públicos e URLs assinadas são abertos por <img>/<a> sem cabeçalhos: leitura anônima
  // (o próprio Storage exige o token da URL assinada).
  if (
    r.ouvinte === "navegador" &&
    (metodo === "GET" || metodo === "HEAD") &&
    /^\/storage\/v1\/object\/(public|sign)\/[^?]+$/.test(caminhoUrl) &&
    !h.apikey &&
    !h.authorization
  )
    return {
      tipo: "encaminhar",
      caminho: "usuario",
      metodo,
      url: caminhoUrl + u.search,
      cabecalhos: filtrarCabecalhos(h, { comCorpo: false }),
      corpo: null,
      verificacoes: [],
    };

  // ---- Credencial: separa rigorosamente o caminho privilegiado do caminho do usuário
  const apikey = h.apikey ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(h.authorization ?? "")?.[1] ?? "";
  const usaToken = iguaisSeguro(apikey, cfg.tokenBackend) || iguaisSeguro(bearer, cfg.tokenBackend);
  let caminho;
  let ctx = { empresa: cfg.empresa, sub: null };
  if (usaToken) {
    if (r.ouvinte !== "backend") return recusar(403, "credencial técnica fora do backend");
    if (
      !iguaisSeguro(apikey, cfg.tokenBackend) ||
      (bearer && !iguaisSeguro(bearer, cfg.tokenBackend))
    )
      return recusar(403, "credencial técnica inconsistente");
    caminho = "privilegiado";
  } else {
    if (!iguaisSeguro(apikey, cfg.chavePublica))
      return recusar(401, "chave pública ausente ou diferente");
    caminho = "usuario";
    if (bearer && !iguaisSeguro(bearer, cfg.chavePublica)) {
      const p = payloadJwt(bearer);
      if (!p) return recusar(401, "token inválido");
      if (p.role !== "authenticated") return recusar(403, "papel do token não permitido");
      const email = String(p.email ?? "").toLowerCase();
      if (!cfg.usuariosPermitidos.has(email)) return recusar(403, "usuário fora da homologação");
      ctx.sub = String(p.sub ?? "");
    }
  }
  const anonimo = caminho === "usuario" && !ctx.sub;

  // ---- Autenticação (só caminho do usuário)
  if (caminhoUrl.startsWith("/auth/v1/")) {
    if (caminho !== "usuario") return recusar(403, "autenticação fora do caminho do usuário");
    const regra = AUTH.find((a) => a.metodo === metodo && a.caminho.test(caminhoUrl));
    if (!regra) return recusar(403, "rota de autenticação bloqueada");
    let auth = "repasse";
    if (regra.grant) {
      const grant = u.searchParams.get("grant_type");
      auth = grant === "password" ? "login" : "renovar";
      if (!regra.grant.includes(grant ?? "")) return recusar(403, "tipo de login bloqueado");
      if (grant === "password") {
        let email = "";
        try {
          email = String(JSON.parse(String(r.corpo ?? "")).email ?? "").toLowerCase();
        } catch {
          return recusar(400, "corpo inválido");
        }
        if (!cfg.usuariosPermitidos.has(email)) return recusar(403, "usuário fora da homologação");
      }
    }
    if (/\/logout$/.test(caminhoUrl)) auth = "logout";
    if (/\/verify$/.test(caminhoUrl)) auth = "mfa";
    // Logout sempre local: scope=global/others (padrão do supabase-js é
    // global) revogaria também as sessões do usuário técnico em produção,
    // fora da homologação. Qualquer scope do cliente (ou nenhum) vira local;
    // a sessão local do proxy continua sendo removida no servidor.
    let busca = u.search;
    if (auth === "logout") {
      const q = new URLSearchParams(u.search);
      q.delete("scope");
      q.set("scope", "local");
      busca = `?${q}`;
    }
    return {
      tipo: "encaminhar",
      caminho,
      auth,
      metodo,
      url: caminhoUrl + busca,
      cabecalhos: {
        ...filtrarCabecalhos(h, { comCorpo: metodo === "POST" }),
        authorization: h.authorization,
      },
      corpo: metodo === "POST" ? r.corpo : null,
      verificacoes: [],
    };
  }

  if (anonimo) return recusar(401, "sessão obrigatória");

  // ---- Arquivos (só caminho do usuário, RLS de storage)
  if (caminhoUrl.startsWith("/storage/v1/")) {
    if (caminho !== "usuario") return recusar(403, "arquivos fora do caminho do usuário");
    if (!STORAGE.some((s) => s.metodo === metodo && s.caminho.test(caminhoUrl)))
      return recusar(403, "operação de arquivo bloqueada");
    return {
      tipo: "encaminhar",
      caminho,
      metodo,
      url: caminhoUrl + u.search,
      cabecalhos: {
        ...filtrarCabecalhos(h, { comCorpo: metodo === "POST" }),
        authorization: h.authorization,
      },
      corpo: metodo === "POST" ? r.corpo : null,
      verificacoes: [],
    };
  }

  if (!caminhoUrl.startsWith("/rest/v1/")) return recusar(403, "serviço bloqueado na homologação");
  const perfil = h["accept-profile"] ?? h["content-profile"];
  if (perfil && perfil !== "public") return recusar(403, "schema não permitido");
  const prefer = preferPermitido(h.prefer);
  const base = filtrarCabecalhos(h, { comCorpo: false });
  if (prefer.valor) base.prefer = prefer.valor;
  if (caminho === "usuario") base.authorization = h.authorization;

  // ---- Funções: lista fechada por caminho, sempre por GET (transação somente leitura no PostgREST)
  const rpc = /^\/rest\/v1\/rpc\/([a-z_][a-z0-9_]*)$/.exec(caminhoUrl);
  if (rpc) {
    const fn = rpc[1];
    const spec = FUNCOES[caminho === "privilegiado" ? "privilegiado" : "navegador"][fn];
    if (!spec) return funcaoBloqueada(fn);
    let args = {};
    const resultado = new URLSearchParams();
    if (metodo === "POST") {
      if (r.corpo?.length) {
        try {
          args = JSON.parse(String(r.corpo));
        } catch {
          return recusar(400, "corpo inválido");
        }
        if (args === null || typeof args !== "object" || Array.isArray(args))
          return recusar(400, "corpo inválido");
      }
      for (const [k, v] of u.searchParams) {
        if (!PARAMS_RPC_RESULTADO.has(k)) return recusar(403, `parâmetro não permitido: ${k}`);
        resultado.append(k, v);
      }
    } else if (metodo === "GET" || metodo === "HEAD") {
      for (const [k, v] of u.searchParams) {
        if (PARAMS_RPC_RESULTADO.has(k)) resultado.append(k, v);
        else if (k.startsWith("_") && !(k in args))
          args[k] = v.startsWith("{") ? v.slice(1, -1).split(",").filter(Boolean) : v;
        else return recusar(403, `parâmetro não permitido: ${k}`);
      }
    } else return recusar(405, "método não permitido");
    const v = validarArgs(spec, args, ctx);
    if (v.erro) return recusar(403, v.erro);
    if (caminho === "privilegiado") {
      // Resultado de função: embutido no select é recusado (falha fechada).
      // Filtrar embutido de RPC exigiria parâmetro <embutido>.company_id fora
      // de PARAMS_RPC_RESULTADO e não há prova, sem PostgREST real, de que ele
      // seja aplicado ao resultado em vez de ignorado; sem uso legítimo
      // conhecido nas telas, recusar não quebra o mapeado e não vaza.
      const estranho = embutidoNaoPermitido(resultado.getAll("select"));
      if (estranho) return recusar(403, `recurso embutido não permitido: ${estranho}`);
      if (embutidosComCaminho(resultado.getAll("select")).length)
        return recusar(403, "recurso embutido não permitido em resultado de função");
      // <embutido>.order nem chega aqui (parâmetro fora de PARAMS_RPC_RESULTADO);
      // order por embutido idem: sem embutido no select, não há escopo.
      const ordem = ordemNaoPermitida(
        resultado.getAll("order"),
        resultado.getAll("select"),
        new Set(),
      );
      if (ordem) return recusar(403, `recurso embutido não permitido em order: ${ordem}`);
    }
    const q = new URLSearchParams();
    for (const [k, val] of Object.entries(args))
      if (val !== undefined && val !== null) q.append(k, valorRpc(val));
    for (const [k, val] of resultado) q.append(k, val);
    return {
      tipo: "encaminhar",
      caminho,
      metodo: metodo === "HEAD" ? "HEAD" : "GET",
      url: `/rest/v1/rpc/${fn}${String(q) ? `?${q}` : ""}`,
      cabecalhos: base,
      corpo: null,
      verificacoes: v.verificacoes,
    };
  }

  // ---- Tabelas: só leitura. Caminho privilegiado: filtro da empresa injetado. Caminho do usuário:
  // RLS do próprio usuário (lista fechada de usuários), sem filtro, para não esconder linhas globais.
  const tab = /^\/rest\/v1\/([a-z_][a-z0-9_]*)$/.exec(caminhoUrl);
  if (!tab) return recusar(403, "rota REST bloqueada");
  if (metodo !== "GET" && metodo !== "HEAD")
    return recusar(403, "gravação bloqueada na homologação");
  const tabela = tab[1];
  if (!IDENT.test(tabela)) return recusar(400, "tabela inválida");
  let escoposEmbutidos = [];
  if (caminho === "privilegiado") {
    if (!TABELAS_PRIVILEGIADAS.has(tabela))
      return recusar(403, `tabela fora do backend da homologação: ${tabela}`);
    if (!cfg.colunasEmpresa.has(tabela)) return recusar(403, `tabela sem company_id: ${tabela}`);
    const estranho = embutidoNaoPermitido(u.searchParams.getAll("select"));
    if (estranho) return recusar(403, `recurso embutido não permitido: ${estranho}`);
    // Escopo de empresa também nos embutidos: cada embutido do select ganha
    // <caminho>.company_id=eq.<empresa> injetado (alias, !inner e aninhado
    // pelo caminho). Spread é recusado: funde as colunas na linha principal
    // e a chave de filtro dele não é comprovável sem PostgREST real; idem
    // embutido cuja tabela não tem company_id na introspecção — sem como
    // escopar, falha fechada em vez de trazer relacionado de outra empresa.
    const embutidosSel = embutidosComCaminho(u.searchParams.getAll("select"));
    for (const e of embutidosSel) {
      if (e.spread)
        return recusar(403, `embutido via spread não permitido no caminho privilegiado: ${e.recurso}`);
      if (!cfg.colunasEmpresa.has(e.recurso))
        return recusar(403, `embutido sem company_id: ${e.recurso}`);
    }
    const caminhos = new Set(embutidosSel.map((e) => e.caminho));
    const ordem =
      ordemNaoPermitida(u.searchParams.getAll("order"), u.searchParams.getAll("select"), caminhos) ??
      chaveOrderNaoPermitida(u.searchParams, u.searchParams.getAll("select"), caminhos);
    if (ordem) return recusar(403, `recurso embutido não permitido em order: ${ordem}`);
    const filtro = filtroEmbutidoNaoPermitido(u.searchParams, caminhos);
    if (filtro) return recusar(403, `filtro em embutido não permitido: ${filtro}`);
    escoposEmbutidos = [...caminhos];
  }
  const q = new URLSearchParams(u.search);
  if (caminho === "privilegiado") {
    q.append("company_id", `eq.${cfg.empresa}`);
    for (const caminhoEmbutido of escoposEmbutidos)
      q.append(`${caminhoEmbutido}.company_id`, `eq.${cfg.empresa}`);
  }
  return {
    tipo: "encaminhar",
    caminho,
    metodo,
    url: `/rest/v1/${tabela}${String(q) ? `?${q}` : ""}`,
    cabecalhos: base,
    corpo: null,
    verificacoes: [],
  };
}
