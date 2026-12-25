#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${PGDATABASE:?Set PGDATABASE and configure PostgreSQL authentication}"
: "${TM_BACKUP_SOURCE:?Set the MinIO client alias and source bucket}"
: "${TM_BACKUP_DESTINATION:?Set the independent OSS URI or isolated MinIO alias}"
: "${TM_BACKUP_RECIPIENT:?Set the public age recipient}"
: "${TM_BACKUP_MAX_ARCHIVE_BYTES:?Set the maximum ciphertext size from the cost estimate}"

if [[ ${TM_BACKUP_SOURCE%%/*} == "${TM_BACKUP_DESTINATION%%/*}" ]]; then
  printf '%s\n' 'Use separate source and backup aliases.' >&2
  exit 2
fi
if [[ ! $TM_BACKUP_MAX_ARCHIVE_BYTES =~ ^[1-9][0-9]{0,11}$ ]]; then
  printf '%s\n' 'The archive size limit must be a positive integer in bytes.' >&2
  exit 2
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/timemate-backup.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/objects"
stamp="$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}"
target="${TM_BACKUP_DESTINATION%/}/timemate-$stamp.tar.age"

# Keep conversation history in the main tables, but skip derived Trace rows
# so a restored archive cannot revive any previously cleared Trace text.
pg_dump --format=custom --no-owner --no-privileges \
  --exclude-table-data=public.mamai_trace_spans \
  --exclude-table-data=public.mamai_traces \
  --file="$work/database.dump"

# Only finalized files are referenced by confirmed writes.
mc --quiet mirror --exclude 'pending/*' "$TM_BACKUP_SOURCE" "$work/objects"
(
  cd "$work"
  sha256sum database.dump
  find objects -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum
) > "$work/SHA256SUMS"

tar -C "$work" -cf - database.dump objects SHA256SUMS \
  | age --recipient "$TM_BACKUP_RECIPIENT" -o "$work/backup.tar.age"
size=$(wc -c < "$work/backup.tar.age")
if (( size > TM_BACKUP_MAX_ARCHIVE_BYTES )); then
  printf 'Backup upload skipped: %s bytes exceeds the configured size limit.\n' "$size" >&2
  exit 1
fi
case "$target" in
  oss://*) ossutil cp "$work/backup.tar.age" "$target" ;;
  *)
    mc --quiet cp "$work/backup.tar.age" "$target"
    mc stat "$target" >/dev/null
    ;;
esac
printf 'Backup stored: %s\n' "$stamp"
