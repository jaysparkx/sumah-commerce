#!/usr/bin/env bash
# Backs up SUMAH Commerce: PostgreSQL (pg_dump custom format) + uploaded media, with
# SHA-256 checksums. Keeps the newest $KEEP backups.
#
#   Docker deployment:  SUMAH_COMPOSE="docker compose -p sumah -f deploy/compose.yml" scripts/backup.sh /srv/backups/sumah
#   Plain PostgreSQL:   BACKUP_DATABASE_URL=postgresql://postgres:...@host/sumah_commerce SUMAH_MEDIA_DIR=./data/media scripts/backup.sh ./backups
set -euo pipefail

dest="${1:?usage: backup.sh <backup-dir>}"
keep="${KEEP:-14}"
db="${SUMAH_DB_NAME:-sumah_commerce}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$dest/sumah-$stamp"
mkdir -p "$out"
chmod 700 "$dest" "$out"

if [[ -n "${SUMAH_COMPOSE:-}" ]]; then
  $SUMAH_COMPOSE exec -T postgres pg_dump -U postgres -Fc --no-owner "$db" > "$out/database.dump"
  $SUMAH_COMPOSE exec -T sumah tar -C /srv/sumah/data -cf - media > "$out/media.tar"
else
  # Row-level security is forced on tenant tables, so the app role cannot dump them:
  # back up as a superuser (or a role with BYPASSRLS) connected to the app database.
  : "${BACKUP_DATABASE_URL:?set BACKUP_DATABASE_URL to an admin connection, e.g. postgresql://postgres:...@host:5432/sumah_commerce (or use SUMAH_COMPOSE)}"
  pg_dump -Fc --no-owner "$BACKUP_DATABASE_URL" > "$out/database.dump"
  media="${SUMAH_MEDIA_DIR:-./data/media}"
  if [[ -d "$media" ]]; then tar -C "$(dirname "$media")" -cf "$out/media.tar" "$(basename "$media")"; else tar -cf "$out/media.tar" -T /dev/null; fi
fi

# A dump that pg_restore cannot list is not a backup.
if command -v pg_restore >/dev/null; then pg_restore --list "$out/database.dump" > /dev/null; fi
( cd "$out" && shasum -a 256 database.dump media.tar > SHA256SUMS 2>/dev/null || sha256sum database.dump media.tar > SHA256SUMS )
echo "backup written: $out ($(du -sh "$out" | cut -f1))"

# Retention: delete the oldest backups beyond $keep (only folders this script created).
total="$(ls -1d "$dest"/sumah-*/ 2>/dev/null | wc -l | tr -d ' ')"
(( total > keep )) || exit 0
ls -1d "$dest"/sumah-*/ | sort | head -n "$((total - keep))" | while read -r old; do
  case "$old" in "$dest"/sumah-2*) rm -r -- "$old" && echo "pruned $old" ;; esac
done
