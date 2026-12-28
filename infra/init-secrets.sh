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
#   4. Replace the CHANGE_ME values in .env.api (your domain, the Google client ID), then run
#      bash bin/setup-stores.sh, which sets up Garage and Meilisearch for the API.
#   5. When the Cloudflare Tunnel exists: its token in .env.cloudflared, then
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

write .env.api "# The API's settings. Values only this server needs are generated. Replace each CHANGE_ME,
# and fill in the empty ones that apply. bin/setup-stores.sh gives app_api the password in
# DATABASE_URL and fills in MEILI_SEARCH_KEY and MEILI_WRITE_KEY.
NODE_ENV=production
DATABASE_URL=postgres://app_api:$(hex 24)@postgres:5432/marketplace?sslmode=disable
# The web app sends one of these as X-Internal-Token; two, comma-separated, while rotating.
INTERNAL_API_TOKENS=$(hex 32)
GOOGLE_CLIENT_ID=CHANGE_ME
# Your domain: the web app, photos (img.) and browser uploads (upload.).
WEB_BASE_URL=https://CHANGE_ME
IMG_PUBLIC_BASE=https://img.CHANGE_ME
S3_PUBLIC_UPLOAD_ENDPOINT=https://upload.CHANGE_ME
S3_INTERNAL_ENDPOINT=http://garage:3900
S3_REGION=garage
S3_ACCESS_KEY_ID=GK$(hex 12)
S3_SECRET_ACCESS_KEY=$(hex 32)
MEILI_URL=http://meilisearch:7700
MEILI_SEARCH_KEY=
MEILI_WRITE_KEY=
# Open product decisions, each a switch; these are the current defaults.
AUTH_REQUIRE_CHULA=false
REVEAL_REQUIRE_CHULA=false
MAX_ACTIVE_LISTINGS=5
# Photos per listing, 1-10. After a change: docker compose up -d api
IMAGES_PER_LISTING_MIN=1
IMAGES_PER_LISTING_MAX=3
# Cloudflare cache purge: a token with only the Zone > Cache Purge permission.
CF_ZONE_ID=
CF_API_TOKEN=
# Email. console only logs that an email would go out. To send for real through Resend, set
# EMAIL_PROVIDER=resend, a sending-only EMAIL_API_KEY, and EMAIL_FROM in double quotes, such as
# EMAIL_FROM=\"ตลาดหอ <no-reply@mail.example.com>\" (see Email (Resend) in the README).
EMAIL_PROVIDER=console
EMAIL_API_KEY=
EMAIL_FROM=
# Signs the unsubscribe links in emails; changing it breaks the links in emails already sent.
EMAIL_UNSUBSCRIBE_SECRET=$(hex 32)
# Alert webhook URL lives in .env.alerts (loaded alongside .env.api by compose)."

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
if grep -q CHANGE_ME .env.api; then
  echo "Replace the CHANGE_ME values in .env.api, then run: bash bin/setup-stores.sh"
fi
if grep -q CHANGE_ME .env.cloudflared; then
  echo "Once the Cloudflare Tunnel exists: its token in .env.cloudflared, then: echo COMPOSE_PROFILES=tunnel >> .env"
fi
