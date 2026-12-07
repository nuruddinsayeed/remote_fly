"""Live-path test of the Params tab against fake_fc.py.

Run with the backend up on 127.0.0.1:8011 and NOT in simulator mode: the
point is to exercise the real MAVLink path, which the simulator skips.

    cd backend && python -m uvicorn app.main:app --port 8011
    python test_params.py

What it checks, and why each one is here rather than taken on trust:

  1. A read over a lossy link still ends up complete. fake_fc.py throws away
     every 7th PARAM_VALUE, so the only way to a full table is to notice the
     gaps and ask for those indices again.
  2. A write is confirmed by the flight controller's own echo, with the value
     it stored -- not by the fact that a message was sent.
  3. A value the flight controller clamps is reported as not written, with
     what it actually stored. This is the case that silently corrupts a tune
     if nobody reads the echo back.
  4. A PARAM_SET the flight controller never answers is reported as
     unconfirmed rather than as written.
  5. An integer parameter refuses a fractional value before anything is sent.
  6. Writes are refused while the aircraft is armed.
  7. Every write leaves a backup of the table as it was, and comparing that
     backup proposes exactly the change that undoes it.
"""
import json, os, subprocess, sys, time, urllib.error, urllib.request

B = os.environ.get("RF_BACKEND", "http://127.0.0.1:8011")
FC = [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                   "fake_fc.py")]
fails = []


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(B + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"}
                                 if data else {})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def ok(cond, what, detail=""):
    print(f"  {'PASS' if cond else 'FAIL'}  {what}{'' if cond else f'  <- {detail}'}")
    if not cond:
        fails.append(what)


def tel():
    return call("GET", "/api/telemetry")[1]


def wait_read(timeout=90):
    """Until the read is over. The progress the browser sees is the same
    thing, so this is also a check that the status ever leaves 'reading'."""
    end = time.time() + timeout
    last = None
    while time.time() < end:
        t = call("GET", "/api/params")[1]
        last = t["progress"]
        if last["status"] != "reading":
            return t
        time.sleep(0.5)
    print("  (read never finished)")
    return call("GET", "/api/params")[1]


def start_fc(*args):
    p = subprocess.Popen(FC + ["200", *args], stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True)
    end = time.time() + 10
    while time.time() < end and not tel().get("connected"):
        time.sleep(0.2)
    time.sleep(1.2)                      # let a heartbeat or two land
    return p


def main() -> int:
    code, sysinfo = call("GET", "/api/system")
    if code != 200:
        print(f"no backend at {B}")
        return 2
    if sysinfo.get("sim"):
        print("the backend is in simulator mode; run it without DRONE_SIM=1")
        return 2

    print("fake flight controller: 420+ parameters, every 7th PARAM_VALUE lost,")
    print("ATC_RAT_PIT_P clamped to 0.2, FENCE_ALT_MAX never answered\n")
    fc = start_fc("--params", "420", "--drop", "7",
                  "--clamp", "ATC_RAT_PIT_P=0.2", "--ignore", "FENCE_ALT_MAX")
    try:
        print("1. reading the table over a lossy link")
        t0 = time.time()
        st, res = call("POST", "/api/params/read")
        ok(st == 200, "the read starts", res)
        table = wait_read()
        p = table["progress"]
        print(f"     {p['status']}: {p['received']} of {p['count']} in "
              f"{time.time() - t0:.1f} s")
        ok(p["status"] == "ready", "the read completes", p)
        # 420 asked for, plus the enable-style gate fake_fc.py adds so the
        # growing-table case has something to grow. The point of the check is
        # that a lossy link still delivers every one of them, not the total.
        ok(p["received"] == p["count"] and p["count"] >= 420,
           "every parameter arrives despite the losses", p)
        by = {r["name"]: r for r in table["params"]}
        ok(by.get("EK3_SRC1_VELXY", {}).get("value") == 5.0,
           "a known parameter has its real value", by.get("EK3_SRC1_VELXY"))
        ok(by.get("EK3_SRC1_VELXY", {}).get("type") == 1,
           "and its real type, which is what a write needs")
        ok("OpticalFlow" in json.dumps(by.get("EK3_SRC1_VELXY", {}).get("values", {})),
           "its options are described")

        print("\n2. a write, confirmed by the flight controller's echo")
        st, res = call("POST", "/api/params/write",
                       {"changes": [{"name": "ATC_RAT_RLL_P", "value": 0.12}]})
        r = (res.get("results") or [{}])[0]
        ok(st == 200 and r.get("ok"), "ATC_RAT_RLL_P is written", res)
        # 0.105 does not exist in a 32-bit float, so the flight controller
        # really does report 0.10499999672174454. Comparing to a tolerance is
        # not a looser test, it is the correct one -- and it is why the table
        # rounds for display and compares through a float32 before calling
        # anything a change.
        ok(abs(r.get("before", 0) - 0.105) < 1e-6 and abs(r.get("value", 0) - 0.12) < 1e-6,
           "the echo carries the old and the new value", r)
        back = {x["name"]: x for x in call("GET", "/api/params")[1]["params"]}
        ok(abs(back["ATC_RAT_RLL_P"]["value"] - 0.12) < 1e-6,
           "and the table now shows it")

        print("\n3. a value the flight controller clamps")
        st, res = call("POST", "/api/params/write",
                       {"changes": [{"name": "ATC_RAT_PIT_P", "value": 0.9}]})
        r = next((x for x in res.get("results", []) if x["name"] == "ATC_RAT_PIT_P"), {})
        ok(not r.get("ok"), "it is reported as not written", r)
        ok(abs((r.get("value") or 0) - 0.2) < 1e-6 and "0.2" in (r.get("error") or ""),
           "and the error says what was stored instead", r.get("error"))

        print("\n4. a PARAM_SET the flight controller never answers")
        t1 = time.time()
        st, res = call("POST", "/api/params/write",
                       {"changes": [{"name": "FENCE_ALT_MAX", "value": 1.5}]})
        r = next((x for x in res.get("results", []) if x["name"] == "FENCE_ALT_MAX"), {})
        ok(not r.get("ok"), "it is reported as not written", r)
        ok("confirmation" in (r.get("error") or ""),
           "and the error says there was no confirmation", r.get("error"))
        ok(time.time() - t1 < 15, "after a bounded number of attempts, not forever")

        print("\n5. an integer parameter refuses a fractional value")
        st, res = call("POST", "/api/params/write",
                       {"changes": [{"name": "EK3_SRC1_VELXY", "value": 5.5}]})
        r = (res.get("results") or [{}])[0]
        ok(not r.get("ok") and "whole number" in (r.get("error") or ""),
           "refused before anything is sent", r)
        ok(res.get("asked") == 1 and res.get("written") == 0,
           "and counted as asked but not written", res)

        print("\n6. nothing is written while the aircraft is armed")
        st, res = call("POST", "/api/arm")
        time.sleep(1.5)                  # armed is known from the 1 Hz heartbeat
        if not tel().get("armed"):
            print("     (could not arm the fake flight controller; skipped)")
        else:
            st, res = call("POST", "/api/params/write",
                           {"changes": [{"name": "ATC_RAT_RLL_P", "value": 0.13}]})
            ok(st == 409, "the write is refused", (st, res))
            ok("armed" in json.dumps(res).lower(), "because the drone is armed", res)
            call("POST", "/api/disarm")
            time.sleep(1.5)

        print("\n7. the backup written before a change undoes it")
        st, b = call("GET", "/api/params/backups")
        # one per request that got as far as sending something: the fractional
        # value above was refused before any message went out, so it rightly
        # left no backup behind
        ok(st == 200 and len(b["files"]) >= 3,
           "one backup per write that reached the aircraft",
           len(b.get("files", [])))
        oldest = b["files"][-1]["name"]
        st, diff = call("GET", f"/api/params/backups/{oldest}")
        names = {c["name"]: c for c in diff.get("changes", [])}
        ok("ATC_RAT_RLL_P" in names, "it differs where the value was changed", diff)
        ok(abs(names.get("ATC_RAT_RLL_P", {}).get("value", 0) - 0.105) < 1e-6,
           "and proposes the value from before the change",
           names.get("ATC_RAT_RLL_P"))

        print("\n8. the exported file reads back as itself")
        with urllib.request.urlopen(B + "/api/params/export", timeout=20) as r:
            text = r.read().decode()
        rows = [x for x in text.splitlines() if x and not x.startswith("#")]
        ok(len(rows) == table["progress"]["count"],
           "every parameter is in the file", f"{len(rows)} rows")
        ok(all("," in x for x in rows), "in NAME,VALUE form")
    finally:
        fc.terminate()
        try:
            out = fc.communicate(timeout=5)[0]
        except subprocess.TimeoutExpired:
            fc.kill(); out = ""
        for line in (out or "").splitlines():
            if "parameters:" in line or "clamped" in line or "ignoring" in line:
                print(f"     {line}")

    print(f"\n{'all checks passed' if not fails else str(len(fails)) + ' FAILED: ' + '; '.join(fails)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
