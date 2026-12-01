"""Runs drone_agent's run_mission.py with a plan the operator already approved
in the dashboard.

run_mission.py --instruction normally asks the LLM and then asks the operator
on the terminal. Here the LLM is replaced by the approved reply, so the stack
re-checks exactly that plan with its own validator and flies it (--yes skips
the terminal question, because the operator approved it in the dashboard).
Nothing is re-planned: what was shown is what flies. A quick mission (no LLM)
is a fixed reply, run the same way.

With --frame-url, the detector reads the dashboard's camera feed instead of
opening the capture device, so the dashboard keeps its live picture.

usage (started by the dashboard backend, not by hand):
  python -u mission_runner.py --agent-dir DIR --plan-file plan.json
         [--frame-url http://127.0.0.1:8000/api/camera/stream.mjpg]
         -- <run_mission.py arguments>
"""
import argparse
import json
import os
import runpy
import sys
import threading
import time
import urllib.request


def _patch_camera(url: str) -> None:
    import cv2
    import numpy as np

    real = cv2.VideoCapture

    class DashboardCapture:
        """cv2.VideoCapture look-alike that returns the newest MJPEG frame."""

        def __init__(self, source, *a, **kw):
            self._frame, self._id, self._seen = None, 0, 0
            self._cv = threading.Condition()
            self._open, self._stop = False, False
            self._t = threading.Thread(target=self._pump, daemon=True)
            self._t.start()
            deadline = time.monotonic() + 10
            with self._cv:
                self._cv.wait_for(lambda: self._frame is not None or self._stop,
                                  timeout=max(0.0, deadline - time.monotonic()))
            self._open = self._frame is not None

        def _pump(self):
            try:
                stream = urllib.request.urlopen(url, timeout=10)
            except Exception as e:
                print(f"  [CAMERA] cannot read the dashboard feed {url}: {e}", flush=True)
                self._stop = True
                with self._cv:
                    self._cv.notify_all()
                return
            buf = b""
            while not self._stop:
                chunk = stream.read(65536)
                if not chunk:
                    break
                buf += chunk
                while True:
                    a = buf.find(b"\xff\xd8")
                    b = buf.find(b"\xff\xd9", a + 2)
                    if a < 0 or b < 0:
                        break
                    jpg, buf = buf[a:b + 2], buf[b + 2:]
                    img = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
                    if img is not None:
                        with self._cv:
                            self._frame, self._id = img, self._id + 1
                            self._cv.notify_all()
            self._stop = True
            with self._cv:
                self._cv.notify_all()

        def isOpened(self):
            return self._open and not self._stop

        def read(self, *a):
            with self._cv:   # a new frame, like a real capture would block for
                self._cv.wait_for(lambda: self._id != self._seen or self._stop, timeout=2.0)
                if self._frame is None or self._id == self._seen:
                    return False, None
                self._seen = self._id
                return True, self._frame.copy()

        def grab(self):
            return self.isOpened()

        def set(self, prop, value):
            return False          # the dashboard opened the device at the calibrated size

        def get(self, prop):
            f = self._frame
            if f is None:
                return 0.0
            if prop == cv2.CAP_PROP_FRAME_WIDTH:
                return float(f.shape[1])
            if prop == cv2.CAP_PROP_FRAME_HEIGHT:
                return float(f.shape[0])
            if prop == cv2.CAP_PROP_FPS:
                return 25.0
            return 0.0

        def getBackendName(self):
            return "DASHBOARD-MJPEG"

        def release(self):
            self._stop = True

    def factory(source, *a, **kw):
        if str(source) == "dashboard":
            return DashboardCapture(source)
        return real(source, *a, **kw)

    cv2.VideoCapture = factory


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--agent-dir", required=True)
    ap.add_argument("--plan-file", required=True)
    ap.add_argument("--frame-url")
    ap.add_argument("rest", nargs=argparse.REMAINDER)
    a = ap.parse_args()
    rest = a.rest[1:] if a.rest[:1] == ["--"] else a.rest

    with open(a.plan_file) as f:
        plan = json.load(f)
    # this file's folder (the dashboard backend) must not shadow anything
    here = os.path.dirname(os.path.abspath(__file__))
    sys.path[:] = [p for p in sys.path if os.path.abspath(p or os.curdir) != here]
    os.chdir(a.agent_dir)
    sys.path.insert(0, a.agent_dir)
    print(f"  [DASHBOARD] python {sys.executable} ({sys.version.split()[0]})", flush=True)

    # run_mission.py reports any detector import failure as one generic
    # sentence; import it here first so the log shows the actual reason
    if "--perception" in rest and rest[rest.index("--perception") + 1:][:1] == ["yoloe"]:
        try:
            from ultralytics import YOLOE  # noqa: F401
        except Exception as e:
            print("\nNOT FLYING: this Python cannot load the YOLOE detector.", flush=True)
            print(f"  python  {sys.executable}", flush=True)
            print(f"  error   {type(e).__name__}: {e}", flush=True)
            print("  Use the Python you run run_mission.py with (Setup > Flight stack > Python).",
                  flush=True)
            sys.exit(3)

    if a.frame_url:
        _patch_camera(a.frame_url)

    import drone_agent.planner as P

    class ApprovedPlanLLM:
        """Answers with the reply the operator approved, once."""

        def __init__(self, base_url, model, **kw):
            # a quick mission was never planned by a model: the log says so
            self.model = plan.get("llm_label") or f"{model} (approved in dashboard)"
            self.max_tokens = kw.get("max_tokens")
            self.last_finish = "stop"
            self.last_usage = {}
            self._used = False

        def chat(self, messages):
            if self._used:
                raise P.LLMError("the approved plan did not pass the stack's checks")
            self._used = True
            return plan["approved_reply"]

    P.OpenAICompatLLM = ApprovedPlanLLM
    sys.argv = ["run_mission.py"] + rest
    runpy.run_path(os.path.join(a.agent_dir, "run_mission.py"), run_name="__main__")


if __name__ == "__main__":
    main()
