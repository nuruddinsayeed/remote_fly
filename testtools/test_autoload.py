"""Are the parameters read by themselves when a drone connects, and only then?

    python testtools/test_autoload.py [case ...]

Nothing in here asks for a read unless it says so. Every case runs against the
Python backend and against the browser's drone code (engine_server.mjs), each
with an engine and a fake board of its own, all at the same time: about 40 s.
The two about missions need the backend, and use a stand-in for the flight
stack that only says when it was started.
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
TMP = pathlib.Path(tempfile.mkdtemp(prefix="autoload_"))
FAST = ("--drop", "0", "--burst", "60")          # 600 parameters a second
SLOW = ("--drop", "0", "--burst", "10")          # 100 a second, about what a radio does
STACK = """import time
print("STAND-IN started", time.time(), flush=True)
time.sleep(4)
"""


class Bench:
    """One engine and the boards that are connected to it."""

    def __init__(self, engine, case, n):
        self.engine, self.name, self.http, self.udp = engine, f"{engine}_{case}", 8300 + n, 14700 + n
        self.results, self.procs, self.board = [], [], None
        settings = TMP / f"{self.name}.json"
        stack = TMP / f"{self.name}_stack"
        (stack / "drone_agent").mkdir(parents=True)
        (stack / "run_mission.py").write_text(STACK)
        (stack / "drone_agent" / "__init__.py").write_text("")
        (stack / "drone_agent" / "planner.py").write_text("class LLMError(Exception):\n    pass\n")
        settings.write_text(json.dumps({
            "link": {"listen": f"127.0.0.1:{self.udp}", "mission_port": 14900 + n},
            "mission": {"drone_agent_dir": str(stack), "python": sys.executable, "alt_max": 2.0}}))
        self.spawn("engine", ["node", str(HERE / "engine_server.mjs"), str(self.http)] if engine == "javascript" else
                   [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(self.http), "--log-level", "warning"],
                   ROOT / "backend", DRONE_SIM="0", DASHBOARD_SETTINGS=str(settings))
        if not self.wait(lambda: self.get("telemetry"), 30):
            raise RuntimeError(f"the engine did not start; see {TMP}")

    def spawn(self, name, cmd, cwd, **env):
        p = subprocess.Popen(cmd, cwd=cwd, stdout=open(TMP / f"{self.name}_{name}.log", "a"), stderr=subprocess.STDOUT,
                             env={**os.environ, "RF_UDP_PORT": str(self.udp), **env})
        self.procs.append(p)
        return p

    def call(self, method, path, body=None):
        req = urllib.request.Request(f"http://127.0.0.1:{self.http}/api/{path}", method=method,
                                     data=json.dumps(body or {}).encode() if method == "POST" else None,
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def get(self, path):
        return self.call("GET", path)[1]

    def post(self, path, body=None):
        return self.call("POST", path, body)

    def wait(self, fn, secs=20):
        end = time.time() + secs
        while time.time() < end:
            try:
                if v := fn():
                    return v
            except (OSError, KeyError, TypeError):
                pass
            time.sleep(0.1)
        return None

    # ── the board
    def connect(self, *args):
        self.board = self.spawn("board", [sys.executable, "-I", "fake_fc.py", "300", *args], HERE)

    def unplug(self):
        self.board.kill()
        self.board.wait()

    def asked(self):
        """How often the board was asked for its whole list."""
        return len(re.findall(r"FAKE FC(?: \(muted\))?: sending \d+ param", (TMP / f"{self.name}_board.log").read_text()))

    # ── the table
    def status(self):
        return self.get("params")["progress"]["status"]

    def ready(self, secs=20):
        return self.wait(lambda: self.status() == "ready", secs)

    def names(self):
        return {p["name"] for p in self.get("params")["params"]}

    def check(self, what, ok, detail=""):
        self.results.append((bool(ok), what, detail))

    def close(self):
        for p in reversed(self.procs):
            p.kill()
            p.wait()


def connects(b):
    """A board that loses every seventh answer."""
    b.connect("--params", "420", "--drop", "7", "--burst", "60")
    b.wait(lambda: b.status() == "reading")
    ages = b.get("telemetry")["ages"]
    b.check("its telemetry is there before the table", ages["attitude"] is not None and ages["sys"] is not None, ages)
    b.check("the whole table arrives", b.ready() and len(b.names()) >= 420, b.get("params")["progress"])
    time.sleep(3)
    b.check("it was asked for once", b.asked() == 1, b.asked())


def reboots(b):
    b.connect("--params", "60", *FAST, "--reboot-s", "3")
    b.ready()
    b.post("params/write", {"changes": [{"name": "INS_HNTC2_ENABLE", "value": 1}]})
    time.sleep(3)
    b.check("a write that adds parameters does not start a read", b.status() == "stale" and b.asked() == 1, b.status())
    b.post("reboot")
    p = b.get("params")["progress"]
    b.check("the reboot makes the table out of date", (p["status"], p["phase"]) ==
            ("stale", "the flight controller is rebooting"), p)
    b.check("afterwards it is read again", b.ready() and b.asked() == 2, (b.status(), b.asked()))
    b.check("with what the restart has added", "INS_HNTC2_FREQ" in b.names())


def dropout(b):
    b.connect("--params", "60", *FAST)
    b.ready()
    b.board.send_signal(signal.SIGSTOP)
    b.check("the radio drops out", b.wait(lambda: not b.get("telemetry")["connected"]))
    time.sleep(4)
    b.board.send_signal(signal.SIGCONT)
    b.wait(lambda: b.get("telemetry")["connected"])
    time.sleep(5)
    b.check("the same drone comes back: nothing is read again", b.status() == "ready" and b.asked() == 1,
            (b.status(), b.asked()))


def battery(b):
    """The link stays as it is, and another board answers on it."""
    b.connect("--params", "300", *FAST, "--board", "BoardOne")
    b.ready()
    time.sleep(3)
    b.unplug()
    b.connect("--params", "150", *FAST, "--board", "BoardTwo")
    b.check("another board, at once: its own table", b.wait(lambda: len(b.names()) == 151 and b.ready()), len(b.names()))
    b.check("and its own name", b.wait(lambda: b.get("telemetry")["fc"]["board"] == "BoardTwo"), b.get("telemetry")["fc"])
    b.unplug()
    time.sleep(6)
    b.connect("--params", "100", *FAST, "--board", "BoardThree")
    b.check("a third one, later: the same", b.wait(lambda: len(b.names()) == 101 and b.ready())
            and b.wait(lambda: b.get("telemetry")["fc"]["board"] == "BoardThree"), b.get("telemetry")["fc"])
    b.check("each was asked once", b.asked() == 3, b.asked())


def midway(b):
    b.connect("--params", "420", *SLOW)
    b.wait(lambda: b.get("params")["progress"]["received"] > 100)
    b.unplug()
    b.connect("--params", "120", *SLOW)
    b.check("changed in the middle: only the new one's table", b.wait(lambda: b.status() == "ready", 30)
            and len(b.names()) == 121, (b.get("params")["progress"], len(b.names())))


def armed(b):
    b.connect("--params", "60", *FAST, "--armed")
    b.wait(lambda: b.get("telemetry")["armed"])
    time.sleep(5)
    b.check("nothing is read in the air", b.status() == "idle" and b.asked() == 0, (b.status(), b.asked()))
    b.post("emergency/land")
    b.check("it lands and disarms", b.wait(lambda: not b.get("telemetry")["armed"]))
    b.check("then the table is read", b.ready(), b.status())


def stopped(b):
    b.connect("--params", "420", *SLOW)
    b.wait(lambda: b.get("params")["progress"]["received"] > 50)
    code, _ = b.post("params/cancel")
    b.check("it can be stopped", code == 200 and b.wait(lambda: b.status() == "partial"), b.status())
    time.sleep(6)
    b.check("and stays stopped", b.status() == "partial" and b.asked() == 1, (b.status(), b.asked()))
    b.post("params/read")
    b.check("until it is asked for", b.ready() and b.asked() == 2, (b.status(), b.asked()))


def starting(b):
    b.connect("--params", "100", *FAST, "--booting", "5")
    b.wait(lambda: b.get("telemetry")["system_status"] == 1)
    time.sleep(2.5)
    b.check("a board that is still starting is not asked", b.asked() == 0, b.asked())
    b.check("the table has what came last", b.ready() and len(b.names()) == 101, len(b.names()))


def misconfigured(b):
    """A mistake in its configuration keeps a board from ever being done."""
    b.connect("--params", "100", *FAST, "--booting", "99")
    b.wait(lambda: b.get("telemetry")["connected"])
    t = time.time()
    b.check("its parameters are read all the same, after a while", b.ready() and time.time() - t > 8,
            (b.status(), time.time() - t))


def mute(b):
    b.connect("--params", "60", *FAST, "--mute")
    b.check("one that never says what it is", b.ready(), b.status())


def mission(b):
    """A mission that is started while the table is still coming."""
    b.connect("--params", "400", "--drop", "9", "--burst", "10")
    b.wait(lambda: b.get("params")["progress"]["received"] > 40)
    code, m = b.post("quick/hover_1m")
    b.check("a quick mission is accepted meanwhile", code == 200 and m["status"] == "starting", (code, m))
    time.sleep(0.5)
    m = b.get("mission")
    b.check("it waits, and says so", (m["status"], m["current_action"]) ==
            ("starting", "Waiting until the parameters have arrived"), m)
    ran = b.wait(lambda: re.search(r"STAND-IN started ([\d.]+)", "\n".join(x["text"] for x in b.get("logs?n=600"))))
    p = b.get("params")["progress"]
    b.check("the stack starts when the list has arrived, and nothing chases the rest",
            ran and p["status"] == "partial" and float(ran[1]) >= p["finished"], (ran, p))
    time.sleep(2)
    b.check("nothing is read during the mission", b.get("mission")["status"] == "running" and b.asked() == 1, b.asked())
    b.check("the rest comes after it", b.ready(25) and b.asked() == 2, (b.status(), b.asked()))


def mission_stopped(b):
    b.connect("--params", "420", *SLOW)
    b.wait(lambda: b.status() == "reading")
    for how, path, end in (("Stop", "mission/abort", "aborted"), ("Emergency Land", "emergency/land", "emergency")):
        b.post("quick/hover_1m")
        time.sleep(0.5)
        b.post(path)
        b.check(f"{how} while it waits ends the mission", b.wait(lambda: b.get("mission")["status"] == end, 3),
                b.get("mission")["status"])
    b.ready()
    time.sleep(1.5)
    b.check("and the stack is never started", "STAND-IN" not in json.dumps(b.get("logs?n=600")))


BOTH = (connects, reboots, dropout, battery, midway, armed, stopped, starting, misconfigured, mute)
BACKEND = (mission, mission_stopped)


def run(job):
    n, engine, case = job
    b = None
    try:
        b = Bench(engine, case.__name__, n)
        case(b)
        return b.results
    except Exception as e:                                     # noqa: BLE001
        return (b.results if b else []) + [(False, "did not get to the end", repr(e))]
    finally:
        if b:
            b.close()


def main():
    jobs = [("python", c) for c in BOTH + BACKEND] + [("javascript", c) for c in BOTH]
    jobs = [(n, *j) for n, j in enumerate(jobs) if not sys.argv[1:] or j[1].__name__ in sys.argv[1:]]
    good = bad = 0
    with ThreadPoolExecutor(len(jobs) or 1) as pool:
        for (_, engine, case), results in zip(jobs, pool.map(run, jobs)):
            print(f"{case.__name__}, {engine}")
            for ok, what, detail in results:
                good, bad = good + ok, bad + (not ok)
                print(f"  {'ok  ' if ok else 'FAIL'} {what}{'' if ok else f'   <- {str(detail)[:400]}'}")
    print(f"\n{good} passed, {bad} failed" + (f"; the logs are in {TMP}" if bad else ""))
    return 1 if bad or not good else 0


if __name__ == "__main__":
    sys.exit(main())
