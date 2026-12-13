#!/usr/bin/env bash
# Sets up the data stores for the API, from the values in .env.api. Safe to run again.
#   bash bin/setup-stores.sh       (from infra/, with the stack up and migrated)
#
#   1. Postgres: gives app_api the password in DATABASE_URL.
#   2. Garage: this node's storage (GARAGE_CAPACITY, default 200G), the API's key, the uploads and
#      images buckets, and public reads of images through the website endpoint, for the host in
#      IMG_PUBLIC_BASE.
#   3. Meilisearch: the items index with packages/search/settings.json, and the API's search and
#      write keys, whose values it writes into .env.api (never to the screen).
#
# These are the steps of the packages' own setup code, which the local stack runs (pnpm dev:setup).
# A test keeps the names, buckets and key definitions here equal to theirs. The API applies the
# uploads bucket's CORS and lifecycle rules itself, at startup.
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "$*" >&2; exit 1; }
env_api() { sed -n "s/^$1=//p" .env.api | tail -n 1; }
set_env_api() { # replace the line, keeping the file and its mode
  if grep -q "^$1=" .env.api; then sed -i "s|^$1=.*|$1=$2|" .env.api; else printf '%s=%s\n' "$1" "$2" >> .env.api; fi
}

[[ -e .env.api ]] || die ".env.api is missing: run bash init-secrets.sh first."
img_base="$(env_api IMG_PUBLIC_BASE)"
[[ -n "$img_base" && "$img_base" != *CHANGE_ME* ]] || die "Set IMG_PUBLIC_BASE in .env.api to https://img.<your domain> first."
img_host="${img_base#*://}"; img_host="${img_host%%/*}"; img_host="${img_host%%:*}"
key_id="$(env_api S3_ACCESS_KEY_ID)"
key_secret="$(env_api S3_SECRET_ACCESS_KEY)"
[[ "$key_id" =~ ^GK[0-9a-f]{24}$ && "$key_secret" =~ ^[0-9a-f]{64}$ ]] \
  || die "S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY in .env.api must be a Garage key: GK and 24 hex digits, and 64 hex digits."
api_password="$(env_api DATABASE_URL | sed -n 's#^postgres://app_api:\([^@]*\)@.*#\1#p')"
[[ -n "$api_password" ]] || die "DATABASE_URL in .env.api must look like postgres://app_api:<password>@postgres:5432/marketplace"
capacity="${GARAGE_CAPACITY:-200G}"
settings=../packages/search/settings.json
[[ -r "$settings" ]] || die "$settings is missing: run this from infra/ in a full checkout of the repository."

# --- 1. Postgres ---------------------------------------------------------------------------------
echo "Postgres: app_api's password"
[[ "$(docker compose exec -T postgres psql -X -U app_owner -d marketplace -Atc "SELECT count(*) FROM pg_roles WHERE rolname = 'app_api'" < /dev/null)" == 1 ]] \
  || die "The app_api role doesn't exist yet: run  docker compose run --rm migrate  first."
# The password goes in through the environment and psql's \getenv, never on a command line.
APP_API_PASSWORD="$api_password" docker compose exec -T -e APP_API_PASSWORD postgres \
  psql -X -q -v ON_ERROR_STOP=1 -U app_owner -d marketplace <<'SQL'
\getenv password APP_API_PASSWORD
ALTER ROLE app_api PASSWORD :'password';
SQL

# --- 2. Garage -----------------------------------------------------------------------------------
garage() { docker compose exec -T -e RUST_LOG=warn garage /garage "$@" < /dev/null; }

echo "Garage: storage layout"
version="$(garage layout show | sed -n 's/.*Current cluster layout version: \([0-9]*\).*/\1/p' | head -n 1)"
[[ -n "$version" ]] || die "Unexpected output from garage layout show."
if [[ "$version" == 0 ]]; then
  node_id="$(garage node id -q | grep -oE '[0-9a-f]{64}' | head -n 1)"
  garage layout assign -z home -c "$capacity" "$node_id" > /dev/null
  garage layout apply --version 1 > /dev/null
fi

echo "Garage: the API's key"
garage key list | grep -qF "$key_id" || garage key import --yes -n marketplace-api "$key_id" "$key_secret" > /dev/null

for bucket in uploads images; do
  echo "Garage: bucket $bucket"
  garage bucket info "$bucket" > /dev/null 2>&1 || garage bucket create "$bucket" > /dev/null
  garage bucket allow --read --write --owner "$bucket" --key "$key_id" > /dev/null
done

echo "Garage: images served for $img_host"
garage bucket website --allow images > /dev/null
garage bucket info images | grep -qE "(^|[[:space:],])${img_host//./\\.}([[:space:],]|$)" || garage bucket alias images "$img_host" > /dev/null

# --- 3. Meilisearch ------------------------------------------------------------------------------
# curl runs inside the Meilisearch container with its own MEILI_MASTER_KEY, so the master key never
# leaves it. call <method> <path> [body on stdin] sets $status and $body.
call() {
  local out
  out="$(docker compose exec -T meilisearch sh -c '
    if [ "$0" = GET ]; then
      curl -sS -H "Authorization: Bearer $MEILI_MASTER_KEY" -w "\n%{http_code}" "http://127.0.0.1:7700$1"
    else
      curl -sS -X "$0" -H "Authorization: Bearer $MEILI_MASTER_KEY" -H "Content-Type: application/json" \
        --data-binary @- -w "\n%{http_code}" "http://127.0.0.1:7700$1"
    fi' "$1" "$2")"
  status="${out##*$'\n'}"
  body="${out%$'\n'*}"
}
json_str() { printf '%s' "$body" | grep -o "\"$1\":\"[^\"]*\"" | head -n 1 | cut -d'"' -f4; }
json_num() { printf '%s' "$body" | grep -o "\"$1\":[0-9]*" | head -n 1 | cut -d: -f2; }
wait_task() {
  for _ in $(seq 120); do
    call GET "/tasks/$1" < /dev/null
    case "$(json_str status)" in
      succeeded) return 0 ;;
      failed | canceled) die "Meilisearch task $1 failed: $body" ;;
    esac
    sleep 1
  done
  die "Meilisearch task $1 didn't finish within 2 minutes."
}

echo "Meilisearch: index items"
call GET /indexes/items < /dev/null
if [[ "$status" == 404 ]]; then
  call POST /indexes <<< '{"uid":"items","primaryKey":"id"}'
  [[ "$status" == 202 ]] || die "Creating the index failed ($status): $body"
  wait_task "$(json_num taskUid)"
elif [[ "$status" != 200 ]]; then
  die "Meilisearch answered $status: $body"
fi

echo "Meilisearch: settings"
call PATCH /indexes/items/settings < "$settings"
[[ "$status" == 202 ]] || die "Applying settings.json failed ($status): $body"
wait_task "$(json_num taskUid)"

# define_key <variable in .env.api> <uid> <name> <actions>: fixed UIDs make this repeatable, because
# Meilisearch derives a key's value from its UID and the master key.
define_key() {
  local variable="$1" uid="$2" name="$3" actions="$4" granted wanted
  echo "Meilisearch: key $name"
  call GET "/keys/$uid" < /dev/null
  if [[ "$status" == 404 ]]; then
    call POST /keys <<< "{\"uid\":\"$uid\",\"name\":\"$name\",\"actions\":$actions,\"indexes\":[\"items\"],\"expiresAt\":null}"
    [[ "$status" == 201 ]] || die "Creating key $name failed ($status): $body"
  elif [[ "$status" != 200 ]]; then
    die "Meilisearch answered $status: $body"
  fi
  granted="$(printf '%s' "$body" | grep -o '"actions":\[[^]]*\]' | head -n 1 | sed 's/^"actions"://' | tr -d '[]" ' | tr ',' '\n' | sort | paste -sd, -)"
  wanted="$(printf '%s' "$actions" | tr -d '[]" ' | tr ',' '\n' | sort | paste -sd, -)"
  # A key's actions can't be changed after it is created.
  [[ "$granted" == "$wanted" ]] || die "Key $name has actions [$granted], not [$wanted]. Delete it in Meilisearch and run this again."
  set_env_api "$variable" "$(json_str key)"
}
define_key MEILI_SEARCH_KEY 6f0d3a8e-41c2-4b7e-9a55-2c8e1f4b7d01 marketplace-api-search '["search"]'
define_key MEILI_WRITE_KEY 0b9e7c41-5d2a-4f63-8e1b-7a4c9d2e6f02 marketplace-api-write '["documents.add","documents.get","documents.delete","settings.update","tasks.get"]'

echo "Done. .env.api has MEILI_SEARCH_KEY and MEILI_WRITE_KEY; app_api has its password."
