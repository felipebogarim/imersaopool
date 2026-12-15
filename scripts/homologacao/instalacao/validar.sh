#!/usr/bin/env bash
# Validação da instalação (root). Não imprime segredos. Sai com 1 se qualquer verificação falhar.
set -uo pipefail
CFG=/etc/imersao-homolog/proxy.json
NAV="$(sed -n 's/.*"navegador": { "porta": \([0-9]*\).*/\1/p' $CFG)"
BACK="$(sed -n 's/.*"backend": { "porta": \([0-9]*\).*/\1/p' $CFG)"
APP="$(sed -n 's/^PORTA_APP=//p' /etc/imersao-homolog/app.env)"
EMPRESA="$(sed -n 's/.*"empresa": "\([^"]*\)".*/\1/p' $CFG)"
UPSTREAM="$(sed -n 's/.*"upstream": "\([^"]*\)".*/\1/p' $CFG)"
PUBLICA="$(sed -n 's/.*"chave_publica": "\([^"]*\)".*/\1/p' $CFG)"
falhas=0
ok() { echo "  ok    $1"; }
ruim() { echo "  FALHA $1"; falhas=$((falhas + 1)); }
espera() { [ "$2" = "$3" ] && ok "$1 ($3)" || ruim "$1 (esperado $2, obtido $3)"; }

echo "== serviços"
for s in imersao-homolog-firewall imersao-homolog-proxy imersao-homolog-app; do
  systemctl is-active -q "$s" && ok "$s ativo" || ruim "$s inativo"
done
grep -q "introspecção ok" /var/log/imersao-homolog/proxy.log && ok "introspecção do schema" || ruim "introspecção do schema"

echo "== credenciais inacessíveis"
for f in /etc/imersao-homolog/segredos.env /etc/imersao-homolog/app.env; do
  runuser -u poolflux -- test -r "$f" && ruim "poolflux lê $f" || ok "poolflux não lê $f"
  runuser -u imersao-app -- test -r "$f" 2>/dev/null && ruim "imersao-app lê $f" || ok "imersao-app não lê $f"
done
PID="$(systemctl show -p MainPID --value imersao-homolog-proxy)"
runuser -u poolflux -- cat "/proc/$PID/environ" >/dev/null 2>&1 && ruim "poolflux lê o ambiente do proxy" || ok "poolflux não lê o ambiente do proxy"
SEG="$(sed -n 's/^SUPABASE_SECRET_KEY=//p' /etc/imersao-homolog/segredos.env)"
if [ -n "$SEG" ]; then
  grep -rqF -- "$SEG" /var/log/imersao-homolog /srv/imersao-homolog/atual/src /etc/imersao-homolog/app.env /etc/imersao-homolog/proxy.json 2>/dev/null \
    && ruim "chave técnica encontrada em log, código ou config da app" || ok "chave técnica ausente de logs, código e config da app"
fi
SEG=""

echo "== backend do proxy só para a app"
code="$(runuser -u poolflux -- curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:$BACK/rest/v1/clients")"
espera "poolflux conecta no backend" 000 "$code"
code="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:$BACK/rest/v1/clients")"
espera "root conecta no backend" 000 "$code"

echo "== app sem acesso direto ao Supabase"
[ "$(systemctl show -p IPAddressDeny --value imersao-homolog-app)" != "" ] && ok "IPAddressDeny aplicado na app" || ruim "IPAddressDeny ausente"
code="$(systemd-run -q --wait --pipe -p User=imersao-app -p IPAddressDeny=any -p IPAddressAllow=localhost \
  /usr/bin/curl -s -o /dev/null -w '%{http_code}' -m 8 "$UPSTREAM/rest/v1/" 2>/dev/null)"
espera "imersao-app alcança o Supabase direto (sandbox igual à unit)" 000 "$code"
code="$(systemd-run -q --wait --pipe -p User=imersao-app -p IPAddressDeny=any -p IPAddressAllow=localhost \
  /usr/bin/curl -s -o /dev/null -w '%{http_code}' -m 8 "http://127.0.0.1:$NAV/rest/v1/" 2>/dev/null)"
[ "$code" != 000 ] && ok "imersao-app alcança o proxy ($code)" || ruim "imersao-app não alcança o proxy"
MOD="$(curl -s -m 60 "http://127.0.0.1:$APP/src/integrations/supabase/client.ts")"
if grep -q "supabase\.co" <<< "$MOD"; then ruim "módulo do navegador aponta direto para o Supabase"
elif grep -q "127\.0\.0\.1:$NAV" <<< "$MOD"; then ok "módulo do navegador aponta para o proxy"
else ruim "módulo do navegador não carregou"; fi
MOD=""

echo "== sessão técnica, leitura e bloqueios"
SESS="$(curl -s -m 30 "http://127.0.0.1:$NAV/__homolog/sessao")"
TK="$(printf '%s' "$SESS" | /opt/imersao-homolog/node/bin/node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).access_token||"")}catch{}})')"
SESS=""
[ -n "$TK" ] && ok "sessão técnica local obtida" || ruim "sessão técnica"
code="$(curl -s -o /dev/null -w '%{http_code}' -m 30 -H "apikey: $PUBLICA" -H "authorization: Bearer $TK" "$UPSTREAM/rest/v1/clients?select=id&limit=1")"
espera "token local usado direto no Supabase (fora do proxy)" 401 "$code"
H=(-H "apikey: $PUBLICA" -H "authorization: Bearer $TK" -H "content-type: application/json")
r="$(curl -s -m 30 "${H[@]}" "http://127.0.0.1:$NAV/rest/v1/clients?select=company_id&limit=200")"
printf '%s' "$r" | /opt/imersao-homolog/node/bin/node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const a=JSON.parse(s);process.exit(Array.isArray(a)&&a.length&&a.every(x=>x.company_id==='$EMPRESA')?0:1)})" \
  && ok "leitura de clientes só da empresa da homologação" || ruim "leitura de clientes (vazia ou com outra empresa)"
OUTRA="00000000-0000-4000-8000-000000000000"
r="$(curl -s -m 30 "${H[@]}" "http://127.0.0.1:$NAV/rest/v1/clients?select=id&company_id=eq.$OUTRA&limit=1")"
espera "leitura forçada de outra empresa" "[]" "$r"
for t in "POST /rest/v1/clients" "PATCH /rest/v1/clients?id=eq.$OUTRA" "DELETE /rest/v1/clients?id=eq.$OUTRA" \
         "POST /rest/v1/rpc/save_performance_goals" "POST /rest/v1/rpc/registrar_decisao_categoria" \
         "POST /rest/v1/rpc/newline_solicitar_atualizacao" "GET /auth/v1/admin/users" "POST /functions/v1/qualquer" \
         "PUT /auth/v1/user"; do
  m="${t%% *}"; u="${t#* }"
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 30 -X "$m" "${H[@]}" --data '{}' "http://127.0.0.1:$NAV$u")"
  # funções fora da lista respondem 404 (PGRST202, como função inexistente); o resto, 403
  if [[ "$u" == /rest/v1/rpc/* ]]; then espera "bloqueio $t" 404 "$code"; else espera "bloqueio $t" 403 "$code"; fi
done
TK=""

echo
[ "$falhas" = 0 ] && echo "VALIDAÇÃO OK" || echo "VALIDAÇÃO COM $falhas FALHA(S)"
exit $((falhas > 0))
