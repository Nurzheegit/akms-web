#!/bin/sh
set -e
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  umask 077
  { echo "DB_PASSWORD=$(openssl rand -hex 16)"
    echo "JWT_SECRET=$(openssl rand -hex 32)"
    echo "MASTER_KEY=$(openssl rand -base64 32)"
    echo "DEMO_PASSWORD=Demo-pass-2026"; } > .env
fi
docker compose up -d --build --wait
echo "AKMS is running: http://localhost:${APP_PORT:-8090}  (users: officer, operator, auditor, admin; password: see DEMO_PASSWORD in .env)"
