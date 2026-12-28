"""Do the Python backend and the JavaScript engine give the same answers?

    python testtools/test_engine_same.py [apm.pdef.json]

The drone code exists twice: backend/app for the app with Auto-Flight, and
frontend/src/engine for the one that runs in the browser alone. This starts
both, each with its own fake_fc.py, asks both the same things at the same time
and compares the answers and the log lines word for word. A change made to only
one of them shows up here. About a minute; it uses ports of its own.

Give it ArduPilot's definitions (https://autotest.ardupilot.org/Parameters/
ArduCopter/apm.pdef.json) to compare the downloaded descriptions as well;
without them only the built-in ones are.
"""
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
PDEF = str(pathlib.Path(sys.argv[1]).resolve()) if len(sys.argv) > 1 else ""
MOVE = int(os.environ.get("RF_PORT_OFFSET", "0"))       # to run two of these at once
HTTP = {"python": 8131 + MOVE, "javascript": 8132 + MOVE}
UDP = {"python": 14571 + MOVE, "javascript": 14572 + MOVE}
passed, failed = 0, []


def check(name, ok, detail=""):
    global passed
    if ok:
        passed += 1
        print(f"  ok   {name}")
    else:
        failed.append(name)
        print(f"  FAIL {name}\n       {str(detail)[:900]}")
    return ok


def call(side, method, path, body=None, upload=None):
    url = f"http://127.0.0.1:{HTTP[side]}{path}"
    headers, data = {}, None
    if upload is not None and side == "python":
        data = (b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.param"\r\n\r\n'
                + upload.encode() + b"\r\n--x--\r\n")
        headers = {"Content-Type": "multipart/form-data; boundary=x"}
    elif upload is not None or body is not None:
        data = json.dumps({"text": upload} if upload is not None else body).encode()
        headers = {"Content-Type": "application/json"}
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw, code = r.read(), r.status
    except urllib.error.HTTPError as e:
        raw, code = e.read(), e.code
    try:
        return code, json.loads(raw)
    except ValueError:
        return code, raw


pool = ThreadPoolExecutor(4)


def both(method, path, body=None, upload=None):
    jobs = [pool.submit(call, side, method, path, body, upload) for side in HTTP]
    return [j.result() for j in jobs]


def wait_both(path, cond, secs=40):
    end = time.time() + secs
    while time.time() < end:
        try:
            if all(cond(r) for _, r in both("GET", path)):
                return True
        except (OSError, KeyError, TypeError):
            pass
        time.sleep(0.25)
    return False


# what may differ: the clock, how fast it went, and where a file was put
CLOCK = {"t", "started", "finished", "time_utc", "listed_at", "rate_bps", "rate_text", "eta_s",
         "since_s", "last_s", "attempts", "dir", "time"}


def plain(x):
    if isinstance(x, dict):
        return {k: plain(v) for k, v in x.items() if k not in CLOCK}
    if isinstance(x, list):
        return [plain(v) for v in x]
    if isinstance(x, str):
        x = re.sub(r"\d{4}-\d\d-\d\d[_ ]\d\d:?\d\d:?\d\d", "<time>", x)
        return re.sub(r"\S*(before_<time>_\d\d\.param)", r"\1", x)
    return float(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else x


def difference(a, b, at=""):
    """Where two answers part, or None."""
    if type(a) is not type(b):
        return f"{at}: {a!r} | {b!r}"
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                return f"{at}.{k} only in {'python' if k in a else 'javascript'}: {(a if k in a else b)[k]!r}"
            d = difference(a[k], b[k], f"{at}.{k}")
            if d:
                return d
        return None
    if isinstance(a, list):
        if len(a) != len(b):
            return f"{at}: {len(a)} items | {len(b)} items: {str(a)[:200]} | {str(b)[:200]}"
        return next((d for i, (x, y) in enumerate(zip(a, b)) if (d := difference(x, y, f"{at}[{i}]"))), None)
    if isinstance(a, float):
        return None if abs(a - b) <= 1e-6 * max(1.0, abs(a)) else f"{at}: {a} | {b}"
    return None if a == b else f"{at}: {a!r} | {b!r}"


def same(name, method, path, body=None, upload=None, forgive=None):
    (c1, a), (c2, b) = both(method, path, body, upload)
    a, b = plain(a), plain(b)
    if forgive:
        a, b = forgive(a), forgive(b)
    d = f"status {c1} | {c2}: {a} | {b}" if c1 != c2 else difference(a, b)
    check(f"{name} ({c1})", not d, d)
    return a


tmp = pathlib.Path(tempfile.mkdtemp(prefix="same_"))
(tmp / "settings.json").write_text(json.dumps({
    "link": {"listen": f"127.0.0.1:{UDP['python']}"}, "params": {"pdef_file": PDEF}}))
env = dict(os.environ, DRONE_SIM="0", DASHBOARD_SETTINGS=str(tmp / "settings.json"), RF_QUIET_AFTER_S="25")
procs = []


def start(name, cmd, cwd, **more):
    out = open(tmp / f"{name}.log", "w")
    p = subprocess.Popen(cmd, cwd=cwd, env={**env, **more}, stdout=out, stderr=subprocess.STDOUT)
    procs.append(p)
    return p


def boards(*args):
    return [start(f"fc_{side}", [sys.executable, "-I", "fake_fc.py", "300", *args], HERE,
                  RF_UDP_PORT=str(UDP[side])) for side in HTTP]


def main():
    start("python", [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(HTTP["python"]),
                     "--log-level", "warning"], ROOT / "backend")
    start("javascript", ["node", str(HERE / "engine_server.mjs"), str(HTTP["javascript"])], HERE,
          RF_UDP_PORT=str(UDP["javascript"]), **({"RF_PDEF": PDEF} if PDEF else {}))
    if not wait_both("/api/telemetry", lambda t: True, 30):
        raise SystemExit(f"one of the two did not start; see {tmp}")

    print("nothing connected")
    for name, method, path, body in (
            ("telemetry before anything arrived", "GET", "/api/telemetry", None),
            ("reboot", "POST", "/api/reboot", None), ("arm", "POST", "/api/arm", None),
            ("disarm", "POST", "/api/disarm", None), ("emergency landing", "POST", "/api/emergency/land", None),
            ("cancel the landing", "POST", "/api/emergency/cancel", None),
            ("calibrate level", "POST", "/api/config/calibrate/level", None),
            ("motor test", "POST", "/api/config/motor_test", {"seq": 1, "props_off": True}),
            ("list the logs", "POST", "/api/logs/fc/refresh", None),
            ("write with no table", "POST", "/api/params/write", {"changes": [{"name": "A", "value": 1}]}),
            ("export with no table", "GET", "/api/params/export", None),
            ("the empty table", "GET", "/api/params", None)):
        same(name, method, path, body, forgive=forgive_page)

    print("a board on the link")
    fcs = boards("--params", "420", "--drop", "7", "--clamp", "ATC_RAT_PIT_P=0.2", "--ignore", "FENCE_ALT_MAX", "--gps=3,14,0.8",
                 "--logs", "41:30000,42:9000", "--log-drop", "0", "--burst", "60")
    check("both see it", wait_both("/api/telemetry", lambda t: t["connected"] and t["fc"]["board"], 20))
    same("telemetry", "GET", "/api/telemetry", forgive=forgive_live)

    check("both read its parameters by themselves",
          wait_both("/api/params", lambda p: p["progress"]["status"] == "reading", 10))
    same("a second read is refused", "POST", "/api/params/read")
    check("both tables complete", wait_both("/api/params", lambda p: p["progress"]["status"] == "ready", 40))
    table = same("every parameter and what is said about it", "GET", "/api/params", forgive=forgive_page)
    print(f"       {len(table['params'])} parameters, {table['meta']['described']:.0f} described")

    print("writing")
    for name, changes in (
            ("one value", [{"name": "ATC_RAT_RLL_P", "value": 0.12}]),
            ("as text, in small letters", [{"name": " atc_rat_rll_p ", "value": " 0.13 "}]),
            ("a clamped one and a good one", [{"name": "ATC_RAT_PIT_P", "value": 0.9}, {"name": "ANGLE_MAX", "value": 3000}]),
            ("one that needs a reboot", [{"name": "INS_HNTCH_ENABLE", "value": 1}]),
            ("one that is never answered", [{"name": "FENCE_ALT_MAX", "value": 1.5}]),
            ("a fraction for a whole number", [{"name": "EK3_SRC1_VELXY", "value": 5.5}]),
            ("an unknown name and a good one", [{"name": "NOT_THERE", "value": 1}, {"name": "WPNAV_SPEED", "value": 90}]),
            ("no number", [{"name": "WPNAV_SPEED", "value": "fast"}]),
            ("endless", [{"name": "WPNAV_SPEED", "value": "1e999"}]),
            ("nothing", []),
            ("too many", [{"name": "WPNAV_SPEED", "value": 1}] * 201)):
        same(name, "POST", "/api/params/write", {"changes": changes})
    same("the table is marked as changed", "GET", "/api/params", forgive=lambda p: p["progress"])
    same("the backups", "GET", "/api/params/backups",
         forgive=lambda r: {"files": [{k: v for k, v in f.items() if k != "size"} for f in r["files"]]})
    names = [call(side, "GET", "/api/params/backups")[1]["files"][-1]["name"] for side in HTTP]
    a, b = (plain(call(side, "GET", f"/api/params/backups/{n}")[1]) for side, n in zip(HTTP, names))
    check("undoing with the oldest backup", not difference(a, b), difference(a, b))
    same("a backup that is not there", "GET", "/api/params/backups/none.param")
    same("a file with everything in it", "POST", "/api/params/compare", upload=(
        "# comment\nATC_RAT_RLL_P,0.5\nangle_max 2500 // slower\nNOT_HERE,3\r\nWPNAV_SPEED\t100\nBROKEN\n"
        "BROKEN2,abc\nANGLE_MAX,2600\nEK3_SRC1_YAW,1\nWPNAV_SPEED, nan\nMOT_SPIN_ARM , 1e-1\n\n  \nX,inf\n"))
    a, b = (call(side, "GET", "/api/params/export")[1].decode().splitlines() for side in HTTP)
    check("the exported file", a[0] == b[0] and a[2:] == b[2:] and len(a) > 400,
          next(((x, y) for x, y in zip(a[2:], b[2:]) if x != y), (a[:4], b[:4])))

    print("configure")
    for name, path, body in (
            ("motor test without the propeller question", "/api/config/motor_test", {"seq": 1}),
            ("motor test, no such motor", "/api/config/motor_test", {"seq": 99, "props_off": True}),
            ("motor test, far too fast and too long", "/api/config/motor_test",
             {"seq": 2, "throttle_pct": 100, "timeout_s": 60, "props_off": True}),
            ("stop it", "/api/config/motor_test/stop", None),
            ("position 9", "/api/config/calibrate/accel/position", {"position": 9}),
            ("compass mask 999", "/api/config/calibrate/compass", {"mask": 999}),
            ("RC on", "/api/config/rc_stream", {"on": True}), ("RC off", "/api/config/rc_stream", {"on": False}),
            ("sensors, far too fast", "/api/config/sensor_stream", {"on": True, "hz": 500})):
        same(name, "POST", path, body)
    check("both show two IMUs", wait_both("/api/telemetry", lambda t: len(t["imu"]) == 2, 8))
    same("sensors off", "POST", "/api/config/sensor_stream", {"on": False})

    print("logs")
    wait_both("/api/telemetry", lambda t: not t["armed"], 10)      # the motor test had armed it
    same("the list", "POST", "/api/logs/fc/refresh")
    same("one that is not in it", "POST", "/api/logs/fc/7/download")
    same("nothing to stop", "POST", "/api/logs/fc/cancel")
    same("fetch one", "POST", "/api/logs/fc/42/download")
    check("both have it", wait_both("/api/logs/fc", lambda x: x["transfer"]["status"] == "done", 20))
    same("the page's view of it", "GET", "/api/logs/fc", forgive=forgive_logs)

    print("armed")
    wait_both("/api/telemetry", lambda t: not t["armed"], 10)
    same("arm", "POST", "/api/arm")
    wait_both("/api/telemetry", lambda t: t["armed"], 5)
    for name, method, path, body in (
            ("write", "POST", "/api/params/write", {"changes": [{"name": "WPNAV_SPEED", "value": 70}]}),
            ("reboot", "POST", "/api/reboot", None), ("calibrate", "POST", "/api/config/calibrate/accel", None),
            ("motor test", "POST", "/api/config/motor_test", {"seq": 1, "props_off": True}),
            ("fetch a log", "POST", "/api/logs/fc/41/download", None),
            ("erase the logs", "POST", "/api/logs/fc/erase", None),
            ("let go of the link", "POST", "/api/link/disconnect", None),
            ("arm again", "POST", "/api/arm", None), ("disarm", "POST", "/api/disarm", None)):
        same(name, method, path, body)
    wait_both("/api/telemetry", lambda t: not t["armed"], 5)
    same("disarm again", "POST", "/api/disarm")
    for p in fcs:
        p.send_signal(signal.SIGTERM)
        p.wait(5)

    print("in the air, and a board that refuses")
    time.sleep(2.2)
    fcs = boards("--armed", "--mode", "GUIDED", "--alt", "8.0", "--no-loiter", "--params", "40")
    wait_both("/api/telemetry", lambda t: t["armed"], 10)
    same("emergency landing", "POST", "/api/emergency/land")
    wait_both("/api/telemetry", lambda t: t["mode"] == "LAND", 5)
    same("where a cancel would go", "GET", "/api/telemetry", forgive=lambda t: {k: v for k, v in t["eland"].items() if k != "since"})
    same("cancel it (LOITER is refused)", "POST", "/api/emergency/cancel")
    wait_both("/api/telemetry", lambda t: t["mode"] == "ALT_HOLD", 5)
    same("disarm in the air", "POST", "/api/disarm")
    for p in fcs:
        p.send_signal(signal.SIGTERM)
        p.wait(5)
    time.sleep(5.2)                      # long enough to be taken for another one
    boards("--prearm-fail", "PreArm: Throttle too high", "--mode", "RTL", "--params", "40", "--ekf=nan,0.6,0,0,0,0x400")
    wait_both("/api/telemetry", lambda t: t["state_known"] and t["mode"] == "RTL", 10)
    check("an EKF that sends no numbers counts as bad", wait_both("/api/telemetry", lambda t: t["ekf"]["velocity"] == 1, 5))
    same("and is told the same way", "GET", "/api/telemetry", forgive=lambda t: t["ekf"])
    check("both read the new board's table", wait_both("/api/params", lambda p: p["progress"]["status"] == "ready"
                                                       and len(p["params"]) == 41, 20))
    same("arm: refused, with the board's reason", "POST", "/api/arm")

    # what was written down on the way, in order, without what the board says
    # by itself (that arrives when it arrives)
    a, b = ([(x["source"], x["level"], plain(x["text"])) for x in call(side, "GET", "/api/logs?n=600")[1]
             if x["source"] not in ("fc", "system", "link") and "parameters described" not in x["text"]]
            for side in HTTP)
    a = [(s, l, only_here(t)) for s, l, t in a]
    d = next((f"{x} | {y}" for x, y in zip(a, b) if x != y), f"{len(a)} lines | {len(b)} lines")
    check(f"all {len(a)} log lines", a == b, d)
    for side in HTTP:
        text = (tmp / f"{side}.log").read_text()
        check(f"no mistakes reported by {side}", "Traceback" not in text and "Error" not in text, text[-800:])


def only_here(text):
    """Sentences the browser version words differently: it has no missions and
    no folders."""
    return (text.replace(" and no mission is running: nothing sent", ": nothing sent")
            .replace("Fly it with the radio; the mission stays stopped.", "Fly it with the radio.")
            .replace("are saved in before_", "are saved as before_"))


def forgive_page(p):
    if not isinstance(p, dict):
        return p
    if isinstance(p.get("detail"), str):
        p["detail"] = p["detail"].replace("Is it connected and out of a mission?", "Is it connected?")
    if "meta" in p:
        p["meta"] = {k: v for k, v in p["meta"].items() if k not in ("source", "downloaded")}
    for row in p.get("params", []):
        # the backend cuts "0.1" to "0" as an option's key; the engine does not
        if any("." in k for k in row.get("values", {})):
            row["values"] = "fractions"
        elif row["name"] in FRACTIONS:
            row["values"] = "fractions"
    return forgive_live(p) if "eland" in p else p


FRACTIONS = {"MOT_SPIN_ARM", "MOT_SPIN_MIN"}
LIVE = ("heartbeat_age_s", "ages", "heading_deg", "statustext")


def forgive_live(t):
    t = {k: v for k, v in t.items() if k not in LIVE}
    t["link"] = {k: v for k, v in t["link"].items() if k not in ("rx_packets_s", "drone_addr", "listen")}
    t["attitude"] = {k: v for k, v in t["attitude"].items() if k != "yaw_deg"}
    t["fc_quiet"] = {k: v for k, v in t["fc_quiet"].items() if k != "lines"}
    return t


def forgive_logs(x):
    x["files"] = [{k: v for k, v in f.items()} for f in x["files"]]
    return x


t0 = time.time()
try:
    main()
finally:
    for p in procs:
        p.terminate()
print(f"\n{passed} ok, {len(failed)} failed, {time.time() - t0:.0f} s" + (f": {failed}" if failed else ""))
sys.exit(1 if failed else 0)
