#!/usr/bin/env bash
# Start RemoteFly Mission Control with Auto-Flight (macOS / Linux): Flight,
# Mission and Setup as well, with the Python backend.
#   ./start.sh --with-auto-flight               live: MAVLink on UDP 14550, real camera
#   DRONE_SIM=1 ./start.sh --with-auto-flight   simulator: no drone, no camera needed
#   HOST=0.0.0.0 ./start.sh --with-auto-flight  reachable from other computers (no login! see README)
set -e
cd "$(dirname "$0")"
VERSION="$(tr -d '[:space:]' < VERSION)"
if [ ! -f frontend/dist/index.html ] || [ "$(cat frontend/dist/.version 2>/dev/null)" != "$VERSION" ]; then
  echo "Building the web app (v${VERSION})..."
  (cd frontend && npm install && npm run build)
  echo "$VERSION" > frontend/dist/.version
fi
echo "RemoteFly Mission Control v${VERSION}"
export DASHBOARD_PORT="${PORT:-8000}"
cd backend
echo "Open http://localhost:${DASHBOARD_PORT}"
exec python3 -m uvicorn app.main:app --host "${HOST:-127.0.0.1}" --port "${DASHBOARD_PORT}"
