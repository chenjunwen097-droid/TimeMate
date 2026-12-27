#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${PGDATABASE:?Set PGDATABASE and configure PostgreSQL authentication}"
: "${TM_BACKUP_SOURCE:?Set the MinIO client alias and source bucket}"
: "${TM_BACKUP_RECIPIENT:?Set the public age recipient}"
: "${TM_BACKUP_MAX_ARCHIVE_BYTES:?Set the maximum ciphertext size from the cost estimate}"

destination=${TM_BACKUP_DESTINATION:-}
export_dir=${TM_BACKUP_EXPORT_DIRECTORY:-}
if [[ -n $destination && -n $export_dir || -z $destination && -z $export_dir ]]; then
  printf '%s\n' 'Set exactly one of TM_BACKUP_DESTINATION or TM_BACKUP_EXPORT_DIRECTORY.' >&2
  exit 2
fi
if [[ -n $destination && ${TM_BACKUP_SOURCE%%/*} == "${destination%%/*}" ]]; then
  printf '%s\n' 'Use separate source and backup aliases.' >&2
  exit 2
fi
if [[ ! $TM_BACKUP_MAX_ARCHIVE_BYTES =~ ^[1-9][0-9]{0,11}$ ]]; then
  printf '%s\n' 'The archive size limit must be a positive integer in bytes.' >&2
  exit 2
fi

utc_day=$(date -u +%Y%m%d)
if [[ $destination == oss://* ]]; then
  : "${TM_BACKUP_OSS_REGION:?Set the region of the OSS bucket}"
  : "${TM_BACKUP_STATE_DIRECTORY:?Set the persistent private upload state directory}"
  if [[ ! $TM_BACKUP_OSS_REGION =~ ^cn-[a-z0-9-]+$ ]]; then
    printf '%s\n' 'Invalid mainland China OSS region.' >&2
    exit 2
  fi
  mkdir -p -- "$TM_BACKUP_STATE_DIRECTORY"
  exec 9>"$TM_BACKUP_STATE_DIRECTORY/run.lock"
  flock -n 9
  pending="$TM_BACKUP_STATE_DIRECTORY/$utc_day.pending"
  complete="$TM_BACKUP_STATE_DIRECTORY/$utc_day.complete"
  if [[ -f $complete ]]; then
    printf 'An OSS upload already completed for %s UTC.\n' "$utc_day"
    exit 0
  fi
  if [[ -f $pending ]]; then
    printf '%s\n' 'Previous OSS upload result is uncertain. Reconcile it before retrying.' >&2
    exit 1
  fi
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/timemate-backup.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/objects"
stamp="$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}"
filename="timemate-$stamp.tar.age"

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
if [[ -n $export_dir ]]; then
  # Only the ciphertext leaves the process's private working directory.
  install -m 600 -- "$work/backup.tar.age" "${export_dir%/}/$filename"
  printf 'Encrypted archive exported: %s\n' "$filename"
  exit 0
fi

target="${destination%/}/$filename"
case "$target" in
  oss://*)
    printf '%s\n' "$target" > "$pending"
    ossutil cp "$work/backup.tar.age" "$target" --mode EcsRamRole --region "$TM_BACKUP_OSS_REGION" \
      --endpoint "https://oss-$TM_BACKUP_OSS_REGION.aliyuncs.com"
    mv -- "$pending" "$complete"
    ;;
  *)
    mc --quiet cp "$work/backup.tar.age" "$target"
    mc stat "$target" >/dev/null
    ;;
esac
printf 'Backup stored: %s\n' "$stamp"
