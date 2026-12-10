#!/usr/bin/env bash
# Creates the production secret files next to docker-compose.yml, each with a fresh random value and
# chmod 600. Never overwrites a file that already exists, so it is safe to run again.
#   cd /srv/marketplace/infra && bash init-secrets.sh
#
# Afterwards:
#   1. Fill in RESTIC_REPOSITORY and the backup bucket key in .env.backup.
#   2. Copy secrets/restic_password into the break-glass record (two places, off this server).
#      Without it no backup can ever be read.
#   3. Put the Discord webhook URL in .env.alerts, so failed jobs can alert.
#   4. When the Cloudflare Tunnel exists: its token in .env.cloudflared, then
#      echo COMPOSE_PROFILES=tunnel >> .env
set -euo pipefail
cd "$(dirname "$0")"
umask 077

hex() { od -An -tx1 -N"$1" /dev/urandom | tr -d ' \n'; }

created=()
write() { # write <file> <content>
  if [[ -e "$1" ]]; then
    echo "exists, left alone: $1"
  else
    printf '%s\n' "$2" > "$1"
    chmod 600 "$1"
    created+=("$1")
  fi
}

mkdir -p secrets
chmod 700 secrets

pg_password="$(hex 24)"
if [[ -e .env.postgres ]]; then
  # Keep .env.backup and .env.owner consistent with the password Postgres already has.
  pg_password="$(sed -n 's/^POSTGRES_PASSWORD=//p' .env.postgres)"
fi

write .env.postgres "POSTGRES_DB=marketplace
POSTGRES_USER=app_owner
POSTGRES_PASSWORD=$pg_password"

write .env.meili "MEILI_MASTER_KEY=$(hex 32)
MEILI_ENV=production
MEILI_NO_ANALYTICS=true"

write .env.backup "# Postgres, as app_owner (pg_dump and pg_restore need the owner).
PG_OWNER_URL=postgres://app_owner:$pg_password@postgres:5432/marketplace?sslmode=disable
# The backup bucket. Its key may list, read and write files, never delete them.
RESTIC_REPOSITORY=s3:https://s3.REGION.backblazeb2.com/BUCKET
AWS_ACCESS_KEY_ID=CHANGE_ME
AWS_SECRET_ACCESS_KEY=CHANGE_ME"

write .env.owner "# Postgres as app_owner, for migrations (docker compose run --rm migrate).
DATABASE_URL_OWNER=postgres://app_owner:$pg_password@postgres:5432/marketplace?sslmode=disable"

write .env.alerts "# A Discord webhook URL. Alerts carry job names and times only, never job output.
ADMIN_ALERT_WEBHOOK_URL="

write .env.cloudflared "# The Cloudflare Tunnel's token (Zero Trust > Networks > Tunnels > the tunnel > install command).
TUNNEL_TOKEN=CHANGE_ME"

write secrets/garage_rpc_secret "$(hex 32)"
write secrets/restic_password "$(hex 32)"

if ((${#created[@]})); then
  printf 'created: %s\n' "${created[@]}"
fi
if [[ " ${created[*]-} " == *" secrets/restic_password "* ]]; then
  echo
  echo "Copy secrets/restic_password into the break-glass record now. Without it no backup can be read."
fi
if grep -q CHANGE_ME .env.backup; then
  echo "Fill in RESTIC_REPOSITORY and the backup bucket key in .env.backup."
fi
if grep -qx 'ADMIN_ALERT_WEBHOOK_URL=' .env.alerts; then
  echo "Put the Discord webhook URL in .env.alerts, so failed jobs can alert."
fi
if grep -q CHANGE_ME .env.cloudflared; then
  echo "Once the Cloudflare Tunnel exists: its token in .env.cloudflared, then: echo COMPOSE_PROFILES=tunnel >> .env"
fi
