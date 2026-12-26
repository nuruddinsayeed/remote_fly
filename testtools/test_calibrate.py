#!/usr/bin/env python3
"""The live sensor stream and both calibrations, against the fake board.

The whole point of these two pages is a conversation with the flight
controller, so there is no way to check them except by having both halves
talking. The fake board plays ArduPilot's side: it asks for each
accelerometer position every two seconds until the same position comes back,
and it climbs a compass calibration to 100% and then reports.

Run:  python3 test_calibrate.py
"""
from __future__ import annotations

import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
FAKE = os.path.join(HERE, "fake_fc.py")



def _find_backend(here):
    """The dashboard's backend, whether these tools sit beside the dashboard
    (the working tree) or inside it (the shipped package)."""
    for cand in (os.path.join(here, ".."),
                 os.path.join(here, "..", "drone-dashboard")):
        got = os.path.normpath(os.path.join(cand, "backend"))
        if os.path.exists(os.path.join(got, "app", "main.py")):
            return got
    raise SystemExit("cannot find the dashboard next to or above " + here)


BACKEND = _find_backend(HERE)
PORT = int(os.environ.get("RF_TEST_PORT", "8109"))
UDP = 14550        # fake_fc.py sends to this port and no other
BASE = f"http://127.0.0.1:{PORT}"

ok = fail = 0


def check(name: str, cond: bool, detail: str = "") -> bool:
    global ok, fail
    if cond:
        ok += 1
        print(f"  ok   {name}")
    else:
        fail += 1
        print(f"  FAIL {name}" + (f" — {detail}" if detail else ""))
    return bool(cond)


def get(path: str):
    with urllib.request.urlopen(BASE + path, timeout=10) as r:
        import json
        return json.loads(r.read())


def post(path: str, body=None):
    import json
    data = json.dumps(body or {}).encode()
    req = urllib.request.Request(BASE + path, data=data, method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]


def wait(fn, secs=20.0, every=0.3):
    """Poll until fn() is truthy, and hand back whatever it last saw."""
    end = time.time() + secs
    last = None
    while time.time() < end:
        try:
            last = fn()
        except Exception as e:                      # noqa: BLE001
            # the backend may still be coming up: an error is not an answer
            last, got = f"error: {e}", False
        else:
            got = bool(last)
        if got:
            return last
        time.sleep(every)
    return last


def main() -> int:
    env = dict(os.environ, DRONE_SIM="0", RF_MAVLINK_PORT=str(UDP),
               RF_QUIET_AFTER_S="3", PYTHONPATH=BACKEND)
    # Files, not pipes: nobody reads these during the run, and a full pipe
    # buffer would stop the process it belongs to.
    apilog = open(os.path.join(HERE, "_calibrate_api.log"), "w")
    fclog = open(os.path.join(HERE, "_calibrate_fc.log"), "w")
    api = subprocess.Popen(
        ["node", os.path.join(HERE, "engine_server.mjs"), str(PORT)] if os.environ.get("RF_ENGINE") == "js" else
        [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(PORT),
         "--log-level", "warning"],
        cwd=BACKEND, env=env, stdout=apilog, stderr=subprocess.STDOUT)
    fc = None
    try:
        print("waiting for the backend…")
        up = wait(lambda: get("/api/telemetry") is not None and True, 40)
        if not check("backend up", up is True, repr(up)):
            return 1
        # the board comes up second, so its first packet lands on a socket
        # that is already listening
        fc = subprocess.Popen([sys.executable, FAKE, "240", "--params", "60"],
                              cwd=HERE, stdout=fclog, stderr=subprocess.STDOUT)
        print("waiting for the link…")
        t = wait(lambda: get("/api/telemetry").get("connected"), 30)
        if not check("link up", t is True, repr(t)):
            return 1

        # ── the sensor stream is off until someone asks for it
        tel = get("/api/telemetry")
        check("no IMU readings before the page asks", not tel.get("imu"),
              repr(tel.get("imu")))

        print("sensor stream…")
        st, body = post("/api/config/sensor_stream", {"on": True, "hz": 10})
        check("sensor_stream accepted", st == 200, f"{st} {body}")
        imu = wait(lambda: (get("/api/telemetry").get("imu") or None), 15)
        check("two IMUs arrive", isinstance(imu, dict) and set(imu) == {"0", "1"},
              repr(imu if not isinstance(imu, dict) else sorted(imu)))
        if isinstance(imu, dict) and "0" in imu:
            az = imu["0"]["acc"][2]
            check("accelerometer reads about -1 g on z", -11.5 < az < -8.0,
                  f"z = {az}")
            check("gyroscope is in rad/s, near zero at rest",
                  all(abs(g) < 1.0 for g in imu["0"]["gyro"]),
                  repr(imu["0"]["gyro"]))
            check("no temperature is invented",
                  "temp_c" not in imu["0"], repr(imu["0"]))
        mag = get("/api/telemetry").get("mag") or {}
        check("two compasses arrive", set(mag) == {"0", "1"}, repr(sorted(mag)))
        if "0" in mag:
            strength = sum(v * v for v in mag["0"]["field"]) ** 0.5
            check("field strength is plausible (mGauss)",
                  300 < strength < 800, f"{strength:.0f}")

        st, _ = post("/api/config/sensor_stream", {"on": False})
        gone = wait(lambda: not get("/api/telemetry").get("imu"), 6)
        check("stopping the stream clears the readings", bool(gone))

        # ── level calibration: one position, no conversation
        print("level calibration…")
        st, body = post("/api/config/calibrate/level")
        check("level accepted", st == 200, f"{st} {body}")
        done = wait(lambda: get("/api/config/calibration").get("state") == "done", 15)
        cal = get("/api/config/calibration")
        check("level finishes", bool(done), repr(cal))
        check("level is reported as its own kind", cal.get("kind") == "level",
              repr(cal.get("kind")))

        # ── the guided six-position accelerometer calibration
        print("accelerometer calibration…")
        st, body = post("/api/config/calibrate/accel")
        check("accel accepted", st == 200, f"{st} {body}")
        first = wait(lambda: get("/api/config/calibration").get("step"), 15)
        check("the board asks for the first position", first == "level",
              repr(first))

        seen = []
        for pos in range(1, 7):
            step = wait(lambda: get("/api/config/calibration").get("step"), 15)
            seen.append(step)
            st, body = post("/api/config/calibrate/accel/position",
                            {"position": pos})
            if st != 200:
                check(f"position {pos} accepted", False, f"{st} {body}")
                break
            # and wait for the board to move on, so the next loop does not
            # read the position it has just confirmed
            wait(lambda s=step: get("/api/config/calibration").get("step") != s, 15)
        check("all six positions were asked for in order",
              seen == ["level", "left", "right", "nose_down", "nose_up", "back"],
              repr(seen))
        fin = wait(lambda: get("/api/config/calibration").get("state") in
                   ("done", "failed"), 20)
        cal = get("/api/config/calibration")
        check("accel calibration succeeds", cal.get("state") == "done",
              repr(cal))
        check("every position is remembered", len(cal.get("steps") or []) == 6,
              repr(cal.get("steps")))

        st, body = post("/api/config/calibrate/accel/position", {"position": 9})
        check("an out-of-range position is refused", st == 400, f"{st} {body}")

        # ── compass calibration
        print("compass calibration…")
        st, body = post("/api/config/calibrate/compass", {})
        check("compass accepted", st == 200, f"{st} {body}")
        moving = wait(lambda: (get("/api/config/calibration").get("progress")
                               or 0) > 0.1, 20)
        check("progress climbs", bool(moving),
              repr(get("/api/config/calibration")))
        cal = get("/api/config/calibration")
        check("progress is reported per compass",
              set(cal.get("per_compass") or {}) == {"0", "1"},
              repr(cal.get("per_compass")))
        fin = wait(lambda: get("/api/config/calibration").get("state") in
                   ("done", "failed"), 30)
        cal = get("/api/config/calibration")
        check("compass calibration finishes", cal.get("state") == "done",
              repr(cal))
        check("it reports a fitness per compass",
              all(c.get("fitness") is not None
                  for c in (cal.get("per_compass") or {}).values()),
              repr(cal.get("per_compass")))
        check("it says what to do next", bool(cal.get("message")),
              repr(cal.get("message")))
        st, body = post("/api/config/calibrate/compass/accept", {})
        check("accepting the offsets is accepted", st == 200, f"{st} {body}")

        # ── cancelling
        print("cancelling a compass run…")
        post("/api/config/calibrate/compass", {})
        wait(lambda: get("/api/config/calibration").get("kind") == "compass", 10)
        st, body = post("/api/config/calibrate/compass/cancel", {})
        check("cancel accepted", st == 200, f"{st} {body}")
        cal = get("/api/config/calibration")
        check("a cancelled run says so", cal.get("state") == "cancelled",
              repr(cal.get("state")))

        # ── a bad mask
        st, body = post("/api/config/calibrate/compass", {"mask": 999})
        check("an out-of-range compass mask is refused", st == 400,
              f"{st} {body}")
    finally:
        for proc in (api, fc):
            if proc is None:
                continue
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        apilog.close(); fclog.close()
        tail = open(os.path.join(HERE, "_calibrate_fc.log")).read().splitlines()
        for line in tail[-12:]:
            print("   fc |", line)

    print(f"\n{ok} ok, {fail} failed")
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
