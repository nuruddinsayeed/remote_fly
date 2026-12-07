#!/bin/bash
# The Connection panel against a real wire: a pty pair, a board on each end.
B=$(cd "$(dirname "$0")/../../.." && pwd)
S=$(cd "$(dirname "$0")" && pwd)
pkill -f "port 8011" 2>/dev/null; pkill -f fake_fc 2>/dev/null; pkill -f pty_pair 2>/dev/null
sleep 1
rm -rf "$B/live_settings.json" "$B/param_backups" "$B/logs"

cd "$B/drone-dashboard/testtools"
exec 3< <(python3 -I pty_pair.py --quiet 2>/dev/null)
read -r BOARD_END <&3
read -r HOST_END <&3
echo "cable: board $BOARD_END  <->  backend $HOST_END"

cd "$B/drone-dashboard/backend"
DASHBOARD_SETTINGS=$B/live_settings.json nohup python3 -m uvicorn app.main:app \
  --host 127.0.0.1 --port 8011 > "$B/live.log" 2>&1 &
for i in $(seq 20); do curl -s -o /dev/null -m 2 http://127.0.0.1:8011/api/system && break; sleep 1; done

cd "$B/drone-dashboard/testtools"
nohup python3 -I fake_fc.py 600 --params 60 > "$B/fc.log" 2>&1 &
nohup python3 -I fake_fc.py 600 --params 60 --serial "$BOARD_END" --board WiredBoard > "$B/fc_wire.log" 2>&1 &
sleep 4

cd "$S" && RF=http://127.0.0.1:8011 RF_WIRE="$HOST_END" node serial.js
rc=$?
pkill -f "port 8011" 2>/dev/null; pkill -f fake_fc 2>/dev/null; pkill -f pty_pair 2>/dev/null
exit $rc
