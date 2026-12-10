#!/usr/bin/env bash
# Backs up the marketplace database to the restic repository. Cron runs it every night; deploy.sh
# runs it with BACKUP_TAG=pre-deploy just before the migrations.
#
# Environment (compose passes it from .env.backup and secrets/):
#   PG_OWNER_URL           Postgres as app_owner
#   RESTIC_REPOSITORY      the backup bucket, e.g. s3:https://s3.<region>.backblazeb2.com/<bucket>
#   RESTIC_PASSWORD_FILE   the restic password
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY   the server's bucket key, which can't delete versions
#   BACKUP_TAG             nightly (default) or pre-deploy
set -euo pipefail

tag="${BACKUP_TAG:-nightly}"
case "$tag" in
  nightly | pre-deploy) ;;
  *) echo "BACKUP_TAG must be nightly or pre-deploy, not '$tag'" >&2; exit 2 ;;
esac
: "${PG_OWNER_URL:?PG_OWNER_URL is not set}"

if ! restic cat config > /dev/null 2>&1; then
  echo "Can't open the restic repository at $RESTIC_REPOSITORY." >&2
  echo "If it has never been created: docker compose run --rm backup restic init" >&2
  exit 1
fi

# restic runs pg_dump itself and saves a snapshot only if pg_dump succeeds, so a dump that fails
# half-way never becomes the newest backup. The fixed host and file name put every snapshot in one
# group: restic applies --keep-within per group, and a group per run would never be pruned.
restic backup --host marketplace --tag "$tag" \
  --stdin-filename marketplace.dump --stdin-from-command -- \
  pg_dump --format=custom --no-owner --dbname="$PG_OWNER_URL"

if [[ "$tag" == nightly ]]; then
  # Only nightly runs prune and check, so deploys stay quick. Snapshots are kept 21 days, and
  # --max-unused 0 repacks every pack that holds data from a forgotten snapshot, so an erased
  # account really leaves the backups (together with the bucket's 7-day lifecycle rule).
  restic forget --host marketplace --keep-within 21d --prune --max-unused 0
  restic check --read-data-subset=5%
fi
