"""The quiet-link diagnosis, end to end over a real MAVLink socket.

A fake flight controller that behaves exactly like a board on a private link:
heartbeats, telemetry and command acks all work, and not one STATUSTEXT ever
leaves it. The dashboard should notice, go and read the option parameters by
name, and name MAV2_OPTIONS as the reason -- without the full table, which is
not read while the drone is armed, as this one is when it connects.

Run:  python3 -I test_quiet_live.py
"""
import json
import os
import pathlib
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
def _find_root(here):
    """The dashboard, whether these tools sit beside it (the working tree) or
    inside it (the shipped package)."""
    for cand in (here.parent, here.parent / "drone-dashboard"):
        if (cand / "backend" / "app" / "main.py").exists():
            return cand
    raise SystemExit("cannot find the dashboard next to or above " + str(here))

ROOT = _find_root(HERE)
PORT = 8099
BASE = f"http://127.0.0.1:{PORT}"
PASS, FAIL = [], []


def check(name, got, want):
    (PASS if got == want else FAIL).append((name, got, want))


def ok(name, cond, note=""):
    (PASS if cond else FAIL).append((name, note or cond, True))


def get(path, timeout=5):
    with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
        return json.loads(r.read())


def post(path, body=None, timeout=12):
    data = json.dumps(body or {}).encode()
    req = urllib.request.Request(BASE + path, data=data, method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


env = dict(os.environ, DRONE_SIM="0", RF_QUIET_AFTER_S="4",
           RF_MAVLINK_PORT="14550", PYTHONPATH=str(ROOT / "backend"),
           DASHBOARD_SETTINGS=str(HERE / "_quiet_settings.json"))
logs = open(HERE / "_quiet_live.log", "w")
api = subprocess.Popen(
    ["node", str(HERE / "engine_server.mjs"), str(PORT)] if os.environ.get("RF_ENGINE") == "js" else
    [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(PORT),
     "--log-level", "warning"],
    cwd=str(ROOT / "backend"), env=env, stdout=logs, stderr=subprocess.STDOUT)
fc = None
try:
    for _ in range(60):
        try:
            get("/api/telemetry", timeout=1)
            break
        except Exception:
            time.sleep(0.5)
    else:
        raise SystemExit("the backend never came up; see _quiet_live.log")

    # a board that says nothing, with the private bit set on MAV2
    fc = subprocess.Popen(
        [sys.executable, "fake_fc.py", "70", "--mute", "--armed", "--params", "420",
         "--drop", "0", "--burst", "60"],
        cwd=str(HERE), stdout=open(HERE / "_quiet_fc.log", "w"),
        stderr=subprocess.STDOUT)

    # ── it connects as usual
    for _ in range(40):
        t = get("/api/telemetry")
        if t.get("connected"):
            break
        time.sleep(0.5)
    ok("the link comes up", t.get("connected"), t.get("connected"))
    check("no status messages have arrived", t["fc_quiet"]["lines"], 0)
    ok("and it is not accused straight away", not t["fc_quiet"]["quiet"],
       t["fc_quiet"])

    # ── after the window, it is called quiet and the reason is found
    found = None
    for _ in range(50):
        t = get("/api/telemetry")
        q = t["fc_quiet"]
        if q["quiet"] and q["suspects"]:
            found = q
            break
        time.sleep(0.5)
    ok("the quiet link is noticed", bool(found and found["quiet"]),
       found or get("/api/telemetry")["fc_quiet"])
    if found:
        check("and the parameter is named",
              [s["param"] for s in found["suspects"]], ["MAV2_OPTIONS"])
        check("with its value", found["suspects"][0]["value"], 2)
        check("and the reason", found["suspects"][0]["why"],
              ["don’t forward MAVLink — this marks the link private"])
        ok("the check is reported as done", found["checked"], found)
        got = get("/api/params")
        n = len(got.get("params") or [])
        ok("the option parameters came down without a full read",
           0 < n < 60, n)
        ok("and MAV2_OPTIONS is one of them",
           any(x["name"] == "MAV2_OPTIONS" for x in (got.get("params") or [])),
           sorted(x["name"] for x in (got.get("params") or []))[:20])

    # ── nothing blew up on the way
    txt = (HERE / "_quiet_live.log").read_text()
    ok("the backend did not raise", "Traceback" not in txt, txt[-500:])

    # ── on the ground the rest of the table follows
    post("/api/emergency/land")
    table = None
    for _ in range(40):
        table = get("/api/params")
        if table["progress"]["status"] == "ready":
            break
        time.sleep(0.5)
    ok("after the landing the whole table is read", len(table["params"]) >= 420,
       table["progress"])

    # ── a refused arming still explains itself, with no STATUSTEXT to quote
    code, res = post("/api/arm")
    ok("arming is answered, not hung", code in (200, 409), (code, res))

    # ── and when the board does talk, the accusation is dropped
    fc.send_signal(signal.SIGTERM)
    fc.wait(timeout=10)
    fc = subprocess.Popen(
        [sys.executable, "fake_fc.py", "40", "--params", "420"],
        cwd=str(HERE), stdout=open(HERE / "_quiet_fc2.log", "w"),
        stderr=subprocess.STDOUT)
    cleared = None
    for _ in range(60):
        q = get("/api/telemetry")["fc_quiet"]
        if q["lines"] and not q["quiet"]:
            cleared = q
            break
        time.sleep(0.5)
    ok("a talking board is not accused", bool(cleared),
       cleared or get("/api/telemetry")["fc_quiet"])
    if cleared:
        ok("its messages are counted", cleared["lines"] > 0, cleared["lines"])
        ok("the suspect list is dropped", not cleared["suspects"], cleared)
finally:
    for p in (fc, api):
        if p:
            p.send_signal(signal.SIGTERM)
            try:
                p.wait(timeout=10)
            except subprocess.TimeoutExpired:
                p.kill()
    logs.close()

print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
for n, got, want in FAIL:
    print(f"  FAIL {n}\n       got  {got!r}\n       want {want!r}")
sys.exit(1 if FAIL else 0)
