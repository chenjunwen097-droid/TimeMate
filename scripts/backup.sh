#!/usr/bin/env bash
# TimeMate production backup (B10): Postgres dump + MinIO mirror + checksums.
#
# Run on the ECS host from the repository root:
#   ./scripts/backup.sh
#
# Environment:
#   BACKUP_DIR        Where backups land (default: /opt/timemate/backups)
#   BACKUP_KEEP_DAYS  Local retention in days (default: 14)
#   ENV_FILE          Compose env file (default: .env.prod)
#   COMPOSE_FILE      Compose file (default: compose.prod.yaml)
#   BACKUP_REMOTE_CMD Optional off-host sync command, run with the backup
#                     directory as $1. Off-host storage choice is pending
#                     (see docs/runbook.md); unset means local-only backup.
#
# Secrets are never printed: credentials stay inside the containers
# (pg_dump/mc read them from container env), and this script does not
# source or echo the env file.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/timemate/backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
ENV_FILE="${ENV_FILE:-.env.prod}"
COMPOSE_FILE="${COMPOSE_FILE:-compose.prod.yaml}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "backup: env file not found: $ENV_FILE" >&2
  exit 1
fi

compose() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

timestamp="$(date +%Y%m%d-%H%M%S)"
target="$BACKUP_DIR/$timestamp"
mkdir -p "$target"
chmod 700 "$BACKUP_DIR" "$target"

echo "backup: dumping Postgres -> $target/postgres.dump"
compose exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$target/postgres.dump"

echo "backup: mirroring MinIO bucket -> $target/minio"
compose run --rm --no-deps \
  -v "$target:/backup" \
  --entrypoint sh minio-init -c \
  'mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null \
   && mc mirror --overwrite "local/$MINIO_BUCKET" /backup/minio'

echo "backup: writing checksums"
(
  cd "$target"
  find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
)

if [[ -n "${BACKUP_REMOTE_CMD:-}" ]]; then
  echo "backup: running off-host sync command"
  bash -c "$BACKUP_REMOTE_CMD" _ "$target"
else
  echo "backup: WARNING local-only backup (BACKUP_REMOTE_CMD unset); host loss = data loss" >&2
fi

echo "backup: pruning local backups older than ${BACKUP_KEEP_DAYS} days"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d \
  -mtime "+$BACKUP_KEEP_DAYS" -exec rm -rf {} +

echo "backup: done $target"
