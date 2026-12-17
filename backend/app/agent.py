"""Finding and importing the drone_agent stack (run_mission.py + drone_agent/).
The dashboard plans with the stack's own planner and checks, so a plan shown
here is exactly what run_mission.py would accept."""
from __future__ import annotations

import importlib
import inspect
import sys
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from .settings import SETTINGS

_loaded: Dict[str, Any] = {}


def agent_dir() -> Optional[Path]:
    d = SETTINGS.get()["mission"]["drone_agent_dir"]
    candidates = [Path(d).expanduser()] if d else []
    here = Path(__file__).resolve()
    # convenient defaults: the dashboard next to / inside the stack folder
    for up in (here.parents[3], here.parents[2]):
        candidates += sorted(up.glob("drone_agent_spine_*"), reverse=True)
        candidates.append(up)
    for c in candidates:
        if (c / "run_mission.py").is_file() and (c / "drone_agent").is_dir():
            return c.resolve()
    return None


def load() -> Tuple[Optional[Any], Optional[Any], str]:
    """Returns (planner_module, catalogue_fn, message)."""
    d = agent_dir()
    if d is None:
        return None, None, ("drone_agent not found: set Mission > drone_agent "
                            "folder in Setup (the folder with run_mission.py)")
    key = str(d)
    if _loaded.get("dir") != key:
        if key not in sys.path:
            sys.path.insert(0, key)
        for name in [m for m in sys.modules if m == "drone_agent"
                     or m.startswith("drone_agent.")]:
            del sys.modules[name]
        try:
            planner = importlib.import_module("drone_agent.planner")
            skills = importlib.import_module("drone_agent.skills")
        except Exception as e:  # missing dependency, wrong folder, ...
            return None, None, f"could not import drone_agent from {d}: {e!r}"
        version = getattr(importlib.import_module("drone_agent"),
                          "__version__", "?")
        _loaded.update(dir=key, planner=planner, catalogue=skills.catalogue,
                       version=version)
    return _loaded["planner"], _loaded["catalogue"], f"drone_agent {_loaded['version']} at {key}"


def open_vocabulary(planner: Any) -> bool:
    """drone_agent 0.42+: the planner takes what the camera always looks for
    (always=) and lets a plan name any other object. Before, --classes was
    the only thing a plan could look for."""
    try:
        return "always" in inspect.signature(planner.Planner).parameters
    except (AttributeError, TypeError, ValueError):
        return False


def approach_steps(catalogue: Any) -> bool:
    """drone_agent 0.43+: the operator chooses the size and number of the
    approach's steps. An older run_mission.py does not know the flags and
    exits ("unrecognized arguments")."""
    try:
        return "step_m" in catalogue()["approach"]["schema"]["properties"]
    except Exception:  # no such skill, another shape, nothing loaded
        return False


def info() -> Dict[str, Any]:
    planner, catalogue, msg = load()
    return {"found": planner is not None, "message": msg,
            "dir": _loaded.get("dir"), "version": _loaded.get("version"),
            "open_vocabulary": planner is not None and open_vocabulary(planner),
            "approach_steps": approach_steps(catalogue)}


# ───────────────────────── the stack's Python
import json as _json
import os as _os
import subprocess as _sp
import time as _time

# Values that mean "find it for me" ("python3" was the old default).
_AUTO = {"", "auto", "python3", "python"}
_checks: Dict[str, Dict[str, Any]] = {}

_CHECK = r'''
import json, sys
out = {"python": sys.executable, "version": sys.version.split()[0], "modules": {}}
for name, stmt in [("numpy", "import numpy as m"), ("pymavlink", "import pymavlink as m"),
                   ("cv2", "import cv2 as m"), ("torch", "import torch as m"),
                   ("ultralytics", "import ultralytics as m\nfrom ultralytics import YOLOE")]:
    try:
        ns = {}
        exec(stmt, ns)
        out["modules"][name] = {"ok": True, "version": str(getattr(ns["m"], "__version__", "?"))}
    except Exception as e:
        out["modules"][name] = {"ok": False, "error": f"{type(e).__name__}: {e}"}
print(json.dumps(out))
'''


def stack_python() -> Tuple[str, str]:
    """The interpreter for run_mission.py, and how it was chosen. It must be
    the one with the stack's packages (ultralytics, torch, ...), which is
    usually not the dashboard's own."""
    explicit = (SETTINGS.get()["mission"].get("python") or "").strip()
    if explicit not in _AUTO:
        return str(Path(explicit).expanduser()), "set in Setup"
    d = agent_dir()
    if d is not None:
        for base in (d, d.parent):
            for venv in (".venv", "venv", "env"):
                for exe in ("bin/python3", "bin/python", "Scripts/python.exe"):
                    p = base / venv / exe
                    if p.exists():
                        return str(p), f"virtual environment {base / venv}"
    return sys.executable, "the dashboard's own Python"


def check_stack(refresh: bool = False) -> Dict[str, Any]:
    """Import what the stack needs in the stack's Python. Successful results
    are cached per interpreter; failures are checked again every time."""
    py, how = stack_python()
    if not refresh and py in _checks:
        return _checks[py]
    data: Dict[str, Any] = {}
    try:
        r = _sp.run([py, "-c", _CHECK], capture_output=True, text=True, timeout=180,
                    cwd=str(agent_dir() or Path.cwd()))
        lines = [l for l in r.stdout.strip().splitlines() if l.startswith("{")]
        data = _json.loads(lines[-1]) if lines else {
            "error": f"{py} did not answer: {(r.stderr or r.stdout).strip()[-400:]}"}
    except FileNotFoundError:
        data = {"error": f"{py} does not exist"}
    except _sp.TimeoutExpired:
        data = {"error": f"{py} took longer than 180 s to import the packages"}
    except (OSError, ValueError) as e:
        data = {"error": f"could not run {py}: {e}"}
    mods = data.get("modules", {})
    ok = lambda k: bool(mods.get(k, {}).get("ok"))
    data.update(python=py, how=how, checked=_time.time(),
                core_ok=ok("numpy") and ok("pymavlink"),
                perception_ok=ok("cv2") and ok("ultralytics"))
    if data["core_ok"] and data["perception_ok"]:
        _checks[py] = data
    return data


def intrinsics_size() -> Optional[Tuple[int, int, str]]:
    """(width, height, file name) the camera was calibrated at, if readable."""
    rel = (SETTINGS.get()["mission"].get("intrinsics") or "").strip()
    if not rel:
        return None
    p = Path(rel).expanduser()
    if not p.is_absolute():
        d = agent_dir()
        if d is None:
            return None
        p = d / p
    try:
        d = _json.loads(p.read_text())
        return int(d["width_px"]), int(d["height_px"]), p.name
    except (OSError, ValueError, KeyError, TypeError):
        return None
