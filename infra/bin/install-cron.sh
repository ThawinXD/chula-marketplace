#!/usr/bin/env bash
# Installs cron/marketplace as /etc/cron.d/marketplace for this checkout and user.
#   bash bin/install-cron.sh            install (asks for sudo); run it as the user that runs compose
#   bash bin/install-cron.sh --print    only print what would be installed
# Run it again after pulling a change to cron/marketplace.
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
user="${SUDO_USER:-$(id -un)}"

# The template's path and user, replaced on job lines only.
rendered="$(sed -E \
  -e "s|/srv/marketplace/infra|$infra|g" \
  -e "/^[0-9*]/ s/^(([^ ]+ +){5})deploy /\1$user /" \
  "$infra/cron/marketplace")"

if [[ "${1:-}" == --print ]]; then
  printf '%s\n' "$rendered"
  exit 0
fi

if [[ "$user" == root ]]; then
  echo "Run this as the user that runs docker compose, not as root." >&2
  exit 1
fi
if ! id -nG "$user" | grep -qw docker; then
  echo "$user isn't in the docker group, so every job would fail. Fix: sudo usermod -aG docker $user" >&2
  exit 1
fi
command -v flock > /dev/null || { echo "flock is missing; install util-linux." >&2; exit 1; }

printf '%s\n' "$rendered" | sudo tee /etc/cron.d/marketplace > /dev/null
sudo chmod 644 /etc/cron.d/marketplace
echo "Installed /etc/cron.d/marketplace:"
grep -E '^[0-9*]' /etc/cron.d/marketplace
