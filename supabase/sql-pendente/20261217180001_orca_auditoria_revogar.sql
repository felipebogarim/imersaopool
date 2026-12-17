-- REVOGA a auditoria somente leitura do Orca (reversão completa). Aplicação manual. Atômico. Idempotente.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'orca-auditoria-vigia') THEN
    PERFORM cron.unschedule('orca-auditoria-vigia');
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.orca_auditoria_consultar(text, uuid, integer);
DROP FUNCTION IF EXISTS public.orca_auditoria_consultar(text, integer);
DROP FUNCTION IF EXISTS public.orca_auditoria_registrar(uuid, text);
DROP SCHEMA IF EXISTS orca_auditoria CASCADE;
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT schemaname, tablename FROM pg_policies WHERE policyname = 'orca_auditoria_leitura'
  LOOP
    EXECUTE format('DROP POLICY orca_auditoria_leitura ON %I.%I', p.schemaname, p.tablename);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orca_leitor') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public, newline_private, performance_private FROM orca_leitor';
    EXECUTE 'REVOKE USAGE ON SCHEMA newline_private, performance_private FROM orca_leitor';
    IF EXISTS (SELECT 1 FROM pg_namespace n, aclexplode(n.nspacl) a
               WHERE n.nspname = 'public' AND a.grantee = 'orca_leitor'::regrole) THEN
      EXECUTE 'REVOKE ALL ON SCHEMA public FROM orca_leitor';
    END IF;
    EXECUTE 'DROP ROLE orca_leitor';
  END IF;
END $$;
COMMIT;
SELECT (SELECT count(*) FROM pg_roles WHERE rolname = 'orca_leitor') AS papel,
       (SELECT count(*) FROM pg_policies WHERE policyname = 'orca_auditoria_leitura') AS politicas,
       (SELECT count(*) FROM pg_proc WHERE proname LIKE 'orca\_auditoria\_%') AS funcoes,
       (SELECT count(*) FROM cron.job WHERE jobname = 'orca-auditoria-vigia') AS vigia;
