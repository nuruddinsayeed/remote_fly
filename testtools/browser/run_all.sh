#!/bin/bash
# Every browser drive, each against a freshly booted backend and fake board.
# The drives write parameters for real, so one run leaves the board in a state
# the next would read as a failure. Resetting between them is the only way the
# results mean anything.
B=$(cd "$(dirname "$0")/../../.." && pwd)
S=$(cd "$(dirname "$0")" && pwd)
DRIVES="${*:-drive.js config.js motortest.js direction.js calibrate.js theme.js filter.js reallog.js}"
rc=0

for d in $DRIVES; do
  echo "══════ $d"
  pkill -f "port 8011" 2>/dev/null
  pkill -f fake_fc 2>/dev/null
  sleep 1
  rm -rf "$B/live_settings.json" "$B/param_backups" "$B/logs"

  cd "$B/drone-dashboard/backend"
  DASHBOARD_SETTINGS=$B/live_settings.json nohup python3 -m uvicorn app.main:app \
    --host 127.0.0.1 --port 8011 > "$B/live.log" 2>&1 &
  for i in $(seq 20); do
    curl -s -o /dev/null -m 2 http://127.0.0.1:8011/api/system && break; sleep 1
  done

  cd "$B/drone-dashboard/testtools"
  nohup python3 -I fake_fc.py 900 --params 420 --drop 7 \
    --clamp ATC_RAT_PIT_P=0.2 --logs 41:120000,42:36000 --log-drop 6 \
    > "$B/fc.log" 2>&1 &
  sleep 3

  curl -s -X POST http://127.0.0.1:8011/api/params/read -o /dev/null
  for i in $(seq 60); do
    st=$(curl -s http://127.0.0.1:8011/api/params \
         | python3 -c "import json,sys; print(json.load(sys.stdin)['progress']['status'])")
    [ "$st" != "reading" ] && break
    sleep 1
  done

  cd "$S"
  RF=http://127.0.0.1:8011 node "$d" 2>&1 | grep -E "FAIL|passed|FAILED" || rc=1
done

pkill -f "port 8011" 2>/dev/null
pkill -f fake_fc 2>/dev/null
exit $rc
