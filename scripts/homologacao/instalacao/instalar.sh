#!/usr/bin/env bash
# Instalação da homologação permanente do Imersão (proxy somente leitura + app isolada).
# Rodar UMA vez, como root:  sudo bash scripts/homologacao/instalacao/instalar.sh <commit>
#
# Não altera o Supabase compartilhado e não grava credenciais reais: os segredos são preenchidos por
# você depois, com sudoedit, e o proxy só sobe quando estiverem preenchidos. A homologação atual
# (serviço de usuário na porta 8091) não é tocada; a nova sobe nas portas de validação abaixo.
set -euo pipefail

COMMIT="${1:-}"
REPO=/home/poolflux/projetos/imersaopool
DONO=poolflux
EMPRESA="${EMPRESA:-c86498e0-be56-4ed4-a362-6cdfbf72eff7}"
PORTA_APP="${PORTA_APP:-8095}"
PORTA_NAVEGADOR="${PORTA_NAVEGADOR:-8096}"
PORTA_BACKEND="${PORTA_BACKEND:-8097}"
# Runtime oficial do Node com hash fixado (não copia o Node do usuário poolflux, que os agentes alteram)
NODE_VERSAO=v22.23.2
NODE_SHA256=d60acfe00a2932254bb0ad20e01b0d74397a0875595de719654b214f4b03f307
# URL do projeto Supabase informada por você (não é lida de arquivo que os agentes possam alterar)
SUPABASE_URL="${SUPABASE_URL:?informe SUPABASE_URL=https://<projeto>.supabase.co}"
USUARIOS="${USUARIOS:?informe USUARIOS=email1,email2 (usuário técnico e quem valida no navegador)}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
ORIGEM="$(cd "$AQUI/.." && pwd)"

[ "$(id -u)" = 0 ] || { echo "rode com sudo"; exit 1; }
[[ "$COMMIT" =~ ^[0-9a-f]{7,40}$ ]] || { echo "uso: instalar.sh <commit publicado da app>"; exit 1; }
for p in "$PORTA_APP" "$PORTA_NAVEGADOR" "$PORTA_BACKEND"; do
  if grep -q LISTEN <<< "$(ss -ltn "( sport = :$p )")"; then echo "porta $p ocupada"; exit 1; fi
done
[[ "$SUPABASE_URL" =~ ^https://[a-z0-9]+\.supabase\.co$ ]] || { echo "SUPABASE_URL inválida"; exit 1; }

# Valores PÚBLICOS do projeto (URL e chave publicável), lidos do .env versionado da app.
lerpublico() { runuser -u "$DONO" -- git -C "$REPO" show "$COMMIT:.env" | sed -n "s/^$1=[\"']\{0,1\}\([^\"']*\)[\"']\{0,1\}$/\1/p" | head -1; }
UPSTREAM="$(lerpublico VITE_SUPABASE_URL)"
PUBLICA="$(lerpublico VITE_SUPABASE_PUBLISHABLE_KEY)"
[ "$UPSTREAM" = "$SUPABASE_URL" ] || { echo "a URL do .env do commit difere da SUPABASE_URL informada: abortado"; exit 1; }
[ -n "$PUBLICA" ] || { echo "chave publicável não encontrada"; exit 1; }

echo "== usuários de sistema"
for u in imersao-proxy imersao-app; do
  id "$u" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$u"
done

echo "== runtime e proxy (root, imutáveis para os agentes)"
install -d -o root -g root -m 0755 /opt/imersao-homolog /opt/imersao-homolog/proxy /opt/imersao-homolog/bin
TMPN="$(mktemp -d)"
curl -fsS -m 300 -o "$TMPN/node.tar.xz" "https://nodejs.org/dist/$NODE_VERSAO/node-$NODE_VERSAO-linux-x64.tar.xz"
echo "$NODE_SHA256  $TMPN/node.tar.xz" | sha256sum -c --quiet || { echo "hash do Node não confere"; rm -rf "$TMPN"; exit 1; }
rm -rf /opt/imersao-homolog/node && install -d -o root -g root -m 0755 /opt/imersao-homolog/node
tar -xJf "$TMPN/node.tar.xz" -C /opt/imersao-homolog/node --strip-components=1 --no-same-owner
rm -rf "$TMPN"
for f in politica.mjs regras.mjs servidor.mjs sessoes.mjs http-util.mjs; do install -o root -g root -m 0644 "$ORIGEM/proxy/$f" /opt/imersao-homolog/proxy/; done
install -o root -g root -m 0755 "$AQUI/atualizar-app.sh" /opt/imersao-homolog/bin/atualizar-app
install -o root -g root -m 0755 "$AQUI/validar.sh" /opt/imersao-homolog/bin/validar
sed "s/__PORTA_BACKEND__/$PORTA_BACKEND/" "$AQUI/modelos/firewall.nft" > /opt/imersao-homolog/firewall.nft
chmod 0644 /opt/imersao-homolog/firewall.nft
(cd /opt/imersao-homolog && sha256sum proxy/*.mjs bin/* firewall.nft > SHA256SUMS)

echo "== configuração (sem segredos) e segredos (modelo)"
install -d -o root -g root -m 0755 /etc/imersao-homolog
ORIGENS="\"http://localhost:$PORTA_APP\", \"http://127.0.0.1:$PORTA_APP\""
LISTA="$(printf '%s' "$USUARIOS" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9@._+,-]//g; s/,/", "/g')"
cat > /etc/imersao-homolog/proxy.json <<JSON
{
  "upstream": "$UPSTREAM",
  "empresa": "$EMPRESA",
  "chave_publica": "$PUBLICA",
  "usuarios_permitidos": ["$LISTA"],
  "origens_permitidas": [$ORIGENS],
  "navegador": { "porta": $PORTA_NAVEGADOR },
  "backend": { "porta": $PORTA_BACKEND }
}
JSON
chown root:imersao-proxy /etc/imersao-homolog/proxy.json && chmod 0640 /etc/imersao-homolog/proxy.json
if [ ! -f /etc/imersao-homolog/segredos.env ]; then
  TOKEN="tok_$(openssl rand -hex 32)"
  sed "s/__GERADO__/$TOKEN/" "$AQUI/modelos/segredos.env.exemplo" > /etc/imersao-homolog/segredos.env
  chown root:root /etc/imersao-homolog/segredos.env && chmod 0600 /etc/imersao-homolog/segredos.env
fi
TOKEN="$(sed -n 's/^BACKEND_TOKEN=//p' /etc/imersao-homolog/segredos.env)"
cat > /etc/imersao-homolog/app.env <<ENV
PORTA_APP=$PORTA_APP
NODE_ENV=development
# A app não recebe credencial do Supabase: o "service role" dela é o token local trocado pelo proxy.
SUPABASE_URL=http://127.0.0.1:$PORTA_BACKEND
SUPABASE_SERVICE_ROLE_KEY=$TOKEN
SUPABASE_PUBLISHABLE_KEY=$PUBLICA
VITE_SUPABASE_URL=http://127.0.0.1:$PORTA_NAVEGADOR
VITE_SUPABASE_PUBLISHABLE_KEY=$PUBLICA
ENV
chown root:root /etc/imersao-homolog/app.env && chmod 0600 /etc/imersao-homolog/app.env

echo "== logs (sem segredos; legíveis pelos agentes)"
install -d -o root -g "$DONO" -m 0750 /var/log/imersao-homolog
for l in proxy app deploy; do touch "/var/log/imersao-homolog/$l.log"; chown root:"$DONO" "/var/log/imersao-homolog/$l.log"; chmod 0640 "/var/log/imersao-homolog/$l.log"; done
cat > /etc/logrotate.d/imersao-homolog <<'ROT'
/var/log/imersao-homolog/*.log {
  weekly
  rotate 8
  compress
  missingok
  copytruncate
  create 0640 root poolflux
}
ROT

echo "== app (código do commit publicado, dono imersao-app)"
install -d -o imersao-app -g imersao-app -m 0750 /srv/imersao-homolog /srv/imersao-homolog/releases /srv/imersao-homolog/home
/opt/imersao-homolog/bin/atualizar-app "$COMMIT" --sem-reiniciar

echo "== systemd, firewall e sudoers"
install -o root -g root -m 0644 "$AQUI"/systemd/imersao-homolog-*.service /etc/systemd/system/
install -o root -g root -m 0440 "$AQUI/modelos/sudoers" /etc/sudoers.d/imersao-homolog
visudo -cf /etc/sudoers.d/imersao-homolog
systemctl daemon-reload
systemctl enable --now imersao-homolog-firewall.service
systemctl enable imersao-homolog-proxy.service imersao-homolog-app.service

echo
echo "Instalação preparada. Próximos passos (você):"
echo "  1. sudoedit /etc/imersao-homolog/segredos.env   (SUPABASE_SECRET_KEY, HOMOLOG_EMAIL, HOMOLOG_SENHA)"
echo "  2. sudo systemctl start imersao-homolog-proxy imersao-homolog-app"
echo "  3. sudo /opt/imersao-homolog/bin/validar"
