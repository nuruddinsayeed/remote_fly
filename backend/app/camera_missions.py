"""Camera missions: fixed plans that look for an object with the camera.

No model writes them, but they are planned like any instruction: the stack's
planner checks the fixed reply (llm.plan_fixed), and the plan waits for the
operator's approval in the plan review. Approving flies it through
run_mission.py exactly like a planned mission. Landing is automatic.

To add one, add an object to TARGETS. drone_agent 0.42+ can look for any
object; before 0.42 (or with Setup's "only these") only Setup's classes.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from . import agent

LLM_LABEL = "camera mission (no LLM)"
STANDOFF_M = 1.5

# id: (what the camera looks for, how a person says it)
TARGETS: Dict[str, tuple] = {
    "person": ("person", "a person"),
    "drone": ("drone", "a drone"),
    "chair": ("chair", "a chair"),
    "backpack": ("backpack", "a backpack"),
    "bottle": ("bottle", "a bottle"),
    "laptop": ("laptop", "a laptop"),
}


def mission(mid: str) -> Dict[str, Any]:
    cls, name = TARGETS[mid]                      # KeyError: unknown
    label = f"Find {name}, land {STANDOFF_M:g} m away"
    return {
        "id": mid, "target": cls, "label": label,
        "instruction": f"[camera mission] {label}",
        "understood": f"Search for {name}, face it, approach to "
                      f"{STANDOFF_M:g} m, then land",
        "steps": [
            {"skill": "rotate_search", "params": {"total_deg": 360, "target_class": cls},
             "why": f"find {name}"},
            {"skill": "face_target", "params": {"target_class": cls},
             "why": f"point the nose at the {cls}"},
            {"skill": "approach", "params": {"target_class": cls, "standoff_m": STANDOFF_M},
             "why": f"get closer, stop {STANDOFF_M:g} m away"},
        ],
    }


def _allowed(m: Dict[str, Any]) -> Optional[List[str]]:
    """The only objects a plan may name, or None when it may name any."""
    planner, _, _ = agent.load()
    classes = [c.strip().lower() for c in (m.get("classes") or "").split(",") if c.strip()]
    if planner is not None and agent.open_vocabulary(planner) and not (m.get("only_classes") and classes):
        return None
    return classes


def unavailable(mid: str, m: Dict[str, Any]) -> str:
    if m.get("perception") == "none":
        return "perception is off (Setup > Mission)"
    allowed = _allowed(m)
    if allowed is not None and TARGETS[mid][0] not in allowed:
        return f"not in Setup's classes ({', '.join(allowed) or 'none'})"
    return ""


def catalogue(m: Dict[str, Any]) -> List[Dict[str, Any]]:
    out = []
    for mid in TARGETS:
        why = unavailable(mid, m)
        q = mission(mid)
        out.append({"id": mid, "label": q["label"], "target": q["target"],
                    "available": not why, "reason": why})
    return out
