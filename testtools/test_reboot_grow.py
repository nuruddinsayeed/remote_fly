"""Rebooting the board, and noticing when the parameter list changes shape.

Against a fake flight controller that behaves like the real one in the two
ways that matter here: it goes off the air for a few seconds when told to
reboot and never acknowledges the command, and it grows a subtree of new
parameters when an enable-style parameter is written -- INS_HNTC2_ENABLE, the
one the operator hit -- so the list on screen quietly stops matching.

Run:  python3 -I test_reboot_grow.py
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
PORT = 8097
BASE = f"http://127.0.0.1:{PORT}"
PASS, FAIL = [], []


def check(name, got, want):
    (PASS if got == want else FAIL).append((name, got, want))


def ok(name, cond, note=""):
    (PASS if cond else FAIL).append((name, note if note != "" else cond, True))


def get(path, timeout=8):
    with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
        return json.loads(r.read())


def post(path, body=None, timeout=30):
    req = urllib.request.Request(BASE + path, data=json.dumps(body or {}).encode(),
                                 method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def wait(fn, secs=40, step=0.5):
    end = time.time() + secs
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    return None


env = dict(os.environ, DRONE_SIM="0", PYTHONPATH=str(ROOT / "backend"),
           DASHBOARD_SETTINGS=str(HERE / "_rg_settings.json"))
logs = open(HERE / "_reboot_grow.log", "w")
api = subprocess.Popen(
    ["node", str(HERE / "engine_server.mjs"), str(PORT)] if os.environ.get("RF_ENGINE") == "js" else
    [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(PORT),
     "--log-level", "warning"],
    cwd=str(ROOT / "backend"), env=env, stdout=logs, stderr=subprocess.STDOUT)
fc = None
try:
    if not wait(lambda: get("/api/telemetry", timeout=1), 30):
        raise SystemExit("backend never came up; see _reboot_grow.log")
    fc = subprocess.Popen(
        [sys.executable, "-I", "fake_fc.py", "240", "--params", "60",
         "--drop", "0", "--reboot-s", "5"],
        cwd=str(HERE), stdout=open(HERE / "_rg_fc.log", "w"),
        stderr=subprocess.STDOUT)
    ok("the link comes up", bool(wait(lambda: get("/api/telemetry")["connected"], 30)))

    # ── the table is read by itself
    prog = wait(lambda: (get("/api/params")["progress"]["status"] not in ("idle", "reading")
                         and get("/api/params")["progress"]), 90)
    ok("the table reads", prog and prog["status"] in ("ready", "partial"), prog)
    first = len(get("/api/params")["params"])
    ok("and has parameters in it", first > 50, first)

    # ── 1. descriptions arrive by themselves, with nobody asking
    #    (the download may be blocked in this sandbox; what is being checked
    #     is that it was attempted without the browser asking for it)
    #    (the download itself may be blocked by the sandbox proxy; what is
    #     being checked is that it was attempted, with nobody asking)
    #    firmware.ardupilot.org is not reachable from this sandbox, so what
    #    is checked is that the fetch was started with nobody asking for it
    def fetching():
        return [l for l in get("/api/logs?n=300")
                if "descriptions" in l["text"].lower()]
    started = wait(fetching, 40)
    ok("descriptions are fetched without being asked for", bool(started),
       [l["text"] for l in get("/api/logs?n=300")][-6:])
    if started:
        ok("and the fetch names the connected firmware",
           any("ArduCopter" in l["text"] for l in started),
           [l["text"] for l in started])

    # ── 2. writing an enable-style parameter is noticed
    code, res = post("/api/params/write",
                     {"changes": [{"name": "INS_HNTC2_ENABLE", "value": 1}]})
    ok("the write goes through", code == 200 and res.get("written") == 1, (code, res))
    tbl = (res or {}).get("table") or {}
    ok("the count was checked", tbl.get("checked"), tbl)
    ok("and the change was noticed", tbl.get("changed"), tbl)
    check("the new count is larger", bool(tbl.get("after", 0) > tbl.get("before", 0)), True)
    check("the table is marked stale",
          get("/api/params")["progress"]["status"], "stale")

    # ── and turning it off again is noticed too
    post("/api/params/read")
    wait(lambda: get("/api/params")["progress"]["status"] != "reading", 90)
    grown = len(get("/api/params")["params"])
    ok("re-reading picks up the new parameters", grown > first, (first, grown))
    ok("the new ones are the subtree",
       any(p["name"] == "INS_HNTC2_FREQ" for p in get("/api/params")["params"]))
    code, res = post("/api/params/write",
                     {"changes": [{"name": "INS_HNTC2_ENABLE", "value": 0}]})
    ok("turning it off is noticed as well", (res.get("table") or {}).get("changed"),
       res.get("table"))

    # ── an ordinary parameter is not worth a round trip
    post("/api/params/read")
    wait(lambda: get("/api/params")["progress"]["status"] != "reading", 90)
    code, res = post("/api/params/write",
                     {"changes": [{"name": "ANGLE_MAX", "value": 2500}]})
    ok("an ordinary write is not count-checked",
       not (res.get("table") or {}).get("checked"), res.get("table"))
    check("and leaves the table alone",
          get("/api/params")["progress"]["status"], "ready")

    # ── 3. reboot
    before = get("/api/telemetry")
    ok("disarmed to begin with", not before["armed"])
    code, res = post("/api/reboot")
    ok("the reboot is accepted", code == 200 and res.get("sent"), (code, res))
    check("the table is marked stale by the reboot",
          get("/api/params")["progress"]["status"], "stale")
    gone = wait(lambda: not get("/api/telemetry")["connected"], 15)
    ok("the link drops", bool(gone), "the board never went away")
    back = wait(lambda: get("/api/telemetry")["connected"], 40)
    ok("and comes back on its own", bool(back), "the board never returned")
    ok("the board is identified again after the reboot",
       bool(wait(lambda: get("/api/telemetry")["fc"]["board"], 25)),
       get("/api/telemetry")["fc"])
    ok("and its table is read again, with nobody asking",
       bool(wait(lambda: get("/api/params")["progress"]["status"] == "ready", 25)),
       get("/api/params")["progress"])

    # ── and it is refused while armed
    post("/api/arm")
    if wait(lambda: get("/api/telemetry")["armed"], 15):
        code, res = post("/api/reboot")
        ok("rebooting is refused while armed", code == 422, (code, res))
        ok("and says why", "disarm" in json.dumps(res).lower(), res)
        post("/api/disarm")
    else:
        FAIL.append(("could not arm the fake board to test the refusal", None, True))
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
