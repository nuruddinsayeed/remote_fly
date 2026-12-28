#!/bin/bash
# The version without a backend: build it, then run every part of web.js, each
# with a page server and a pretend board of its own, web_radio.js, web_site.js
# and web_ble.js. In two groups, because more than a dozen browsers at once are
# too slow for the time limits. About two minutes.
#
#   bash browser/run_web.sh              all parts
#   bash browser/run_web.sh cable        just one
#
# PYTHON and OUT say which Python has pymavlink and where screenshots go.
cd "$(dirname "$0")" || exit 1
PYTHON=${PYTHON:-python3}
export OUT=${OUT:-$(mktemp -d)}
(cd ../../frontend && npx vite build --mode web --logLevel error) || exit 1

part() {                    # part <number> <fake_fc.py arguments>
  local n=$1 name=$2 fc=$3; shift 3
  export RF_UDP_PORT=$((14600 + n)) RF=http://127.0.0.1:$((8060 + n))
  env "$@" node web_server.mjs $((8060 + n)) > "$OUT/web-$name.log" 2>&1 & local a=$!
  $PYTHON -I ../fake_fc.py 90 --burst 100 $fc > "$OUT/fc-$name.log" 2>&1 & local b=$!
  sleep 1
  node web.js "$name" > "$OUT/$name.txt" 2>&1; local rc=$?
  kill $a $b; wait $a $b 2>/dev/null
  echo "══════ $name: $(grep -c PASS "$OUT/$name.txt") passed"
  grep -E "FAIL" "$OUT/$name.txt"
  grep -v "the version without" "$OUT/web-$name.log" | head -5
  return $rc
}

pids=() ; rc=0
run() { if [ -z "$ONLY" ] || [ "$ONLY" = "$2" ]; then part "$@" & pids+=($!); fi; }
ONLY=$1
run 1 pages    "--drop 9 --logs 41:120000,42:36000 --log-drop 20 --log-rate 20"
run 2 air      "--armed --alt 20"                                # high enough for a slow computer to cancel the landing
run 3 cable    "--reboot-s 2 --drop 0"   RF_BOOT_S=1.2
run 4 twoports ""                        RF_PORTS=2
run 5 relay    "--reboot-s 2 --drop 0"   RF_BOOT_S=1.2 RF_RELAY=1
run 6 layout   "--mode GUIDED_NOGPS"     RF_PLUGGED=1
run 9 status   "--armed --alt 2 --pose=20,-10,90,3.2,-0.6 --battery=13.1,11 --gps=3,14,0.8 --ekf=0.12,1.6,0.55,0.21,0.03" RF_PLUGGED=1
run 10 loading "--params 600 --drop 0 --burst 6"
run 11 bluetooth "--reboot-s 3 --drop 0"
run 12 search   "--drop 0"
all () { for p in "${pids[@]}"; do wait "$p" || rc=1; done; pids=(); }
all
run 15 firmware "--reboot-s 2 --drop 0"  RF_BOOT_S=1.2
run 16 dfu      ""
for name in radio site ble; do    # these start their own of everything
  if [ -n "$ONLY" ] && [ "$ONLY" != $name ]; then continue; fi
  (PYTHON=$PYTHON node web_$name.js > "$OUT/$name.txt" 2>&1; rc=$?
   echo "══════ $name: $(grep -c PASS "$OUT/$name.txt") passed"
   grep -E "FAIL|left out|^Error" "$OUT/$name.txt"
   exit $rc) & pids+=($!)
done
all
echo "screenshots and logs: $OUT"
exit $rc
