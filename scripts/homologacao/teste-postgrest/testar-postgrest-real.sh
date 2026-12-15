#!/usr/bin/env bash
# Sobe Postgres + PostgREST descartáveis com dados FICTÍCIOS, roda o teste e remove tudo.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../../.." && pwd)"
SUF="homolog-teste-$$"
SEGREDO_JWT="$(openssl rand -hex 32)"
limpar() { docker rm -f "pg-$SUF" "rest-$SUF" >/dev/null 2>&1 || true; docker network rm "net-$SUF" >/dev/null 2>&1 || true; }
trap limpar EXIT
docker network create "net-$SUF" >/dev/null
docker run -d --rm --name "pg-$SUF" --network "net-$SUF" -e POSTGRES_PASSWORD=teste -v "$AQUI/schema.sql:/docker-entrypoint-initdb.d/schema.sql:ro" postgres:16-alpine >/dev/null
for _ in $(seq 60); do docker exec "pg-$SUF" pg_isready -U postgres -q 2>/dev/null && docker exec "pg-$SUF" psql -U postgres -tAc "select 1 from pg_roles where rolname='authenticator'" 2>/dev/null | grep -c 1 >/dev/null && break; sleep 1; done
sleep 2
docker run -d --rm --name "rest-$SUF" --network "net-$SUF" -p 127.0.0.1::3000 \
  -e PGRST_DB_URI="postgres://authenticator:teste@pg-$SUF:5432/postgres" -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$SEGREDO_JWT" postgrest/postgrest:v12.2.3 >/dev/null
PORTA="$(docker port "rest-$SUF" 3000 | head -1 | sed 's/.*://')"
for _ in $(seq 30); do curl -s -o /dev/null "http://127.0.0.1:$PORTA/" && break || sleep 1; done
sleep 2
cd "$RAIZ"
POSTGREST_URL="http://127.0.0.1:$PORTA" POSTGREST_JWT_SECRET="$SEGREDO_JWT" npx vitest run scripts/homologacao/teste-postgrest
