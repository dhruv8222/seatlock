#!/usr/bin/env bash
# Redeploy SeatLock on the server: get the latest code, rebuild, restart,
# and check that it is healthy. Run from anywhere: ./deploy/update.sh
set -euo pipefail

# Work from the project folder (the one above this script).
cd "$(dirname "$0")/.."
COMPOSE="docker compose -f docker-compose.prod.yml"

echo "==> Getting the latest code"
# --ff-only: stop instead of creating a merge if the server's copy was edited.
git pull --ff-only

echo "==> Rebuilding the image and restarting the app"
# Builds a new image, then replaces the running container with one from it.
$COMPOSE up -d --build

echo "==> Waiting for /api/health"
for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:4000/api/health > /dev/null 2>&1; then
    echo "Healthy: $(curl -fsS http://127.0.0.1:4000/api/health)"
    # Delete old images no container uses, so the disk does not fill up.
    docker image prune -f > /dev/null
    echo "==> Done. Deployed commit $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 2
done

echo "!! Not healthy after 60 seconds. Last 50 log lines:" >&2
$COMPOSE logs --tail 50 app >&2
exit 1
