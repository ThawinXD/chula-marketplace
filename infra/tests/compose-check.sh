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
docker image rm -f ghcr.io/thawinxd/marketplace-backup:infratest > /dev/null 2>&1 || true
# set +e: the cleanup must run to the end even when a step finds nothing to remove.
trap 'set +e; cd /; docker rm -f "$P-db-access" > /dev/null 2>&1; docker network rm "$P-db-access" > /dev/null 2>&1; docker compose -p "$P" --profile jobs --profile tunnel down -v --remove-orphans > /dev/null 2>&1; docker image rm -f ghcr.io/thawinxd/marketplace-backup:infratest > /dev/null 2>&1; rm -rf "${W:?}"/* "$W"/.[!.]*' EXIT

step "copy the repo's infra files to a Linux file system"
rm -rf "$W"/* "$W"/.[!.]* 2>/dev/null || true
mkdir -p "$W/infra" "$W/packages/storage"
cp -r /src/infra/docker-compose.yml /src/infra/init-secrets.sh /src/infra/backup /src/infra/bin "$W/infra/"
cp /src/packages/storage/garage.toml "$W/packages/storage/"
mkdir -p "$W/packages/db" && cp -r /src/packages/db/migrations "$W/packages/db/"
cd "$W/infra"

step "init-secrets.sh"
bash init-secrets.sh
stat -c '%a %U %n' secrets .env.* secrets/*

step "compose config validates"
dc config -q
echo ok

step "up --wait: the three stores become healthy"
dc up -d --wait --wait-timeout 180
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

step "Garage as a stand-in for the backup bucket"
g() { dc exec -T -e RUST_LOG=warn garage /garage "$@"; }
node_id="$(g node id -q | grep -oE '[0-9a-f]{64}' | head -1)"
g layout assign -z home -c 1G "$node_id" > /dev/null
g layout apply --version 1 > /dev/null
key_id="GK$(od -An -tx1 -N12 /dev/urandom | tr -d ' \n')"
key_secret="$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')"
g key import --yes -n backup-test "$key_id" "$key_secret" > /dev/null
g bucket create backups > /dev/null
g bucket allow --read --write backups --key "$key_id" > /dev/null
sed -i "s#^RESTIC_REPOSITORY=.*#RESTIC_REPOSITORY=s3:http://garage:3900/backups#; s#^AWS_ACCESS_KEY_ID=.*#AWS_ACCESS_KEY_ID=$key_id#; s#^AWS_SECRET_ACCESS_KEY=.*#AWS_SECRET_ACCESS_KEY=$key_secret#" .env.backup
echo "AWS_DEFAULT_REGION=garage" >> .env.backup
echo "bucket ready"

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
dc run --rm -T -e BACKUP_TAG=erasure backup | grep 'nothing to do'
dc exec -T postgres psql -X -q -U app_owner -d marketplace -c "INSERT INTO erasures (user_id) VALUES (gen_random_uuid())"
dc run --rm -T -e BACKUP_TAG=erasure backup | grep 'snapshot .* saved'
dc run --rm -T backup restic snapshots --compact

step "the backup container can reach the internet (edge)"
dc run --rm -T backup bash -c 'timeout 5 bash -c "</dev/tcp/1.1.1.1/443"'
echo "edge reachable"

step "restore the newest snapshot over changed data"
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
