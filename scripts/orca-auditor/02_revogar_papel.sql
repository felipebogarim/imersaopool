-- Revoga o acesso de auditoria (reversão completa do 01). Aplicar só com autorização explícita.
ALTER ROLE orca_auditor NOLOGIN;
REVOKE ALL ON ALL TABLES IN SCHEMA public, newline_private, performance_private FROM orca_auditor;
REVOKE USAGE ON SCHEMA public, newline_private, performance_private FROM orca_auditor;
REVOKE CONNECT ON DATABASE postgres FROM orca_auditor;
DROP ROLE orca_auditor;
