#!/usr/bin/env bash
# Restores a backup made by scripts/backup.sh into a database, after verifying checksums.
# The target database is created fresh; it must not exist (or pass --replace).
#
#   Plain PostgreSQL:
#     ADMIN_URL=postgresql://postgres:...@host:5432/postgres APP_ROLE=sumah_app \
#       scripts/restore.sh ./backups/sumah-20261204T000000Z sumah_restore_check [--replace]
#   Docker deployment (stop the app first: docker compose stop sumah):
#     SUMAH_COMPOSE="docker compose -p sumah -f deploy/compose.yml" APP_ROLE=sumah_app \
#       scripts/restore.sh /srv/backups/sumah/sumah-... sumah_commerce --replace
set -euo pipefail

src="${1:?usage: restore.sh <backup-folder> <target-db> [--replace]}"
target="${2:?target database name required}"
replace="${3:-}"
role="${APP_ROLE:-sumah_app}"
[[ "$target" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "invalid database name"; exit 1; }
[[ "$role" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "invalid role name"; exit 1; }

( cd "$src" && (shasum -a 256 -c SHA256SUMS 2>/dev/null || sha256sum -c SHA256SUMS) ) || { echo "checksum mismatch: refusing to restore"; exit 1; }

if [[ -n "${SUMAH_COMPOSE:-}" ]]; then
  psql_admin() { $SUMAH_COMPOSE exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 "$@"; }
  restore_db() { $SUMAH_COMPOSE exec -T postgres pg_restore -U postgres --no-owner --role="$role" -d "$target" < "$src/database.dump"; }
else
  : "${ADMIN_URL:?set ADMIN_URL (superuser connection to the postgres database)}"
  psql_admin() { psql "$ADMIN_URL" -v ON_ERROR_STOP=1 "$@"; }
  restore_db() { pg_restore --no-owner --role="$role" -d "${ADMIN_URL%/*}/$target" "$src/database.dump"; }
fi

if [[ "$replace" == "--replace" ]]; then
  psql_admin -c "DROP DATABASE IF EXISTS $target WITH (FORCE);"
fi
psql_admin -c "CREATE DATABASE $target OWNER $role;"
restore_db
echo "database restored into $target (owner $role)"

if [[ -n "${SUMAH_COMPOSE:-}" ]]; then
  $SUMAH_COMPOSE run --rm -T --no-deps --entrypoint sh sumah -c "rm -rf /srv/sumah/data/media && tar -C /srv/sumah/data -xf -" < "$src/media.tar"
  echo "media restored into the sumah volume"
elif [[ -n "${SUMAH_MEDIA_DIR:-}" ]]; then
  mkdir -p "$SUMAH_MEDIA_DIR" && tar -C "$(dirname "$SUMAH_MEDIA_DIR")" -xf "$src/media.tar"
  echo "media restored into $SUMAH_MEDIA_DIR"
else
  echo "media.tar not extracted (set SUMAH_MEDIA_DIR or SUMAH_COMPOSE)"
fi
