#!/usr/bin/env bash
# Backs up the marketplace database to the restic repository. Cron runs it every night, and every
# 15 minutes with BACKUP_TAG=erasure; deploy.sh runs it with BACKUP_TAG=pre-deploy just before the
# migrations.
#
# Environment (compose passes it from .env.backup and secrets/):
#   PG_OWNER_URL           Postgres as app_owner
#   RESTIC_REPOSITORY      the backup bucket, e.g. s3:https://s3.<region>.backblazeb2.com/<bucket>
#   RESTIC_PASSWORD_FILE   the restic password
#   RESTIC_CACHE_DIR       optional; persistent restic metadata cache directory
#   BACKUP_STATE_DIR       optional; directory holding the last-backup timestamp per repository
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY   the server's bucket key, which can't delete versions
#   BACKUP_TAG             nightly (default), pre-deploy or erasure
set -euo pipefail

tag="${BACKUP_TAG:-nightly}"
case "$tag" in
  nightly | pre-deploy | erasure) ;;
  *) echo "BACKUP_TAG must be nightly, pre-deploy or erasure, not '$tag'" >&2; exit 2 ;;
esac
: "${PG_OWNER_URL:?PG_OWNER_URL is not set}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY is not set}"

state_dir="${BACKUP_STATE_DIR:-/var/cache/restic/state}"
repo_hash="$(printf '%s' "$RESTIC_REPOSITORY" | sha256sum | cut -d' ' -f1)"
stamp_file="$state_dir/last-backup-$repo_hash"

is_iso_ts() {
  [[ "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$ ]]
}

save_last_backup() {
  local ts="$1"
  is_iso_ts "$ts" || return 0
  if mkdir -p "$state_dir" 2>/dev/null; then
    local tmp="$stamp_file.tmp.$$"
    if printf '%s\n' "$ts" > "$tmp" 2>/dev/null; then
      mv -f "$tmp" "$stamp_file" 2>/dev/null || rm -f "$tmp"
    fi
  fi
}

erasure_due_since() {
  psql -X -q -tA -v ON_ERROR_STOP=1 -v since="$1" --dbname="$PG_OWNER_URL" <<'SQL'
SELECT EXISTS (
  SELECT FROM erasures
  WHERE erased_at > :'since'::timestamptz - interval '5 minutes'
);
SQL
}

if [[ "$tag" == erasure ]]; then
  # Fast path: check Postgres against the locally recorded timestamp of the newest snapshot for
  # this repository before touching object storage. When no erasure happened since the last
  # snapshot (the common case on 15-minute cron ticks), this avoids all B2/S3 API calls.
  if [[ -r "$stamp_file" ]]; then
    last_backup="$(head -n 1 "$stamp_file" | tr -d '\r\n')"
    if is_iso_ts "$last_backup" && [[ "$(erasure_due_since "$last_backup")" != t ]]; then
      echo "No account erased since the newest snapshot; nothing to do."
      exit 0
    fi
  fi

  # Fallback (first run, missing/stale stamp, or an erasure newer than the local stamp): verify
  # against the repository directly with --no-lock (cron/deploy already serialize via flock).
  # An erasure in the 5 minutes before a snapshot counts too: its transaction may have committed
  # after the dump had started, and so be missing from that snapshot.
  if ! snapshots="$(restic snapshots --no-lock --host marketplace --latest 1 --json)"; then
    echo "Can't open the restic repository at $RESTIC_REPOSITORY." >&2
    echo "If it has never been created: docker compose run --rm backup restic init" >&2
    exit 1
  fi
  check_row="$(psql -X -q -tA -F $'\t' -v ON_ERROR_STOP=1 -v snapshots="$snapshots" --dbname="$PG_OWNER_URL" <<'SQL'
WITH latest AS (
  SELECT max((s ->> 'time')::timestamptz) AS ts
  FROM json_array_elements(
    CASE WHEN json_typeof(:'snapshots'::json) = 'array' THEN :'snapshots'::json ELSE '[]'::json END
  ) s
)
SELECT EXISTS (
         SELECT FROM erasures, latest
         WHERE erased_at > coalesce(latest.ts, '-infinity'::timestamptz) - interval '5 minutes'
       ),
       coalesce(to_char(latest.ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), '')
FROM latest;
SQL
)"
  IFS=$'\t' read -r due newest_snapshot <<< "$check_row"
  if [[ "$due" != t ]]; then
    save_last_backup "$newest_snapshot"
    echo "No account erased since the newest snapshot; nothing to do."
    exit 0
  fi
else
  if ! restic cat config > /dev/null 2>&1; then
    echo "Can't open the restic repository at $RESTIC_REPOSITORY." >&2
    echo "If it has never been created: docker compose run --rm backup restic init" >&2
    exit 1
  fi
fi

# Capture start time before pg_dump runs so the local stamp is conservative: any erasure committed
# while the dump is in flight stays after backup_started_at - 5 minutes.
backup_started_at="$(date -u +%Y-%m-%dT%H:%M:%S.%6NZ)"

# restic runs pg_dump itself and saves a snapshot only if pg_dump succeeds, so a dump that fails
# half-way never becomes the newest backup. The fixed host and file name put every snapshot in one
# group: restic applies --keep-within per group, and a group per run would never be pruned.
restic backup --host marketplace --tag "$tag" \
  --stdin-filename marketplace.dump --stdin-from-command -- \
  pg_dump --format=custom --no-owner --dbname="$PG_OWNER_URL"

save_last_backup "$backup_started_at"

if [[ "$tag" == nightly ]]; then
  # Only nightly runs prune and check, so deploys and erasure runs stay quick. Snapshots are kept 21 days, and
  # --max-unused 0 repacks every pack that holds data from a forgotten snapshot, so an erased
  # account really leaves the backups (together with the bucket's 7-day lifecycle rule).
  restic forget --host marketplace --keep-within 21d --prune --max-unused 0
  restic check --read-data-subset=5%
fi
