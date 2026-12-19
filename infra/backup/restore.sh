#!/usr/bin/env bash
# Restores a database backup, replacing everything in the target database's public schema.
#   restore.sh <snapshot> --yes      <snapshot>: an ID from `restic snapshots`, or latest
#
# Environment: as backup.sh, plus
#   RESTORE_TARGET_URL   the database to restore into, as its owner (default: PG_OWNER_URL).
#                        The restore drill points it at a throwaway database.
# A bucket key that can only read is enough (the restore drill uses one): restic runs without its
# lock file, which is safe because the restore is all or nothing (below). If a prune removed data
# while restic was reading it, pg_restore fails and nothing changes.
#
# Erasures: an account erased after the snapshot is listed only in the erasures table of the database
# being replaced; the snapshot still holds its personal data. So the restore carries every erasures
# row across into the restored database, and the reapply-erasures job then erases those accounts
# again. That job runs as app_owner, because app_api can't read erasures.
#
# Stop the API first. Afterwards run reapply-erasures, rebuild the search index, then start the API.
set -euo pipefail

snapshot="${1:-}"
if [[ -z "$snapshot" || "${2:-}" != --yes ]]; then
  echo "usage: restore.sh <snapshot-id | latest> --yes" >&2
  echo "This replaces every table in the target database. Stop the API first." >&2
  exit 2
fi
target="${RESTORE_TARGET_URL:-${PG_OWNER_URL:?PG_OWNER_URL is not set}}"

psql_() { psql -X -q -v ON_ERROR_STOP=1 --dbname="$target" "$@"; }

# A dump holds no roles, but its grants name app_api. On a new machine, create the role first,
# without a password; set one afterwards with ALTER ROLE app_api PASSWORD '...'.
psql_ -c "DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_api') THEN CREATE ROLE app_api LOGIN; END IF;
END \$\$;"

# One transaction: drop the public schema, recreate it as a new database has it, then replay the
# dump. The dump streams straight from restic, so personal data never lands on disk. COMMIT is sent
# only after restic and pg_restore both succeed; if either fails, psql reaches the end without it
# and Postgres rolls everything back, leaving the target exactly as it was.
{
  echo 'BEGIN;'
  echo 'SET LOCAL client_min_messages = warning;'
  # Keep the current erasures rows (if there is a database here at all) in a temporary table, which
  # lives outside the public schema and so survives the drop below.
  cat <<'SQL'
CREATE TEMP TABLE carried_erasures (user_id uuid, google_id text, email text, erased_at timestamptz) ON COMMIT DROP;
DO $$ BEGIN
  IF to_regclass('public.erasures') IS NOT NULL THEN
    INSERT INTO pg_temp.carried_erasures SELECT user_id, google_id, email, erased_at FROM public.erasures;
  END IF;
END $$;
SQL
  echo 'DROP SCHEMA public CASCADE;'
  echo 'CREATE SCHEMA public AUTHORIZATION pg_database_owner;'
  echo 'GRANT USAGE ON SCHEMA public TO PUBLIC;'
  restic dump --no-lock --host marketplace "$snapshot" /marketplace.dump | pg_restore --no-owner --file=-
  # Rows the snapshot already has stay as they are. A snapshot without the table can only be
  # restored when there is nothing to carry: dropping erasure records silently is never acceptable.
  cat <<'SQL'
DO $$ BEGIN
  IF to_regclass('public.erasures') IS NOT NULL THEN
    INSERT INTO public.erasures (user_id, google_id, email, erased_at)
    SELECT user_id, google_id, email, erased_at FROM pg_temp.carried_erasures
    ON CONFLICT (user_id) DO NOTHING;
  ELSIF EXISTS (SELECT FROM pg_temp.carried_erasures) THEN
    RAISE EXCEPTION 'The snapshot has no erasures table, so the erasures recorded since it would be lost';
  END IF;
END $$;
SQL
  echo 'COMMIT;'
} | psql_ --output=/dev/null      # query results only; errors and warnings still print

echo "Restored snapshot $snapshot, keeping the erasures recorded since."
rm -f "${BACKUP_STATE_DIR:-/var/cache/restic/state}"/last-backup-* 2>/dev/null || true
echo "Next, before the API starts: run the reapply-erasures job (as app_owner), then rebuild the search index."
