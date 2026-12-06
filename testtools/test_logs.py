"""Live-path test of the Logs tab and the flight-controller identity.

Run with the backend up on 127.0.0.1:8011 and NOT in simulator mode.

    cd backend && python -m uvicorn app.main:app --port 8011
    python test_logs.py

What it checks:

  1. The board name and firmware version are read from the boot banner, which
     is the only place the board's name appears.
  2. A log list comes back with sizes.
  3. A log downloads completely over a link that loses every 5th LOG_DATA,
     and the bytes are the ones the flight controller sent -- checked against
     the same formula it generated them from, because a `.bin` with a hole in
     it is a corrupt log, not a short one.
  4. A stopped transfer keeps what arrived and carries on from there.
  5. Downloading and erasing are both refused while armed.
  6. Erase empties the list.
"""
import json, os, subprocess, sys, time, urllib.error, urllib.request

B = os.environ.get("RF_BACKEND", "http://127.0.0.1:8011")
HERE = os.path.dirname(os.path.abspath(__file__))
FC = [sys.executable, os.path.join(HERE, "fake_fc.py")]
SIZE = 120000
fails = []


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(B + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"}
                                 if data else {})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def ok(cond, what, detail=""):
    print(f"  {'PASS' if cond else 'FAIL'}  {what}{'' if cond else f'  <- {detail}'}")
    if not cond:
        fails.append(what)


def tel():
    return call("GET", "/api/telemetry")[1]


def transfer():
    return call("GET", "/api/logs/fc")[1]["transfer"]


def wait_transfer(timeout=120):
    end = time.time() + timeout
    while time.time() < end:
        t = transfer()
        if t["status"] != "running":
            return t
        time.sleep(0.4)
    return transfer()


def log_bytes(log_id, ofs, n):
    """The same filler fake_fc.py generates, so the file can be checked."""
    return bytes(((i * 7 + log_id) % 251) for i in range(ofs, ofs + n))


def main() -> int:
    code, sysinfo = call("GET", "/api/system")
    if code != 200:
        print(f"no backend at {B}")
        return 2
    if sysinfo.get("sim"):
        print("the backend is in simulator mode; run it without DRONE_SIM=1")
        return 2

    print(f"fake flight controller: logs 41 ({SIZE} B) and 42, "
          f"every 5th LOG_DATA lost\n")
    fc = subprocess.Popen(FC + ["300", "--logs", f"41:{SIZE},42:48000",
                                "--log-drop", "5", "--params", "40"],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True)
    try:
        end = time.time() + 12
        while time.time() < end and not tel().get("connected"):
            time.sleep(0.2)

        print("1. what the flight controller says it is")
        end = time.time() + 20
        fc_id = {}
        while time.time() < end:
            fc_id = tel().get("fc") or {}
            if fc_id.get("board") and fc_id.get("version"):
                break
            time.sleep(0.5)
        ok(fc_id.get("board") == "MicoAir743v2", "the board name is read",
           fc_id)
        ok(fc_id.get("version", "").startswith("4.7.1"),
           "the firmware version is read", fc_id)
        ok(fc_id.get("vehicle") == "ArduCopter", "and the vehicle", fc_id)

        print("\n2. the log list")
        st, res = call("POST", "/api/logs/fc/refresh")
        ok(st == 200 and res.get("count") == 2, "two logs are listed", res)
        state = call("GET", "/api/logs/fc")[1]
        first = next((l for l in state["logs"] if l["id"] == 41), {})
        ok(first.get("size") == SIZE, "with the right size", first)

        print("\n3. a complete download over a lossy link")
        t0 = time.time()
        st, res = call("POST", "/api/logs/fc/41/download")
        ok(st == 200, "the download starts", res)
        t = wait_transfer()
        print(f"     {t['status']}: {t['received']} of {t['size']} in "
              f"{time.time() - t0:.1f} s ({t['rate_text']})")
        ok(t["status"] == "done", "it finishes", t)
        ok(t["received"] == SIZE, "every byte arrived", t)
        name = t.get("file")
        ok(bool(name), "and it was saved", t)
        if not name:
            print("     (nothing saved, so the content check is skipped)")
            raise SystemExit(1)
        with urllib.request.urlopen(B + f"/api/logs/files/{name}",
                                    timeout=60) as r:
            blob = r.read()
        ok(len(blob) == SIZE, "the saved file is the right length", len(blob))
        ok(blob == log_bytes(41, 0, SIZE),
           "and every byte is what the flight controller sent",
           f"first difference at "
           f"{next((i for i in range(len(blob)) if blob[i:i+1] != log_bytes(41, i, 1)), None)}")

        print("\n4. stopping keeps what arrived")
        call("POST", "/api/logs/fc/42/download")
        time.sleep(2.5)
        st, res = call("POST", "/api/logs/fc/cancel")
        ok(st == 200, "a running transfer can be stopped", res)
        t = wait_transfer(20)
        part = t["received"]
        ok(t["status"] == "cancelled" and 0 < part < 48000,
           "and it stops part way", t)
        call("POST", "/api/logs/fc/42/download")
        t2 = transfer()
        ok(t2["received"] >= part,
           "asking again carries on rather than starting over",
           f"{part} -> {t2['received']}")
        t = wait_transfer()
        ok(t["status"] == "done" and t["received"] == 48000,
           "and it still completes", t)

        print("\n5. nothing happens while the aircraft is armed")
        call("POST", "/api/arm")
        time.sleep(1.5)
        if not tel().get("armed"):
            print("     (could not arm the fake flight controller; skipped)")
        else:
            st, res = call("POST", "/api/logs/fc/41/download")
            ok(st == 409 and "armed" in json.dumps(res).lower(),
               "a download is refused", (st, res))
            st, res = call("POST", "/api/logs/fc/erase")
            ok(st == 409 and "armed" in json.dumps(res).lower(),
               "and so is an erase", (st, res))
            call("POST", "/api/disarm")
            time.sleep(1.5)

        print("\n6. erase")
        st, res = call("POST", "/api/logs/fc/erase")
        ok(st == 200 and res.get("remaining") == 0,
           "the flight controller lists nothing afterwards", (st, res))
    finally:
        fc.terminate()
        try:
            out = fc.communicate(timeout=5)[0]
        except subprocess.TimeoutExpired:
            fc.kill(); out = ""
        for line in (out or "").splitlines():
            if "logs:" in line:
                print(f"     {line}")

    print(f"\n{'all checks passed' if not fails else str(len(fails)) + ' FAILED: ' + '; '.join(fails)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
