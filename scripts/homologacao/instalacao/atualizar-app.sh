#!/usr/bin/env bash
# Implanta na homologação um commit JÁ PUBLICADO no GitHub e reinicia a app.
# Uso pelos agentes (sudoers restrito a este script):  sudo /opt/imersao-homolog/bin/atualizar-app <commit>
#
# Segurança: o root não executa git nem npm. O git roda como poolflux (só "archive" do commit) e a
# extração e o npm rodam como imersao-app. Nenhum segredo é lido ou tocado aqui.
set -euo pipefail
export PATH=/opt/imersao-homolog/node/bin:/usr/bin:/bin
COMMIT="${1:-}"
REPO=/home/poolflux/projetos/imersaopool
BASE=/srv/imersao-homolog
LOG=/var/log/imersao-homolog/deploy.log

[ "$(id -u)" = 0 ] || { echo "rode com sudo"; exit 1; }
[[ "$COMMIT" =~ ^[0-9a-f]{7,40}$ ]] || { echo "uso: atualizar-app <commit>"; exit 1; }
comogit() { runuser -u poolflux -- git -c core.hooksPath=/dev/null -C "$REPO" "$@"; }
comoapp() { runuser -u imersao-app -- env HOME="$BASE/home" PATH="$PATH" "$@"; }

export GIT_NO_REPLACE_OBJECTS=1
SHA="$(comogit rev-parse --verify --quiet "$COMMIT^{commit}")" || { echo "commit desconhecido (faça git fetch)"; exit 1; }
[ -n "$(comogit branch -r --contains "$SHA" 2>/dev/null)" ] || { echo "commit $SHA não está em nenhuma branch publicada (origin/*)"; exit 1; }

DEST="$BASE/releases/$SHA"
ANTERIOR="$(readlink -f "$BASE/atual" 2>/dev/null || true)"
if [ ! -d "$DEST" ]; then
  comoapp mkdir -p "$DEST.tmp"
  comogit archive --format=tar "$SHA" | comoapp tar -x -C "$DEST.tmp"
  if [ -n "$ANTERIOR" ] && comoapp test -d "$ANTERIOR/node_modules" && comoapp cmp -s "$ANTERIOR/package-lock.json" "$DEST.tmp/package-lock.json"; then
    comoapp mv "$ANTERIOR/node_modules" "$DEST.tmp/node_modules"
  else
    (cd "$DEST.tmp" && comoapp npm ci --no-audit --no-fund --loglevel=error)
  fi
  comoapp mv "$DEST.tmp" "$DEST"
fi
comoapp ln -sfn "$DEST" "$BASE/atual"
# mantém as 3 versões mais recentes. A limpeza roda como imersao-app (dono do diretório): o root
# nunca apaga caminhos que a app controla (um link simbólico ali poderia apontar para fora).
comoapp find "$BASE/releases" -mindepth 1 -maxdepth 1 -type d -not -name "$SHA" -printf '%T@ %p\n' \
  | sort -rn | tail -n +3 | cut -d' ' -f2- | while read -r d; do comoapp rm -rf -- "$d"; done
echo "$(date -u +%FT%TZ) implantado $SHA por ${SUDO_USER:-root}" >> "$LOG"
[ "${2:-}" = "--sem-reiniciar" ] || systemctl restart imersao-homolog-app.service
echo "homologação em $SHA"
