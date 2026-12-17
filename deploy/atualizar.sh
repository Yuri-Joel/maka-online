#!/usr/bin/env bash
# No EC2: vai buscar a versão nova ao GitHub e reconstrói os servidores (a base de dados fica como está).
set -euo pipefail
cd "$(dirname "$0")"
git pull --ff-only
docker compose up -d --build
docker image prune -f
docker compose ps
