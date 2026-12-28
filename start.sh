#!/usr/bin/env bash
# Start RemoteFly Mission Control (macOS / Linux). There are two versions:
#   ./start.sh                      Status, Configure, Params and Logs, over USB,
#                                   Bluetooth or the ELRS radio. Everything happens in
#                                   the browser (Chrome or Edge), without a backend.
#                                   The radio helper (radio/remotefly_radio.py) runs
#                                   beside it.
#   ./start.sh --with-auto-flight   Flight, Mission and Setup as well, with the
#                                   Python backend: see start_autoflight.sh
#   PORT=9000 ./start.sh            another port than 8080
set -e
cd "$(dirname "$0")"
case "${1:-}" in
  --with-auto-flight) exec ./start_autoflight.sh ;;
  "") ;;
  *) echo "usage: ./start.sh [--with-auto-flight]" >&2; exit 2 ;;
esac
if [ -n "${DRONE_SIM:-}" ]; then
  echo "The simulator needs the backend: DRONE_SIM=${DRONE_SIM} ./start.sh --with-auto-flight" >&2
  exit 2
fi

VERSION="$(tr -d '[:space:]' < VERSION)"
cd frontend
# build again whenever something it is made of is newer
if [ ! -x node_modules/.bin/vite ] || [ ! -f dist-web/index.html ] || [ -n "$(find src public-web index.html package.json vite.config.js website.js ../radio/remotefly_radio.py ../VERSION -newer dist-web/index.html | head -n 1)" ]; then
  echo "Building the web app (v${VERSION})..."
  npm install --no-audit --no-fund --loglevel error
  npm run build:web -- --logLevel warn
fi
echo "RemoteFly Mission Control v${VERSION}, without Auto-Flight"
echo "Open http://localhost:${PORT:-8080} in Chrome or Edge"
if command -v python3 > /dev/null; then
  python3 ../radio/remotefly_radio.py --with-parent &      # it ends when this does
else
  echo "Python 3 was not found: USB works, the radio does not."
fi
exec node_modules/.bin/vite preview --mode web --host 127.0.0.1 --port "${PORT:-8080}" --strictPort --logLevel warn
