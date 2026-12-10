#!/usr/bin/env bash
# Opens the production database to a desktop client such as DBeaver, for a limited time, on this
# server's own loopback address only. Reach it through SSH (DBeaver's SSH tunnel).
#   bash bin/db-access.sh start [hours]    open it; it closes by itself after [hours] (default 2)
#   bash bin/db-access.sh stop             close it now
#   bash bin/db-access.sh status
# Run from infra/. DB_ACCESS_PORT changes the port (default 15432).
#
# Postgres has no port of its own: it is only on the backend network, which has no internet and
# can't publish ports. This starts a small forwarder (socat, from the official Alpine image) on a
# network of its own, which publishes 127.0.0.1:<port>, joins the backend network, and passes
# connections on to postgres:5432. Nothing else is on the forwarder's network, so cloudflared and
# Garage can't reach the database through it.
set -euo pipefail

port="${DB_ACCESS_PORT:-15432}"

pg="$(docker compose ps -q postgres 2> /dev/null || true)"
if [[ -z "$pg" ]]; then
  echo "Postgres isn't running here. Run this from infra/, after docker compose up -d." >&2
  exit 1
fi
project="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$pg")"
backend="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$pg" | grep '_backend$')"
name="$project-db-access"

running() { [[ -n "$(docker ps -q --filter "name=^${name}\$")" ]]; }
address() { docker port "$name" 5432 2> /dev/null | head -n 1; }

case "${1:-}" in
  start)
    hours="${2:-2}"
    [[ "$hours" =~ ^[1-9][0-9]?$ ]] || { echo "hours must be a whole number from 1 to 99" >&2; exit 2; }
    if running; then
      echo "Already open on $(address). Close it with: bash bin/db-access.sh stop"
      exit 0
    fi
    docker network inspect "$name" > /dev/null 2>&1 || docker network create "$name" > /dev/null
    # timeout ends socat after the given hours, and --rm then removes the container.
    docker run -d --rm --name "$name" --network "$name" -p "127.0.0.1:$port:5432" alpine:3 \
      sh -c "apk add --no-cache -q socat && exec timeout $(( hours * 3600 )) socat TCP-LISTEN:5432,fork,reuseaddr TCP:postgres:5432" \
      > /dev/null
    docker network connect "$backend" "$name"
    for _ in $(seq 60); do
      if docker exec "$name" pgrep -x socat > /dev/null 2>&1; then
        echo "Open: Postgres is at 127.0.0.1:$port on this server, until $(date -d "+$hours hours" '+%H:%M') or until you run:"
        echo "  bash bin/db-access.sh stop"
        echo "In DBeaver: an SSH tunnel to this server, then host 127.0.0.1, port $port, database marketplace."
        exit 0
      fi
      running || break
      sleep 1
    done
    echo "The forwarder didn't start (it installs socat, so it needs internet access)." >&2
    docker rm -f "$name" > /dev/null 2>&1 || true
    exit 1
    ;;
  stop)
    if running; then docker stop "$name" > /dev/null; echo "Closed."; else echo "It wasn't open."; fi
    docker network rm "$name" > /dev/null 2>&1 || true
    ;;
  status)
    if running; then echo "Open on $(address)."; else echo "Closed."; fi
    ;;
  *)
    echo "usage: db-access.sh start [hours] | stop | status" >&2
    exit 2
    ;;
esac
