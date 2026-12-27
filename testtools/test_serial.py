#!/usr/bin/env python3
"""The wired link: switching to it, talking over it, and coming back.

A flight controller on USB presents a serial port, so a pseudo-terminal is a
faithful stand-in: pyserial opens, configures and reads it exactly as it would
/dev/cu.usbmodem*. pty_pair.py makes two of them wired together — the fake
board holds one end, the backend opens the other.

What this has to prove, in order:
  - the backend comes up on UDP with nothing clicked, which is the whole point
    of leaving the radio as the default;
  - the ports on the machine running the backend can be listed;
  - asking for a wire moves the link onto it, and telemetry arrives over it;
  - everything learned from the old link is dropped, because it described a
    different aircraft;
  - commands go out over the wire, not just telemetry in;
  - asking for the radio back puts it back;
  - unplugging the wire falls back to the radio on its own;
  - and the nonsense cases are refused rather than half-done.

Run:  python3 -I test_serial.py
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
FAKE = os.path.join(HERE, "fake_fc.py")
PTY = os.path.join(HERE, "pty_pair.py")
PORT = int(os.environ.get("RF_TEST_PORT", "8117"))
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


def _find_backend(here: str) -> str:
    for cand in (os.path.join(here, ".."),
                 os.path.join(here, "..", "drone-dashboard")):
        got = os.path.normpath(os.path.join(cand, "backend"))
        if os.path.exists(os.path.join(got, "app", "main.py")):
            return got
    raise SystemExit("cannot find the dashboard next to or above " + here)


BACKEND = _find_backend(HERE)


def get(path: str):
    with urllib.request.urlopen(BASE + path, timeout=10) as r:
        return json.loads(r.read())


def post(path: str, body=None):
    data = json.dumps(body or {}).encode()
    req = urllib.request.Request(BASE + path, data=data, method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]


def wait(fn, secs=20.0, every=0.3):
    end = time.time() + secs
    last = None
    while time.time() < end:
        try:
            last = fn()
            got = bool(last)
        except Exception as e:                      # noqa: BLE001
            last, got = f"error: {e}", False
        if got:
            return last
        time.sleep(every)
    return last


def main() -> int:
    procs = []
    logs = []

    def spawn(args, name, **kw):
        f = open(os.path.join(HERE, f"_serial_{name}.log"), "w")
        logs.append(f)
        p = subprocess.Popen(args, stdout=f, stderr=subprocess.STDOUT, **kw)
        procs.append(p)
        return p

    # ── the virtual cable, whose two ends get printed
    pty = subprocess.Popen([sys.executable, "-I", PTY, "--quiet"],
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                           text=True, cwd=HERE)
    procs.append(pty)
    board_end = pty.stdout.readline().strip()
    host_end = pty.stdout.readline().strip()
    if not board_end or not host_end:
        print("could not make a pty pair")
        return 1
    print(f"virtual cable: board on {board_end}, backend on {host_end}")

    env = dict(os.environ, DRONE_SIM="0", PYTHONPATH=BACKEND)
    try:
        spawn([sys.executable, "-m", "uvicorn", "app.main:app", "--port",
               str(PORT), "--log-level", "warning"], "api", cwd=BACKEND, env=env)
        if not check("backend up",
                     wait(lambda: get("/api/link") is not None and True, 40) is True):
            return 1

        # ───────────── the radio is the default, with nothing clicked
        st = get("/api/link")
        check("the backend starts on UDP, with nothing clicked",
              st["link"]["transport"] == "udp", json.dumps(st["link"]))
        check("and says 921600 is the baud to default to",
              st["default_baud"] == 921600, str(st.get("default_baud")))
        check("the baud list runs from 57600 up",
              st["bauds"][0] == 57600 and 921600 in st["bauds"], str(st["bauds"]))

        check("the backend's serial ports can be listed", bool(st["ports"]),
              "none found — is pyserial installed?")
        check("each one is named and labelled",
              all(p.get("device") and p.get("label") for p in st["ports"]),
              json.dumps(st["ports"][:2]))
        # a pseudo-terminal is a real serial port that comports() does not
        # list, which is exactly why opening is not gated on that listing

        # ───────────── a drone on the radio, so there is something to lose
        spawn([sys.executable, "-I", FAKE, "480", "--params", "40"],
              "fc_udp", cwd=HERE)
        up = wait(lambda: get("/api/link")["connected"], 30)
        check("a drone on the radio connects on its own", up is True, repr(up))
        board = wait(lambda: get("/api/telemetry").get("fc", {}).get("board"), 20)
        check("and the board identifies itself", board == "MicoAir743v2", repr(board))

        # ───────────── and not while the thing is flying
        print("arming…")
        code, res = post("/api/arm")
        print(f"   arm said {code} {res}")
        armed = wait(lambda: get("/api/telemetry").get("armed"), 15)
        if armed:
            code, body = post("/api/link/serial", {"device": host_end})
            check("a wire is refused while the drone is armed", code == 409,
                  f"{code} {body}")
            check("and the reason says why", "disarm" in str(body).lower(),
                  f"{code} {body}")
            code, body = post("/api/link/udp")
            check("so is switching back", code == 409, f"{code} {body}")
            post("/api/arm")
            # and the rest of this test needs it actually back on the ground,
            # not merely asked to be: the toggle is a request, the board decides
            check("and disarming lets the link move again",
                  wait(lambda: not get("/api/telemetry").get("armed"), 15),
                  "still armed")
        else:
            check("the drone could be armed for the armed-link check", False,
                  f"never armed; arm said {code} {res}")

        # ───────────── over to the wire
        print("switching to the wire…")
        spawn([sys.executable, "-I", FAKE, "480", "--params", "40",
               "--serial", board_end, "--board", "WiredBoard"],
              "fc_serial", cwd=HERE)
        time.sleep(1.0)

        code, body = post("/api/link/serial", {"device": host_end, "baud": 921600})
        check("the wire is accepted", code == 200, f"{code} {body}")
        if code == 200:
            check("and the link says it is a wire now",
                  body.get("transport") == "serial", json.dumps(body))
            check("at the baud it was given", body.get("baud") == 921600,
                  str(body.get("baud")))

        gone = wait(lambda: get("/api/telemetry").get("fc", {}).get("board")
                    != "MicoAir743v2", 10)
        check("what the old link told us is dropped, not carried over",
              bool(gone), repr(get("/api/telemetry").get("fc")))

        onwire = wait(lambda: get("/api/link")["connected"], 30)
        check("the drone on the wire connects", onwire is True,
              json.dumps(get("/api/link")["link"]))
        wired = wait(lambda: get("/api/telemetry").get("fc", {}).get("board"), 20)
        check("and it is the board that is actually on the wire",
              wired == "WiredBoard", repr(wired))

        # the heartbeat is first on the wire; the battery follows it, so give
        # it a moment rather than reading once and calling a race a failure
        def volts():
            return ((get("/api/telemetry").get("battery") or {}).get("voltage")
                    or 0)
        wait(lambda: volts() > 5, 15)
        tel = get("/api/telemetry")
        check("telemetry arrives over it",
              ((tel.get("battery") or {}).get("voltage") or 0) > 5,
              json.dumps(tel.get("battery")))
        check("and the packet rate is counted the same way",
              ((tel.get("link") or {}).get("rx_packets_s") or 0) > 0,
              str((tel.get("link") or {}).get("rx_packets_s")))
        check("the device is named in telemetry",
              tel["link"].get("device") == host_end, repr(tel["link"].get("device")))

        # ───────────── and requests go the other way down it: the table of
        # this board is asked for by itself, and the radio's is not kept
        wait(lambda: get("/api/params")["progress"]["status"] == "ready", 60)
        prog = get("/api/params")["progress"]
        check("the parameters are read over the wire by themselves",
              prog["status"] == "ready" and prog["received"] >= 40,
              json.dumps(prog))
        code, body = post("/api/params/read")
        check("and can be read again", code == 200, f"{code} {body}")
        wait(lambda: get("/api/params")["progress"]["status"] == "ready", 60)

        # ───────────── back to the radio
        print("switching back…")
        code, body = post("/api/link/udp")
        check("the radio can be put back", code == 200, f"{code} {body}")
        check("and the link says so", get("/api/link")["link"]["transport"] == "udp",
              json.dumps(get("/api/link")["link"]))
        back = wait(lambda: get("/api/telemetry").get("fc", {}).get("board")
                    == "MicoAir743v2", 30)
        check("the drone on the radio comes back", bool(back),
              repr(get("/api/telemetry").get("fc")))

        # ───────────── a wire pulled out of the socket
        print("pulling the cable…")
        post("/api/link/serial", {"device": host_end, "baud": 921600})
        wait(lambda: get("/api/link")["link"]["transport"] == "serial", 10)
        pty.terminate()                       # the cable, gone
        fell = wait(lambda: get("/api/link")["link"]["transport"] == "udp", 25)
        check("a wire that goes away falls back to the radio on its own",
              bool(fell), json.dumps(get("/api/link")["link"]))
        check("and the backend is still answering", get("/api/link") is not None)

        # ───────────── the nonsense cases
        code, body = post("/api/link/serial", {"device": "/dev/nope-not-a-port"})
        check("a port that does not exist is refused", code == 404, f"{code} {body}")
        code, body = post("/api/link/serial", {"device": "/etc/hostname"})
        check("and something that is not a serial port gives a real reason",
              code == 502 and "could not open /etc/hostname" in str(body),
              f"{code} {body}")
        code, body = post("/api/link/serial", {})
        check("no port at all is refused", code == 400, f"{code} {body}")
        code, body = post("/api/link/serial", {"device": host_end, "baud": 12})
        check("a baud out of range is refused", code == 400, f"{code} {body}")

    finally:
        for p in procs:
            p.terminate()
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
        for f in logs:
            f.close()

    print(f"\n{ok} ok, {fail} failed")
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
