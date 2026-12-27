"""Mission execution: an approved plan -> run_mission.py (through
mission_runner.py) -> progress from its stdout and its JSONL flight log.

The checklist mirrors the stack's own sequence:
  ask -> plan -> confirm -> start-up -> takeoff -> plan steps -> land
"""
from __future__ import annotations

import json
import os
import re
import shlex
import signal
import subprocess
import sys
import tempfile
import threading
import time
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import agent, quick
from .bus import BUS
from .cameras import CAMERA
from .mavlink_link import HUB
from .settings import SETTINGS, SIM

RUNNER = Path(__file__).resolve().parent.parent / "mission_runner.py"
STEP_LABELS = {"rotate_search": "Search", "face_target": "Face", "approach": "Approach",
               "hover": "Hover", "climb_to": "Climb", "move": "Move",
               "measure_range": "Measure range"}
TERMINAL = {"complete", "failed", "aborted", "rejected", "emergency"}
ACTIVE = {"starting", "running", "landing", "aborting"}
PARAMS_WAIT_S = 60.0        # see _link_free()


def _step_limits(step_m: Any, max_steps: Any) -> List[str]:
    out = []
    if step_m is not None:
        out.append(f"steps up to {step_m:g} m")
    if max_steps is not None:
        out.append(f"at most {max_steps} step{'' if max_steps == 1 else 's'}"
                   if max_steps else "no step limit")
    return out


def describe(step: Dict[str, Any]) -> str:
    p, s = step.get("params", {}), step.get("skill")
    if s == "rotate_search":
        if not p.get("target_class"):
            return f"Turn {p.get('total_deg', 360):g}° on the spot"
        return f"Search {p.get('total_deg', 360):g}° for a {p['target_class']}"
    if s == "face_target":
        return f"Face the {p.get('target_class', 'target')}"
    if s == "approach":
        text = f"Approach the {p.get('target_class', 'target')}"
        if p.get("standoff_m") is not None:      # optional in the schema
            text += f" to {p['standoff_m']:g} m"
        # drone_agent 0.43+, when the instruction named them
        return ", ".join([text] + _step_limits(p.get("step_m"), p.get("max_steps")))
    if s == "hover":
        return f"Hover {p.get('duration_s', p.get('duration', '?'))} s"
    if s == "climb_to":
        return f"Climb to {p.get('altitude_m', p.get('altitude', '?'))} m"
    if s == "move":
        return "Move " + ", ".join(f"{k} {v}" for k, v in p.items())
    return STEP_LABELS.get(s, s or "?")


class Mission:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.proc: Optional[subprocess.Popen] = None
        self.state: Dict[str, Any] = self._idle()

    @staticmethod
    def _idle() -> Dict[str, Any]:
        return {"status": "idle", "plan": None, "items": [], "active": None,
                "outcome": None, "log_file": None, "started": None, "ended": None,
                "current_action": "Waiting for an instruction", "detections": [],
                "returncode": None}

    # ───────────── checklist
    def _items(self, plan: Dict[str, Any]) -> List[Dict[str, Any]]:
        items = [
            {"id": "ask", "group": "ground", "label": "Instruction given"},
            {"id": "plan", "group": "ground", "label": f"{plan.get('model', 'LLM')} planned it"
             + (f" · {plan.get('latency_s', 0):.1f} s" if plan.get("latency_s") else "")},
            {"id": "confirm", "group": "ground", "label": "Operator approves the plan"},
            {"id": "startup", "group": "ground", "label": "Detector + radio link start"},
            {"id": "takeoff", "group": "air", "label": "Take off"},
        ]
        for i, st in enumerate(plan.get("steps", [])):
            items.append({"id": f"step{i}", "group": "air", "label": describe(st),
                          "skill": st["skill"]})
        items.append({"id": "land", "group": "air", "label": "Land"})
        for it in items:
            it["state"] = "pending"
        for k in ("ask", "plan"):
            items[[i["id"] for i in items].index(k)]["state"] = "done"
        items[2]["state"] = "active"
        return items

    def _set(self, item_id: str, state: str, action: Optional[str] = None) -> None:
        with self._lock:
            ids = [i["id"] for i in self.state["items"]]
            if item_id not in ids:
                return
            k = ids.index(item_id)
            if state == "active":   # everything before an active item is done
                for it in self.state["items"][:k]:
                    if it["state"] in ("pending", "active"):
                        it["state"] = "done"
                self.state["active"] = item_id
            self.state["items"][k]["state"] = state
            if action:
                self.state["current_action"] = action
        self.publish()

    def publish(self) -> None:
        BUS.publish("mission", self.snapshot())

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            s = json.loads(json.dumps(self.state, default=str))
        if s.get("plan"):
            s["plan"].pop("raw", None)
        return s

    def active(self) -> bool:
        """A mission is starting or flying, or its process is still alive."""
        p = self.proc
        return self.state["status"] in ACTIVE or (p is not None and p.poll() is None)

    # ───────────── operator decisions
    def present(self, plan: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if self.state["status"] in ("starting", "running", "landing"):
                raise RuntimeError("a mission is running")
            self.state = self._idle()
            self.state.update(status="awaiting_approval", plan=plan,
                              items=self._items(plan),
                              current_action="Review the plan, then approve or reject it")
        BUS.logline("planner", f"plan {plan['id']} from {plan.get('model')}: "
                    + " → ".join(describe(s) for s in plan.get("steps", []))
                    if plan.get("steps") else f"no plan: {plan.get('cannot_do') or plan.get('errors')}")
        self.publish()
        return self.snapshot()

    def reject(self, plan_id: str) -> Dict[str, Any]:
        with self._lock:
            if not self.state.get("plan") or self.state["plan"]["id"] != plan_id:
                raise RuntimeError("that plan is not the one waiting for approval")
            self.state["status"] = "rejected"
            self.state["current_action"] = "Plan rejected. Nothing was sent to the drone."
            for it in self.state["items"]:
                if it["state"] == "active":
                    it["state"] = "rejected"
        BUS.logline("operator", f"plan {plan_id} rejected")
        self.publish()
        return self.snapshot()

    def approve(self, plan_id: str) -> Dict[str, Any]:
        with self._lock:
            plan = self.state.get("plan")
            if self.state["status"] != "awaiting_approval" or not plan or plan["id"] != plan_id:
                raise RuntimeError("that plan is not the one waiting for approval")
            if not plan.get("flyable"):
                raise RuntimeError("this plan cannot be flown (it failed the checks or was refused)")
            self.state.update(status="starting", started=time.time())
        BUS.logline("operator", f"plan {plan_id} approved")
        self._set("startup", "active", "Starting the detector and the radio link")
        target = self._run_sim if SIM else self._run_real
        threading.Thread(target=target, args=(plan,), daemon=True).start()
        return self.snapshot()

    # ───────────── quick missions (no LLM, no camera)
    def start_quick(self, qid: str) -> Dict[str, Any]:
        q = quick.QUICK[qid]                       # KeyError: unknown
        why = quick.unavailable(q, float(SETTINGS.get()["mission"]["alt_max"]))
        if why:
            raise RuntimeError(f"{q['label']} {why}")
        armed, _mode, fresh = HUB._state()
        if not fresh:
            raise RuntimeError("no heartbeat from the flight controller: check the link")
        if armed:
            raise RuntimeError("the drone is already armed: land and disarm it first")
        plan = quick.plan_for(qid)
        with self._lock:
            if self.active():
                raise RuntimeError("a mission is running")
            dropped = (self.state["plan"] or {}).get("id") if self.state["status"] == "awaiting_approval" else None
            self.state = self._idle()
            self.state.update(status="starting", plan=plan, items=self._quick_items(plan),
                              started=time.time(), current_action=f"Quick mission: {q['label']}")
        if dropped:
            BUS.logline("operator", f"plan {dropped} dropped for a quick mission", "warn")
        BUS.logline("operator", f"quick mission: {q['label']} (no LLM, no camera)")
        if q["kind"] == "arm":
            target = self._run_arm_check
        else:
            self._set("startup", "active", "Starting run_mission.py (no camera)")
            target = self._run_sim if SIM else self._run_real
        threading.Thread(target=target, args=(plan,), daemon=True).start()
        self.publish()
        return self.snapshot()

    @staticmethod
    def _quick_items(plan: Dict[str, Any]) -> List[Dict[str, Any]]:
        q = plan["quick"]
        if q["kind"] == "arm":
            items = [{"id": "confirm", "group": "ground", "label": "Operator starts the arm check"},
                     {"id": "arm", "group": "ground", "label": "Arm"},
                     {"id": "idle", "group": "ground", "label": f"Idle {q['idle_s']:g} s, props spinning"},
                     {"id": "disarm", "group": "ground", "label": "Disarm"}]
        else:
            items = [{"id": "confirm", "group": "ground", "label": "Operator starts the quick mission"},
                     {"id": "startup", "group": "ground", "label": "Radio link start (no camera)"},
                     {"id": "takeoff", "group": "air", "label": f"Take off to {q['takeoff_m']:.1f} m"}]
            items += [{"id": f"step{i}", "group": "air", "label": describe(st), "skill": st["skill"]}
                      for i, st in enumerate(plan["steps"])]
            items.append({"id": "land", "group": "air", "label": "Land"})
        for it in items:
            it["state"] = "pending"
        items[0]["state"] = "done"
        return items

    def _run_arm_check(self, plan: Dict[str, Any]) -> None:
        """Arm, idle, disarm: the dashboard's own sequence (the stack always
        takes off). Stop disarms at once; Emergency Land sends LAND, in which
        ArduCopter disarms on the ground."""
        idle = float(plan["quick"].get("idle_s") or 5.0)
        with self._lock:
            self.state["status"] = "running"
        self._set("arm", "active", "Arming")
        r = HUB.arm()
        if not r.get("ok"):
            return self._finish("failed", f"Arming refused: {r.get('error')}")
        if r.get("switched"):
            BUS.logline("mission", f"mode {r['switched']} before arming")
        self._set("idle", "active", f"Armed: motors at idle for {idle:g} s. Keep clear of the props.")
        end, grace = time.monotonic() + idle, time.monotonic() + 2.0
        while time.monotonic() < end:
            if self.state["status"] in ("emergency", "aborting"):
                break
            armed, _m, _f = HUB._state()
            if not armed and time.monotonic() > grace:
                return self._finish("failed", "The flight controller disarmed by itself during the idle")
            time.sleep(0.1)
        st = self.state["status"]
        if st == "emergency":
            return self._finish("emergency", "Emergency land during the arm check: LAND disarms it on the ground")
        self._set("disarm", "active", "Disarming")
        r = HUB.disarm()
        if not r.get("ok"):
            return self._finish("failed", f"Disarm refused: {r.get('error')}. Disarm with the radio.")
        self._set("disarm", "done")
        if st == "aborting":
            return self._finish("aborted", "Arm check stopped by the operator: disarmed")
        with self._lock:
            self.state["outcome"] = "complete"
        self._finish("complete", "Arm check complete: armed and disarmed")

    def abort(self, reason: str = "operator abort") -> Dict[str, Any]:
        """Normal stop: SIGINT, on which run_mission.py lands the drone."""
        p = self.proc
        if p and p.poll() is None:
            BUS.logline("operator", f"stop requested ({reason}): the stack lands", "warn")
            try:
                p.send_signal(signal.SIGINT)
            except OSError:
                pass
        with self._lock:
            if self.state["status"] not in TERMINAL:
                self.state["status"] = "aborting"
                self.state["current_action"] = "Stopping: the stack is landing"
        if SIM and p is None and (self.state.get("plan") or {}).get("quick", {}).get("kind") != "arm":
            HUB.sim_command(target_alt=0.0, target_x=None, target_yaw=None, mode="LAND")
        self.publish()
        return self.snapshot()

    def emergency(self) -> None:
        """Called after the direct LAND command: stop the mission process too,
        so it cannot fight the landing."""
        with self._lock:
            if self.state["status"] in ("idle", "rejected", "complete", "failed", "aborted"):
                return
            self.state["status"] = "emergency"
            self.state["current_action"] = "EMERGENCY LANDING"
            for it in self.state["items"]:
                if it["state"] == "active":
                    it["state"] = "failed"
        p = self.proc
        if p and p.poll() is None:
            try:
                p.send_signal(signal.SIGINT)
            except OSError:
                pass
        self.publish()

    # ───────────── the real stack
    def _args(self, plan: Dict[str, Any], camera_arg: Optional[str], perc: str) -> List[str]:
        s = SETTINGS.get()
        m, llm, link = s["mission"], s["llm"], s["link"]
        q = plan.get("quick")
        # a quick mission never asks a model: the address is a placeholder
        # (run_mission.py wants one) and the name says so in the flight log
        url, model = ("http://127.0.0.1:9/v1", "quick-mission") if q else (llm["url"], llm["model"])
        args = ["--instruction", plan["instruction"], "--yes",
                "--connection", f"udpin:127.0.0.1:{link['mission_port']}",
                "--alt-max", str(m["alt_max"]), "--airframe", m["airframe"],
                "--llm-url", url, "--llm-model", model]
        if q and q.get("takeoff_m"):
            args += ["--takeoff-height", f"{q['takeoff_m']:g}"]
        if m.get("forward_rf"):
            args += ["--forward-rf"]
        if perc == "yoloe":
            args += ["--perception", "yoloe", "--camera", camera_arg or "0"]
            for flag, key in (("--intrinsics", "intrinsics"),
                              ("--target-class", "target_class"), ("--device", "device")):
                if m.get(key):
                    args += [flag, str(m[key])]
            args += self._class_args(plan, m)
            if m.get("target_height") and m.get("target_class"):
                args += ["--target-height", str(m["target_height"])]
        if not q:                       # a quick mission never approaches
            args += self._approach_args(m)
        # last: argparse keeps the last value, so these win over the above
        if m.get("extra_args"):
            args += shlex.split(m["extra_args"])
        return args

    @staticmethod
    def _approach_args(m: Dict[str, Any]) -> List[str]:
        """The approach step settings that are set in Setup. 0 is a value
        (no limit), None is not set."""
        args: List[str] = []
        for flag, key in (("--approach-step", "approach_step_m"),
                          ("--approach-max-steps", "approach_max_steps"),
                          ("--approach-max-travel", "approach_max_travel_m")):
            if m.get(key) is not None:
                args += [flag, str(m[key])]
        if args and not agent.approach_steps(agent.load()[1]):
            BUS.logline("mission", "approach step settings need drone_agent 0.43+; "
                        "flying with its defaults", "warn")
            return []
        return args

    @staticmethod
    def _class_args(plan: Dict[str, Any], m: Dict[str, Any]) -> List[str]:
        """--classes as the plan was made with, so the stack checks the plan
        the operator approved against the same list. drone_agent 0.42+ logs
        it with the plan: {"only": [...]} for a fixed list (--only-classes),
        {"always": [...]} when the plan could name any object. Before 0.42
        there is no such record, and --classes was always a fixed list."""
        cam = plan.get("camera") or {}
        if cam.get("only"):
            return ["--classes", ",".join(cam["only"]), "--only-classes"]
        if "always" in cam:
            return ["--classes", ",".join(cam.get("always") or [])]
        return ["--classes", str(m["classes"])] if m.get("classes") else []

    def _run_real(self, plan: Dict[str, Any]) -> None:
        s = SETTINGS.get()
        m, cam = s["mission"], s["camera"]
        perc = plan.get("perception") or m.get("perception")    # quick missions: none
        d = agent.agent_dir()
        if d is None:
            return self._finish("failed", "drone_agent folder not set (Setup > Mission)")
        frame_url = None
        camera_arg = None
        if perc == "yoloe":
            if m.get("camera_source") == "dashboard":
                if not CAMERA.status()["open"]:
                    return self._finish("failed", "the camera is not open: pick it in Setup")
                frame_url = f"http://127.0.0.1:{os.environ.get('DASHBOARD_PORT', '8000')}/api/camera/stream.mjpg"
                camera_arg = "dashboard"
            else:
                if cam.get("index") is None:
                    return self._finish("failed", "no camera selected (Setup)")
                camera_arg = str(cam["index"])
                CAMERA.release_for_mission()
        py, how = agent.stack_python()
        BUS.logline("mission", f"stack Python: {py} ({how})")
        if perc == "yoloe":
            with self._lock:
                self.state["current_action"] = "Checking that the stack's Python can load the detector"
            self.publish()
            chk = agent.check_stack()
            if not chk.get("perception_ok"):
                bad = chk.get("error") or "; ".join(
                    f"{k}: {v.get('error')}" for k, v in chk.get("modules", {}).items() if not v.get("ok"))
                if CAMERA.released_for_mission:
                    CAMERA.reclaim()
                return self._finish("failed", f"NOT FLYING: {py} cannot load the detector ({bad}). "
                                    "Set Setup > Flight stack > Python to the interpreter you use "
                                    "for run_mission.py, e.g. ~/Dev/RemoteFly/.venv/bin/python")
        if not self._link_free():
            if CAMERA.released_for_mission:
                CAMERA.reclaim()
            if self.state["status"] == "emergency":
                return self._finish("emergency", "Emergency landing: mission stopped")
            return self._finish("aborted", "Stopped by the operator before the start")
        fd, plan_file = tempfile.mkstemp(prefix="approved_plan_", suffix=".json")
        with os.fdopen(fd, "w") as f:
            json.dump(plan, f)
        args = self._args(plan, camera_arg, perc)
        cmd = [py, "-u", str(RUNNER), "--agent-dir", str(d),
               "--plan-file", plan_file] + (["--frame-url", frame_url] if frame_url else []) \
            + ["--"] + args
        BUS.logline("mission", "starting: run_mission.py " + " ".join(shlex.quote(c) for c in args))
        HUB.attach_mission(s["link"]["mission_port"])
        try:
            self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                         stdin=subprocess.DEVNULL, text=True, bufsize=1)
        except OSError as e:
            HUB.detach_mission()
            return self._finish("failed", f"could not start the mission: {e}")
        with self._lock:
            self.state["status"] = "running"
        tail: Optional[threading.Thread] = None
        stop_tail = threading.Event()
        refusal: List[str] = []           # the NOT FLYING line and its reason
        for line in self.proc.stdout:
            BUS.logline("stack", line)
            mm = re.search(r"->\s+(\S+\.jsonl)", line)
            if mm and tail is None:
                path = Path(mm.group(1))
                path = path if path.is_absolute() else d / path
                with self._lock:
                    self.state["log_file"] = str(path)
                tail = threading.Thread(target=self._tail, args=(path, plan, stop_tail), daemon=True)
                tail.start()
            if "NOT FLYING" in line:
                refusal = [line.strip()]
                with self._lock:
                    self.state["current_action"] = line.strip()
            elif refusal and len(refusal) < 4 and line.strip():
                refusal.append(line.strip())
        rc = self.proc.wait()
        time.sleep(1.0)                 # let the tail read the last records
        stop_tail.set()
        HUB.detach_mission()
        if CAMERA.released_for_mission:
            CAMERA.reclaim()
        try:
            os.unlink(plan_file)
        except OSError:
            pass
        with self._lock:
            self.state["returncode"] = rc
            st, outcome = self.state["status"], self.state.get("outcome")
        if st == "emergency":
            return self._finish("emergency", "Emergency landing: mission stopped")
        if outcome == "complete":
            return self._finish("complete", "Mission complete")
        if st == "aborting":
            return self._finish("aborted", "Stopped by the operator; the stack landed")
        if refusal:
            return self._finish("failed", " ".join(refusal))
        self._finish("failed", f"Mission ended: {outcome or f'exit code {rc}'}")

    def _link_free(self) -> bool:
        """Give the stack the link to itself. The parameters are read when a
        drone connects, and the flight controller cannot be told to stop
        sending its list, so a mission that is started meanwhile waits until
        the list has arrived. False: the operator stopped it first."""
        action, end = self.state["current_action"], time.monotonic() + PARAMS_WAIT_S
        waiting = False
        while self.state["status"] == "starting" and HUB.params.arriving():
            if time.monotonic() > end:
                HUB.params.cancel_read()
                break
            if not waiting:
                waiting = True
                BUS.logline("mission", "waiting until the parameters have arrived: "
                            "the stack needs the link to itself")
                with self._lock:
                    self.state["current_action"] = "Waiting until the parameters have arrived"
                self.publish()
            time.sleep(0.1)
        with self._lock:
            go = self.state["status"] == "starting"
            if waiting and go:
                self.state["current_action"] = action
        return go

    def _tail(self, path: Path, plan: Dict[str, Any], stop: threading.Event) -> None:
        for _ in range(100):
            if path.exists() or stop.is_set():
                break
            time.sleep(0.1)
        steps = plan.get("steps", [])
        next_step = 0
        last_det = 0.0
        # the plan's approaches in order, and the one being flown: each
        # writes one skill "start" record
        approaches = [i for i, st in enumerate(steps) if st.get("skill") == "approach"]
        flown = -1
        last_reason = ""
        with open(path) as f:
            while not stop.is_set():
                line = f.readline()
                if not line:
                    time.sleep(0.1)
                    continue
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:
                    continue
                typ, kind = r.get("type"), r.get("kind")
                if typ == "event":
                    if kind == "perception_started":
                        BUS.logline("mission", f"detector ready: {r.get('detector')} "
                                    f"{r.get('scene_rate_hz')} scenes/s on {r.get('device_used')}")
                    elif kind == "launch_begin":
                        self._set("takeoff", "active", "Taking off")
                    elif kind == "launch_end":
                        self._set("takeoff", "done", "Airborne")
                    elif kind == "land_begin":
                        self._set("land", "active", "Landing")
                        with self._lock:
                            if self.state["status"] == "running":
                                self.state["status"] = "landing"
                    elif kind == "land_end":
                        self._set("land", "done", "Landed")
                    elif kind == "plan_stopped":
                        with self._lock:
                            for it in self.state["items"]:
                                if it["id"].startswith("step") and it["state"] == "pending":
                                    it["state"] = "skipped"
                        BUS.logline("mission", f"{r.get('target_class')} not found: remaining steps skipped", "warn")
                    elif kind in ("abort", "estop", "breach"):
                        BUS.logline("mission", f"{kind}: {r}", "warn")
                elif typ == "tick":
                    sk = r.get("skill")
                    if next_step < len(steps) and sk == steps[next_step]["skill"]:
                        self._set(f"step{next_step}", "active", describe(steps[next_step]))
                        next_step += 1
                    reason = (r.get("setpoint_requested") or {}).get("reason") or ""
                    if sk == "approach" and reason != last_reason and 0 <= flown < len(approaches):
                        self._approach_reason(approaches[flown], steps, reason)
                    last_reason = reason
                    now = time.monotonic()
                    if now - last_det > 0.2:
                        last_det = now
                        dets = r.get("objects") or []
                        with self._lock:
                            self.state["detections"] = dets
                        BUS.publish("detections", {"objects": dets, "skill": sk,
                                                   "status": r.get("skill_status"),
                                                   "alt_m": r.get("alt_m"), "mode": r.get("mode")})
                elif typ == "skill" and r.get("skill") == "approach":
                    if r.get("phase") == "start":
                        flown += 1
                    elif r.get("phase") == "result" and 0 <= flown < len(approaches):
                        self._approach_result(approaches[flown], r)
                elif typ == "summary":
                    with self._lock:
                        self.state["outcome"] = r.get("outcome")
                    BUS.logline("mission", f"summary: outcome {r.get('outcome')}, "
                                f"{r.get('elapsed_s')} s")
                    self.publish()

    # ───────────── the approach's steps (drone_agent 0.43+)
    def _approach_reason(self, i: int, steps: List[Dict[str, Any]], reason: str) -> None:
        """The reason of the approach's request has changed. Two stops in a
        row can read the same ("no range to the person for 1.6 s"), with
        "measuring the range" in between, so every change to a stop counts."""
        stop = "stopped mid-step:"
        if reason.startswith(stop):
            BUS.logline("mission", reason, "warn")
            with self._lock:
                for it in self.state["items"]:
                    if it["id"] == f"step{i}":    # the kind comes with the result
                        it.setdefault("stops", []).append({"why": reason[len(stop):].strip()})
                if self.state["status"] == "running":
                    self.state["current_action"] = reason[0].upper() + reason[1:]
            self.publish()
        elif not reason.startswith("measuring"):
            # it measured again and carries on
            with self._lock:
                again = (self.state["status"] == "running"
                         and self.state["current_action"].startswith("Stopped mid-step:"))
                if again:
                    self.state["current_action"] = describe(steps[i])
            if again:
                self.publish()

    def _approach_result(self, i: int, r: Dict[str, Any]) -> None:
        """Keep what the approach flew with, and its stops, on its step."""
        mt, dt = r.get("metrics") or {}, r.get("detail") or {}
        if "step_max_m" not in mt:                # older than 0.43, or it never started
            return
        stops = mt.get("stopped_mid_step") or dt.get("stopped_mid_step") or []
        used = {k: mt.get(k) for k in ("step_max_m", "max_steps", "max_travel_m", "live_stop")}
        with self._lock:
            for it in self.state["items"]:
                if it["id"] == f"step{i}":
                    it["approach"], it["stops"] = used, stops
        said = _step_limits(used["step_max_m"], used["max_steps"])
        if used["max_travel_m"] is not None:
            said.append(f"at most {used['max_travel_m']:g} m in all" if used["max_travel_m"]
                        else "no travel limit but the geofence")
        if used["live_stop"] is False:
            said.append("not watched in flight")
        kinds = Counter(s.get("kind") or "other" for s in stops)
        n = len(stops)
        BUS.logline("mission", "approach flown with " + ", ".join(said) + "; "
                    + (f"stopped mid-step {n} time{'' if n == 1 else 's'}: "
                       + ", ".join(f"{c} {k}" for k, c in kinds.items()) if n else "no stop mid-step"))
        self.publish()

    def _finish(self, status: str, action: str) -> None:
        with self._lock:
            self.state["status"] = status
            self.state["current_action"] = action
            self.state["ended"] = time.time()
            for it in self.state["items"]:
                if it["state"] == "active":
                    it["state"] = "done" if status == "complete" else "failed"
        BUS.logline("mission", action, "info" if status == "complete" else "warn")
        self.proc = None
        self.publish()

    # ───────────── simulator (DRONE_SIM=1: nothing is sent to a real drone)
    def _run_sim(self, plan: Dict[str, Any]) -> None:
        def sleep(s: float) -> bool:
            end = time.monotonic() + s
            while time.monotonic() < end:
                if self.state["status"] in ("emergency", "aborting"):
                    return False
                time.sleep(0.1)
            return True

        with self._lock:
            self.state["status"] = "running"
        BUS.logline("stack", "SIM: link up (no camera)" if plan.get("perception") == "none"
                    else "SIM: detector ready (simulated), link up")
        if not sleep(2.0):
            return self._sim_end()
        self._set("takeoff", "active", "Taking off")
        takeoff_m = (plan.get("quick") or {}).get("takeoff_m") or 0.8
        HUB.sim_command(mode="GUIDED", armed=True, target_alt=takeoff_m, target_yaw=None, progress=0.0)
        if not sleep(4.0):
            return self._sim_end()
        self._set("takeoff", "done", "Airborne")
        for i, st in enumerate(plan.get("steps", [])):
            self._set(f"step{i}", "active", describe(st))
            BUS.logline("stack", f"[PLAN] step {i + 1} of {len(plan['steps'])}: {st['skill']} {st['params']}")
            if st["skill"] == "rotate_search" and not st["params"].get("target_class"):
                yaw0 = HUB.telemetry().get("heading_deg") or 0.0
                ok = True
                for leg in range(1, int(st["params"].get("total_deg", 360) // 45) + 1):
                    HUB.sim_command(target_yaw=(yaw0 + 45 * leg) % 360)
                    if not sleep(2.25):            # 45° legs at 20°/s
                        ok = False
                        break
                if ok:
                    BUS.logline("stack", f"[rotate_search] turned {st['params'].get('total_deg', 360):g}°")
            elif st["skill"] == "rotate_search":
                HUB.sim_command(target_yaw=80.0)
                ok = sleep(7.0)
                if ok:
                    BUS.logline("stack", "[rotate_search] succeeded: target acquired")
            elif st["skill"] == "face_target":
                HUB.sim_command(target_yaw=95.0)
                ok = True
                for k in range(12):
                    self._sim_detection(3.7)
                    if not sleep(0.25):
                        ok = False
                        break
            elif st["skill"] == "approach":
                HUB.sim_command(target_x=1.5)
                ok = True
                for k in range(40):
                    HUB.sim_command(progress=k / 40)
                    self._sim_detection(3.7 - 1.7 * k / 40)
                    if not sleep(0.25):
                        ok = False
                        break
                if ok:
                    BUS.logline("stack", "[approach] succeeded: person is 2.02 m away (sim)")
            elif st["skill"] == "hover":
                ok = sleep(min(float(st["params"].get("duration_s", 4)), 30.0))
            else:
                ok = sleep(4.0)
            if not ok:
                return self._sim_end()
        self._set("land", "active", "Landing")
        HUB.sim_command(mode="LAND")
        for _ in range(150):               # like the stack: done when disarmed
            if not HUB._state()[0]:
                break
            time.sleep(0.1)
        self._set("land", "done", "Landed")
        with self._lock:
            self.state["outcome"] = "complete"
        self._finish("complete", "Mission complete (simulator)")

    def _sim_detection(self, range_m: float) -> None:
        """A 'person' box where the simulated camera draws one."""
        yaw = HUB.telemetry().get("heading_deg") or 0.0
        rel = ((95 - yaw + 180) % 360) - 180
        if abs(rel) > 40:
            return
        cx = 0.5 - rel / 90                       # same geometry as the sim camera
        size = 120 + 40 * HUB.sim_progress()       # px on the simulated frame
        fw, fh = CAMERA.size if CAMERA.size[0] else (720, 576)
        obj = {"label": "person", "track_id": 7, "confidence": 0.91, "bearing_deg": round(-rel, 1),
               "range_m": round(range_m, 2), "range_source": "head_height", "range_sigma_m": 0.3,
               "bbox": [round(cx - size / 4 / fw, 4), round(0.5 - size / fh, 4),
                        round(cx + size / 4 / fw, 4), round(0.5 + size / 2 / fh, 4)]}
        with self._lock:
            self.state["detections"] = [obj]
        BUS.publish("detections", {"objects": [obj], "skill": "sim", "status": "running"})

    def _sim_end(self) -> None:
        HUB.sim_command(mode="LAND")
        st = self.state["status"]
        self._finish("emergency" if st == "emergency" else "aborted",
                     "Emergency landing (simulator)" if st == "emergency" else "Stopped (simulator)")


MISSION = Mission()
HUB.mission_active = MISSION.active        # no parameters by themselves meanwhile
