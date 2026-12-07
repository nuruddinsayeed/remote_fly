#!/bin/bash
# Backend + fake board + parameter table, then drive the two calibration pages.
set -e
B=$(cd "$(dirname "$0")/../../.." && pwd)
S=$(cd "$(dirname "$0")" && pwd)

pkill -f "port 8011" 2>/dev/null || true
pkill -f fake_fc 2>/dev/null || true
sleep 1
rm -rf "$B/live_settings.json" "$B/param_backups"

cd "$B/drone-dashboard/backend"
DASHBOARD_SETTINGS=$B/live_settings.json nohup python3 -m uvicorn app.main:app \
  --host 127.0.0.1 --port 8011 > "$B/live.log" 2>&1 &
for i in $(seq 20); do curl -s -o /dev/null -m 2 http://127.0.0.1:8011/api/system && break; sleep 1; done

cd "$B/drone-dashboard/testtools"
nohup python3 -I fake_fc.py 600 --params 420 --drop 0 > "$B/fc.log" 2>&1 &
sleep 3

curl -s -X POST http://127.0.0.1:8011/api/params/read -o /dev/null
for i in $(seq 60); do
  s=$(curl -s http://127.0.0.1:8011/api/params \
      | python3 -c "import json,sys; print(json.load(sys.stdin)['progress']['status'])")
  [ "$s" != "reading" ] && break
  sleep 1
done
echo "table: $s"
cd "$S" && node calibrate.js
