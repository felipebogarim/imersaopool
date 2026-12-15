// Auditoria estática das funções liberadas no proxy, a partir das migrations do repositório.
// Para cada função (e, recursivamente, as que ela chama): volatilidade, SECURITY DEFINER, comandos de
// escrita, SQL dinâmico e efeitos colaterais conhecidos. Gera docs/homologacao/auditoria-rpc.md e sai
// com código 1 se alguma função liberada tiver indício de escrita.
//
// Uso: node scripts/homologacao/auditoria/auditar-rpc.mjs
import fs from "node:fs";
import path from "node:path";
import { FUNCOES } from "../proxy/regras.mjs";

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const fontes = [
  ...fs
    .readdirSync(path.join(RAIZ, "supabase/migrations"))
    .sort()
    .map((f) => ["migrations", f]),
  ...(fs.existsSync(path.join(RAIZ, "supabase/sql-pendente"))
    ? fs
        .readdirSync(path.join(RAIZ, "supabase/sql-pendente"))
        .filter((f) => f.endsWith(".sql"))
        .sort()
        .map((f) => ["sql-pendente", f])
    : []),
];
const textos = fontes.map(([d, f]) => ({
  d,
  f,
  s: fs.readFileSync(path.join(RAIZ, "supabase", d, f), "utf8"),
}));

const ESCRITA =
  /\b(INSERT\s+INTO|UPDATE\s+[\w."]+\s+SET|DELETE\s+FROM|TRUNCATE|MERGE\s+INTO|COPY\s|CREATE\s|DROP\s|ALTER\s|GRANT\s|REVOKE\s)/gi;
const EFEITOS =
  /\b(nextval|setval|pg_notify|NOTIFY|set_config|pg_advisory_xact_lock|pg_advisory_lock|dblink|http_\w+|net\.\w+|EXECUTE\s|lo_import|pg_terminate_backend)\b/gi;

// Última definição de cada schema com esse nome; se o nome existir em mais de um schema (ex.: public e
// private_helpers), vale o pior caso entre elas (auditoria conservadora).
function definicoes(nome) {
  const porSchema = new Map();
  for (const t of textos) {
    const re = new RegExp(
      String.raw`CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:"?([a-z_][a-z0-9_]*)"?\.)?"?${nome}"?\s*\(([^)]*)\)`,
      "gi",
    );
    let m;
    while ((m = re.exec(t.s)))
      porSchema.set((m[1] ?? "public").toLowerCase(), {
        ...t,
        pos: m.index,
        sig: m[2].replace(/\s+/g, " ").trim(),
      });
  }
  return [...porSchema.entries()].map(([schema, ultima]) => {
    const resto = ultima.s.slice(ultima.pos);
    const tag = /\$(\w*)\$/.exec(resto);
    const ini = resto.indexOf(tag[0]) + tag[0].length;
    const fim = resto.indexOf(tag[0], ini);
    const cab = resto.slice(0, ini) + resto.slice(fim, fim + 400).split(/;\s*\n/)[0];
    const corpo = resto.slice(ini, fim);
    const vol =
      /\b(IMMUTABLE|STABLE|VOLATILE)\b/i.exec(resto.slice(0, ini)) ??
      /\b(IMMUTABLE|STABLE|VOLATILE)\b/i.exec(cab);
    return {
      origem: `${schema}: ${ultima.d}/${ultima.f}`,
      volatilidade: (vol?.[1] ?? "VOLATILE (padrão)").toUpperCase(),
      definer: /SECURITY\s+DEFINER/i.test(cab),
      escrita: [...corpo.matchAll(ESCRITA)].map((x) => x[1].replace(/\s+/g, " ").toUpperCase()),
      efeitos: [...corpo.matchAll(EFEITOS)].map((x) => x[1].trim().toLowerCase()),
      chama: [...corpo.matchAll(/\b(?:[a-z_][a-z0-9_]*\.)?([a-z_][a-z0-9_]*)\s*\(/gi)].map((x) =>
        x[1].toLowerCase(),
      ),
    };
  });
}

function definicao(nome) {
  const ds = definicoes(nome);
  if (!ds.length) return null;
  const ordem = ["IMMUTABLE", "STABLE"];
  const pior = ds
    .map((d) => d.volatilidade)
    .sort(
      (a, b) =>
        (ordem.indexOf(a) === -1 ? 9 : ordem.indexOf(a)) -
        (ordem.indexOf(b) === -1 ? 9 : ordem.indexOf(b)),
    )
    .at(-1);
  return {
    origem: ds.map((d) => d.origem).join("<br>"),
    volatilidade: pior,
    definer: ds.some((d) => d.definer),
    escrita: [...new Set(ds.flatMap((d) => d.escrita))],
    efeitos: [...new Set(ds.flatMap((d) => d.efeitos))],
    chama: [...new Set(ds.flatMap((d) => d.chama))],
  };
}

const todas = new Set(
  textos.flatMap((t) =>
    [
      ...t.s.matchAll(
        /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:"?[a-z_][a-z0-9_]*"?\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi,
      ),
    ].map((m) => m[1]),
  ),
);
const linhas = [];
let problemas = 0;
const visitadas = new Map();
function auditar(nome, nivel, via) {
  if (visitadas.has(nome)) return visitadas.get(nome);
  const d = definicao(nome);
  visitadas.set(nome, d);
  const chamadas = (d?.chama ?? []).filter((c) => c !== nome && todas.has(c));
  const ok =
    d &&
    ["STABLE", "IMMUTABLE"].includes(d.volatilidade) &&
    !d.escrita.length &&
    !d.efeitos.filter((e) => e !== "set_config").length;
  if (!ok) problemas++;
  linhas.push(
    `| ${"↳ ".repeat(nivel)}\`${nome}\` | ${via} | ${d ? d.volatilidade : "não encontrada"} | ${d?.definer ? "sim" : "não"} | ${d?.escrita.join(", ") || "—"} | ${d?.efeitos.join(", ") || "—"} | ${d?.origem ?? "—"} | ${ok ? "ok" : "**revisar**"} |`,
  );
  for (const c of chamadas) auditar(c, nivel + 1, via);
  return d;
}
for (const [via, fns] of Object.entries(FUNCOES))
  for (const fn of Object.keys(fns)) auditar(fn, 0, via);

const md = `# Auditoria das funções liberadas na homologação

Gerado por \`scripts/homologacao/auditoria/auditar-rpc.mjs\` a partir de \`supabase/migrations\` e
\`supabase/sql-pendente\` (última definição de cada função, em qualquer schema: \`public\`, \`private_helpers\`, \`newline_private\`…). Funções chamadas internamente aparecem
recuadas (↳). "ok" exige STABLE/IMMUTABLE, nenhum comando de escrita ou DDL e nenhum efeito colateral
conhecido (sequências, NOTIFY, locks de sessão, SQL dinâmico, rede).

Defesas independentes desta auditoria:
1. o proxy só chama funções da lista e sempre por GET;
2. o PostgREST recusa GET em função VOLATILE e executa GET em transação READ ONLY, então qualquer
   escrita, inclusive em função chamada por dentro, falha no banco (teste com PostgREST real);
3. a definição em produção é conferida antes da instalação por
   \`scripts/homologacao/auditoria/verificar-funcoes-producao.sql\` (somente leitura).

| Função | Caminho | Volatilidade | SECURITY DEFINER | Escrita/DDL | Efeitos | Definição | Resultado |
|---|---|---|---|---|---|---|---|
${linhas.join("\n")}

Funções liberadas com indício de escrita: **${problemas}**.
`;
fs.mkdirSync(path.join(RAIZ, "docs/homologacao"), { recursive: true });
fs.writeFileSync(path.join(RAIZ, "docs/homologacao/auditoria-rpc.md"), md);
console.log(`auditoria: ${visitadas.size} funções, ${problemas} para revisar`);
process.exit(problemas ? 1 : 0);
