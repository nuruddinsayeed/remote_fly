#!/bin/bash
# Fresh backend, fresh fake flight controller, fresh table, then drive the UI.
# The drive writes parameters for real, so every run starts from defaults.
set -e
B=/tmp/claude-0/-home-claude/f198bd07-7f85-5293-9839-a805b19d27a5/scratchpad/build
S=/tmp/claude-0/-home-claude/f198bd07-7f85-5293-9839-a805b19d27a5/scratchpad/shots

pkill -f "port 8011" 2>/dev/null || true
pkill -f fake_fc 2>/dev/null || true
sleep 1
rm -rf "$B/live_settings.json" "$B/param_backups" "$B/logs"

cd "$B/drone-dashboard/backend"
DASHBOARD_SETTINGS=$B/live_settings.json nohup python3 -m uvicorn app.main:app \
  --host 127.0.0.1 --port 8011 > "$B/live.log" 2>&1 &
for i in $(seq 15); do curl -s -o /dev/null -m 2 http://127.0.0.1:8011/api/system && break; sleep 1; done

cd "$B/remotefly-testtools"
nohup python3 -I fake_fc.py 900 --params 420 --drop 7 \
  --clamp ATC_RAT_PIT_P=0.2 --logs 41:120000,42:36000 --log-drop 6 \
  > "$B/fc.log" 2>&1 &
sleep 3

curl -s -X POST http://127.0.0.1:8011/api/params/read -o /dev/null
for i in $(seq 45); do
  s=$(curl -s http://127.0.0.1:8011/api/params \
      | python3 -c "import json,sys; print(json.load(sys.stdin)['progress']['status'])")
  [ "$s" != "reading" ] && break
  sleep 1
done
echo "table: $s"
cd "$S" && node drive.js
