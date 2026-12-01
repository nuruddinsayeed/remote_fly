"""Quick missions: fixed plans that need no LLM and no camera.

The flying ones go through run_mission.py exactly like an approved LLM plan:
the fixed reply is replayed to the stack's planner, which checks it with its
own validator, and the stack's pre-flight checks, envelope and landing logic
apply. Only the arm check is run by the dashboard itself (the stack always
takes off), with the flight controller's own pre-arm checks.

To add one, add an entry below. Steps use the stack's skills and their
parameters (run_mission.py --list).
"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any, Dict, List

QUICK: Dict[str, Dict[str, Any]] = {
    "arm_check": {
        "label": "Arm check (no takeoff)",
        "summary": "Arms the motors for 5 s at idle, then disarms. Nothing takes off.",
        "kind": "arm",
        "idle_s": 5.0,
    },
    "hover_1m": {
        "label": "Hover at 1 m",
        "summary": "Takes off to 1.0 m, holds position for 10 s, then lands.",
        "kind": "stack",
        "takeoff_m": 1.0,
        "steps": [
            {"skill": "hover", "params": {"duration_s": 10}, "why": "hold position at 1 m"},
        ],
    },
    "hover_turn_360": {
        "label": "Hover at 1 m and turn 360°",
        "summary": "Takes off to 1.0 m, hovers 3 s, turns a full circle on the spot "
                   "(the stack's yaw rate, about 20°/s), hovers 3 s, then lands.",
        "kind": "stack",
        "takeoff_m": 1.0,
        "steps": [
            {"skill": "hover", "params": {"duration_s": 3}, "why": "settle at 1 m"},
            {"skill": "rotate_search", "params": {"total_deg": 360}, "why": "turn a full circle on the spot"},
            {"skill": "hover", "params": {"duration_s": 3}, "why": "hold before landing"},
        ],
    },
}

LLM_LABEL = "quick mission (no LLM)"


def outline(q: Dict[str, Any]) -> List[str]:
    from .mission import describe
    if q["kind"] == "arm":
        return ["Arm", f"Idle {q['idle_s']:g} s, props spinning", "Disarm"]
    return ([f"Take off to {q['takeoff_m']:.1f} m"] + [describe(s) for s in q["steps"]] + ["Land"])


def unavailable(q: Dict[str, Any], alt_max: float) -> str:
    need = q.get("takeoff_m")
    if need is not None and alt_max < need:
        return (f"needs an altitude limit of at least {need:.1f} m "
                f"(this drone's is {alt_max:g} m: Setup > Drones)")
    return ""


def catalogue(alt_max: float) -> List[Dict[str, Any]]:
    out = []
    for qid, q in QUICK.items():
        why = unavailable(q, alt_max)
        out.append({"id": qid, "label": q["label"], "summary": q["summary"], "kind": q["kind"],
                    "outline": outline(q), "available": not why, "reason": why})
    return out


def _step_s(step: Dict[str, Any]) -> float:
    """Seconds a step takes, as the stack's planner estimates it."""
    p = step["params"]
    if step["skill"] == "rotate_search":    # 45° legs at 20°/s, 2.75 s per leg to settle
        deg = float(p.get("total_deg", 360))
        return deg / float(p.get("rate_dps", 20)) + deg / float(p.get("leg_deg", 45)) * 2.75
    return float(p.get("duration_s", 5))


def plan_for(qid: str) -> Dict[str, Any]:
    """A plan in the same shape as an approved LLM plan."""
    q = QUICK[qid]
    steps = [dict(s) for s in q.get("steps", [])]
    reply = json.dumps({"understood": q["summary"], "steps": steps, "cannot_do": ""})
    est = sum(_step_s(s) for s in steps)
    return {"id": uuid.uuid4().hex[:12], "created": time.time(),
            "instruction": f"[quick mission] {q['label']}", "understood": q["summary"],
            "ok": True, "steps": steps, "cannot_do": "", "errors": [], "attempts": 0,
            "latency_s": None, "model": LLM_LABEL, "llm_label": LLM_LABEL,
            # take-off and landing add about 20 s; the arm check never flies
            "est_duration_s": est + 20 if q["kind"] == "stack" else None,
            "raw": [reply], "approved_reply": reply, "flyable": True, "targets": [], "warnings": [],
            "perception": "none",
            "quick": {"id": qid, "kind": q["kind"], "label": q["label"],
                      "takeoff_m": q.get("takeoff_m"), "idle_s": q.get("idle_s")}}
