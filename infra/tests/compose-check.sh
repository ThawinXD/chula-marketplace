#!/usr/bin/env bash
# End-to-end check of infra/docker-compose.yml: init-secrets.sh, the stores becoming healthy, no
# published ports, the internal network, Garage's secret-file check, and a real backup and restore
# through restic's S3 backend, with Garage standing in for the backup bucket.
#
# tests/compose.test.ts runs it inside docker:cli with the Docker socket, the repository at /src
# (read-only), and $W mounted at the same path on the Docker host. Compose resolves bind mounts on
# the host, so the files must be on the host's own (Linux) file system, where Garage sees real file
# modes. Everything runs under its own project name and is removed at the end.
set -euo pipefail
W=/tmp/mkt-infratest
P=marketplace-infratest
export API_TAG=infratest                      # the backup image's tag, removed at the end
step() { printf '\n=== %s\n' "$*"; }
dc() { docker compose -p "$P" "$@"; }
expect_fail() { if "$@" > /dev/null 2>&1; then echo "UNEXPECTED SUCCESS: $*"; exit 1; else echo "failed, as expected: $*"; fi; }

docker compose -p "$P" --profile jobs --profile tunnel down -v --remove-orphans > /dev/null 2>&1 || true   # an earlier run's stack
docker image rm -f ghcr.io/thawinxd/marketplace-backup:infratest ghcr.io/thawinxd/marketplace-api:infratest > /dev/null 2>&1 || true
# set +e: the cleanup must run to the end even when a step finds nothing to remove.
trap 'set +e; cd /; docker rm -f "$P-db-access" > /dev/null 2>&1; docker network rm "$P-db-access" > /dev/null 2>&1; docker compose -p "$P" --profile jobs --profile tunnel down -v --remove-orphans > /dev/null 2>&1; docker image rm -f ghcr.io/thawinxd/marketplace-backup:infratest ghcr.io/thawinxd/marketplace-api:infratest > /dev/null 2>&1; rm -rf "${W:?}"/* "$W"/.[!.]*' EXIT

step "copy the repo's infra files to a Linux file system"
rm -rf "$W"/* "$W"/.[!.]* 2>/dev/null || true
mkdir -p "$W/infra" "$W/packages/storage"
cp -r /src/infra/docker-compose.yml /src/infra/init-secrets.sh /src/infra/backup /src/infra/bin "$W/infra/"
cp /src/packages/storage/garage.toml "$W/packages/storage/"
mkdir -p "$W/packages/db" "$W/packages/search" && cp -r /src/packages/db/migrations "$W/packages/db/"
cp /src/packages/search/settings.json "$W/packages/search/"
cd "$W/infra"

step "init-secrets.sh"
bash init-secrets.sh
stat -c '%a %U %n' secrets .env.* secrets/*

step "compose config validates"
dc config -q
echo ok

step "up --wait: the three stores become healthy"
dc up -d --wait --wait-timeout 180 postgres garage meilisearch
dc ps --format '{{.Service}}: {{.Status}}'

step "no service publishes a port"
for c in $(dc ps -q); do
  ports="$(docker port "$c")"
  if [[ -n "$ports" ]]; then echo "PUBLISHED: $c $ports"; exit 1; fi
done
echo "none published"

step "backend-only services have no internet; edge does"
expect_fail dc exec -T meilisearch curl -sS -m 5 https://example.com
expect_fail dc exec -T postgres bash -c 'timeout 5 bash -c "</dev/tcp/1.1.1.1/443"'

step "the tunnel stays off without its profile, and sees only what it should"
cloudflared() { docker ps -aq --filter "label=com.docker.compose.project=$P" --filter label=com.docker.compose.service=cloudflared; }
if [[ -n "$(cloudflared)" ]]; then echo "CLOUDFLARED STARTED WITHOUT THE TUNNEL PROFILE"; exit 1; fi
echo "not started without the tunnel profile"
# What cloudflared can reach: a throwaway container on the edge network alone.
edge() { docker run --rm --network "${P}_edge" --entrypoint bash postgres:17 -c "$1" > /dev/null 2>&1; }
if edge 'timeout 5 bash -c "</dev/tcp/garage/3900" && timeout 5 bash -c "</dev/tcp/garage/3902"'; then
  echo "edge reaches Garage's S3 and website ports"
else
  echo "EDGE CAN'T REACH GARAGE"; exit 1
fi
expect_fail edge 'getent hosts postgres'
expect_fail edge 'getent hosts meilisearch'
printf 'TUNNEL_TOKEN=not-a-real-token\n' > .env.cloudflared
dc --profile tunnel up -d cloudflared > /dev/null 2>&1
nets="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$(cloudflared)")"
ports="$(docker inspect -f '{{json .HostConfig.PortBindings}}' "$(cloudflared)")"
if [[ "$nets" != "${P}_edge " || ( "$ports" != "{}" && "$ports" != "null" ) ]]; then
  echo "CLOUDFLARED IS ON [$nets] WITH PORTS $ports"; exit 1
fi
echo "with the profile: on the edge network only, no published ports"
dc --profile tunnel rm -sf cloudflared > /dev/null 2>&1

step "Garage refuses a secret file others can read"
chmod 644 secrets/garage_rpc_secret
dc up -d --force-recreate garage > /dev/null 2>&1 || true
sleep 5
if dc logs --tail 5 garage 2>&1 | grep -i 'world-readable'; then echo "refused, as expected"; else echo "GARAGE STARTED WITH A READABLE SECRET"; exit 1; fi
chmod 600 secrets/garage_rpc_secret
dc up -d --force-recreate --wait garage

step "migrate applies the real migrations, then has nothing pending, and is safe to run again"
dc run --rm -T migrate
dc run --rm -T migrate status | grep -x 'Pending: 0'
dc run --rm -T migrate
if [[ "$(dc exec -T postgres psql -X -U app_owner -d marketplace -Atc "SELECT to_regclass('erasures') IS NOT NULL AND EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_api')")" == t ]]; then
  echo "the schema and the app_api role exist"
else
  echo "MIGRATIONS DIDN'T CREATE THE SCHEMA"; exit 1
fi

step "some data in the real schema"
dc exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U app_owner -d marketplace <<'SQL'
WITH seller AS (
  INSERT INTO users (google_id, email, display_name, public_name)
  VALUES ('google-compose-check', 'nat.s@student.chula.ac.th', 'ณัฐ สมใจ', 'ณัฐ ส.') RETURNING id
)
INSERT INTO items (id, seller_id, category_id, title, price_thb, contact_links, expires_at)
SELECT gen_random_uuid(), seller.id, (SELECT id FROM categories WHERE slug = 'other'), title, 1500,
       '{"line": "nat.s"}', now() + interval '14 days'
FROM seller, unnest(ARRAY['ตู้เย็นมินิ', 'พัดลม']) AS title;
SQL
echo "one seller, two listings"

step "setup-stores sets up Postgres, Garage and Meilisearch for the API, and is safe to run again"
export COMPOSE_PROJECT_NAME="$P"
expect_fail bash bin/setup-stores.sh                                 # IMG_PUBLIC_BASE is still CHANGE_ME
sed -i 's#^IMG_PUBLIC_BASE=.*#IMG_PUBLIC_BASE=https://img.compose-check.test:8443/sub#' .env.api
GARAGE_CAPACITY=1G bash bin/setup-stores.sh
if dc exec -T -e RUST_LOG=warn garage /garage bucket info images | grep -q 'img.compose-check.test:8443'; then
  echo "SETUP-STORES INCLUDED PORT IN GARAGE ALIAS"; exit 1
fi
sed -i 's#^IMG_PUBLIC_BASE=.*#IMG_PUBLIC_BASE=https://img.compose-check.test#' .env.api
GARAGE_CAPACITY=1G bash bin/setup-stores.sh > /dev/null
keys="$(grep -E '^MEILI_(SEARCH|WRITE)_KEY=' .env.api)"
if [[ "$(grep -cE '^MEILI_(SEARCH|WRITE)_KEY=[0-9a-f]{64}$' .env.api)" != 2 || "$(stat -c %a .env.api)" != 600 ]]; then
  echo "MEILISEARCH KEYS NOT WRITTEN, OR .env.api LOST ITS MODE"; exit 1
fi
GARAGE_CAPACITY=1G bash bin/setup-stores.sh > /dev/null
if [[ "$(grep -E '^MEILI_(SEARCH|WRITE)_KEY=' .env.api)" != "$keys" ]]; then echo "A SECOND RUN CHANGED THE KEYS"; exit 1; fi
echo "a second run changed nothing"
api() { sed -n "s/^$1=//p" .env.api; }
pw="$(api DATABASE_URL | sed -n 's#^postgres://app_api:\([^@]*\)@.*#\1#p')"
if [[ "$(docker run --rm --network "${P}_backend" -e PGPASSWORD="$pw" postgres:17 psql -X -h postgres -U app_api -d marketplace -Atc 'SELECT count(*) FROM items')" == 2 ]]; then
  echo "app_api logs in with the password from .env.api"
else
  echo "APP_API CAN'T LOG IN"; exit 1
fi
# The API's Garage key: write a photo, then read it back as the CDN does, from the edge network.
# The key goes in the way the README's commands pass it: an env file made from .env.api, never printed.
key_env() { grep -E '^S3_(ACCESS_KEY_ID|SECRET_ACCESS_KEY)=' .env.api | sed 's/^S3_/AWS_/'; }
aws() { docker run --rm --network "$1" --env-file <(key_env) \
  -e AWS_DEFAULT_REGION=garage -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required --entrypoint bash amazon/aws-cli:2.43.6 -c "$2"; }
buckets="$(aws "${P}_backend" 'echo compose-check-photo > /tmp/p && aws --endpoint-url http://garage:3900 s3api put-object --bucket images --key items/check.webp --body /tmp/p > /dev/null && aws --endpoint-url http://garage:3900 s3api list-buckets --query "Buckets[].Name" --output text' | tr '\t' '\n' | sort | paste -sd' ' -)"
# Garage lists global aliases as buckets too: img.<domain> is the images bucket's.
if [[ "$buckets" == "images img.compose-check.test uploads" ]]; then
  echo "the API's key reaches exactly the uploads and images buckets"
else
  echo "THE API'S KEY SEES [$buckets]"; exit 1
fi
# The README's commands, word for word apart from the network names and the domain.
if docker run --rm --network "${P}_backend" -e AWS_DEFAULT_REGION=garage \
    --env-file <(grep -E '^S3_(ACCESS_KEY_ID|SECRET_ACCESS_KEY)=' .env.api | sed 's/^S3_/AWS_/') \
    amazon/aws-cli:2.43.6 --endpoint-url http://garage:3900 s3 ls s3://images --recursive --human-readable | grep -q ' items/check.webp$'; then
  echo "the README's listing command shows the stored photo"
else
  echo "THE README'S LISTING COMMAND DOESN'T WORK"; exit 1
fi
if [[ "$(docker run --rm --network "${P}_edge" --entrypoint curl amazon/aws-cli:2.43.6 \
    -sf -H "Host: img.compose-check.test" http://garage:3902/items/check.webp)" == compose-check-photo ]]; then
  echo "img.<domain> serves the photo through the website endpoint"
else
  echo "THE WEBSITE ENDPOINT DOESN'T SERVE IMAGES"; exit 1
fi
# The API's Meilisearch keys: search can search and nothing else; write can add documents.
meili_as() { # meili_as <variable in .env.api> <path> <JSON body>: the HTTP status, using that key
  local K; K="$(api "$1")"; export K
  dc exec -T -e K meilisearch sh -c "curl -s -o /dev/null -w '%{http_code}' -X POST -H \"Authorization: Bearer \$K\" -H 'Content-Type: application/json' --data '$3' http://127.0.0.1:7700$2"
}
codes="$(meili_as MEILI_SEARCH_KEY /indexes/items/search '{"q":"ตู้เย็น"}') $(meili_as MEILI_SEARCH_KEY /indexes/items/documents '[{"id":"x"}]') $(meili_as MEILI_WRITE_KEY /indexes/items/documents '[{"id":"x"}]')"
if [[ "$codes" == "200 403 202" ]]; then
  echo "search key: search only; write key: adds documents"
else
  echo "MEILISEARCH KEY SCOPES ARE WRONG: $codes"; exit 1
fi
if dc exec -T meilisearch sh -c 'curl -s -H "Authorization: Bearer $MEILI_MASTER_KEY" http://127.0.0.1:7700/indexes/items/settings' | grep -q '"locales":\["tha","eng"\]'; then
  echo "settings.json is applied, Thai locale included"
else
  echo "SETTINGS NOT APPLIED"; exit 1
fi
unset COMPOSE_PROJECT_NAME

step "Garage as a stand-in for the backup bucket (setup-stores has laid it out)"
g() { dc exec -T -e RUST_LOG=warn garage /garage "$@"; }
key_id="GK$(od -An -tx1 -N12 /dev/urandom | tr -d ' \n')"
key_secret="$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')"
g key import --yes -n backup-test "$key_id" "$key_secret" > /dev/null
g bucket create backups > /dev/null
g bucket allow --read --write backups --key "$key_id" > /dev/null
sed -i "s#^RESTIC_REPOSITORY=.*#RESTIC_REPOSITORY=s3:http://garage:3900/backups#; s#^AWS_ACCESS_KEY_ID=.*#AWS_ACCESS_KEY_ID=$key_id#; s#^AWS_SECRET_ACCESS_KEY=.*#AWS_SECRET_ACCESS_KEY=$key_secret#" .env.backup
echo "AWS_DEFAULT_REGION=garage" >> .env.backup
echo "bucket ready"

step "db-access opens Postgres on the server's loopback only, and closes it again"
export DB_ACCESS_PORT=25432 COMPOSE_PROJECT_NAME="$P"
fwd="$P-db-access"
bash bin/db-access.sh start 1
if [[ "$(docker port "$fwd" 5432)" != 127.0.0.1:25432 ]]; then echo "PUBLISHED AS $(docker port "$fwd" 5432)"; exit 1; fi
nets="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$fwd")"
if [[ "$nets" != *"${P}_backend "* || "$nets" != *"$fwd "* || "$nets" == *_edge* ]]; then echo "FORWARDER IS ON [$nets]"; exit 1; fi
echo "bound to 127.0.0.1:25432 only, on its own network and backend, not edge"
pw="$(sed -n 's/^POSTGRES_PASSWORD=//p' .env.postgres)"
# What DBeaver sees through its SSH tunnel: a client on the server itself, connecting to 127.0.0.1.
if [[ "$(docker run --rm --network host -e PGPASSWORD="$pw" postgres:17 psql -X -h 127.0.0.1 -p 25432 -U app_owner -d marketplace -Atc 'SELECT count(*) FROM items')" == 2 ]]; then
  echo "a client on the server reads the database through it"
else
  echo "NO DATABASE THROUGH THE FORWARDER"; exit 1
fi
bash bin/db-access.sh status | grep -qx 'Open on 127.0.0.1:25432.'
bash bin/db-access.sh stop
expect_fail docker run --rm --network host postgres:17 pg_isready -h 127.0.0.1 -p 25432 -t 3
expect_fail docker network inspect "$fwd"
bash bin/db-access.sh status | grep -qx 'Closed.'
unset DB_ACCESS_PORT COMPOSE_PROJECT_NAME

step "build the backup image, create the repository, run a nightly and a pre-deploy backup"
dc --profile jobs build -q backup
expect_fail dc run --rm -T backup                                   # no repository yet: hint, exit 1
dc run --rm -T backup restic init
dc run --rm -T backup
dc run --rm -T -e BACKUP_TAG=pre-deploy backup
dc run --rm -T backup bash -c 'test -n "$(ls -A /var/cache/restic/cache)" && test -n "$(ls -A /var/cache/restic/state)"'
dc run --rm -T -e BACKUP_TAG=erasure -e RESTIC_PASSWORD_FILE=/dev/null backup | grep 'nothing to do'
dc exec -T postgres psql -X -q -U app_owner -d marketplace -c "INSERT INTO erasures (user_id) VALUES (gen_random_uuid())"
dc run --rm -T -e BACKUP_TAG=erasure backup | grep 'snapshot .* saved'
dc run --rm -T backup restic snapshots --compact

step "the backup container can reach the internet (edge)"
dc run --rm -T backup bash -c 'timeout 5 bash -c "</dev/tcp/1.1.1.1/443"'
echo "edge reachable"

step "build the api image and deploy it with deploy.sh"
docker build -q -f /src/apps/api/Dockerfile -t "ghcr.io/thawinxd/marketplace-api:${API_TAG}" /src > /dev/null
export COMPOSE_PROJECT_NAME="$P" DEPLOY_SKIP_GIT=1 DEPLOY_SKIP_PULL=1 BACKUP_LOCK_FILE="$W/backup.lock"
expect_fail bash bin/deploy.sh "$API_TAG"                                # .env.api still has CHANGE_ME
sed -i 's#^GOOGLE_CLIENT_ID=.*#GOOGLE_CLIENT_ID=compose-check-client-id#; s#^WEB_BASE_URL=.*#WEB_BASE_URL=https://compose-check.test#; s#^S3_PUBLIC_UPLOAD_ENDPOINT=.*#S3_PUBLIC_UPLOAD_ENDPOINT=https://upload.compose-check.test#' .env.api
printf 'ADMIN_ALERT_WEBHOOK_URL=https://alerts.compose-check.test/hook\n' > .env.alerts
bash bin/deploy.sh "$API_TAG"
if [[ "$(grep -E '^API_TAG=' .env)" != "API_TAG=${API_TAG}" ]]; then echo "DEPLOY DID NOT RECORD API_TAG"; exit 1; fi
if [[ -n "$(docker port "$(dc ps -q api)")" ]]; then echo "API PUBLISHED A PORT"; exit 1; fi
if [[ "$(dc exec -T api node -e "process.stdout.write(process.env.ADMIN_ALERT_WEBHOOK_URL || '')")" != 'https://alerts.compose-check.test/hook' ]]; then
  echo "API DID NOT LOAD ADMIN_ALERT_WEBHOOK_URL FROM .env.alerts"; exit 1
fi
if [[ "$(dc run --rm -T --no-deps --entrypoint printenv nightly ADMIN_ALERT_WEBHOOK_URL)" != 'https://alerts.compose-check.test/hook' ]]; then
  echo "NIGHTLY DID NOT LOAD ADMIN_ALERT_WEBHOOK_URL FROM .env.alerts"; exit 1
fi
# What cloudflared sees over edge: 401 without the internal token, 200 ok with it.
no_tok="$(docker run --rm --network "${P}_edge" --entrypoint curl amazon/aws-cli:2.43.6 -s -o /dev/null -w '%{http_code}' http://api:8080/v1/health)"
if [[ "$no_tok" != 401 ]]; then echo "EXPECTED 401 WITHOUT TOKEN, GOT $no_tok"; exit 1; fi
tok="$(sed -n 's/^INTERNAL_API_TOKENS=//p' .env.api | cut -d, -f1)"
health="$(docker run --rm --network "${P}_edge" -e TOK="$tok" --entrypoint sh amazon/aws-cli:2.43.6 -c 'curl -sf -H "X-Internal-Token: $TOK" http://api:8080/v1/health')"
if ! printf '%s' "$health" | grep -q '"status":"ok"'; then echo "UNHEALTHY API RESPONSE: $health"; exit 1; fi
# Verify native sharp binary loads and encodes WebP in the runtime image.
webp_magic="$(dc exec -T api node -e "import('sharp').then(async ({ default: sharp }) => { const b = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 1, g: 2, b: 3 } } }).webp().toBuffer(); process.stdout.write(b.subarray(0, 4).toString('ascii')); })")"
if [[ "$webp_magic" != RIFF ]]; then echo "SHARP FAILED IN API IMAGE: $webp_magic"; exit 1; fi
echo "api deployed, private, healthy over edge, and sharp encodes WebP"
unset COMPOSE_PROJECT_NAME DEPLOY_SKIP_GIT DEPLOY_SKIP_PULL BACKUP_LOCK_FILE

step "deploy.sh rolls git HEAD back if migrate fails"
tmp_deploy="$W/deploy-rollback-test"
mkdir -p "$tmp_deploy/infra/bin" "$tmp_deploy/fake-bin"
cp /src/infra/bin/deploy.sh "$tmp_deploy/infra/bin/"
cp .env.api .env.owner .env.backup .env.alerts "$tmp_deploy/infra/"
printf 'API_TAG=oldtag1\n' > "$tmp_deploy/infra/.env"
git -C "$tmp_deploy" init -q
git -C "$tmp_deploy" config user.email test@example.com
git -C "$tmp_deploy" config user.name Test
git -C "$tmp_deploy" add -A
git -C "$tmp_deploy" commit -q -m initial
prev_sha="$(git -C "$tmp_deploy" rev-parse HEAD)"
echo v2 > "$tmp_deploy/marker.txt"
git -C "$tmp_deploy" add marker.txt
git -C "$tmp_deploy" commit -q -m next
next_sha="$(git -C "$tmp_deploy" rev-parse HEAD)"
git -C "$tmp_deploy" checkout -q --detach "$prev_sha"
cat > "$tmp_deploy/fake-bin/docker" <<'EOF'
#!/usr/bin/env bash
if [[ "$*" == *" migrate"* ]]; then exit 1; fi
exit 0
EOF
chmod +x "$tmp_deploy/fake-bin/docker"
expect_fail env PATH="$tmp_deploy/fake-bin:$PATH" DEPLOY_SKIP_PULL=1 BACKUP_LOCK_FILE="$W/rollback.lock" \
  bash "$tmp_deploy/infra/bin/deploy.sh" "$next_sha"
if [[ "$(git -C "$tmp_deploy" rev-parse HEAD)" != "$prev_sha" ]]; then
  echo "DEPLOY.SH DID NOT ROLL BACK GIT HEAD ON MIGRATION FAILURE"; exit 1
fi
echo "git HEAD rolled back to $prev_sha on migration failure"

step "restore the newest snapshot over changed data"
dc stop api > /dev/null
dc exec -T postgres psql -X -q -U app_owner -d marketplace -c "UPDATE items SET title = 'changed'; CREATE TABLE junk (x int);"
expect_fail dc run --rm -T backup restore.sh latest                 # no --yes
dc run --rm -T backup restore.sh latest --yes
# (set -e doesn't stop on a failing command before && , so each check is an if.)
if [[ "$(dc exec -T postgres psql -X -U app_owner -d marketplace -At -c "SELECT string_agg(title, ',' ORDER BY title COLLATE \"C\") FROM items")" == 'ตู้เย็นมินิ,พัดลม' ]]; then
  echo "data restored"
else
  echo "DATA NOT RESTORED"; exit 1
fi
if [[ "$(dc exec -T postgres psql -X -U app_owner -d marketplace -At -c "SELECT to_regclass('junk') IS NULL AND has_table_privilege('app_api', 'items', 'SELECT')")" == t ]]; then
  echo "junk gone, grant back"
else
  echo "JUNK STILL THERE OR GRANT MISSING"; exit 1
fi

step "ALL CHECKS PASSED"
