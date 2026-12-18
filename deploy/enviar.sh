#!/usr/bin/env bash
# No Mac: envia o código para o servidor e reconstrói o que mudou (a base de dados fica como está).
# Nunca envia segredos (.env, chaves .pem). Uso, na raiz do projecto:  deploy/enviar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER="${MAKA_SERVER:-ubuntu@13.60.255.148}"
KEY="${MAKA_KEY:-$HOME/makaonline.pem}"
SSH="ssh -i $KEY -o ServerAliveInterval=15"

rsync -az --delete -e "$SSH" \
  --include='.env.example' --exclude='.env' --exclude='.env.*' --exclude='*.pem' \
  --exclude='node_modules' --exclude='.next' --exclude='dist' --exclude='.turbo' --exclude='.git' \
  --exclude='*.tsbuildinfo' --exclude='apps/api/src/generated' --exclude='deploy/backups/*' --exclude='.DS_Store' \
  ./ "$SERVER:maka-online/"

$SSH "$SERVER" 'cd maka-online/deploy && docker compose up -d --build && docker image prune -f >/dev/null && docker compose ps'
