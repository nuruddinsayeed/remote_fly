"""Drone profiles: the per-aircraft values run_mission.py needs.

Each profile holds what differs between the aircraft that share the stack:
the airframe label written into the flight log (--airframe), the camera
calibration (--intrinsics), the altitude limit (--alt-max) and whether the
forward MT-15 is fitted (--forward-rf). Choosing a profile in Setup copies
those four into the mission settings, which is what every flight uses.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import agent
from .settings import SETTINGS

APPLIED = ("airframe", "intrinsics", "alt_max", "forward_rf")   # copied into mission
ALT_RANGE = (0.5, 3.0)                                          # metres, indoors


class DroneError(ValueError):
    """Bad input: the message is shown to the operator as it is."""


class NotFound(KeyError):
    pass


def _slug(name: str, taken: set) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:24] or "drone"
    out, k = base, 2
    while out in taken:
        out, k = f"{base}-{k}", k + 1
    return out


def clean(body: Dict[str, Any], others: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Validate a profile from the browser; raises DroneError."""
    name = str(body.get("name") or "").strip()
    if not name:
        raise DroneError("Give the drone a name.")
    if len(name) > 40:
        raise DroneError("Keep the name under 40 characters.")
    if any(o["name"].strip().lower() == name.lower() for o in others):
        raise DroneError(f"There is already a drone called “{name}”.")
    airframe = str(body.get("airframe") or "").strip()
    if not airframe:
        raise DroneError("The airframe label is needed: it goes into every flight log.")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]{0,39}", airframe):
        raise DroneError("Airframe: letters, digits, dots, dashes and underscores, no spaces "
                         "(e.g. 3.5in-cinewhoop).")
    intr = str(body.get("intrinsics") or "").strip()
    if intr and (intr.startswith("-") or not intr.lower().endswith(".json")):
        raise DroneError("The camera file must be a .json file (e.g. camera_3inchDrone.json).")
    try:
        alt = float(body.get("alt_max"))
    except (TypeError, ValueError):
        raise DroneError("Altitude limit: give a number in metres.") from None
    if not ALT_RANGE[0] <= alt <= ALT_RANGE[1]:
        raise DroneError(f"Altitude limit: between {ALT_RANGE[0]:g} and {ALT_RANGE[1]:g} m.")
    return {"name": name, "airframe": airframe, "intrinsics": intr, "alt_max": round(alt, 2),
            "forward_rf": bool(body.get("forward_rf")),
            "notes": str(body.get("notes") or "").strip()[:200]}


def _index(drones: List[Dict[str, Any]], drone_id: str) -> int:
    for i, d in enumerate(drones):
        if d["id"] == drone_id:
            return i
    raise NotFound(drone_id)


def _apply(data: Dict[str, Any], profile: Dict[str, Any]) -> None:
    data["mission"]["drone"] = profile["id"]
    for k in APPLIED:
        data["mission"][k] = profile[k]


def create(body: Dict[str, Any]) -> str:
    new: Dict[str, Any] = {}

    def fn(data: Dict[str, Any]) -> None:
        drones = data["drones"]
        p = clean(body, drones)
        p["id"] = _slug(p["name"], {d["id"] for d in drones})
        drones.append(p)
        new.update(p)
        if not data["mission"].get("drone"):      # the first one is used at once
            _apply(data, p)
    SETTINGS.mutate(fn)
    return new["id"]


def update(drone_id: str, body: Dict[str, Any]) -> None:
    def fn(data: Dict[str, Any]) -> None:
        drones = data["drones"]
        i = _index(drones, drone_id)
        p = clean(body, [d for d in drones if d["id"] != drone_id])
        p["id"] = drone_id
        drones[i] = p
        if data["mission"].get("drone") == drone_id:
            _apply(data, p)
    SETTINGS.mutate(fn)


def delete(drone_id: str) -> None:
    def fn(data: Dict[str, Any]) -> None:
        drones = data["drones"]
        drones.pop(_index(drones, drone_id))
        if data["mission"].get("drone") == drone_id:
            data["mission"]["drone"] = None       # the values in use stay
    SETTINGS.mutate(fn)


def select(drone_id: str) -> None:
    def fn(data: Dict[str, Any]) -> None:
        _apply(data, data["drones"][_index(data["drones"], drone_id)])
    SETTINGS.mutate(fn)


def selected_id() -> Optional[str]:
    return SETTINGS.get()["mission"].get("drone")


# ───────────── camera calibration files
def _resolve(rel: str) -> Optional[Path]:
    p = Path(rel).expanduser()
    if p.is_absolute():
        return p
    d = agent.agent_dir()
    return d / p if d is not None else None


def intrinsics_info(rel: str) -> Dict[str, Any]:
    """What the dashboard can tell about a calibration file: its size,
    model and tilt. Never its contents."""
    rel = (rel or "").strip()
    if not rel:
        return {"ok": False, "empty": True,
                "error": "no file: the stack would assume a field of view"}
    p = _resolve(rel)
    if p is None:
        return {"ok": False, "error": "set the drone_agent folder first (Flight stack)"}
    if not p.is_file():
        return {"ok": False, "error": f"not found in {p.parent}"}
    try:
        if p.stat().st_size > 1_000_000:
            return {"ok": False, "error": "too large to be a calibration file"}
        d = json.loads(p.read_text())
    except (OSError, ValueError):
        return {"ok": False, "error": "not readable as JSON"}
    if not isinstance(d, dict) or "fx" not in d:
        return {"ok": False, "error": "not a camera calibration (it has no fx)"}
    out = {"ok": True, "file": rel, "width_px": d.get("width_px"), "height_px": d.get("height_px"),
           "model": d.get("model", "pinhole"), "tilt_up_deg": d.get("tilt_up_deg", 0.0),
           "reproj_err_px": d.get("reproj_err_px"), "boresight": bool(d.get("boresight")),
           "note": str(d.get("note") or "")[:160]}
    if not out["width_px"] or not out["height_px"]:
        out["warning"] = "no width_px/height_px: the camera cannot be opened at the calibrated size"
    return out


def list_intrinsics() -> List[Dict[str, Any]]:
    """Calibration files in the drone_agent folder and one level below."""
    d = agent.agent_dir()
    if d is None:
        return []
    out: List[Dict[str, Any]] = []
    for p in sorted(list(d.glob("*.json")) + list(d.glob("*/*.json"))):
        if p.parent.name in ("logs", "node_modules", ".venv", "venv") or len(out) >= 50:
            continue
        try:
            if p.stat().st_size > 1_000_000:
                continue
            j = json.loads(p.read_text())
        except (OSError, ValueError):
            continue
        if isinstance(j, dict) and "fx" in j and ("width_px" in j or "model" in j):
            out.append({"file": str(p.relative_to(d)), "width_px": j.get("width_px"),
                        "height_px": j.get("height_px"), "model": j.get("model", "pinhole")})
    return out


def overview() -> Dict[str, Any]:
    s = SETTINGS.get()
    drones = [dict(x, check=intrinsics_info(x.get("intrinsics", ""))) for x in s["drones"]]
    m = s["mission"]
    return {"drones": drones, "selected": m.get("drone"), "files": list_intrinsics(),
            "in_use": {k: m.get(k) for k in APPLIED}, "alt_range": list(ALT_RANGE)}
