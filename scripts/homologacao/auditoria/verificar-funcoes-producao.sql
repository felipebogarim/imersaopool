-- SOMENTE LEITURA: uma única consulta SELECT (o SQL Editor do Lovable mostra só o resultado do último
-- comando). Não grava, não cria objetos e não altera configuração: lê apenas pg_proc, pg_namespace,
-- pg_language e pg_depend.
-- Rodar antes da instalação e após cada migration que mexa nestas funções. Confere, na definição REAL
-- em produção, as funções liberadas no proxy e, recursivamente, as que elas chamam em QUALQUER schema
-- do projeto (public, private_helpers, newline_private...), com ou sem o nome do schema na chamada.
-- Esperado: nenhuma linha com resultado = 'REVISAR' e a linha RESUMO com resultado = 'apto'.
WITH RECURSIVE liberadas(nome) AS (VALUES
  ('has_role'), ('current_company_id'), ('is_external_rep'), ('is_admin_or_gestor'),
  ('get_my_terms_status'), ('get_admin_mfa_status'), ('get_performance_goals'),
  ('performance_goal_review_state'), ('get_performance_goals_bi'), ('get_performance_goal_comments'),
  ('get_performance_goal_investigation'), ('get_performance_goal_minimums'), ('get_newline_performance'),
  ('newline_svc_clientes'), ('newline_svc_clientes_pf'), ('newline_svc_fat_agregado'),
  ('newline_svc_base_upload'), ('newline_svc_decisoes'), ('newline_svc_totais'), ('rep_goal_revenue_ranks')
),
funcoes AS (
  SELECT p.oid, n.nspname, p.proname, p.provolatile, p.prosecdef, coalesce(p.prosrc, '') AS prosrc,
         l.lanname, pg_get_function_identity_arguments(p.oid) AS args
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_language l ON l.oid = p.prolang
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
    AND n.nspname NOT LIKE 'pg\_%'
    AND p.prokind = 'f'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d
                    WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
),
arvore(oid, nivel, raiz) AS (
  SELECT f.oid, 0, f.proname FROM funcoes f JOIN liberadas x ON x.nome = f.proname
  WHERE f.nspname = 'public'
  UNION
  SELECT c.oid, a.nivel + 1, a.raiz
  FROM arvore a
  JOIN funcoes pai ON pai.oid = a.oid
  JOIN funcoes c ON c.oid <> pai.oid
   AND pai.prosrc ~* ('\m("?[a-z_][a-z0-9_]*"?\.)?"?' || c.proname || '"?\s*\(')
  WHERE a.nivel < 8
),
avaliacao AS (
  SELECT DISTINCT ON (f.oid) a.raiz, a.nivel, f.nspname, f.proname, f.args, f.lanname,
    CASE f.provolatile WHEN 'i' THEN 'IMMUTABLE' WHEN 's' THEN 'STABLE' ELSE 'VOLATILE' END AS volatilidade,
    f.prosecdef AS security_definer,
    f.prosrc ~* '\m(insert\s+into|update\s+[a-z_."]+\s+set|delete\s+from|truncate|merge\s+into|copy\s)' AS escrita,
    f.prosrc ~* '\m(create|drop|alter|grant|revoke)\s' AS ddl,
    f.prosrc ~* '\m(nextval|setval|pg_notify|notify|pg_advisory_lock|pg_advisory_xact_lock|dblink|http_[a-z_]+|net\.[a-z_]+|execute\s|lo_import|pg_terminate_backend)' AS efeitos,
    md5(f.prosrc) AS md5_corpo
  FROM arvore a JOIN funcoes f ON f.oid = a.oid
  ORDER BY f.oid, a.nivel
),
detalhe AS (
  SELECT raiz, nivel, nspname || '.' || proname AS funcao, args, volatilidade, security_definer,
    escrita, ddl, efeitos, md5_corpo,
    CASE WHEN volatilidade <> 'VOLATILE' AND NOT escrita AND NOT ddl AND NOT efeitos
         THEN 'ok' ELSE 'REVISAR' END AS resultado
  FROM avaliacao
),
ausentes AS (
  SELECT x.nome FROM liberadas x
  WHERE NOT EXISTS (SELECT 1 FROM funcoes f WHERE f.nspname = 'public' AND f.proname = x.nome)
)
SELECT 0 AS ordem, raiz, nivel, funcao, args, volatilidade, security_definer, escrita, ddl, efeitos,
       md5_corpo, resultado
FROM detalhe
UNION ALL
SELECT 1, 'RESUMO', NULL,
  'ausentes: ' || coalesce((SELECT string_agg(nome, ', ' ORDER BY nome) FROM ausentes), 'nenhuma'),
  'funções avaliadas: ' || (SELECT count(*) FROM detalhe)
    || '; para revisar: ' || (SELECT count(*) FROM detalhe WHERE resultado = 'REVISAR'),
  NULL, NULL, NULL, NULL, NULL, NULL,
  CASE WHEN NOT EXISTS (SELECT 1 FROM ausentes)
        AND NOT EXISTS (SELECT 1 FROM detalhe WHERE resultado = 'REVISAR')
       THEN 'apto' ELSE 'NÃO APTO' END
ORDER BY ordem, raiz, nivel, funcao;
