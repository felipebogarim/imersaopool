-- SOMENTE LEITURA: uma única consulta SELECT sobre o catálogo (pg_policies, pg_class, pg_proc,
-- information_schema). Não grava nada.
-- Lista o que um token REAL de usuário autenticado (ex.: usuário técnico com papel gestor) poderia
-- gravar se chegasse direto ao Supabase. Na homologação o token real fica só no proxy; esta lista
-- documenta o risco residual caso a senha do usuário técnico vaze.
--   tipo = 'politica': política RLS de escrita para authenticated/public em tabela com RLS ativa
--          (a expressão mostra a condição; o papel gestor satisfaz as que usam is_admin_or_gestor/has_role)
--   tipo = 'tabela_sem_rls': tabela com GRANT de escrita a authenticated e RLS desativada
--   tipo = 'funcao': função VOLATILE executável por authenticated (pode gravar via /rpc com POST)
SELECT 'politica' AS tipo, p.schemaname || '.' || p.tablename AS objeto, p.cmd AS operacao,
       p.policyname AS nome, array_to_string(p.roles, ',') AS papeis,
       coalesce(p.with_check, p.qual) AS condicao
FROM pg_policies p
WHERE p.cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  AND p.roles && ARRAY['authenticated', 'public']::name[]
  AND p.schemaname IN ('public', 'storage')
UNION ALL
SELECT 'tabela_sem_rls', g.table_schema || '.' || g.table_name, string_agg(g.privilege_type, ','),
       NULL, 'authenticated', 'RLS desativada'
FROM information_schema.role_table_grants g
JOIN pg_class c ON c.relname = g.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = g.table_schema
WHERE g.grantee = 'authenticated' AND g.table_schema = 'public'
  AND g.privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  AND c.relkind = 'r' AND NOT c.relrowsecurity
GROUP BY g.table_schema, g.table_name
UNION ALL
SELECT 'funcao', n.nspname || '.' || p.proname, 'EXECUTE',
       pg_get_function_identity_arguments(p.oid),
       CASE WHEN p.prosecdef THEN 'security definer' ELSE 'invoker' END,
       NULL
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.provolatile = 'v'
  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
ORDER BY 1, 2, 3;
