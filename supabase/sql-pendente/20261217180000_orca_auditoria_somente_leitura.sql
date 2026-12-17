-- AUDITORIA SOMENTE LEITURA DO ORCA (v2). Aplicação única e manual no Lovable, como `postgres`.
-- Atômico (BEGIN/COMMIT): qualquer erro desfaz tudo. Idempotente. Reversão: ..._180001_*_revogar.sql.
--
-- Fluxo: a VPS assina (Ed25519) método, rota, horário, nonce e hash do corpo. O servidor do app
-- confere, registra o nonce (orca_auditoria_registrar: repetição é recusada) e chama
-- orca_auditoria_consultar(sql, nonce), que roda como orca_leitor (NOLOGIN, sem BYPASSRLS):
--   a) exige nonce registrado há menos de 2 min com o mesmo SHA-256 da consulta;
--   b) aceita um único SELECT/WITH/VALUES/TABLE;
--   c) analisa a árvore da consulta (pg_rewrite.ev_action de uma view temporária criada numa
--      subtransação desfeita) e só permite: tabelas/views concedidas a orca_leitor, uma lista curta
--      de catálogos, funções e operadores NATIVOS não voláteis e fora da lista de bloqueio. Ficam
--      inacessíveis: funções do app (inclusive SECURITY DEFINER), vault, pg_net, dblink, SQL
--      dinâmico (query_to_xml, ts_stat...), configurações (current_setting/set_config), arquivos,
--      objetos grandes, NOTIFY, locks, sequências, sinais a outras sessões;
--   d) trava a transação em somente leitura antes de executar;
--   e) limita linhas (20.000) e concorrência (2). Tempo: vigia pg_cron cancela após 60 s (também
--      se o cliente abandonar); no PG17, transaction_timeout de 120 s como segunda barreira.

BEGIN;
-- CREATE POLICY exige lock exclusivo: se alguma tabela estiver ocupada, falha em 3 s (tudo desfeito;
-- basta reaplicar) em vez de enfileirar e travar as consultas do app enquanto espera.
SET LOCAL lock_timeout = '3s';

-- 0. Pré-condições (nada é alterado se falharem)
DO $$
DECLARE faltando text;
BEGIN
  IF NOT (SELECT rolcreaterole OR rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'O usuário % não pode criar papéis (CREATEROLE).', current_user;
  END IF;
  IF NOT (SELECT pg_has_role(current_user, nspowner, 'USAGE')
                 OR has_schema_privilege(current_user, 'public', 'CREATE WITH GRANT OPTION')
          FROM pg_namespace WHERE nspname = 'public') THEN
    RAISE EXCEPTION 'O usuário % não administra o schema public.', current_user;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron ausente: sem ele não há corte de tempo no banco.';
  END IF;
  IF NOT (pg_has_role(current_user, 'pg_signal_backend', 'USAGE')
          OR pg_has_role(current_user, 'authenticator', 'USAGE')) THEN
    RAISE EXCEPTION 'O usuário % não pode cancelar consultas da API (pg_signal_backend).', current_user;
  END IF;
  IF NOT has_database_privilege('public', current_database(), 'TEMP') THEN
    RAISE EXCEPTION 'TEMP não disponível: a análise da consulta precisa de view temporária.';
  END IF;
  SELECT string_agg(format('%I.%I (dono %s)', n.nspname, c.relname, pg_get_userbyid(c.relowner)), ', ')
    INTO faltando
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p') AND c.relrowsecurity
    AND n.nspname IN ('public', 'newline_private', 'performance_private')
    AND NOT pg_has_role(current_user, c.relowner, 'USAGE')
    AND (n.nspname <> 'public' OR c.relname LIKE 'performance\_%' OR c.relname LIKE 'newline\_%'
         OR c.relname LIKE 'rep\_performance\_%' OR c.relname LIKE 'price\_%'
         OR c.relname IN ('representatives', 'clients', 'companies', 'familias_produto',
              'mapa_familia_versoes', 'rep_bi_uploads', 'client_bi_uploads', 'rep_structures',
              'gerador_performance_salvos', 'perf_acoes_sugeridas', 'user_roles', 'role_permissions',
              'user_nav_permissions', 'immersions', 'interviews', 'action_plans'));
  IF faltando IS NOT NULL THEN
    RAISE EXCEPTION 'Sem propriedade para criar políticas em: %.', faltando;
  END IF;
END $$;

-- 1. Papel sem login, sem BYPASSRLS, sem herança
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orca_leitor') THEN
    CREATE ROLE orca_leitor NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orca_leitor' AND (rolcanlogin OR rolsuper
             OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) THEN
    RAISE EXCEPTION 'orca_leitor já existe com atributos indevidos: aplique a revogação antes.';
  END IF;
END $$;
DO $$
DECLARE sch text;
BEGIN
  FOREACH sch IN ARRAY ARRAY['public', 'newline_private', 'performance_private'] LOOP
    IF NOT has_schema_privilege('orca_leitor', sch, 'USAGE') THEN
      EXECUTE format('GRANT USAGE ON SCHEMA %I TO orca_leitor', sch);
    END IF;
  END LOOP;
END $$;

-- 2. Controle de repetição (schema fora da API; só o dono grava, orca_leitor só lê)
CREATE SCHEMA IF NOT EXISTS orca_auditoria;
REVOKE ALL ON SCHEMA orca_auditoria FROM PUBLIC;
GRANT USAGE ON SCHEMA orca_auditoria TO orca_leitor;
CREATE TABLE IF NOT EXISTS orca_auditoria.nonces (
  nonce uuid PRIMARY KEY,
  sql_sha256 text NOT NULL CHECK (sql_sha256 ~ '^[0-9a-f]{64}$'),
  recebido_em timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON orca_auditoria.nonces FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON orca_auditoria.nonces FROM %I', r);
    END IF;
  END LOOP;
END $$;
GRANT SELECT ON orca_auditoria.nonces TO orca_leitor;

-- 3. SELECT + política de leitura só nas tabelas da lista (sem tokens, passkeys, MFA, e-mails,
--    backups, segurança, chamados, Brain, vault)
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT n.nspname AS s, c.relname AS r, c.relkind AS k, c.relrowsecurity AS rls
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'v', 'm', 'p')
      AND (n.nspname IN ('newline_private', 'performance_private')
        OR (n.nspname = 'public' AND (
              c.relname LIKE 'performance\_%' OR c.relname LIKE 'newline\_%'
           OR c.relname LIKE 'rep\_performance\_%' OR c.relname LIKE 'price\_%'
           OR c.relname IN ('representatives', 'clients', 'companies', 'familias_produto',
                'mapa_familia_versoes', 'rep_bi_uploads', 'client_bi_uploads', 'rep_structures',
                'gerador_performance_salvos', 'perf_acoes_sugeridas', 'user_roles', 'role_permissions',
                'user_nav_permissions', 'immersions', 'interviews', 'action_plans'))))
  LOOP
    EXECUTE format('GRANT SELECT ON %I.%I TO orca_leitor', t.s, t.r);
    IF t.k IN ('r', 'p') AND t.rls AND NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = t.s AND tablename = t.r
        AND policyname = 'orca_auditoria_leitura') THEN
      EXECUTE format('CREATE POLICY orca_auditoria_leitura ON %I.%I AS PERMISSIVE FOR SELECT '
                     'TO orca_leitor USING (true)', t.s, t.r);
    END IF;
  END LOOP;
END $$;

-- 4. Registro do nonce (dono: quem aplica; executável só pela service_role)
CREATE OR REPLACE FUNCTION public.orca_auditoria_registrar(p_nonce uuid, p_sql_sha256 text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $f$
BEGIN
  IF p_nonce IS NULL OR p_sql_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'orca_auditoria: nonce ou hash inválido';
  END IF;
  DELETE FROM orca_auditoria.nonces WHERE recebido_em < now() - interval '15 minutes';
  INSERT INTO orca_auditoria.nonces (nonce, sql_sha256) VALUES (p_nonce, p_sql_sha256)
  ON CONFLICT (nonce) DO NOTHING;
  RETURN FOUND;
END
$f$;
REVOKE ALL ON FUNCTION public.orca_auditoria_registrar(uuid, text) FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.orca_auditoria_registrar(uuid, text) FROM %I', r);
    END IF;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.orca_auditoria_registrar(uuid, text) TO service_role;

-- 5. Consulta (dona: orca_leitor; executável só pela service_role)
DO $$ BEGIN
  IF NOT pg_has_role(current_user, 'orca_leitor', 'USAGE') THEN
    EXECUTE format('GRANT orca_leitor TO %I', current_user);
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.orca_auditoria_consultar(text, integer);
DROP FUNCTION IF EXISTS public.orca_auditoria_consultar(text, uuid, integer);
CREATE FUNCTION public.orca_auditoria_consultar(p_sql text, p_nonce uuid, p_limite integer DEFAULT 20000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $f$
DECLARE
  v_sql text := regexp_replace(btrim(coalesce(p_sql, '')), ';\s*$', '');
  v_arvore text;
  v_view oid;
  v_bloqueios text[];
  v_linhas jsonb;
  v_total integer;
  -- funções nativas sempre proibidas (mesmo estáveis/imutáveis)
  c_negadas constant text[] := ARRAY[
    'current_setting', 'set_config', 'pg_settings_get_flags', 'pg_show_all_settings',
    'pg_show_all_file_settings', 'pg_hba_file_rules', 'pg_ident_file_mappings',
    'query_to_xml', 'query_to_xmlschema', 'query_to_xml_and_xmlschema', 'cursor_to_xml',
    'cursor_to_xmlschema', 'table_to_xml', 'table_to_xmlschema', 'table_to_xml_and_xmlschema',
    'schema_to_xml', 'schema_to_xmlschema', 'schema_to_xml_and_xmlschema', 'database_to_xml',
    'database_to_xmlschema', 'database_to_xml_and_xmlschema', 'ts_stat', 'ts_rewrite',
    'pg_get_functiondef', 'pg_get_viewdef', 'pg_get_ruledef', 'pg_get_triggerdef', 'pg_get_expr',
    'pg_read_file', 'pg_read_binary_file', 'pg_stat_file', 'pg_current_logfile',
    'pg_stat_get_activity', 'pg_stat_get_backend_activity', 'pg_get_backend_memory_contexts',
    'pg_cancel_backend', 'pg_terminate_backend', 'pg_notify', 'pg_sleep', 'pg_sleep_for',
    'pg_sleep_until', 'nextval', 'setval', 'currval', 'lastval', 'txid_current',
    'pg_current_xact_id', 'pg_export_snapshot', 'pg_reload_conf', 'pg_rotate_logfile'];
  -- funções nativas voláteis permitidas (as demais voláteis são proibidas)
  c_volateis_ok constant text[] := ARRAY[
    'random', 'random_normal', 'clock_timestamp', 'timeofday', 'gen_random_uuid'];
  -- catálogos permitidos (os demais, como pg_proc, pg_settings, pg_roles, pg_stat_activity, não)
  c_catalogos constant text[] := ARRAY[
    'pg_catalog.pg_class', 'pg_catalog.pg_namespace', 'pg_catalog.pg_attribute',
    'pg_catalog.pg_type', 'pg_catalog.pg_constraint', 'pg_catalog.pg_index',
    'pg_catalog.pg_tables', 'pg_catalog.pg_indexes', 'pg_catalog.pg_enum',
    'pg_catalog.pg_inherits', 'pg_catalog.pg_description', 'pg_catalog.pg_policies',
    'pg_catalog.pg_stat_user_tables', 'pg_catalog.pg_extension',
    'information_schema.tables', 'information_schema.columns',
    'information_schema.table_constraints', 'information_schema.key_column_usage',
    'information_schema.constraint_column_usage', 'information_schema.referential_constraints'];
BEGIN
  IF current_user <> 'orca_leitor' THEN
    RAISE EXCEPTION 'orca_auditoria: executando como %, esperado orca_leitor', current_user;
  END IF;
  -- identificação para o vigia de tempo; segunda barreira no PG17+
  PERFORM set_config('application_name', 'orca_auditoria', true);
  IF current_setting('server_version_num')::int >= 170000 THEN
    PERFORM set_config('transaction_timeout', '120s', true);
  END IF;
  IF NOT (pg_try_advisory_xact_lock(hashtext('orca_auditoria'), 1)
          OR pg_try_advisory_xact_lock(hashtext('orca_auditoria'), 2)) THEN
    RAISE EXCEPTION 'orca_auditoria: já há 2 consultas em andamento';
  END IF;
  -- a) vínculo com a requisição assinada (nonce registrado, mesmo conteúdo, recente)
  IF NOT EXISTS (
    SELECT 1 FROM orca_auditoria.nonces
    WHERE nonce = p_nonce AND recebido_em > now() - interval '2 minutes'
      AND sql_sha256 = encode(sha256(convert_to(p_sql, 'UTF8')), 'hex')) THEN
    RAISE EXCEPTION 'orca_auditoria: consulta sem registro válido';
  END IF;
  -- b) um único comando de leitura
  IF v_sql !~* '^\s*(select|with|values|table)\s' OR position(';' IN v_sql) > 0 THEN
    RAISE EXCEPTION 'orca_auditoria: envie um único SELECT/WITH, sem ";" intermediário';
  END IF;
  -- c) análise da árvore (view temporária numa subtransação desfeita: nada persiste)
  BEGIN
    EXECUTE format('CREATE TEMP VIEW orca_analise AS %s', v_sql || chr(10));
    SELECT c.oid, r.ev_action::text INTO v_view, v_arvore
    FROM pg_class c JOIN pg_rewrite r ON r.ev_class = c.oid
    WHERE c.oid = 'pg_temp.orca_analise'::regclass;
    RAISE EXCEPTION USING ERRCODE = 'OR001', MESSAGE = 'analise_concluida';
  EXCEPTION WHEN SQLSTATE 'OR001' THEN NULL;
  END;
  WITH ref AS (
    SELECT m[1] AS campo, m[2]::oid AS id
    FROM regexp_matches(v_arvore,
      ':(funcid|aggfnoid|winfnoid|opfuncid|hashfuncid|negfuncid|tsmhandler|opno|eqop|sortop|relid|'
      'resulttype|consttype|vartype|funcresulttype|aggtype|wintype|minmaxtype|typeid|elemtypeid|'
      'resultcollid) ([0-9]+)', 'g') AS m
    UNION ALL  -- listas de operadores (RowCompareExpr)
    SELECT 'opno', x::oid
    FROM regexp_matches(v_arvore, ':opnos \(o ([0-9 ]+)\)', 'g') AS m,
         regexp_split_to_table(btrim(m[1]), '\s+') AS x
  ), funcoes AS (
    SELECT id FROM ref WHERE campo IN ('funcid', 'aggfnoid', 'winfnoid', 'opfuncid', 'hashfuncid',
                                       'negfuncid', 'tsmhandler') AND id <> 0
    UNION
    SELECT o.oprcode::oid FROM ref JOIN pg_operator o ON o.oid = ref.id
    WHERE ref.campo IN ('opno', 'eqop', 'sortop') AND ref.id <> 0
  )
  SELECT array_agg(DISTINCT motivo ORDER BY motivo) INTO v_bloqueios FROM (
    SELECT 'função ' || coalesce(p.oid::regprocedure::text, f.id::text) AS motivo
    FROM funcoes f LEFT JOIN pg_proc p ON p.oid = f.id
    WHERE p.oid IS NULL OR p.oid >= 16384 OR p.prosecdef
       OR p.pronamespace <> 'pg_catalog'::regnamespace
       OR p.proname = ANY (c_negadas)
       OR (p.provolatile = 'v' AND p.proname <> ALL (c_volateis_ok))
    UNION ALL
    SELECT 'operador ' || r.id::regoperator::text
    FROM ref r LEFT JOIN pg_operator o ON o.oid = r.id
    WHERE r.campo IN ('opno', 'eqop', 'sortop') AND r.id <> 0 AND (o.oid IS NULL OR o.oid >= 16384)
    UNION ALL
    SELECT 'relação ' || coalesce(c.oid::regclass::text, r.id::text)
    FROM ref r LEFT JOIN pg_class c ON c.oid = r.id
    WHERE r.campo = 'relid' AND r.id <> 0 AND r.id <> v_view AND NOT coalesce(
      CASE WHEN c.relnamespace IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
             THEN (c.relnamespace::regnamespace::text || '.' || c.relname) = ANY (c_catalogos)
           WHEN c.relnamespace = 'orca_auditoria'::regnamespace THEN false
           ELSE EXISTS (SELECT 1 FROM aclexplode(c.relacl) a
                        WHERE a.grantee = 'orca_leitor'::regrole AND a.privilege_type = 'SELECT')
      END, false)
    UNION ALL
    SELECT 'tipo ' || coalesce(t.oid::regtype::text, r.id::text)
    FROM ref r LEFT JOIN pg_type t ON t.oid = r.id
    LEFT JOIN pg_type e ON e.oid = t.typelem AND t.typcategory = 'A'
    WHERE r.campo IN ('resulttype', 'consttype', 'vartype', 'funcresulttype', 'aggtype', 'wintype',
                      'minmaxtype', 'typeid', 'elemtypeid') AND r.id <> 0
      AND NOT coalesce(
        t.oid < 16384 OR t.typtype = 'e' OR e.oid < 16384 OR e.typtype = 'e'
        OR (t.typtype = 'c' AND (t.typrelid = v_view OR EXISTS (
              SELECT 1 FROM pg_class c2, aclexplode(c2.relacl) a
              WHERE c2.oid = t.typrelid AND a.grantee = 'orca_leitor'::regrole))), false)
  ) x;
  IF v_bloqueios IS NOT NULL THEN
    RAISE EXCEPTION 'orca_auditoria: consulta bloqueada fora do escopo: %',
      array_to_string(v_bloqueios, ', ');
  END IF;
  -- d) somente leitura (a partir daqui a transação não volta a leitura-escrita)
  PERFORM set_config('transaction_read_only', 'on', true);
  p_limite := least(greatest(coalesce(p_limite, 20000), 1), 20000);
  EXECUTE format(
    'SELECT coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb), count(*)::int '
    'FROM (SELECT * FROM (%s' || chr(10) || ') AS orca_q LIMIT %s) AS q', v_sql, p_limite + 1)
    INTO v_linhas, v_total;
  IF v_total > p_limite THEN
    v_linhas := v_linhas - p_limite;
  END IF;
  RETURN jsonb_build_object('linhas', v_linhas, 'truncado', v_total > p_limite);
END
$f$;
REVOKE ALL ON FUNCTION public.orca_auditoria_consultar(text, uuid, integer) FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.orca_auditoria_consultar(text, uuid, integer) FROM %I', r);
    END IF;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.orca_auditoria_consultar(text, uuid, integer) TO service_role;
-- troca de dono (exige CREATE temporário no schema para o novo dono)
GRANT CREATE ON SCHEMA public TO orca_leitor;
ALTER FUNCTION public.orca_auditoria_consultar(text, uuid, integer) OWNER TO orca_leitor;
REVOKE CREATE ON SCHEMA public FROM orca_leitor;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_auth_members WHERE roleid = 'orca_leitor'::regrole
             AND member = (SELECT oid FROM pg_roles WHERE rolname = current_user)
             AND grantor = (SELECT oid FROM pg_roles WHERE rolname = current_user)) THEN
    EXECUTE format('REVOKE orca_leitor FROM %I', current_user);
  END IF;
END $$;

-- 6. Vigia de tempo no banco: cancela consultas do Orca com mais de 60 s (a cada 15 s)
SELECT cron.schedule('orca-auditoria-vigia', '15 seconds', $job$
  SELECT pg_cancel_backend(pid) FROM pg_stat_activity
  WHERE application_name = 'orca_auditoria' AND state <> 'idle'
    AND clock_timestamp() - query_start > interval '60 seconds';
  DELETE FROM cron.job_run_details
  WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'orca-auditoria-vigia')
    AND end_time < now() - interval '1 hour';
$job$);

-- 7. Conferência que bloqueia a aplicação se algo estiver fora do esperado
DO $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM pg_roles WHERE rolname = 'orca_leitor';
  IF r.rolcanlogin OR r.rolbypassrls OR r.rolsuper OR r.rolinherit THEN
    RAISE EXCEPTION 'conferência: atributos indevidos em orca_leitor';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.role_table_grants
             WHERE grantee = 'orca_leitor' AND privilege_type <> 'SELECT') THEN
    RAISE EXCEPTION 'conferência: orca_leitor tem privilégio além de SELECT';
  END IF;
  IF has_schema_privilege('orca_leitor', 'public', 'CREATE')
     OR has_schema_privilege('orca_leitor', 'orca_auditoria', 'CREATE') THEN
    RAISE EXCEPTION 'conferência: orca_leitor pode criar objetos';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles x WHERE x.rolname IN ('anon', 'authenticated')
             AND (has_function_privilege(x.oid, 'public.orca_auditoria_consultar(text, uuid, integer)', 'EXECUTE')
               OR has_function_privilege(x.oid, 'public.orca_auditoria_registrar(uuid, text)', 'EXECUTE'))) THEN
    RAISE EXCEPTION 'conferência: anon/authenticated podem executar as funções de auditoria';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles x WHERE x.rolname <> 'orca_leitor' AND x.rolname !~ '^pg_'
             AND pg_has_role(x.oid, 'orca_leitor', 'USAGE') AND NOT x.rolsuper) THEN
    RAISE EXCEPTION 'conferência: algum papel herda orca_leitor';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'orca-auditoria-vigia') THEN
    RAISE EXCEPTION 'conferência: vigia de tempo não agendado';
  END IF;
END $$;

COMMIT;

-- 8. Relatório (somente leitura)
SELECT 'papel' AS item, format('login=%s bypassrls=%s herda=%s', rolcanlogin, rolbypassrls, rolinherit) AS valor
FROM pg_roles WHERE rolname = 'orca_leitor'
UNION ALL SELECT 'tabelas/views com SELECT', count(*)::text
FROM information_schema.role_table_grants WHERE grantee = 'orca_leitor'
UNION ALL SELECT 'políticas próprias', count(*)::text FROM pg_policies WHERE policyname = 'orca_auditoria_leitura'
UNION ALL SELECT 'SECURITY DEFINER executáveis por orca_leitor via PUBLIC (bloqueadas pela análise)', count(*)::text
FROM pg_proc p WHERE p.prosecdef AND has_function_privilege('orca_leitor', p.oid, 'EXECUTE')
  AND p.proname NOT LIKE 'orca\_auditoria\_%'
UNION ALL SELECT 'funções de auditoria executáveis por', string_agg(DISTINCT x.rolname, ',')
FROM pg_roles x WHERE x.rolname IN ('anon', 'authenticated', 'service_role')
  AND has_function_privilege(x.oid, 'public.orca_auditoria_consultar(text, uuid, integer)', 'EXECUTE')
UNION ALL SELECT 'vigia', schedule FROM cron.job WHERE jobname = 'orca-auditoria-vigia';
