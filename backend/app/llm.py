"""LLM configuration test and natural-language planning.

Planning goes through drone_agent's Planner (same prompt, same JSON checks,
same repair loop as run_mission.py --instruction). The checked reply is kept
so the mission runner can replay it verbatim: what the operator approves is
exactly what flies."""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
import uuid
from typing import Any, Dict, List, Optional

from . import agent
from .settings import SETTINGS, SIM

# plans waiting for the operator, by id
PLANS: Dict[str, Dict[str, Any]] = {}


def _get(url: str, key: str, timeout: float) -> Any:
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}"} if key else {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def test_connection(url: str, model: str, api_key: str = "",
                    chat: bool = True) -> Dict[str, Any]:
    """GET {url}/models, then (optionally) a one-word chat to prove the model
    loads and answers."""
    url = url.rstrip("/")
    out: Dict[str, Any] = {"ok": False, "url": url, "model": model,
                           "models": [], "model_found": False}
    t0 = time.monotonic()
    try:
        got = _get(f"{url}/models", api_key, 10)
        rows = got.get("data", got.get("models", [])) if isinstance(got, dict) else got
        out["models"] = sorted({(r.get("id") or r.get("name")) if isinstance(r, dict)
                                else str(r) for r in rows} - {None})
        out["model_found"] = model in out["models"]
        out["list_ms"] = round((time.monotonic() - t0) * 1000)
    except urllib.error.HTTPError as e:
        out["error"] = f"{url}/models answered HTTP {e.code}"
        return out
    except Exception as e:
        out["error"] = (f"could not reach {url}/models ({e.__class__.__name__}: {e}). "
                        f"Is the server running, and does the address end in /v1?")
        return out
    if not out["model_found"]:
        out["error"] = (f"the server is up, but has no model named '{model}'. "
                        f"Pick one of the listed models (Ollama: ollama pull {model}).")
        return out
    if chat:
        body = {"model": model, "temperature": 0, "max_tokens": 512,
                "messages": [{"role": "user", "content": "Reply with the single word: ready"}]}
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        req = urllib.request.Request(f"{url}/chat/completions",
                                     data=json.dumps(body).encode(), headers=headers)
        t1 = time.monotonic()
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                reply = json.loads(r.read().decode())
            text = (reply["choices"][0]["message"].get("content") or "").strip()
            out["chat_ms"] = round((time.monotonic() - t1) * 1000)
            out["reply"] = text[:80]
        except Exception as e:
            out["error"] = f"the model is listed but did not answer a test message: {e}"
            return out
    out["ok"] = True
    return out


def _classes(m: Dict[str, Any]) -> Optional[List[str]]:
    cs = [c.strip().lower() for c in (m.get("classes") or "").split(",") if c.strip()]
    return cs or None


def _sim_plan(instruction: str) -> Dict[str, Any]:
    """Simulator only: a fixed, valid plan when no model is reachable."""
    target = "person"
    for c in _classes(SETTINGS.get()["mission"]) or ["person"]:
        if c in instruction.lower():
            target = c
    steps = [
        {"skill": "rotate_search", "params": {"total_deg": 360, "target_class": target},
         "why": f"find a {target}"},
        {"skill": "face_target", "params": {"target_class": target},
         "why": f"point the nose at the {target}"},
        {"skill": "approach", "params": {"target_class": target, "standoff_m": 2.0},
         "why": "get closer, not nearer than 2 m"},
    ]
    reply = json.dumps({"understood": f"Search for a {target} and approach to 2 m",
                        "steps": steps})
    return {"instruction": instruction, "ok": True, "steps": steps,
            "understood": f"Search for a {target} and approach to 2 m",
            "cannot_do": "", "errors": [], "attempts": 1, "latency_s": 0.4,
            "model": "simulator (no LLM)", "est_duration_s": 45.0, "raw": [reply]}


def plan(instruction: str) -> Dict[str, Any]:
    s = SETTINGS.get()
    llm_cfg, m = s["llm"], s["mission"]
    planner_mod, catalogue, msg = agent.load()
    if planner_mod is None:
        if SIM:
            res = _sim_plan(instruction)
        else:
            raise RuntimeError(msg)
    else:
        llm = planner_mod.OpenAICompatLLM(
            llm_cfg["url"], llm_cfg["model"], api_key=llm_cfg.get("api_key", ""),
            timeout_s=float(llm_cfg.get("timeout_s", 120)),
            json_mode=bool(llm_cfg.get("json_mode")),
            max_tokens=int(llm_cfg.get("max_tokens", 4096)),
            no_think=bool(llm_cfg.get("no_think")))
        try:
            res = _planner(planner_mod, catalogue, llm, m).plan(instruction).to_log()
        except planner_mod.LLMError as e:
            if SIM:
                res = _sim_plan(instruction)
                res["note"] = f"LLM unreachable ({e}); simulator plan shown"
            else:
                raise RuntimeError(str(e))
    return _keep(res, m)


def _planner(planner_mod: Any, catalogue: Any, llm: Any, m: Dict[str, Any]) -> Any:
    classes = _classes(m)
    if agent.open_vocabulary(planner_mod) and not (m.get("only_classes") and classes):
        # drone_agent 0.42+: the plan may name any object; Setup's classes
        # are what the camera looks for anyway
        return planner_mod.Planner(llm, catalogue(), float(m["alt_max"]),
                                   always=classes or [])
    # a fixed list, and the plan may name nothing else (before 0.42,
    # or Setup's "only these")
    return planner_mod.Planner(llm, catalogue(), float(m["alt_max"]), classes)


class _FixedReply:
    """Stands in for the model with a reply written in advance, so the
    stack's planner checks it exactly as it checks a model's."""

    def __init__(self, reply: str, label: str) -> None:
        self.reply, self.model = reply, label
        self.max_tokens, self.last_finish, self.last_usage = None, "stop", {}

    def chat(self, messages: List[Dict[str, str]]) -> str:
        return self.reply


def plan_fixed(instruction: str, understood: str, steps: List[Dict[str, Any]],
               label: str) -> Dict[str, Any]:
    """A plan written in advance (camera missions), checked by the stack's
    planner like a model's reply and then waiting for approval like one."""
    m = SETTINGS.get()["mission"]
    reply = json.dumps({"understood": understood, "steps": steps, "cannot_do": ""})
    planner_mod, catalogue, msg = agent.load()
    if planner_mod is None:
        if not SIM:
            raise RuntimeError(msg)
        res = {"instruction": instruction, "ok": True, "steps": steps,
               "understood": understood, "cannot_do": "", "errors": [],
               "latency_s": 0.0, "est_duration_s": 45.0}
    else:
        res = _planner(planner_mod, catalogue, _FixedReply(reply, label), m).plan(instruction).to_log()
    # a failed check would be repaired with the same reply: one try is the truth
    res.update(attempts=1, raw=[reply], model=label, llm_label=label)
    return _keep(res, m)


def _keep(res: Dict[str, Any], m: Dict[str, Any]) -> Dict[str, Any]:
    pid = uuid.uuid4().hex[:12]
    targets = sorted({st["params"].get("target_class") for st in res.get("steps", [])
                      if st["params"].get("target_class")})
    # what the camera looks for besides the plan's targets (drone_agent 0.42+
    # logs it with the plan; before, the plan could look for nothing else)
    cam = res.get("camera") or {}
    watches = [c for c in (cam.get("always") or []) if c not in targets]
    warnings = []
    if targets and m.get("perception") == "none":
        warnings.append(f"The plan looks for {targets} but perception is off "
                        f"(Setup > Mission). The stack will refuse to fly it.")
    res.update(id=pid, created=time.time(), targets=targets, watches=watches,
               warnings=warnings,
               flyable=bool(res.get("ok") and res.get("steps")),
               # the reply that passed the checks, replayed by the mission runner
               approved_reply=(res.get("raw") or [""])[-1])
    PLANS[pid] = res
    return res
