#!/usr/bin/env sh
# A fresh sample database and the API, for the end-to-end tests. AI answers are faked.
set -eu
cd "$(dirname "$0")/../../backend"

if [ -f .env ]; then
  set -a
  . ./.env
  set +a
fi

: "${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in backend/.env or environment}"
: "${IP_HASH_SECRET:?set IP_HASH_SECRET in backend/.env or environment}"

DB=krynica_e2e
docker compose up -d --wait db
docker compose exec -T db psql -q -U krynica -d postgres \
  -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"

export DATABASE_URL="postgresql+asyncpg://krynica:${POSTGRES_PASSWORD}@localhost:${DB_PORT:-5432}/$DB"
uv run alembic upgrade head
uv run python -m etl --sample

export ALLOWED_ORIGINS="http://localhost:${E2E_WEB_PORT}"
export GEMINI_API_KEY="" GEMINI_FAKE=true GEMINI_FAKE_DELAY_MS=6000
export HTTP_CACHE_ENABLED=false
exec uv run uvicorn app.main:app --port "$E2E_API_PORT" --no-access-log
