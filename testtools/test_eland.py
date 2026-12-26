"""Live-path test of the emergency landing against fake_fc.py.
Run with the backend up on 127.0.0.1:8011 (not simulator)."""
import json, os, subprocess, sys, time, urllib.request, urllib.error

B = os.environ.get("RF_BACKEND", "http://127.0.0.1:8011")
# next to this file, wherever the tree has been checked out to
FC = [sys.executable, "-I",
      os.path.join(os.path.dirname(os.path.abspath(__file__)), "fake_fc.py")]


def call(method, path):
    req = urllib.request.Request(B + path, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def tel():
    return call("GET", "/api/telemetry")[1]


def wait(cond, timeout=8):
    end = time.time() + timeout
    while time.time() < end:
        t = tel()
        if cond(t):
            return t
        time.sleep(0.2)
    return tel()


def show(tag, t):
    print(f"  {tag}: armed={t['armed']} mode={t['mode']} alt={t['altitude']['rangefinder_m']} eland={t['eland']}")


def run_fc(*args):
    p = subprocess.Popen(FC + ["60", *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    wait(lambda t: t["connected"])
    time.sleep(1.2)
    return p


ok = True
def check(name, cond):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name)

print("A. disarmed on the ground, no mission")
fc = run_fc()
show("before", tel())
code, r = call("POST", "/api/emergency/land")
print("  land ->", code, r)
check("A1 nothing sent (skipped)", code == 200 and r.get("skipped") == "disarmed" and not r.get("sent"))
time.sleep(1.5)
t = tel(); show("after", t)
check("A2 FC still in STABILIZE, no banner", t["mode"] == "STABILIZE" and not t["eland"]["active"])
code, r = call("POST", "/api/emergency/cancel")
print("  cancel ->", code, r)
check("A3 cancel refused when not in LAND (409)", code == 409)
fc.terminate(); fc.wait()
time.sleep(3.5)

print("B. armed in GUIDED at 1.2 m: land, cancel to LOITER, land again, landed, restore")
fc = run_fc("--armed", "--mode", "GUIDED", "--alt", "1.2")
code, r = call("POST", "/api/emergency/land")
print("  land ->", code, r)
check("B1 LAND confirmed", code == 200 and r.get("confirmed") and r.get("mode") == "LAND")
t = wait(lambda t: t["mode"] == "LAND"); show("landing", t)
check("B2 banner active, cancel target LOITER, prev GUIDED",
      t["eland"]["active"] and t["eland"]["cancel_target"] == "LOITER" and t["eland"]["prev_mode"] == "GUIDED")
time.sleep(0.8)
code, r = call("POST", "/api/emergency/cancel")
print("  cancel ->", code, r)
check("B3 cancel -> LOITER confirmed", code == 200 and r.get("confirmed") and r.get("mode") == "LOITER")
t = wait(lambda t: t["mode"] == "LOITER"); show("after cancel", t)
alt1 = t["altitude"]["rangefinder_m"]; time.sleep(2); t = tel()
check("B4 holds altitude, banner gone", t["armed"] and abs(t["altitude"]["rangefinder_m"] - alt1) < 0.05
      and not t["eland"]["active"])
code, r = call("POST", "/api/emergency/land")
print("  land again ->", code, r)
t = wait(lambda t: not t["armed"], 12); show("landed", t)
check("B5 landed and disarmed, still in LAND, banner offers LOITER (previous mode)",
      not t["armed"] and t["mode"] == "LAND" and t["eland"]["active"] and t["eland"]["cancel_target"] == "LOITER")
code, r = call("POST", "/api/emergency/land")
print("  land while landed ->", code, r)
check("B6 pressing again on the ground sends nothing", code == 200 and r.get("skipped"))
code, r = call("POST", "/api/emergency/cancel")
print("  restore ->", code, r)
t = wait(lambda t: t["mode"] != "LAND"); show("restored", t)
check("B7 restored LOITER on the ground, banner gone", r.get("confirmed") and t["mode"] == "LOITER"
      and not t["eland"]["active"])
fc.terminate(); out = fc.communicate()[0]
print("  " + "\n  ".join(l for l in out.splitlines() if "FAKE FC" in l))
time.sleep(3.5)

print("C. armed, no position estimate: LOITER refused -> ALT_HOLD")
fc = run_fc("--armed", "--mode", "STABILIZE", "--alt", "1.0", "--no-loiter")
code, r = call("POST", "/api/emergency/land"); print("  land ->", code, r)
t = wait(lambda t: t["mode"] == "LAND"); show("landing", t)
check("C1 prev STABILIZE -> cancel target LOITER (never STABILIZE in the air)",
      t["eland"]["cancel_target"] == "LOITER" and t["eland"]["prev_mode"] == "STABILIZE")
code, r = call("POST", "/api/emergency/cancel"); print("  cancel ->", code, r)
t = wait(lambda t: t["mode"] == "ALT_HOLD"); show("after cancel", t)
check("C2 fell back to ALT_HOLD", r.get("confirmed") and r.get("mode") == "ALT_HOLD" and t["mode"] == "ALT_HOLD")
fc.terminate(); out = fc.communicate()[0]
print("  " + "\n  ".join(l for l in out.splitlines() if "FAKE FC" in l))
time.sleep(3.5)

print("D. link lost (heartbeat stale): unknown state, so LAND is still attempted")
t = wait(lambda t: not t["connected"], 6); show("stale", t)
code, r = call("POST", "/api/emergency/land"); print("  land ->", code, r)
check("D1 not skipped when the state is unknown", not r.get("skipped") if isinstance(r, dict) else True)

print("\nALL PASS" if ok else "\nSOME FAILED")
