#!/usr/bin/env bash
# Executa consultas SOMENTE LEITURA no banco do app com o papel orca_auditor.
#   scripts/orca-auditor/consultar.sh arquivo.sql   |   ... -c "SELECT ..."   |   ... --verificar
# Garantias: papel só com SELECT (banco) + transação READ ONLY forçada aqui e no papel.
# A senha fica em ~/.config/poolflux/orca-auditor.pgpass (600) e nunca é impressa.
set -euo pipefail
REF=hfcvrcjbzivuzfdpmzqc
PGPASS="$HOME/.config/poolflux/orca-auditor.pgpass"
[[ -r "$PGPASS" ]] || { echo "Credencial de auditoria ausente ($PGPASS)." >&2; exit 2; }
psql_ro() {
  docker run --rm -i --network host \
    -v "$PGPASS:/pgpass:ro" -e PGPASSFILE=/pgpass \
    -e PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60s" \
    postgres:16-alpine psql "host=db.$REF.supabase.co port=5432 dbname=postgres user=orca_auditor sslmode=require" \
    -X -v ON_ERROR_STOP=1 -P pager=off "$@"
}
case "${1:-}" in
  --verificar)
    psql_ro -c "SHOW transaction_read_only" -c "SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user"
    # escrita precisa falhar
    if psql_ro -c "UPDATE public.performance_goal_items SET meta_mensal = meta_mensal WHERE false" >/dev/null 2>&1; then
      echo "FALHA: escrita aceita" >&2; exit 1; else echo "escrita bloqueada: ok"; fi
    if psql_ro -c "BEGIN READ WRITE; CREATE TABLE public.orca_teste(x int); ROLLBACK" >/dev/null 2>&1; then
      echo "FALHA: criação de tabela aceita" >&2; exit 1; else echo "estrutura bloqueada: ok"; fi
    # funções SECURITY DEFINER executáveis pelo papel (risco residual a revisar)
    psql_ro -c "SELECT n.nspname || '.' || p.proname AS funcao_security_definer_executavel FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prosecdef AND n.nspname IN ('public','newline_private','performance_private') AND has_function_privilege('orca_auditor', p.oid, 'EXECUTE') ORDER BY 1" ;;
  -c) shift; printf 'BEGIN READ ONLY;\n%s;\nROLLBACK;\n' "$*" | psql_ro ;;
  "") echo "uso: $0 arquivo.sql | -c 'SELECT ...' | --verificar" >&2; exit 2 ;;
  *) { echo "BEGIN READ ONLY;"; cat "$1"; echo; echo "ROLLBACK;"; } | psql_ro ;;
esac
