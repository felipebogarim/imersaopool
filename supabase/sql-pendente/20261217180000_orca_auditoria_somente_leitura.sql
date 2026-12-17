-- AUDITORIA SOMENTE LEITURA DO ORCA. Aplicação única, manual, no Lovable (SQL Editor). Idempotente.
--
-- Desenho: não existe login no banco para a VPS. O Orca assina cada consulta (Ed25519; a chave
-- privada fica só na VPS) e o servidor do app chama public.orca_auditoria_consultar(sql), que:
--   1. executa com os privilégios do papel orca_leitor (dono da função): NOLOGIN, sem BYPASSRLS,
--      SELECT só nas tabelas da lista, leitura por políticas RLS próprias;
--   2. trava a transação em somente leitura antes da consulta. Depois da primeira leitura o
--      PostgreSQL não permite voltar a leitura-escrita na mesma transação, nem por SET/set_config
--      nem por funções SECURITY DEFINER chamadas na consulta: nenhuma gravação é possível;
--   3. aceita um único comando (SELECT/WITH) dentro de subconsulta: sem DML, DDL, SET, COMMIT;
--   4. confere ao final que a transação não gravou nada (sem xid); se gravou, desfaz tudo;
--   5. limita linhas (20.000) e concorrência (2); o tempo é limitado no servidor do app (60 s).
-- Reversão: 20261217180001_orca_auditoria_revogar.sql.

-- 0. Pré-condições: quem aplica precisa poder criar papéis e ser dono das tabelas (para as políticas).
DO $$
DECLARE faltando text;
BEGIN
  IF NOT (SELECT rolcreaterole OR rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'O usuário % não pode criar papéis (CREATEROLE). Nada foi alterado.', current_user;
  END IF;
  IF NOT (SELECT pg_has_role(current_user, nspowner, 'USAGE')
                 OR has_schema_privilege(current_user, 'public', 'CREATE WITH GRANT OPTION')
          FROM pg_namespace WHERE nspname = 'public') THEN
    RAISE EXCEPTION 'O usuário % não administra o schema public. Nada foi alterado.', current_user;
  END IF;
  SELECT string_agg(format('%I.%I (dono %s)', n.nspname, c.relname, pg_get_userbyid(c.relowner)), ', ')
    INTO faltando
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind = 'r' AND c.relrowsecurity
    AND n.nspname IN ('public', 'newline_private', 'performance_private')
    AND NOT pg_has_role(current_user, c.relowner, 'USAGE')
    AND (n.nspname <> 'public' OR c.relname LIKE 'performance\_%' OR c.relname LIKE 'newline\_%'
         OR c.relname LIKE 'rep\_performance\_%' OR c.relname LIKE 'price\_%'
         OR c.relname IN ('representatives', 'clients', 'companies', 'familias_produto',
              'mapa_familia_versoes', 'rep_bi_uploads', 'client_bi_uploads', 'rep_structures',
              'gerador_performance_salvos', 'perf_acoes_sugeridas', 'user_roles', 'role_permissions',
              'user_nav_permissions', 'immersions', 'interviews', 'action_plans'));
  IF faltando IS NOT NULL THEN
    RAISE EXCEPTION 'Sem propriedade para criar políticas em: %. Nada foi alterado.', faltando;
  END IF;
END $$;

-- 1. Papel sem login, sem BYPASSRLS, sem herança.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orca_leitor') THEN
    CREATE ROLE orca_leitor NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orca_leitor' AND (rolcanlogin OR rolsuper
             OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) THEN
    RAISE EXCEPTION 'orca_leitor já existe com atributos indevidos: aplique o SQL de revogação antes.';
  END IF;
END $$;
-- USAGE nos schemas (public costuma já ser acessível a todos; só concede o que faltar)
DO $$
DECLARE sch text;
BEGIN
  FOREACH sch IN ARRAY ARRAY['public', 'newline_private', 'performance_private'] LOOP
    IF NOT has_schema_privilege('orca_leitor', sch, 'USAGE') THEN
      EXECUTE format('GRANT USAGE ON SCHEMA %I TO orca_leitor', sch);
    END IF;
  END LOOP;
END $$;

-- 2. SELECT + política de leitura só nas tabelas da lista (sem tokens, passkeys, MFA, e-mails,
--    backups, segurança, chamados ou Brain).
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

-- 3. Função de consulta (dona: orca_leitor; executável só pela service_role do servidor do app).
--    Quem aplica assume orca_leitor só durante esta seção (associação removida no fim).
DO $$ BEGIN
  IF NOT pg_has_role(current_user, 'orca_leitor', 'USAGE') THEN
    EXECUTE format('GRANT orca_leitor TO %I', current_user);
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.orca_auditoria_consultar(text, integer);
CREATE FUNCTION public.orca_auditoria_consultar(p_sql text, p_limite integer DEFAULT 20000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $f$
DECLARE
  v_sql text := btrim(p_sql);
  v_linhas jsonb;
  v_total integer;
BEGIN
  -- Trava somente leitura: a partir daqui a transação não volta a leitura-escrita.
  PERFORM set_config('transaction_read_only', 'on', true);
  IF current_setting('transaction_read_only') <> 'on' THEN
    RAISE EXCEPTION 'orca_auditoria: transação não ficou somente leitura';
  END IF;
  IF txid_current_if_assigned() IS NOT NULL THEN
    RAISE EXCEPTION 'orca_auditoria: a transação já gravou algo antes da consulta';
  END IF;
  IF current_user <> 'orca_leitor' THEN
    RAISE EXCEPTION 'orca_auditoria: executando como %, esperado orca_leitor', current_user;
  END IF;
  IF NOT (pg_try_advisory_xact_lock(hashtext('orca_auditoria'), 1)
          OR pg_try_advisory_xact_lock(hashtext('orca_auditoria'), 2)) THEN
    RAISE EXCEPTION 'orca_auditoria: já há 2 consultas em andamento';
  END IF;
  p_limite := least(greatest(coalesce(p_limite, 20000), 1), 20000);
  v_sql := regexp_replace(v_sql, ';\s*$', '');
  IF v_sql !~* '^\s*(select|with|values|table)\s' OR position(';' IN v_sql) > 0 THEN
    RAISE EXCEPTION 'orca_auditoria: envie um único SELECT/WITH, sem ";" intermediário';
  END IF;
  EXECUTE format(
    'SELECT coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb), count(*)::int '
    'FROM (SELECT * FROM (%s' || chr(10) || ') AS orca_q LIMIT %s) AS q', v_sql, p_limite + 1)
    INTO v_linhas, v_total;
  -- Trava independente de versão: qualquer gravação atribui um xid à transação (no PG15, por
  -- exemplo, lo_create passa pelo modo somente leitura). Havendo xid, tudo é desfeito.
  IF txid_current_if_assigned() IS NOT NULL THEN
    RAISE EXCEPTION 'orca_auditoria: a consulta tentou gravar; transação desfeita';
  END IF;
  IF v_total > p_limite THEN
    v_linhas := v_linhas - p_limite;
  END IF;
  RETURN jsonb_build_object('linhas', v_linhas, 'truncado', v_total > p_limite);
END
$f$;

-- permissões antes da troca de dono (depois dela, só o dono poderia revogá-las)
REVOKE ALL ON FUNCTION public.orca_auditoria_consultar(text, integer) FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.orca_auditoria_consultar(text, integer) FROM %I', r);
    END IF;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.orca_auditoria_consultar(text, integer) TO service_role;

-- a troca de dono exige CREATE no schema para o novo dono: concedido só durante a troca
GRANT CREATE ON SCHEMA public TO orca_leitor;
ALTER FUNCTION public.orca_auditoria_consultar(text, integer) OWNER TO orca_leitor;
REVOKE CREATE ON SCHEMA public FROM orca_leitor;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_auth_members WHERE roleid = 'orca_leitor'::regrole
             AND member = (SELECT oid FROM pg_roles WHERE rolname = current_user)
             AND grantor = (SELECT oid FROM pg_roles WHERE rolname = current_user)) THEN
    EXECUTE format('REVOKE orca_leitor FROM %I', current_user);
  END IF;
END $$;

-- 4. Conferência (somente leitura). Esperado: orca_leitor sem login/bypass; só SELECT; sem CREATE;
--    função SECURITY DEFINER do orca_leitor executável apenas por service_role.
SELECT rolname, rolcanlogin, rolsuper, rolbypassrls, rolinherit, rolcreaterole
FROM pg_roles WHERE rolname = 'orca_leitor';
SELECT privilege_type, count(*) AS objetos FROM information_schema.role_table_grants
WHERE grantee = 'orca_leitor' GROUP BY 1;
SELECT count(*) AS politicas_orca FROM pg_policies WHERE policyname = 'orca_auditoria_leitura';
SELECT sch AS schema, has_schema_privilege('orca_leitor', sch, 'CREATE') AS pode_criar
FROM unnest(ARRAY['public', 'newline_private', 'performance_private']) AS sch;
SELECT p.prosecdef AS security_definer, pg_get_userbyid(p.proowner) AS dono,
       array(SELECT r.rolname FROM pg_roles r
             WHERE has_function_privilege(r.oid, p.oid, 'EXECUTE') AND r.rolname IN
               ('anon', 'authenticated', 'service_role', 'orca_leitor')) AS executavel_por
FROM pg_proc p WHERE p.proname = 'orca_auditoria_consultar';
