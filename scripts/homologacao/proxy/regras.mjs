// Regras da homologação somente leitura do Imersão. Sem segredos: valores públicos e listas fechadas.
// Qualquer rota, tabela, função ou argumento fora destas listas é recusado (falha fechada).
//
// Escopo de um argumento de função:
//   empresa         igual à empresa da homologação
//   usuario         igual ao usuário do token (sub do JWT); só no caminho do navegador
//   representante   representante da empresa (consulta própria do proxy)
//   cod_rep         código de representante ativo da empresa em newline_rep_map
//   upload          versão de Performance (rep_performance_uploads) da empresa
//   cliente         cadastro (clients) da empresa
//   linha / linhas  linha(s) de Performance (rep_performance_rows) da empresa
//   livre           valor sem efeito de escopo (datas, textos de regra, papel), validado pelo tipo
//   data / texto / bool definem o tipo aceito para "livre"

/** Tabelas que o backend privilegiado pode ler (todas têm company_id; o filtro da empresa é injetado). */
export const TABELAS_PRIVILEGIADAS = new Set([
  "representatives",
  "performance_data_source",
  "clients",
  "newline_rep_map",
  "newline_config",
  "newline_sync_runs",
  "performance_goal_cycles",
  "performance_goal_items",
  "rep_performance_rows",
  "rep_performance_uploads",
  "client_category_decisions",
  "newline_client_links",
]);

/**
 * Funções liberadas. Todas auditadas como STABLE/IMMUTABLE e sem comandos de escrita, inclusive nas
 * funções que chamam (docs/homologacao/auditoria-rpc.md). Além disso, o proxy sempre as chama por GET:
 * o PostgREST recusa GET em função VOLATILE e executa GET em transação READ ONLY, então qualquer
 * escrita, mesmo indireta, falha no próprio banco.
 */
// Fora da lista até existirem em produção e passarem pela auditoria: categoria_oficial_vigente e
// newline_svc_identidades_periodo (só em supabase/sql-pendente, não aplicados).
export const FUNCOES = {
  // Caminho do navegador (token do usuário; RLS do próprio usuário + filtros do proxy)
  navegador: {
    has_role: { _user_id: "usuario", _role: "texto" },
    current_company_id: {},
    is_external_rep: { _user_id: "usuario" },
    is_admin_or_gestor: { _user_id: "usuario" },
    get_my_terms_status: {},
    get_admin_mfa_status: {},
    get_performance_goals: { _row_id: "linha" },
    performance_goal_review_state: { _row_id: "linha" },
    get_performance_goals_bi: { _row_ids: "linhas" },
    get_performance_goal_comments: { _row_id: "linha" },
    get_performance_goal_investigation: { _row_id: "linha" },
    get_performance_goal_minimums: {},
    get_newline_performance: { _upload_id: "upload" },
  },
  // Caminho privilegiado (chave técnica injetada pelo proxy; RLS não se aplica: o proxy limita a empresa)
  privilegiado: {
    newline_svc_clientes: { _company: "empresa" },
    newline_svc_clientes_pf: { _representative_id: "representante", _cod_representante: "cod_rep" },
    newline_svc_fat_agregado: {
      _company: "empresa",
      _cod_representante: "cod_rep",
      _inicio: "data",
      _fim: "data",
      _regra: "texto?",
    },
    newline_svc_base_upload: { _upload_id: "upload" },
    newline_svc_decisoes: { _company: "empresa" },
    newline_svc_totais: { _company: "empresa", _inicio: "data", _fim: "data" },
    rep_goal_revenue_ranks: { _representative_id: "representante", _row_ids: "linhas" },
  },
};

/** Rotas de autenticação do navegador. Login e sessão gravam apenas no schema auth (exceção documentada). */
export const AUTH = [
  { metodo: "POST", caminho: /^\/auth\/v1\/token$/, grant: ["password", "refresh_token"] },
  { metodo: "GET", caminho: /^\/auth\/v1\/user$/ },
  { metodo: "POST", caminho: /^\/auth\/v1\/logout$/ },
  { metodo: "GET", caminho: /^\/auth\/v1\/settings$/ },
  { metodo: "GET", caminho: /^\/auth\/v1\/health$/ },
  { metodo: "GET", caminho: /^\/auth\/v1\/\.well-known\/jwks\.json$/ },
  // MFA de quem já tem fator cadastrado (desafio e verificação); cadastrar ou remover fator é recusado
  { metodo: "POST", caminho: /^\/auth\/v1\/factors\/[0-9a-f-]{36}\/(challenge|verify)$/ },
];

/** Leituras de arquivos no caminho do navegador (RLS de storage.objects do próprio usuário). */
export const STORAGE = [
  { metodo: "GET", caminho: /^\/storage\/v1\/object\/(authenticated|public|sign)\/[^?]+$/ },
  { metodo: "HEAD", caminho: /^\/storage\/v1\/object\/(authenticated|public)\/[^?]+$/ },
  // Gera URL assinada (não grava no banco)
  { metodo: "POST", caminho: /^\/storage\/v1\/object\/sign\/[^?]+$/ },
];

/** Preferências do PostgREST aceitas (todas sem efeito de escrita). */
export const PREFER_ACEITOS = /^(count=(exact|planned|estimated))$/;
