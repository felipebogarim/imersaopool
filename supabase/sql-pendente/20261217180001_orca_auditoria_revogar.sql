-- REVOGA a auditoria somente leitura do Orca (reversão completa). Aplicação manual. Idempotente.
DROP FUNCTION IF EXISTS public.orca_auditoria_consultar(text, integer);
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
      EXECUTE 'REVOKE USAGE ON SCHEMA public FROM orca_leitor';
    END IF;
    EXECUTE 'DROP ROLE orca_leitor';
  END IF;
END $$;
SELECT count(*) AS papel_restante FROM pg_roles WHERE rolname = 'orca_leitor';
