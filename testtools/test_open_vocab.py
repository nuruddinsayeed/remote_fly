"""Open vocabulary (drone_agent 0.42) through the dashboard: plan from the
Setup class list with the stack's planner, show what the camera will look for,
and hand the approved plan to the real run_mission.py with the same list.

    python3 -I test_open_vocab.py ../drone_agent_spine_0.42.0 [../drone_agent_spine_0.41.5]

The second stack, one older than 0.42, is optional. fake_llm_any.py plans for
whatever the instruction names; fake_ultralytics/ records the class list the
detector is given, and then the camera fails to open, so nothing goes past the
ground. Starts and stops its own backend (port 8021, simulator mode, its own
settings file) and model (port 11435)."""
import json, os, subprocess, sys, tempfile, time, urllib.request, urllib.error
HERE = os.path.dirname(os.path.abspath(__file__))
DASH = os.path.dirname(HERE)
if len(sys.argv) < 2:
    sys.exit(__doc__)
NEW = os.path.abspath(sys.argv[1])
OLD = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else None
PORT, LLM_PORT = 8021, 11435
B = f"http://127.0.0.1:{PORT}"
tmp = tempfile.mkdtemp(prefix="ov_")
ok_all = True

def call(m, p, body=None):
    d = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(B + p, data=d, method=m, headers={"Content-Type": "application/json"} if d else {})
    try:
        with urllib.request.urlopen(r, timeout=60) as x:
            return x.status, json.loads(x.read() or b"null")
    except urllib.error.HTTPError as e:
        b = e.read().decode()
        try: return e.code, json.loads(b)
        except ValueError: return e.code, b

def check(name, cond, extra=""):
    global ok_all
    ok_all &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"   [{extra}]" if not cond else ""))

def plan(text):
    c, snap = call("POST", "/api/plan", {"instruction": text})
    return (snap or {}).get("plan") or {}

env = dict(os.environ, DASHBOARD_SETTINGS=f"{tmp}/settings.json", DASHBOARD_PORT=str(PORT), DRONE_SIM="1")
llm = subprocess.Popen([sys.executable, f"{HERE}/fake_llm_any.py", str(LLM_PORT)])
dlog = open(f"{tmp}/dashboard.log", "w")
dash = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(PORT)],
                        cwd=f"{DASH}/backend", env=env, stdout=dlog, stderr=subprocess.STDOUT)
try:
    for _ in range(100):
        try:
            if call("GET", "/api/system")[0] == 200: break
        except Exception: pass
        time.sleep(0.2)
    call("PUT", "/api/settings", {"llm": {"url": f"http://127.0.0.1:{LLM_PORT}/v1", "model": "fake"},
                                  "mission": {"drone_agent_dir": NEW, "perception": "yoloe",
                                              "classes": "person,chair", "only_classes": False}})
    plans = {}
    print("A. drone_agent 0.42: any object")
    da = call("GET", "/api/system")[1]["drone_agent"]
    check("the dashboard sees a stack that plans for any object", da["found"] and da["open_vocabulary"], da)
    p = plan("approach the backpack")
    check("a plan for a backpack is flyable", p.get("flyable") and p.get("targets") == ["backpack"], p.get("errors"))
    check("and says the camera also watches for person and chair",
          p.get("watches") == ["person", "chair"] and p.get("camera") == {"always": ["person", "chair"]}, p.get("camera"))
    plans["open"] = (NEW, p)
    p = plan("approach the human")
    check("'human' goes back to the model, which uses person", p.get("flyable") and p.get("attempts") == 2
          and p.get("targets") == ["person"] and p.get("watches") == ["chair"], (p.get("attempts"), p.get("targets")))

    print("B. Setup: only these classes")
    call("PUT", "/api/settings", {"mission": {"only_classes": True}})
    p = plan("approach the backpack")
    check("a backpack is refused, as before 0.42", not p.get("flyable")
          and any("not looking for 'backpack'" in e for e in p.get("errors") or [])
          and p.get("camera") == {"only": ["person", "chair"]}, p.get("errors"))
    p = plan("approach the chair")
    check("a chair is not", p.get("flyable") and p.get("camera") == {"only": ["person", "chair"]})
    plans["only"] = (NEW, p)

    if OLD:
        print("C. a drone_agent older than 0.42 (no open vocabulary)")
        call("PUT", "/api/settings", {"mission": {"drone_agent_dir": OLD, "only_classes": False}})
        da = call("GET", "/api/system")[1]["drone_agent"]
        check("the dashboard sees that it plans only for the list", da["found"] and not da["open_vocabulary"], da)
        p = plan("approach the backpack")
        check("so a backpack is refused, whatever Setup says", not p.get("flyable")
              and any("not looking for 'backpack'" in e for e in p.get("errors") or []), p.get("errors"))
        p = plan("approach the person")
        check("and a person is planned as before", p.get("flyable") and "camera" not in p and p.get("watches") == [])
        plans["old"] = (OLD, p)
    else:
        print("C. skipped: no stack older than 0.42 given")
finally:
    dash.terminate(); llm.terminate(); dash.wait(10); llm.wait(10)

print("D. the approved plan through mission_runner.py and run_mission.py")
want = {"open": ["person", "chair", "backpack"], "only": ["person", "chair"], "old": ["person", "chair"]}
flags = {"open": ["--classes", "person,chair"], "only": ["--classes", "person,chair", "--only-classes"],
         "old": ["--classes", "person,chair"]}
for name, (tree, p) in plans.items():
    pf = f"{tmp}/plan_{name}.json"
    json.dump(p, open(pf, "w"))
    q = subprocess.run([sys.executable, "-c",
                        "import sys, json; sys.path.insert(0, '.'); from app.mission import Mission; "
                        "print(json.dumps(Mission._class_args(json.load(open(sys.argv[1])), {'classes': 'person,chair'})))", pf],
                       cwd=f"{DASH}/backend", env=env, capture_output=True, text=True)
    cargs = json.loads(q.stdout.strip().splitlines()[-1]) if q.returncode == 0 else None
    check(f"{name}: the dashboard passes {flags[name]}", cargs == flags[name], q.stderr[-300:] or cargs)
    out = f"{tmp}/classes_{name}.json"
    logs = f"{tmp}/logs_{name}"
    args = ["--instruction", p["instruction"], "--yes", "--connection", "udpin:127.0.0.1:14599",
            "--alt-max", "1.2", "--airframe", "3.5in-cinewhoop", "--llm-url", "http://127.0.0.1:9/v1",
            "--llm-model", "fake", "--perception", "yoloe", "--camera", "7", "--target-class", "person",
            "--log-dir", logs] + (cargs or [])
    r = subprocess.run([sys.executable, f"{DASH}/backend/mission_runner.py", "--agent-dir", tree,
                        "--plan-file", pf, "--"] + args, capture_output=True, text=True, timeout=120,
                       env=dict(os.environ, PYTHONPATH=f"{HERE}/fake_ultralytics", FAKE_YOLOE_OUT=out))
    got = json.load(open(out)) if os.path.exists(out) else None
    evs = []
    for f in (os.listdir(logs) if os.path.isdir(logs) else []):
        evs += [json.loads(l) for l in open(os.path.join(logs, f)) if '"type": "event"' in l]
    pe = next((e for e in evs if e.get("kind") == "plan"), {})
    check(f"{name}: the stack re-checks the approved plan and it passes", pe.get("ok") is True,
          (r.returncode, r.stdout[-400:]))
    check(f"{name}: the detector is given {want[name]}", got == want[name], (got, r.stdout[-300:]))
    check(f"{name}: and nothing flies (the camera does not open)", r.returncode == 3
          and "could not open capture source" in r.stdout, (r.returncode, r.stdout[-200:]))
print("\nALL PASSED" if ok_all else "\nSOME FAILED")
print("temp:", tmp)
sys.exit(0 if ok_all else 1)
