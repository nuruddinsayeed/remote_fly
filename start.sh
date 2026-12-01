#!/usr/bin/env bash
# Start RemoteFly Mission Control (macOS / Linux).
#   ./start.sh                  live: MAVLink on UDP 14550, real camera
#   DRONE_SIM=1 ./start.sh      simulator: no drone, no camera needed
#   HOST=0.0.0.0 ./start.sh     reachable from other computers (no login! see README)
set -e
cd "$(dirname "$0")"
if [ ! -f frontend/dist/index.html ]; then
  echo "Building the web app (first run)..."
  (cd frontend && npm install && npm run build)
fi
export DASHBOARD_PORT="${PORT:-8000}"
cd backend
echo "Open http://localhost:${DASHBOARD_PORT}"
exec python3 -m uvicorn app.main:app --host "${HOST:-127.0.0.1}" --port "${DASHBOARD_PORT}"
