"""Dashboard settings: defaults, environment overrides, and a JSON file so
the choices made in the UI survive a restart."""
from __future__ import annotations

import copy
import json
import math
import os
import threading
from pathlib import Path
from typing import Any, Callable, Dict, Optional

SETTINGS_FILE = Path(os.environ.get(
    "DASHBOARD_SETTINGS", Path(__file__).resolve().parent.parent / "settings.json"))

SIM = os.environ.get("DRONE_SIM", "0").lower() in ("1", "true", "yes")

DEFAULTS: Dict[str, Any] = {
    "llm": {
        "url": os.environ.get("DRONE_LLM_URL", "http://localhost:11434/v1"),
        "model": os.environ.get("DRONE_LLM_MODEL", "gpt-oss:20b"),
        "api_key": os.environ.get("DRONE_LLM_KEY", ""),
        "timeout_s": 120,
        "max_tokens": 4096,
        "no_think": False,
        "json_mode": False,
    },
    "camera": {
        "os": "auto",            # auto | macos | linux | windows
        "index": None,           # the number passed to --camera
        # open the camera at the size the intrinsics file was calibrated at
        # (Flight stack > Intrinsics); width/height are used when this is off
        "size_from_intrinsics": True,
        "width": 720,
        "height": 576,
        "jpeg_quality": 80,
    },
    "mission": {
        # folder that holds run_mission.py and drone_agent/
        "drone_agent_dir": os.environ.get("DRONE_AGENT_DIR", ""),
        # "" = auto: a .venv next to the stack, else the dashboard's own Python
        "python": os.environ.get("DRONE_PYTHON", ""),
        # the drone profile in use (Setup > Drones); choosing one copies its
        # airframe, intrinsics, alt_max and forward_rf into the four below
        "drone": "3-5in",
        "airframe": "3.5in-cinewhoop",
        "alt_max": 1.2,
        "forward_rf": False,      # --forward-rf: the forward MT-15 is fitted
        "perception": "yoloe",    # yoloe | none
        # dashboard: the dashboard keeps the camera and hands frames to the
        #            mission's detector (live feed stays on screen)
        # device:    the dashboard releases the camera and the mission opens it
        "camera_source": "dashboard",
        "intrinsics": "camera_3inchDrone.json",
        # what the camera always looks for (--classes). With drone_agent
        # 0.42+ a plan may name any other object as well, and the detector
        # is given these plus the plan's; only_classes keeps the plan to
        # these (--only-classes, how --classes worked before 0.42).
        "classes": "person,chair",
        "only_classes": False,
        "target_class": "person",
        "target_height": 1.73,
        "device": "",             # "" (CPU) | cuda | mps
        # how the approach steps (drone_agent 0.43+: --approach-step,
        # --approach-max-steps, --approach-max-travel). None = not set: the
        # stack's own default, 0.4 m / 12 / 3.0 m. 0 steps or 0 m of travel
        # = no limit (the geofence still applies).
        "approach_step_m": None,
        "approach_max_steps": None,
        "approach_max_travel_m": None,
        "extra_args": "",
    },
    # one entry per aircraft; Setup > Drones adds, edits and deletes them
    "drones": [
        {"id": "3-5in", "name": "3.5″ cinewhoop", "airframe": "3.5in-cinewhoop",
         "intrinsics": "camera_3inchDrone.json", "alt_max": 1.2, "forward_rf": False, "notes": ""},
        {"id": "2-2in", "name": "2.2″ cinewhoop", "airframe": "2.2in-cinewhoop",
         "intrinsics": "camera.json", "alt_max": 1.2, "forward_rf": False, "notes": ""},
    ],
    "params": {
        # ArduPilot's own parameter definitions (apm.pdef.xml), which ship
        # with every firmware build and describe all ~1100 parameters. Left
        # empty the Params tab uses its built-in descriptions; nothing is
        # ever downloaded.
        "pdef_file": os.environ.get("DRONE_PDEF", ""),
    },
    "link": {
        "listen": "0.0.0.0:14550",   # where the ELRS backpack sends MAVLink
        "mission_port": 14560,       # local port the mission process listens on
        "request_streams": True,     # ask the FC for telemetry when idle
    },
    "voice": {
        "engine": "auto",            # auto | openai | whisper | browser
        "stt_url": os.environ.get("DRONE_STT_URL", ""),  # OpenAI-compatible /v1
        "stt_model": "whisper-1",
        "whisper_model": "base",     # faster-whisper model name
        "language": "en",
    },
}

SECRET_KEYS = {("llm", "api_key")}


def _number(v: Any) -> Optional[float]:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return v


def check_approach(mission: Dict[str, Any]) -> Dict[str, Any]:
    """The approach step settings in `mission`, checked; only the ones that
    are there. Empty becomes None. Raises ValueError for a value that
    run_mission.py would refuse: it exits before anything starts, with
    nothing the mission panel could show."""
    out: Dict[str, Any] = {}
    for key, ok, msg in (
            ("approach_step_m", lambda n: 0.2 <= n <= 3.0,
             "the longest approach step must be between 0.2 and 3.0 m"),
            ("approach_max_steps", lambda n: n >= 0 and n == int(n),
             "the most approach steps must be a whole number, 0 (no limit) or more"),
            ("approach_max_travel_m", lambda n: n >= 0,
             "the most approach travel must be 0 (no limit) or more metres")):
        if key not in mission:
            continue
        v = mission[key]
        if v is None or v == "":
            out[key] = None
            continue
        n = _number(v)
        if n is None or not ok(n):
            raise ValueError(f"{msg} (got {v})")
        out[key] = int(n) if key == "approach_max_steps" else n
    return out


def _merge(base: Dict[str, Any], over: Dict[str, Any]) -> Dict[str, Any]:
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        elif k in out or not isinstance(base, dict):
            out[k] = v
    return out


class Settings:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        stored: Dict[str, Any] = {}
        if SETTINGS_FILE.exists():
            try:
                stored = json.loads(SETTINGS_FILE.read_text())
            except (OSError, json.JSONDecodeError):
                stored = {}
        self._data = _merge(DEFAULTS, stored)
        # settings saved before drone profiles existed: pick the profile that
        # matches what was in use, or none
        if "drone" not in (stored.get("mission") or {}) and stored.get("mission"):
            m = self._data["mission"]
            m["drone"] = next((d["id"] for d in self._data["drones"]
                               if d["airframe"] == m.get("airframe")
                               and d["intrinsics"] == m.get("intrinsics")), None)

    def get(self) -> Dict[str, Any]:
        with self._lock:
            return copy.deepcopy(self._data)

    def public(self) -> Dict[str, Any]:
        """Settings for the browser: secrets are replaced by a flag."""
        d = self.get()
        for sec, key in SECRET_KEYS:
            d[sec][f"{key}_set"] = bool(d[sec].get(key))
            d[sec][key] = ""
        return d

    def update(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            # an empty secret from the browser means "keep the stored one"
            for sec, key in SECRET_KEYS:
                if sec in patch and not patch[sec].get(key):
                    patch[sec].pop(key, None)
            self._data = _merge(self._data, patch)
            self._save()
            return copy.deepcopy(self._data)

    def mutate(self, fn: Callable[[Dict[str, Any]], None]) -> Dict[str, Any]:
        """Read-modify-write under the lock (lists, e.g. the drones). fn
        changes a copy; if it raises, nothing is changed."""
        with self._lock:
            data = copy.deepcopy(self._data)
            fn(data)
            self._data = data
            self._save()
            return copy.deepcopy(self._data)

    def _save(self) -> None:
        try:
            SETTINGS_FILE.write_text(json.dumps(self._data, indent=2, ensure_ascii=False))
        except OSError:
            pass


SETTINGS = Settings()
