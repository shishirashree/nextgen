#!/usr/bin/env bash
# Fresh start for local/demo use: back up the database, drop and recreate it, then load reference data.
#
#   backend/scripts/reset_db.sh
#
# The database name comes from DATABASE_URL in backend/.env (or the repo-root .env). Nothing is hard-coded.
# A pg_dump goes to backups/backup_<timestamp>.sql first. If that fails, nothing is deleted.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKEND="$ROOT/backend"
PY="$BACKEND/.venv/bin/python"

env_file="$BACKEND/.env"
[ -f "$env_file" ] || env_file="$ROOT/.env"
[ -f "$env_file" ] || { echo "No .env found (looked in backend/ and the repo root)." >&2; exit 1; }

# Read one setting from the env file without sourcing it.
setting() { grep -E "^$1=" "$env_file" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true; }

URL="$(setting DATABASE_URL)"
[ -n "$URL" ] || { echo "DATABASE_URL is not set in $env_file" >&2; exit 1; }

# Ask SQLAlchemy to split the URL, so every form it accepts works.
# (bash 3.2, the Mac default, has no mapfile, so read line by line.)
INFO=()
while IFS= read -r line; do INFO+=("$line"); done < <("$PY" -c '
import sys
from sqlalchemy.engine import make_url
u = make_url(sys.argv[1])
print(u.database or "")
print(u.set(database="postgres").render_as_string(hide_password=False).replace("+psycopg", ""))
print(u.render_as_string(hide_password=False).replace("+psycopg", ""))
' "$URL")
DB="${INFO[0]}"
ADMIN_URL="${INFO[1]}"   # same server, database "postgres": used to create and drop
DB_URL="${INFO[2]}"      # libpq form of DATABASE_URL, for pg_dump and psql

if ! [[ "$DB" =~ ^[A-Za-z0-9_]+$ ]] || [[ "$DB" == postgres || "$DB" == template* ]]; then
  echo "Refusing to reset database '$DB': the name must be a plain database of your own (letters, digits, _)." >&2
  exit 1
fi

echo "Database from DATABASE_URL: $DB"
read -r -p "Type RESET to delete ALL data in $DB: " answer
if [ "$answer" != "RESET" ]; then
  echo "Not confirmed. Nothing was changed."
  exit 1
fi

# Docker if the compose database container is running, otherwise local Postgres.
MODE=local
if command -v docker >/dev/null 2>&1 && (cd "$ROOT" && docker compose ps -q db 2>/dev/null | grep -q .); then
  MODE=docker
fi
echo "Mode: $MODE Postgres"

# pg_dump must match the server's major version (Homebrew keeps several side by side).
pg_dump_for_server() {
  local major
  major="$(psql "$ADMIN_URL" -tAc "show server_version" | cut -d. -f1 | tr -d ' ')"
  for candidate in "$(command -v pg_dump || true)" "/opt/homebrew/opt/postgresql@$major/bin/pg_dump" "/usr/local/opt/postgresql@$major/bin/pg_dump"; do
    [ -x "$candidate" ] && "$candidate" --version | grep -q " $major\." && { echo "$candidate"; return 0; }
  done
  return 1
}

exists=0
if [ "$MODE" = docker ]; then
  exists=1  # the container's database is checked by the backup itself
else
  [ "$(psql "$ADMIN_URL" -tAc "select 1 from pg_database where datname = '$DB'")" = 1 ] && exists=1
fi

# 1. Backup first.
mkdir -p "$ROOT/backups"
BACKUP="$ROOT/backups/backup_$(date +%Y%m%d_%H%M%S).sql"
if [ "$exists" = 1 ]; then
  if [ "$MODE" = docker ]; then
    (cd "$ROOT" && docker compose exec -T db sh -c 'pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"') > "$BACKUP" || { rm -f "$BACKUP"; echo "Backup failed. Nothing was deleted." >&2; exit 1; }
  else
    PG_DUMP="$(pg_dump_for_server)" || { echo "No pg_dump matches the Postgres server version. Install the matching postgresql client. Nothing was deleted." >&2; exit 1; }
    "$PG_DUMP" --no-owner --no-privileges -f "$BACKUP" "$DB_URL" || { rm -f "$BACKUP"; echo "Backup failed. Nothing was deleted." >&2; exit 1; }
  fi
  echo "Backup saved: $BACKUP"
else
  echo "Database $DB does not exist yet, so there is nothing to back up."
fi

# 2. Drop and recreate.
if [ "$MODE" = docker ]; then
  (cd "$ROOT" && docker compose down -v)           # removes the database and upload volumes
  (cd "$ROOT" && docker compose up -d --wait db)
  (cd "$ROOT" && docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "CREATE EXTENSION IF NOT EXISTS postgis"')
else
  psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)" -c "CREATE DATABASE \"$DB\""
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q -c "CREATE EXTENSION IF NOT EXISTS postgis"
fi
echo "Recreated $DB with PostGIS."

# 3. Empty the uploads folder (keep the folder and its .gitkeep).
UPLOAD_DIR="$(setting UPLOAD_DIR)"
UPLOAD_DIR="${UPLOAD_DIR:-uploads}"
case "$UPLOAD_DIR" in /*) UPLOADS="$UPLOAD_DIR" ;; *) UPLOADS="$BACKEND/$UPLOAD_DIR" ;; esac
if [ "$MODE" = local ]; then
  mkdir -p "$UPLOADS"
  find "$UPLOADS" -mindepth 1 ! -name .gitkeep -delete
  touch "$UPLOADS/.gitkeep"
  echo "Emptied $UPLOADS (kept .gitkeep)."
fi

# 4. Schema and reference data.
if [ "$MODE" = docker ]; then
  (cd "$ROOT" && docker compose run --rm --no-deps --entrypoint "" backend sh -c '.venv/bin/alembic upgrade head && .venv/bin/python -m app.seed.import_public && .venv/bin/python -m app.seed.import_reuse_pathways')
else
  (cd "$BACKEND" && .venv/bin/alembic upgrade head)
  (cd "$BACKEND" && "$PY" -m app.seed.import_public)
  (cd "$BACKEND" && "$PY" -m app.seed.import_reuse_pathways)
fi

cat <<EOF

Fresh data is ready in $DB. Backup: $BACKUP

Next steps:
  1. Restart the backend, so it drops its old connections and starts on the new data:
       (stop uvicorn, then)  cd backend && .venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
  2. Optional admin login for the Support page:
       cd backend && .venv/bin/python -m app.seed.create_admin you@example.com
  3. On every laptop that used the app, clear this site's data (Chrome: lock icon → Site settings → Clear data;
     Safari: Settings → Privacy → Manage Website Data). Otherwise an old login cookie or saved chat history can
     point at accounts that no longer exist. Or simply use a private window.
  4. Sign up again. Accounts, listings, deals and uploads from before the reset are gone; the backup keeps them.
EOF
