#!/usr/bin/env bash
# Deploys a release commit on the home server:
#   bash bin/deploy.sh <commit-sha>         (from infra/)
#
# Steps:
#   1. Pull the api and backup images for API_TAG=<sha> (fails before touching anything if missing).
#   2. Check out <sha> so packages/db/migrations and infra/docker-compose.yml match the release.
#   3. Take a pre-deploy database backup under /tmp/mp-backup.lock. If it fails, stop before migrations.
#   4. Apply pending migrations as app_owner.
#   5. Record API_TAG=<sha> in infra/.env, start api, and wait for /v1/health (db and storage ok).
#      If the new api fails health checks and a previous tag existed, roll api back automatically.
#
# Testing overrides (not for normal server deploys):
#   DEPLOY_SKIP_GIT=1     skip git cleanliness/fetch/checkout checks
#   DEPLOY_SKIP_PULL=1    skip docker compose pull (use locally built images for the tag)
#   BACKUP_LOCK_FILE=...  override /tmp/mp-backup.lock
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "$*" >&2; exit 1; }

if (( $# != 1 )); then
  die "usage: bash bin/deploy.sh <commit-sha>"
fi

requested_tag="$1"
[[ "$requested_tag" =~ ^[0-9a-zA-Z._-]+$ ]] || die "Invalid release tag: $requested_tag"

# Verify required secret files exist and .env.api has been initialized.
for f in .env.api .env.owner .env.backup; do
  [[ -r "$f" ]] || die "$f is missing: run bash init-secrets.sh first."
done
if grep -v '^[[:space:]]*#' .env.api | grep -q CHANGE_ME; then
  die ".env.api still contains CHANGE_ME placeholders."
fi
for required_var in INTERNAL_API_TOKENS MEILI_SEARCH_KEY MEILI_WRITE_KEY; do
  val="$(sed -n "s/^${required_var}=//p" .env.api | tail -n 1)"
  [[ -n "$val" ]] || die "$required_var is empty in .env.api: run bash bin/setup-stores.sh first."
done

env_get() {
  [[ -r .env ]] || return 0
  sed -n "s/^$1=//p" .env | tail -n 1
}

env_set() { # env_set KEY VALUE (keeps existing lines in infra/.env and preserves permissions)
  if [[ ! -e .env ]]; then
    ( umask 077; printf '%s=%s\n' "$1" "$2" > .env )
  elif grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '%s=%s\n' "$1" "$2" >> .env
  fi
}

previous_tag="$(env_get API_TAG || true)"
previous_commit=""
sha="$requested_tag"

if [[ "${DEPLOY_SKIP_GIT:-0}" != 1 ]]; then
  [[ "$requested_tag" =~ ^[0-9a-fA-F]{7,40}$ ]] || die "Expected a git commit SHA (7-40 hex chars), got: $requested_tag"
  repo_root="$(git rev-parse --show-toplevel)"
  [[ -z "$(git -C "$repo_root" status --porcelain)" ]] \
    || die "Working tree in $repo_root has uncommitted changes; commit or discard them before deploying."
  previous_commit="$(git -C "$repo_root" rev-parse HEAD)"
  if ! git -C "$repo_root" cat-file -e "${requested_tag}^{commit}" 2>/dev/null; then
    echo "== Fetching commit $requested_tag from origin"
    git -C "$repo_root" fetch --quiet origin
  fi
  sha="$(git -C "$repo_root" rev-parse --verify "${requested_tag}^{commit}")" \
    || die "Commit $requested_tag not found in git history."
fi

echo "== Deploying $sha${previous_tag:+ (previous: $previous_tag)}"

# 1. Pull images first so a missing or unbuilt tag fails before touching git or the database.
if [[ "${DEPLOY_SKIP_PULL:-0}" != 1 ]]; then
  echo "== Pulling api and backup images ($sha)"
  API_TAG="$sha" docker compose --profile jobs pull api backup
fi

# 2. Check out the release commit so migrations and compose config match the images.
if [[ "${DEPLOY_SKIP_GIT:-0}" != 1 ]]; then
  echo "== Checking out $sha"
  git -C "$repo_root" checkout --quiet --detach "$sha"
fi

# 3. Pre-deploy backup under the shared backup lock (waits up to 30 min if nightly backup is running).
lock_file="${BACKUP_LOCK_FILE:-/tmp/mp-backup.lock}"
echo "== Taking pre-deploy backup"
if ! flock -w 1800 "$lock_file" env API_TAG="$sha" docker compose run --rm -T -e BACKUP_TAG=pre-deploy backup; then
  if [[ -n "$previous_commit" ]]; then
    git -C "$repo_root" checkout --quiet --detach "$previous_commit" || true
  fi
  die "Pre-deploy backup failed; aborting before migrations."
fi

# 4. Apply migrations as app_owner.
echo "== Applying database migrations"
if ! API_TAG="$sha" docker compose run --rm -T migrate; then
  echo "Migration failed. To undo partial data damage, restore the pre-deploy snapshot:" >&2
  echo "  docker compose run --rm backup restic snapshots --tag pre-deploy" >&2
  echo "  docker compose run --rm backup restore.sh <snapshot-id> --yes" >&2
  exit 1
fi

# 5. Record API_TAG in infra/.env and start the new API container, waiting for its healthcheck.
env_set API_TAG "$sha"
echo "== Starting api ($sha) and waiting for /v1/health (db and storage ok)"
if ! docker compose up -d --wait --wait-timeout 120 api; then
  echo "New api ($sha) failed health checks. Recent logs:" >&2
  docker compose logs --tail 30 api >&2 || true
  if [[ -n "$previous_tag" && "$previous_tag" != "$sha" ]]; then
    echo "== Rolling api back to $previous_tag" >&2
    env_set API_TAG "$previous_tag"
    if [[ -n "$previous_commit" ]]; then
      git -C "$repo_root" checkout --quiet --detach "$previous_commit" || true
    fi
    docker compose up -d --wait --wait-timeout 120 api >&2 || true
  fi
  echo "If a migration damaged data, restore the pre-deploy snapshot (see infra/README.md)." >&2
  exit 1
fi

echo "== Deployed $sha successfully; api is healthy."
