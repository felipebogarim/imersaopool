#!/usr/bin/env bash
# Levantamento das metas Newline pelo canal somente leitura (orca_leitor) e geração da planilha.
# Saída privada em ~/.local/state/poolflux/levantamento-metas/<data>/ (700/600). Não grava no banco.
# uso: extrair.sh [AAAA-MM]   (competência; padrão: mês atual)
set -euo pipefail
umask 077
AQUI=$(cd "$(dirname "$0")" && pwd)
RAIZ=$(cd "$AQUI/../../.." && pwd)
COMP=${1:-$(date +%Y-%m)}
OUT="$HOME/.local/state/poolflux/levantamento-metas/$(date +%F)"
mkdir -p "$OUT/entrada"
for n in 01_clientes 02_ciclos 03_itens; do
  node "$RAIZ/scripts/orca-auditor/consultar.mjs" "$AQUI/$n.sql" --saida "$OUT/entrada/$n.json"
done
docker image inspect orca-planilha:1 >/dev/null 2>&1 ||
  printf 'FROM python:3.12-slim\nRUN pip install --no-cache-dir openpyxl==3.1.5\n' | docker build -q -t orca-planilha:1 - >/dev/null
docker run --rm --user "$(id -u)" -v "$AQUI:/app:ro" -v "$OUT:/d" orca-planilha:1 \
  python /app/gerar_planilha.py /d/entrada "/d/levantamento-metas-newline-$COMP.xlsx" --competencia "$COMP"
