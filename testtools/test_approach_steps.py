"""The approach's step settings (drone_agent 0.43): what Setup accepts, the
run_mission.py flags they become, the labels a plan gets, and what the flight
log says about steps that were stopped in flight.

    python3 -I test_approach_steps.py ../drone_agent_spine_0.43.0 [../drone_agent_spine_0.42.0]

The second stack, one older than 0.43, is optional. Uses the backend's own
modules in this process, with its own settings file. The flags also go through
the real run_mission.py of each stack; fake_ultralytics/ stands in for YOLOE
and the camera fails to open, so nothing goes past the ground."""
import asyncio, json, os, subprocess, sys, tempfile, threading, time
from pathlib import Path
HERE = os.path.dirname(os.path.abspath(__file__))
DASH = os.path.dirname(HERE)
if len(sys.argv) < 2:
    sys.exit(__doc__)
NEW = os.path.abspath(sys.argv[1])
OLD = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else None
tmp = tempfile.mkdtemp(prefix="as_")
os.environ.update(DASHBOARD_SETTINGS=f"{tmp}/settings.json", DRONE_SIM="1")
sys.path.insert(0, f"{DASH}/backend")
from app import agent, camera_missions, llm, main, mission      # noqa: E402
from app.bus import BUS                                         # noqa: E402
from app.settings import SETTINGS                               # noqa: E402
from fastapi import HTTPException                               # noqa: E402
ok_all = True
FLAGS = ("--approach-step", "--approach-max-steps", "--approach-max-travel")
WARNING = "approach step settings need drone_agent 0.43+; flying with its defaults"

def check(name, cond, extra=""):
    global ok_all
    ok_all &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"   [{extra}]" if not cond else ""))

def put(**m):
    """PUT /api/settings; None if it was saved, else the refusal."""
    try:
        asyncio.run(main.put_settings({"mission": m}))
    except HTTPException as e:
        return f"{e.status_code} {e.detail}"

def logged(fn):
    """What fn returns, and the mission log lines it wrote."""
    n = len(BUS.log)
    out = fn()
    return out, [(x["level"], x["text"]) for x in list(BUS.log)[n:] if x["source"] == "mission"]

def args(plan=None):
    return logged(lambda: mission.MISSION._args(plan or {"instruction": "x", "steps": []}, "7", "yoloe"))

print("A. what Setup accepts")
put(drone_agent_dir=NEW, perception="yoloe", intrinsics="")    # no file of the operator's
m = SETTINGS.get()["mission"]
check("not set to begin with", [m[k] for k in ("approach_step_m", "approach_max_steps", "approach_max_travel_m")] == [None] * 3, m)
for key, good, bad in (("approach_step_m", (0.2, 1.5, 3), (0.1, 3.1, 0, -1, "1.5", True, float("nan"))),
                       ("approach_max_steps", (0, 4, 60, 4.0), (-1, 2.5, "4", False)),
                       ("approach_max_travel_m", (0, 0.5, 12), (-0.1, "3", float("inf")))):
    check(f"{key}: {', '.join(map(str, good))} are saved",
          all(put(**{key: v}) is None and SETTINGS.get()["mission"][key] == v for v in good))
    before = SETTINGS.get()["mission"][key]
    said = [put(**{key: v}) for v in bad]
    check(f"{key}: {', '.join(map(str, bad))} are refused and change nothing",
          all(s and s.startswith("400 ") for s in said) and SETTINGS.get()["mission"][key] == before, said)
    check(f"{key}: empty is 'not set'", put(**{key: ""}) is None and SETTINGS.get()["mission"][key] is None)

print("B. the run_mission.py flags")
check("the dashboard sees that this stack takes them", agent.info()["approach_steps"] is True, agent.info())
a, log = args()
check("nothing set: no flag, no warning", not any(f in a for f in FLAGS) and not log, (a, log))
put(approach_step_m=1.5, approach_max_steps=0, approach_max_travel_m=0, extra_args="--approach-step 1 --quiet")
a, log = args()
i = a.index(FLAGS[0]) if FLAGS[0] in a else -1
check("set: all three, 0 (no limit) included, before the extra arguments",
      a[i:] == ["--approach-step", "1.5", "--approach-max-steps", "0", "--approach-max-travel", "0",
                "--approach-step", "1", "--quiet"] and not log, (a, log))
put(approach_max_steps=None, approach_max_travel_m=None, extra_args="")
a, _ = args()
check("one set: only that one", a[-2:] == ["--approach-step", "1.5"] and FLAGS[1] not in a and FLAGS[2] not in a, a)
a, log = args({"instruction": "x", "steps": [], "quick": {"kind": "fly"}})
check("a quick mission never approaches: no flag", not any(f in a for f in FLAGS) and not log, a)

def fly(tree, name):
    """The camera mission through the stack's own run_mission.py."""
    q = camera_missions.mission("person")
    plan = llm.plan_fixed(q["instruction"], q["understood"], q["steps"], q["label"])
    extra = [k for st in plan["steps"] for k in st["params"] if k in ("step_m", "max_steps")]
    check(f"{name}: the plan RemoteFly builds itself is flyable and names no step", plan["flyable"] and not extra,
          (plan.get("errors"), extra))
    pf = f"{tmp}/plan_{name}.json"
    json.dump(plan, open(pf, "w"))
    a, log = args(plan)
    r = subprocess.run([sys.executable, f"{DASH}/backend/mission_runner.py", "--agent-dir", tree, "--plan-file", pf,
                        "--"] + a + ["--log-dir", f"{tmp}/logs_{name}", "--connection", "udpin:127.0.0.1:14598"],
                       capture_output=True, text=True, timeout=120,
                       env=dict(os.environ, PYTHONPATH=f"{HERE}/fake_ultralytics", FAKE_YOLOE_OUT=f"{tmp}/c_{name}.json"))
    check(f"{name}: run_mission.py takes the arguments and stops at the camera", r.returncode == 3
          and "could not open capture source" in r.stdout, (r.returncode, r.stdout[-300:], r.stderr[-300:]))
    return a, log, r.stdout

put(approach_step_m=1.5, approach_max_steps=0, approach_max_travel_m=0)
_, log, out = fly(NEW, "new")
check("new: and prints the settings it flies with",
      "approach: steps up to 1.5 m" in out and "no limit on steps, no limit on travel" in out, out[-500:])
if OLD:
    put(drone_agent_dir=OLD)
    check("the dashboard sees that the older stack does not take them", agent.info()["approach_steps"] is False)
    a, log, _ = fly(OLD, "old")
    check("old: no new flag, and one warning", not any(f in a for f in FLAGS) and log == [("warn", WARNING)], (a, log))
    put(approach_step_m=None, approach_max_steps=None, approach_max_travel_m=None)
    a, log = args()
    check("old, nothing set: no flag, no warning", not any(f in a for f in FLAGS) and not log, (a, log))
    put(drone_agent_dir=NEW)
else:
    print("skipped: no stack older than 0.43 given")

print("C. the labels")
for params, want in (
        ({"target_class": "person", "standoff_m": 1.5}, "Approach the person to 1.5 m"),
        ({"target_class": "person", "standoff_m": 1.5, "step_m": 1.5, "max_steps": 4},
         "Approach the person to 1.5 m, steps up to 1.5 m, at most 4 steps"),
        ({"target_class": "person", "standoff_m": 2, "step_m": 0.5}, "Approach the person to 2 m, steps up to 0.5 m"),
        ({"target_class": "person", "standoff_m": 2, "max_steps": 0}, "Approach the person to 2 m, no step limit"),
        ({"target_class": "person", "standoff_m": 2, "max_steps": 1}, "Approach the person to 2 m, at most 1 step"),
        ({"target_class": "chair"}, "Approach the chair"),
        ({"target_class": "chair", "step_m": 1}, "Approach the chair, steps up to 1 m"),
        ({}, "Approach the target")):
    got = mission.describe({"skill": "approach", "params": params})
    check(want, got == want, got)

print("D. the flight log")
RANGE = ("the person measures 3.01 m with 2.07 m of the step left: it would end about 0.88 m away, "
         "nearer than 1.40 m")
BLIND = "no range to the person for 1.6 s"
def tick(skill, reason):
    return {"type": "tick", "skill": skill, "skill_status": "running", "objects": [],
            "setpoint_requested": {"reason": reason} if reason else None}
def start(skill): return {"type": "skill", "phase": "start", "skill": skill, "params": {}}
def stopped(why): return tick("approach", f"stopped mid-step: {why}")
def stop(step, kind, why): return {"step": step, "why": why, "planned_m": 1.5, "moved_m": 0.4, "kind": kind}

def tail(records, steps=("rotate_search", "approach"), status="running"):
    """_tail over these records: its log lines, the state at the end, and the
    current action after each record."""
    plan = {"id": "t", "steps": [{"skill": s, "params": {"target_class": "person"}} for s in steps]}
    M = mission.Mission()
    M.state.update(status=status, plan=plan, items=M._items(plan))
    path, seen, end = Path(tmp) / "flight.jsonl", [], threading.Event()
    path.write_text("")
    def run():
        t = threading.Thread(target=M._tail, args=(path, plan, end), daemon=True)
        t.start()
        with open(path, "a", buffering=1) as f:
            for r in records:
                f.write(json.dumps(r) + "\n")
                time.sleep(0.25)
                seen.append(M.state["current_action"])
        check("   (the log reader is still running)", t.is_alive())
        end.set(); t.join(2)
    _, log = logged(run)
    return log, M.snapshot(), seen

stops = [stop(1, "range", RANGE), stop(2, "blind", BLIND), stop(3, "blind", BLIND), stop(4, "turn", "t")]
used = {"step_max_m": 1.5, "max_steps": 0, "max_travel_m": 0.0, "live_stop": True}
flight = [start("rotate_search"), tick("rotate_search", "leg 1/8"), start("approach"),
          tick("approach", "measuring the range to person (track 4)"), tick("approach", "move 1/6: 0.25 of 1.50 m"),
          stopped(RANGE), stopped(RANGE), tick("approach", "measuring the range to person (track 4)"),
          tick("approach", "move 1/6: 0.25 of 1.50 m"), stopped(BLIND),
          tick("approach", "measuring the range to person (track 4)"), stopped(BLIND), tick("approach", None)]
log, st, seen = tail(flight)
item = next(i for i in st["items"] if i["id"] == "step1")
check("each stop is logged once, also when two read the same",
      log == [("warn", f"stopped mid-step: {w}") for w in (RANGE, BLIND, BLIND)], log)
check("the current action says so, also while it measures again", seen[5] == seen[7] == f"Stopped mid-step: {RANGE}", seen)
check("and goes back to the step when it carries on", seen[8] == "Approach the person", seen)
check("the stops are on the approach's step at once", [s["why"] for s in item.get("stops", [])] == [RANGE, BLIND, BLIND], item)
check("and on no other", not any("stops" in i for i in st["items"] if i is not item))
log, st, _ = tail(flight + [{"type": "skill", "phase": "result", "skill": "approach", "status": "succeeded",
                             "metrics": dict(used, stopped_mid_step=stops), "detail": {"stopped_mid_step": stops}}])
item = next(i for i in st["items"] if i["id"] == "step1")
check("the result: the stops with their kinds, and the settings, in the mission state",
      item.get("stops") == stops and item.get("approach") == used, item)
check("and one line with both", log[3:] == [("info", "approach flown with steps up to 1.5 m, no step limit, no travel "
      "limit but the geofence; stopped mid-step 4 times: 1 range, 2 blind, 1 turn")], log[3:])
log, st, _ = tail([start("approach"), tick("approach", "done"),
                   {"type": "skill", "phase": "result", "skill": "approach", "status": "failed", "detail": {"stopped_mid_step": stops[:1]},
                    "metrics": {"step_max_m": 0.4, "max_steps": 12, "max_travel_m": 3.0, "live_stop": True}}], ("approach",))
check("stops only in the detail count too", log == [("info", "approach flown with steps up to 0.4 m, at most 12 steps, "
      "at most 3 m in all; stopped mid-step 1 time: 1 range")], log)
log, st, _ = tail([start("approach"), tick("approach", "done"),
                   {"type": "skill", "phase": "result", "skill": "approach", "status": "succeeded", "metrics": dict(used), "detail": {}}], ("approach",))
check("no stop: the settings only", log == [("info", "approach flown with steps up to 1.5 m, no step limit, no travel "
      "limit but the geofence; no stop mid-step")] and st["items"][5]["stops"] == [], log)
log, st, _ = tail([start("approach"), tick("approach", "done"), {"type": "skill", "phase": "result", "skill": "approach",
                   "status": "succeeded", "metrics": {"steps": 5}, "detail": {}}], ("approach",))
check("a log from 0.42: nothing new", not log and not any("approach" in i or "stops" in i for i in st["items"]), log)
two = {"type": "skill", "phase": "result", "skill": "approach", "status": "succeeded", "detail": {}}
log, st, _ = tail([start("approach"), tick("approach", "done"), dict(two, metrics=used), start("hover"), tick("hover", "hold"),
                   start("approach"), tick("approach", "x"), stopped(BLIND), dict(two, metrics=dict(used, stopped_mid_step=stops[1:2]))],
                  ("approach", "hover", "approach"))
check("two approaches: the stop is on the second", [i.get("stops") for i in st["items"] if i["id"].startswith("step")]
      == [[], None, stops[1:2]], st["items"])
log, st, seen = tail([start("approach"), tick("approach", "move"), stopped(BLIND)], ("approach",), status="emergency")
check("an emergency landing keeps its own words on the screen", not any("topped" in s for s in seen) and len(log) == 1, seen)

print("\nALL PASSED" if ok_all else "\nSOME FAILED")
print("temp:", tmp)
sys.exit(0 if ok_all else 1)
