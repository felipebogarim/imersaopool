-- SOMENTE LEITURA. Rodar no SQL Editor do Lovable Cloud antes da instalação (e após cada migration
-- que mexa nestas funções). Confere, na definição REAL em produção, as funções liberadas no proxy e,
-- recursivamente, as funções do schema public que elas chamam.
-- Esperado: nenhuma linha com resultado = 'REVISAR' e a última consulta com apto = true.
WITH RECURSIVE liberadas(nome) AS (VALUES
  ('has_role'), ('current_company_id'), ('is_external_rep'), ('is_admin_or_gestor'),
  ('get_my_terms_status'), ('get_admin_mfa_status'), ('get_performance_goals'),
  ('performance_goal_review_state'), ('get_performance_goals_bi'), ('get_performance_goal_comments'),
  ('get_performance_goal_investigation'), ('get_performance_goal_minimums'), ('get_newline_performance'),
  ('newline_svc_clientes'), ('newline_svc_clientes_pf'), ('newline_svc_fat_agregado'),
  ('newline_svc_base_upload'), ('newline_svc_decisoes'), ('newline_svc_totais'), ('rep_goal_revenue_ranks')
),
funcoes AS (
  SELECT p.oid, p.proname, p.provolatile, p.prosecdef, p.prosrc, l.lanname,
         pg_get_function_identity_arguments(p.oid) AS args
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_language l ON l.oid = p.prolang
  WHERE n.nspname = 'public'
),
arvore(oid, nivel, raiz) AS (
  SELECT f.oid, 0, f.proname FROM funcoes f JOIN liberadas x ON x.nome = f.proname
  UNION
  SELECT c.oid, a.nivel + 1, a.raiz
  FROM arvore a JOIN funcoes pai ON pai.oid = a.oid
  JOIN funcoes c ON c.oid <> pai.oid AND pai.prosrc ~* ('\m(public\.)?' || c.proname || '\s*\(')
  WHERE a.nivel < 6
),
avaliacao AS (
  SELECT DISTINCT ON (f.oid) a.raiz, a.nivel, f.proname, f.args, f.lanname,
    CASE f.provolatile WHEN 'i' THEN 'IMMUTABLE' WHEN 's' THEN 'STABLE' ELSE 'VOLATILE' END AS volatilidade,
    f.prosecdef AS security_definer,
    f.prosrc ~* '\m(insert\s+into|update\s+[a-z_."]+\s+set|delete\s+from|truncate|merge\s+into|copy\s)' AS escrita,
    f.prosrc ~* '\m(create|drop|alter|grant|revoke)\s' AS ddl,
    f.prosrc ~* '\m(nextval|setval|pg_notify|notify|pg_advisory_lock|dblink|http_[a-z_]+|net\.[a-z_]+|execute\s)' AS efeitos,
    md5(f.prosrc) AS md5_corpo
  FROM arvore a JOIN funcoes f ON f.oid = a.oid
  ORDER BY f.oid, a.nivel
)
SELECT raiz, nivel, proname, args, volatilidade, security_definer, escrita, ddl, efeitos, md5_corpo,
  CASE WHEN volatilidade <> 'VOLATILE' AND NOT escrita AND NOT ddl AND NOT efeitos THEN 'ok' ELSE 'REVISAR' END AS resultado
FROM avaliacao ORDER BY raiz, nivel, proname;

-- Resumo: liberadas ausentes e aptidão geral.
WITH liberadas(nome) AS (VALUES
  ('has_role'), ('current_company_id'), ('is_external_rep'), ('is_admin_or_gestor'),
  ('get_my_terms_status'), ('get_admin_mfa_status'), ('get_performance_goals'),
  ('performance_goal_review_state'), ('get_performance_goals_bi'), ('get_performance_goal_comments'),
  ('get_performance_goal_investigation'), ('get_performance_goal_minimums'), ('get_newline_performance'),
  ('newline_svc_clientes'), ('newline_svc_clientes_pf'), ('newline_svc_fat_agregado'),
  ('newline_svc_base_upload'), ('newline_svc_decisoes'), ('newline_svc_totais'), ('rep_goal_revenue_ranks')
)
SELECT
  array_agg(x.nome) FILTER (WHERE p.oid IS NULL) AS ausentes,
  array_agg(DISTINCT x.nome) FILTER (WHERE p.provolatile = 'v') AS volateis,
  bool_and(p.oid IS NOT NULL AND p.provolatile <> 'v') AS apto
FROM liberadas x
LEFT JOIN pg_proc p ON p.proname = x.nome AND p.pronamespace = 'public'::regnamespace;
