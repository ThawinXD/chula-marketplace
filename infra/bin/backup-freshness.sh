#!/usr/bin/env bash
# Off-server check that backups keep arriving. GitHub Actions runs it every morning
# (.github/workflows/backup-freshness.yml), away from the server, so it still alerts when the server
# is down, its cron has stopped, or someone on it has turned the alerts off.
#
# It lists snapshots/ in the backup bucket with the monitor key, which can only list. It needs no
# restic password: snapshot files are encrypted, but their upload times are visible.
#
# Environment:
#   BACKUP_S3_ENDPOINT        e.g. https://s3.us-east-005.backblazeb2.com
#   BACKUP_BUCKET             the backup bucket
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY   the monitor key
#   AWS_DEFAULT_REGION        optional; taken from a B2 endpoint when unset
#   ADMIN_ALERT_WEBHOOK_URL   where to alert
#   MAX_AGE_HOURS             default 26
# Alerts and exits 1 when the newest snapshot is too old, there is none, or the bucket can't be
# listed, so the workflow run fails too and GitHub emails about it.
set -euo pipefail

: "${BACKUP_S3_ENDPOINT:?BACKUP_S3_ENDPOINT is not set}" "${BACKUP_BUCKET:?BACKUP_BUCKET is not set}"
max_hours="${MAX_AGE_HOURS:-26}"
here="$(cd "$(dirname "$0")" && pwd)"

if [[ -z "${AWS_DEFAULT_REGION:-}" ]]; then
  if [[ "$BACKUP_S3_ENDPOINT" =~ ^https?://s3\.([a-z0-9-]+)\.backblazeb2\.com ]]; then
    export AWS_DEFAULT_REGION="${BASH_REMATCH[1]}"      # B2 signs requests with the endpoint's region
  else
    export AWS_DEFAULT_REGION=us-east-1
  fi
fi

fail() {
  echo "$1" >&2
  bash "$here/notify" "marketplace backups: $1" || true
  exit 1
}

if ! newest="$(aws s3api list-objects-v2 --endpoint-url "$BACKUP_S3_ENDPOINT" --bucket "$BACKUP_BUCKET" \
    --prefix snapshots/ --query 'max_by(Contents || `[]`, &LastModified).LastModified' --output text 2>&1)"; then
  # The error's last line names the problem (for example SignatureDoesNotMatch); it holds no secret.
  fail "the backup bucket can't be listed ($(printf '%s' "$newest" | tail -n 1))."
fi
if [[ -z "$newest" || "$newest" == None ]]; then
  fail "the backup bucket holds no snapshots at all."
fi

age=$(( $(date +%s) - $(date -d "$newest" +%s) ))
if (( age >= max_hours * 3600 )); then
  fail "the newest snapshot is $(( age / 3600 )) hours old (the limit is $max_hours)."
fi
# The repository is public, and so is this log: say no more than that the check passed.
echo "Backups are fresh."
