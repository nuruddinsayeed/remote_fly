"""Camera calibration from the dashboard (Setup → Drones → Calibrate camera).

The numbers come from the stack's own tools/calibrate_camera.py, loaded from
the drone_agent folder: its board finder, its still-board gate, its fit of
both lens models with outlier views dropped, and its straightness test. A
file made here is the file the command line would have made from the same
views. What this module adds is the part the command line did with a
preview window and the keyboard: taking views from the camera the dashboard
already has open, telling the browser what it sees, and writing the result
where the drone's profile can use it.

One session at a time, held here; the browser follows it over the `camcal`
channel of /ws and can leave and come back.
"""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import math
import re
import shutil
import statistics as st
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

try:
    import cv2
except ImportError:
    cv2 = None

from . import agent, drones
from .bus import BUS
from .cameras import CAMERA
from .settings import SETTINGS, SIM

# What the dashboard needs from tools/calibrate_camera.py. ViewGate arrived
# in drone_agent 0.16.2; older stacks are refused with that said.
NEEDED = ("find_board", "prepare", "board_objp", "corner_centroid", "ViewGate",
          "calibrate_from_points", "_collinearity", "CameraIntrinsics")
TARGET_VIEWS = 20          # the command line's --max-views
MIN_VIEWS = 6              # it refuses to fit on fewer
VERIFY_VIEWS = 6           # what `verify` captures
HEAVY_EVERY = 3            # its --search-every: the exhaustive search on every 3rd frame
PUBLISH_S = 0.15           # the browser's overlay, at about 7 Hz
GRID = 3                   # coverage cells across and down
FILE_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.json")


class CalError(RuntimeError):
    """Refused: the message is shown to the operator as it is."""


# ───────────────────────── the stack's tools
_tools: Dict[str, Any] = {}


def _load_file(name: str) -> Any:
    d = agent.agent_dir()
    if d is None:
        raise CalError("Set the drone_agent folder first (Setup → Flight stack).")
    agent.load()                    # puts the stack on sys.path
    p = d / "tools" / f"{name}.py"
    if not p.is_file():
        raise CalError(f"{p} is missing from this drone_agent folder.")
    key = (str(p), p.stat().st_mtime)
    if _tools.get(name, {}).get("key") != key:
        spec = importlib.util.spec_from_file_location(f"_stack_{name}", p)
        mod = importlib.util.module_from_spec(spec)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                spec.loader.exec_module(mod)
        except SystemExit:
            raise CalError(f"{p.name} needs opencv-python in the dashboard's Python.") from None
        except Exception as e:
            raise CalError(f"Could not load {p.name}: {e!r}") from None
        _tools[name] = {"key": key, "mod": mod}
    return _tools[name]["mod"]


def tools() -> Any:
    if cv2 is None:
        raise CalError("opencv-python is not installed in the dashboard's Python.")
    mod = _load_file("calibrate_camera")
    missing = [n for n in NEEDED if not hasattr(mod, n)]
    if missing:
        ver = agent.info().get("version") or "this version"
        raise CalError(f"drone_agent {ver} is too old to calibrate from here (its calibrate_camera.py "
                       f"has no {', '.join(missing)}). Use 0.16.2 or newer.")
    return mod


def tools_status() -> Dict[str, Any]:
    try:
        tools()
        return {"ok": True, "version": agent.info().get("version"), "dir": str(agent.agent_dir())}
    except CalError as e:
        return {"ok": False, "error": str(e)}


# ───────────────────────── files
def default_file(name: str) -> str:
    """camera_<drone name>.json: "3.5″ cinewhoop" -> camera_3.5in_cinewhoop.json"""
    s = re.sub(r"[″\"]", "in", name.strip().lower())
    s = re.sub(r"[^a-z0-9.]+", "_", s).strip("_.") or "drone"
    return f"camera_{s[:60]}.json"


def _read_cal(rel: str) -> Optional[Dict[str, Any]]:
    p = drones._resolve(rel) if rel else None
    if p is None or not p.is_file():
        return None
    try:
        d = json.loads(p.read_text())
    except (OSError, ValueError):
        return None
    return d if isinstance(d, dict) and "fx" in d else None


def _profile(drone_id: str) -> Dict[str, Any]:
    for d in SETTINGS.get()["drones"]:
        if d["id"] == drone_id:
            return d
    raise CalError("No such drone (it may have been deleted).")


def _describe(mod: Any, raw: Dict[str, Any]) -> Dict[str, Any]:
    """What a calibration file says about the lens, for comparing."""
    out = {"model": raw.get("model", "pinhole"), "width_px": raw.get("width_px"),
           "height_px": raw.get("height_px"), "reproj_err_px": raw.get("reproj_err_px"),
           "tilt_up_deg": raw.get("tilt_up_deg") or 0.0, "boresight": bool(raw.get("boresight")),
           "note": str(raw.get("note") or "")[:200], "hfov_deg": None}
    try:
        fields = set(mod.CameraIntrinsics.__dataclass_fields__)
        intr = mod.CameraIntrinsics(**{k: v for k, v in raw.items() if k in fields})
        out["hfov_deg"] = round(intr.hfov_deg, 1)
        out["vfov_deg"] = round(intr.vfov_deg, 1)
    except Exception:
        pass
    return out


# ───────────────────────── the printable board
PAPER_MM = {"a1": (594.0, 841.0), "a2": (420.0, 594.0), "a3": (297.0, 420.0),
            "a4": (210.0, 297.0), "letter": (215.9, 279.4)}


def paper_table() -> Dict[str, Any]:
    """Paper sizes and the square that suits each, from the stack's
    make_board.py when it can be read (so the two never disagree)."""
    papers, squares = dict(PAPER_MM), {"a1": 78.0, "a2": 55.0, "a3": 38.0, "a4": 27.0, "letter": 27.0}
    try:
        mb = _load_file("make_board")
        papers = {k: tuple(v) for k, v in mb.PAPER_MM.items() if k in PAPER_MM}
        squares = {k: float(v) for k, v in mb.DEFAULT_SQUARE_MM.items() if k in papers}
    except (CalError, AttributeError):
        pass
    return {"papers": papers, "squares": squares}


def board_pdf(paper: str, cols: int, rows: int, square_mm: float) -> Tuple[bytes, str]:
    """The board as a one-page PDF, laid out as make_board.py lays it out:
    landscape, centred, a white margin, the numbers printed under it.

    Written out directly rather than through make_board.py, which needs
    reportlab; a page of black rectangles needs nothing."""
    t = paper_table()
    if paper not in t["papers"]:
        raise CalError(f"Unknown paper size {paper!r}.")
    if not (2 <= cols <= 30 and 2 <= rows <= 30) or cols == rows:
        raise CalError("The board needs 2–30 inner corners each way, and a different number each way.")
    if not 5.0 <= square_mm <= 200.0:
        raise CalError("Square size: between 5 and 200 mm.")
    ph, pw = t["papers"][paper]               # landscape
    sq_c, sq_r = cols + 1, rows + 1           # squares, one more than inner corners
    bw, bh = sq_c * square_mm, sq_r * square_mm
    mx, my = (pw - bw) / 2.0, (ph - bh) / 2.0
    if min(mx, my) < 8.0:
        raise CalError(f"{sq_c}×{sq_r} squares of {square_mm:g} mm ({bw:g}×{bh:g} mm) leave less than "
                       f"the 8 mm white border the detector needs on {paper.upper()}. Use smaller "
                       f"squares or bigger paper.")
    k = 72.0 / 25.4
    ops = ["0 g"]
    for r in range(sq_r):
        for c in range(sq_c):
            if (r + c) % 2 == 0:
                ops.append(f"{(mx + c * square_mm) * k:.3f} {(my + r * square_mm) * k:.3f} "
                           f"{square_mm * k:.3f} {square_mm * k:.3f} re f")
    label = (f"{sq_c}x{sq_r} squares  |  {square_mm:g} mm  |  {cols}x{rows} inner corners  |  "
             f"print at 100% (actual size), mount flat")
    if my >= 12.0:
        ops.append(f"BT /F1 8 Tf {mx * k:.2f} {4 * k:.2f} Td ({label}) Tj ET")
    stream = "\n".join(ops).encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            (f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw * k:.2f} {ph * k:.2f}] "
             f"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>").encode(),
            b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out = bytearray(b"%PDF-1.4\n")
    offs = []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{o:010d} 00000 n \n" for o in offs).encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out), f"calibration_board_{sq_c}x{sq_r}_{square_mm:g}mm_{paper}.pdf"


# ───────────────────────── the session
OUTLIER_RE = re.compile(r"dropping \d+ outlier view\(s\)[^:]*:(.*)$")
VERDICT_RANK = {"good": 0, "usable": 1, "poor": 2, "unknown": 3}


def _stack_outliers(lines: List[str]) -> Tuple[List[int], bool]:
    """The views calibrate_from_points named as outliers (its own 1-based
    numbers), and whether it then kept them because, by its rule, the refit
    without them was not better. Read from what it prints, so the decision
    is the stack's and not a second copy of it here."""
    named: List[int] = []
    kept = False
    for ln in lines:
        m = OUTLIER_RE.search(ln)
        if m:
            named = [int(x) for x in re.findall(r"#(\d+) at", m.group(1))]
        if "refit was not better" in ln:
            kept = True
    return named, kept


def _tilt_geom(intr: Any) -> Optional[Dict[str, float]]:
    """The row where the camera's own horizon crosses the middle column: the
    same search `tilt` does before it draws its red line."""
    if not hasattr(intr, "_camera_angles"):
        return None
    lo, hi = 0.0, 1.0
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if intr._camera_angles(intr.cx, mid)[1] > 0.0:
            lo = mid
        else:
            hi = mid
    return {"v0": round(0.5 * (lo + hi), 5), "cx": round(float(intr.cx), 5)}


def _verdict(bows: List[float], f_virt: float) -> Dict[str, Any]:
    """The straightness verdict `verify` prints, unchanged."""
    if len(bows) < 3:
        return {"verdict": "unknown", "n": len(bows),
                "text": f"Only {len(bows)} usable view(s): not enough to judge. "
                        f"Run it again with the board in different places."}
    med, worst = st.median(bows), max(bows)
    out = {"n": len(bows), "median_px": round(med, 2), "worst_px": round(worst, 2),
           "median_deg": round(math.degrees(math.atan(med / f_virt)), 2),
           "worst_deg": round(math.degrees(math.atan(worst / f_virt)), 2)}
    if med < 1.0 and worst < 4.0:
        out.update(verdict="good", text="The model explains the lens.")
    elif med < 2.0:
        out.update(verdict="usable", text="Acceptable for an analog feed.")
    else:
        out.update(verdict="poor", text="The board's lines stay bent after undistortion. Recapture, "
                                        "pushing the board into the corners and tilting it 30–45°.")
    return out


class CamCal:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._thread: Optional[threading.Thread] = None
        self._stop = threading.Event()
        self._force = False
        self._last_pub = 0.0
        self._verify_intrs: Dict[str, Any] = {}
        self._reset()

    def _reset(self) -> None:
        self.sid = uuid.uuid4().hex[:8]
        self.status = "idle"     # idle capturing paused fitting fitted verifying error saved
        self.drone_id: Optional[str] = None
        self.drone_name = ""
        self.pattern: Tuple[int, int] = (9, 6)
        self.square_mm = 55.0
        self.size: Optional[Tuple[int, int]] = None
        self.views: List[Dict[str, Any]] = []
        self.thumbs: List[bytes] = []
        self.gate: Any = None
        self.why = ""
        self.live: Optional[Dict[str, Any]] = None
        self.frames = 0
        self.found = 0
        # One fit, or two when the stack refused its own refit without the
        # outlier views: {"id", "kind", "label", "intr", "summary", "excluded"}
        self.fits: List[Dict[str, Any]] = []
        self.chosen: Optional[str] = None
        self.exclude: List[int] = []          # views the operator left out
        self.verify: Optional[Dict[str, Any]] = None
        self.tilt: Optional[Dict[str, Any]] = None
        self.error = ""
        self.fit_log: List[str] = []
        self.saved: Optional[Dict[str, Any]] = None

    def _fit(self, fid: Optional[str] = None) -> Optional[Dict[str, Any]]:
        fid = fid or self.chosen
        return next((f for f in self.fits if f["id"] == fid), None)

    # ---- what the browser sees
    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            w, h = self.size or (0, 0)
            cov = [[0] * GRID for _ in range(GRID)]
            for v in self.views:
                u, vv = v["c"]
                cov[min(GRID - 1, int(vv * GRID))][min(GRID - 1, int(u * GRID))] += 1
            fit = self._fit()
            return {
                "sid": self.sid, "status": self.status, "drone_id": self.drone_id,
                "drone_name": self.drone_name,
                "board": {"cols": self.pattern[0], "rows": self.pattern[1], "square_mm": self.square_mm},
                "size": [w, h] if self.size else None,
                "target": TARGET_VIEWS, "min_views": MIN_VIEWS, "verify_target": VERIFY_VIEWS,
                "views": [{"u": round(v["c"][0], 4), "v": round(v["c"][1], 4), "manual": v.get("manual", False)}
                          for v in self.views],
                "coverage": cov, "why": self.why, "live": self.live,
                "frames": self.frames, "found": self.found,
                "result": fit["summary"] if fit else None,
                "fits": [{k: f[k] for k in ("id", "kind", "label", "summary", "excluded")} for f in self.fits],
                "chosen": self.chosen, "exclude": self.exclude,
                "tilt_geom": _tilt_geom(fit["intr"]) if fit else None,
                "tilt": self.tilt,
                "verify": self.verify, "error": self.error,
                "fit_log": self.fit_log, "saved": self.saved,
            }

    def _publish(self, force: bool = False) -> None:
        now = time.monotonic()
        if force or now - self._last_pub >= PUBLISH_S:
            self._last_pub = now
            BUS.publish("camcal", self.snapshot())

    def state(self) -> Dict[str, Any]:
        """Everything the wizard needs when it opens: the session, whether
        the stack's tools load, the camera, the drone's current file."""
        out = self.snapshot()
        out["tools"] = tools_status()
        out["camera"] = CAMERA.status()
        out["paper"] = paper_table()
        out["sim"] = SIM
        if SIM:
            from .camcal_sim import WALL
            out["sim_wall"] = WALL
        return out

    def drone_info(self, drone_id: str) -> Dict[str, Any]:
        p = _profile(drone_id)
        cur = _read_cal(p.get("intrinsics", ""))
        info: Dict[str, Any] = {"id": p["id"], "name": p["name"], "file": p.get("intrinsics") or "",
                                "suggested_file": default_file(p["name"]), "current": None}
        if cur is not None:
            try:
                info["current"] = _describe(tools(), cur)
            except CalError:
                info["current"] = {"model": cur.get("model"), "tilt_up_deg": cur.get("tilt_up_deg") or 0.0,
                                   "boresight": bool(cur.get("boresight"))}
        d = agent.agent_dir()
        info["suggested_exists"] = bool(d and (d / info["suggested_file"]).exists())
        return info

    # ---- control
    def _sim_scene(self) -> None:
        """In the simulator, once a lens is fitted the camera looks at a wall
        (for the tilt); the board is put back by _spawn when views are wanted."""
        if SIM:
            from .camcal_sim import SyntheticWall
            CAMERA.sim_source = SyntheticWall() if self.status == "fitted" else None

    def _camera_ready(self) -> None:
        from .mission import MISSION
        if MISSION.active() or CAMERA.released_for_mission:
            raise CalError("A mission has the camera: calibrate after the landing.")
        if CAMERA.index is None:
            raise CalError("No camera is open. Choose the capture card in Setup → Camera.")
        if SIM and CAMERA.index != 0:
            raise CalError("In the simulator, calibrate with camera 0 (the simulated feed).")

    def start(self, drone_id: str, cols: int, rows: int, square_mm: float) -> Dict[str, Any]:
        mod = tools()
        p = _profile(drone_id)
        if not (2 <= cols <= 30 and 2 <= rows <= 30) or cols == rows:
            raise CalError("Inner corners: 2–30 each way, and a different number each way "
                           "(a 10×7-square board has 9×6).")
        if not 5.0 <= square_mm <= 200.0:
            raise CalError("Square size: between 5 and 200 mm.")
        self._camera_ready()
        self.stop()
        with self._lock:
            self._reset()
            self.drone_id, self.drone_name = p["id"], p["name"]
            self.pattern, self.square_mm = (int(cols), int(rows)), float(square_mm)
        BUS.logline("camera", f"calibrating the camera of {p['name']}: board {cols}x{rows} inner corners, "
                              f"{square_mm:g} mm squares")
        self._spawn("capture", mod)
        return self.snapshot()

    def resume(self) -> Dict[str, Any]:
        if self.status != "paused":
            raise CalError("There is no paused capture to go on with.")
        self._camera_ready()
        self._spawn("capture", tools())
        return self.snapshot()

    def stop(self) -> Dict[str, Any]:
        """Stop looking at the camera, keeping what has been collected. A fit
        in progress is left to finish: it cannot be interrupted, and it is
        what the views were collected for."""
        t = self._thread
        if t is not None and t.is_alive() and self.status in ("capturing", "verifying"):
            self._stop.set()
            t.join(timeout=5)
        CAMERA.sim_source = None
        with self._lock:
            if self.status == "capturing":
                self.status, self.why = "paused", "paused"
            elif self.status == "verifying":
                self.status, self.verify = "fitted", None
            self.live = None
        self._sim_scene()
        self._publish(True)
        return self.snapshot()

    def reset(self) -> Dict[str, Any]:
        self.stop()
        with self._lock:
            self._reset()
        self._sim_scene()
        self._publish(True)
        return self.snapshot()

    def take(self) -> Dict[str, Any]:
        if self.status not in ("capturing", "verifying"):
            raise CalError("Not capturing.")
        if not (self.live or {}).get("found"):
            raise CalError("No board in view to take.")
        self._force = True
        return self.snapshot()

    def fit(self, exclude: Optional[List[int]] = None) -> Dict[str, Any]:
        """Fit with the views so far; `exclude` leaves the named views out
        (0-based), replacing whatever was left out before."""
        if self.status == "fitting":
            raise CalError("Already fitting.")
        if self.status not in ("capturing", "paused", "fitted", "error"):
            raise CalError("Nothing to fit yet.")
        n = len(self.views)
        ex = sorted({int(i) for i in (exclude if exclude is not None else self.exclude) if 0 <= int(i) < n})
        if n - len(ex) < MIN_VIEWS:
            raise CalError(f"{n - len(ex)} views left: at least {MIN_VIEWS} are needed, 15–20 for a good fit.")
        mod = tools()
        self.stop()
        with self._lock:
            self.exclude = ex
        self._spawn("fit", mod)
        return self.snapshot()

    def choose(self, fid: str) -> Dict[str, Any]:
        if self.status != "fitted" or self._fit(fid) is None:
            raise CalError("No such fit.")
        with self._lock:
            self.chosen = fid
            self._retilt()
        self._publish(True)
        return self.snapshot()

    def start_verify(self) -> Dict[str, Any]:
        mod = tools()
        self._camera_ready()
        if not self.fits or self.status != "fitted":
            raise CalError("Fit a calibration first.")
        self.stop()
        with self._lock:
            self._verify_intrs = {f["id"]: f["intr"] for f in self.fits}
            self.verify = {"status": "running", "views": [], "per": {}, "best": None}
        self._spawn("verify", mod)
        return self.snapshot()

    def _spawn(self, mode: str, mod: Any) -> None:
        self._stop.clear()
        self._force = False
        with self._lock:
            self.error = ""
            if mode == "capture":
                self.status = "capturing"
                self.why = "looking for the board"
            elif mode == "verify":
                self.status = "verifying"
            else:
                self.status = "fitting"
            if mode in ("capture", "verify"):
                # a fresh gate: verify's views are judged on their own
                self.gate = None
        if SIM and mode in ("capture", "verify"):
            from .camcal_sim import SyntheticBoard
            CAMERA.sim_source = SyntheticBoard(self.pattern, self.square_mm / 1000.0,
                                               seed=0 if mode == "capture" else 11)
        target = self._run_fits if mode == "fit" else self._watch
        args = (mod,) if mode == "fit" else (mod, mode)
        self._thread = threading.Thread(target=target, args=args, daemon=True, name=f"camcal-{mode}")
        self._thread.start()
        self._publish(True)

    # ---- the camera loop: capture and verify
    def _watch(self, mod: Any, mode: str) -> None:
        last, n = -1, 0
        try:
            while not self._stop.is_set():
                if CAMERA.released_for_mission:
                    with self._lock:
                        self.status, self.why = ("paused", "a mission took the camera") \
                            if mode == "capture" else ("fitted", "")
                        if mode == "verify":
                            self.verify = None
                    self._publish(True)
                    return
                fid, frame = CAMERA.wait_raw(last, 1.0)
                if frame is None or fid == last:
                    with self._lock:
                        self.why, self.live = "no picture from the camera", None
                    self._publish()
                    continue
                last, n = fid, n + 1
                h, w = frame.shape[:2]
                if self.size and (w, h) != self.size:
                    with self._lock:
                        self.status = "error" if mode == "capture" else "fitted"
                        self.error = (f"The camera changed size from {self.size[0]}×{self.size[1]} to {w}×{h}. "
                                      f"Every view has to be the same size: start again.")
                        self.verify = None if mode == "verify" else self.verify
                    self._publish(True)
                    return
                if self.gate is None:
                    # The command line's 60 px and 6 px are pixels of a 720-wide
                    # analog frame; a 1920-wide one needs the same fractions.
                    k = max(1.0, w / 720.0)
                    self.gate = mod.ViewGate(0.6, 60.0 * k, 6.0 * k)
                gray = mod.prepare(cv2, frame, True)
                found, corners = mod.find_board(cv2, gray, self.pattern, exhaustive=(n % HEAVY_EVERY == 0))
                now = time.monotonic()
                c = mod.corner_centroid(corners) if found else None
                take = self.gate.offer(c, now)
                manual = False
                if found and self._force and not take:
                    take, manual = True, True
                    self.gate.kept.append(c)
                self._force = False
                if take:
                    # The views that decide the fit get the careful search, even
                    # when the frame that showed a still board had the quick one.
                    ok, fine = mod.find_board(cv2, gray, self.pattern, exhaustive=True)
                    if ok:
                        corners = fine
                with self._lock:
                    self.size = (w, h)
                    self.frames += 1
                    self.found += int(bool(found))
                    pts = corners.reshape(-1, 2) if found else None
                    self.live = {"found": bool(found),
                                 "corners": [[round(float(x) / w, 4), round(float(y) / h, 4)] for x, y in pts]
                                 if found else None}
                    self.why = self.gate.why if not manual else "view taken by hand"
                    if take and mode == "capture":
                        self.views.append({"corners": corners.copy(), "c": (c[0] / w, c[1] / h),
                                           "manual": manual})
                        self.thumbs.append(_thumb(frame, corners, self.pattern))
                        BUS.logline("camera", f"view {len(self.views)} of {TARGET_VIEWS} at "
                                              f"({c[0]:.0f}, {c[1]:.0f}){' (by hand)' if manual else ''}")
                    elif take and mode == "verify":
                        bows = {}
                        for k_id, vi in self._verify_intrs.items():
                            b = mod._collinearity(vi, corners, self.pattern, w, h)
                            bows[k_id] = None if b is None else round(b, 3)
                        self.verify["views"].append({"u": round(c[0] / w, 4), "v": round(c[1] / h, 4),
                                                     "bows": bows})
                done = take and ((mode == "capture" and len(self.views) >= TARGET_VIEWS)
                                 or (mode == "verify" and len(self.verify["views"]) >= VERIFY_VIEWS))
                self._publish(force=take)
                if done:
                    break
            else:
                return                              # stopped from outside
        except Exception as e:                      # a bug, not the operator's doing
            with self._lock:
                self.status, self.error = "error", f"calibration stopped: {e!r}"
            BUS.logline("camera", self.error, "warn")
            self._publish(True)
            return
        finally:
            if mode == "verify" or len(self.views) >= TARGET_VIEWS:
                CAMERA.sim_source = None
        if mode == "capture":
            self._run_fits(mod)
        else:
            self._finish_verify()

    # ---- the fit
    def _fit_views(self, mod: Any, views: List[Dict[str, Any]], idx: List[int], drop: bool,
                   log: List[str]) -> Tuple[Any, float]:
        """The stack's calibrate_from_points on the views `idx`. What it
        prints goes into `log`, also when it raises."""
        objp = mod.board_objp(self.pattern, self.square_mm / 1000.0)
        left = len(views) - len(idx)
        note = (f"checkerboard {self.pattern[0]}x{self.pattern[1]} @ {self.square_mm:g}mm, {len(idx)} views, "
                f"full analog path, dashboard{f', {left} left out' if left else ''}")
        buf = io.StringIO()
        try:
            with contextlib.redirect_stdout(buf):
                intr, err = mod.calibrate_from_points(
                    cv2, [objp.copy() for _ in idx], [views[i]["corners"] for i in idx], self.size,
                    note, "auto", pattern=self.pattern, drop_outliers=drop)
        finally:
            log.extend(ln.strip() for ln in buf.getvalue().splitlines() if ln.strip())
        return intr, float(err)

    def _run_fits(self, mod: Any) -> None:
        with self._lock:
            self.status, self.live, self.why = "fitting", None, "fitting the lens model"
            views, sid, exclude = list(self.views), self.sid, list(self.exclude)
        self._publish(True)
        idx = [i for i in range(len(views)) if i not in set(exclude)]
        log: List[str] = []
        fits: List[Dict[str, Any]] = []
        try:
            intr, err = self._fit_views(mod, views, idx, True, log)
            named, kept = _stack_outliers(log)
            named_idx = [idx[k - 1] for k in named if 0 < k <= len(idx)]
            fits.append({"id": "a", "kind": "stack", "intr": intr, "err": err,
                         "excluded": sorted(set(exclude) | (set() if kept else set(named_idx)))})
            # The stack drops outlier views only when the refit beats the first
            # fit on the median bend of the board's lines. A view bent ten
            # times worse than the rest barely moves a median, so it can stay
            # in. Fit without those views too and let new views decide.
            sub = [i for i in idx if i not in set(named_idx)]
            if kept and named_idx and len(sub) >= MIN_VIEWS:
                log.append(f"-- the dashboard: fitting again without "
                           f"{', '.join(f'#{i + 1}' for i in named_idx)}, for the check to compare")
                try:
                    intr_b, err_b = self._fit_views(mod, views, sub, False, log)
                    fits.append({"id": "b", "kind": "no_outliers", "intr": intr_b, "err": err_b,
                                 "excluded": sorted(set(exclude) | set(named_idx))})
                except Exception as e:
                    log.append(f"-- that fit failed: {e}")
        except Exception as e:
            if self.sid != sid:
                return                  # started over while this ran
            with self._lock:
                self.status = "error"
                self.error = (f"Calibration rejected: {e}" if isinstance(e, RuntimeError)
                              else f"The fit failed: {e!r}")
                self.fit_log = log
            BUS.logline("camera", self.error, "warn")
            self._publish(True)
            return
        if self.sid != sid:
            return
        for ln in log:
            BUS.logline("camera", ln)
        for f in fits:
            f["summary"] = _summarise(mod, f["intr"], f["err"], views, self.size, self.pattern, f["excluded"])
            used, out = f["summary"]["used"], len(f["excluded"])
            if f["kind"] == "no_outliers":
                f["label"] = f"Without the {len(f['excluded']) - len(exclude)} worst views"
            elif len(fits) > 1:
                f["label"] = f"All {used} views (the stack's choice)"
            else:
                f["label"] = f"{used} views" + (f", {out} left out" if out else "")
        with self._lock:
            self.fits, self.chosen, self.fit_log = fits, "a", log
            self.status, self.verify, self.why = "fitted", None, ""
            self._retilt()          # measurements already typed in, against the new lens
        self._sim_scene()
        a = fits[0]["summary"]
        BUS.logline("camera", f"fitted {a['model']}: HFOV {a['hfov_deg']}°, reprojection {a['reproj_err_px']} px"
                              + (" — and a second fit without the outlier views, for the check to compare"
                                 if len(fits) > 1 else ""))
        self._publish(True)

    def _finish_verify(self) -> None:
        with self._lock:
            v = self.verify
            w = self.size[0] if self.size else 720
            for k_id, vi in self._verify_intrs.items():
                bows = [x["bows"][k_id] for x in v["views"] if x["bows"].get(k_id) is not None]
                v["per"][k_id] = _verdict(bows, vi.fx * w)
            judged = {k: p for k, p in v["per"].items() if p["verdict"] != "unknown"}
            if judged:
                best = min(judged, key=lambda k: (VERDICT_RANK[judged[k]["verdict"]], judged[k]["median_px"],
                                                  judged[k]["worst_px"]))
                v["best"] = best
                if best != self.chosen:
                    self.chosen = best
                    self._retilt()
            v["status"] = "done"
            self.status, self.live = "fitted", None
        self._sim_scene()
        BUS.logline("camera", "straightness check: " + ", ".join(
            f"{f['label']} {v['per'][f['id']]['verdict']}" for f in self.fits if f["id"] in v["per"]))
        self._publish(True)

    # ---- the tilt (method A: a wall, two heights and where the wall meets the floor)
    def set_tilt(self, mark_height: float, camera_height: float,
                 junction_v: Optional[float] = None, distance: Optional[float] = None) -> Dict[str, Any]:
        if self.status != "fitted" or self._fit() is None:
            raise CalError("Fit the lens first: the tilt is measured against it.")
        mod = tools()
        if junction_v is not None and not hasattr(mod, "solve_from_floor"):
            ver = agent.info().get("version") or "this version"
            raise CalError(f"drone_agent {ver} cannot work out the tilt from the floor line "
                           f"(no solve_from_floor): use 0.25 or newer, or give the distance.")
        if not 0.02 <= camera_height <= 3.0:
            raise CalError("Lens height: between 0.02 and 3 m.")
        if not 0.05 <= mark_height <= 6.0:
            raise CalError("Height of the mark: between 0.05 and 6 m.")
        if junction_v is None and distance is None:
            raise CalError("Click where the wall meets the floor, or give the distance to the wall.")
        if junction_v is not None and not 0.0 < junction_v < 1.0:
            raise CalError("The point where the wall meets the floor must be inside the picture.")
        if distance is not None and not 0.3 <= distance <= 20.0:
            raise CalError("Distance to the wall: between 0.3 and 20 m.")
        inputs = {"mark_height": mark_height, "camera_height": camera_height,
                  "junction_v": junction_v, "distance": None if junction_v is not None else distance}
        with self._lock:
            self.tilt = {"inputs": inputs, "result": self._solve_tilt(mod, inputs), "fit": self.chosen}
        self._publish(True)
        return self.snapshot()

    def clear_tilt(self) -> Dict[str, Any]:
        with self._lock:
            self.tilt = None
        self._publish(True)
        return self.snapshot()

    def _retilt(self) -> None:
        """Another fit was chosen: the same measurements, against its lens."""
        if not self.tilt:
            return
        try:
            self.tilt = {"inputs": self.tilt["inputs"], "fit": self.chosen,
                         "result": self._solve_tilt(tools(), self.tilt["inputs"])}
        except CalError as e:
            self.tilt = {"inputs": self.tilt["inputs"], "fit": self.chosen, "result": None, "error": str(e)}

    def _solve_tilt(self, mod: Any, i: Dict[str, Any]) -> Dict[str, Any]:
        """What `tilt --mark-height H --camera-height C --junction-v V` (or
        `--distance D`) works out and refuses, as data."""
        intr = self._fit()["intr"]
        H, C, jv = i["mark_height"], i["camera_height"], i["junction_v"]
        h = self.size[1] if self.size else 576
        floor_deg = None
        rng_m = None
        if jv is not None:
            floor_deg = intr._camera_angles(intr.cx, jv)[1]
            dist, pinned = mod.solve_from_floor(intr, jv, H, C)
            if pinned:
                raise CalError("No distance puts the floor line and the mark where they are: the two heights "
                               "cannot both be right, or the point clicked is not where the wall meets the floor.")
            max_wall = float(getattr(mod, "MAX_WALL_M", 8.0))
            if not 0.5 < dist < max_wall:
                raise CalError(f"That puts the wall {dist:.2f} m away, which is not a believable distance for a "
                               f"room. Check the heights, and that the point clicked is where the wall meets the "
                               f"floor: it sits low in the picture, usually past 0.9 of the way down.")
            # one pixel of clicking out, in metres of wall
            near = mod.solve_from_floor(intr, min(0.999, jv + 1.0 / h), H, C)[0]
            far = mod.solve_from_floor(intr, max(0.001, jv - 1.0 / h), H, C)[0]
            rng_m = sorted([near, far])
        else:
            dist = float(i["distance"])
        if abs(dist - 2.0) < 1e-9 and abs(H - 0.70) < 1e-9 and abs(C - 0.12) < 1e-9:
            raise CalError("Those are the three numbers out of the stack's documentation, not measurements. "
                           "Measure your own: at 2.5 m one degree of tilt is a quarter of a metre of range.")
        rise = H - C
        tilt = math.degrees(math.atan2(rise, dist))
        if abs(tilt) > 45.0:
            raise CalError(f"{tilt:+.1f}° is over 45°: check the distance and the heights.")
        warnings = []
        if tilt < -2.0:
            warnings.append("That is nose-down, which is unusual for an FPV mount: check which height is which.")
        out = {"tilt_deg": round(tilt, 2), "distance_m": round(dist, 3), "rise_m": round(rise, 3),
               "floor_deg": None if floor_deg is None else round(floor_deg, 2), "warnings": warnings,
               "method": "floor" if jv is not None else "distance"}
        if rng_m:
            out["range_m"] = [round(x, 3) for x in rng_m]
            out["range_deg"] = sorted(round(math.degrees(math.atan2(rise, x)), 2) for x in rng_m)
        return out

    def suggest_junction(self) -> Dict[str, Any]:
        """Where the wall seems to meet the floor on the middle column: the
        strongest change of brightness below the horizon. A suggestion to
        confirm by eye, not a measurement."""
        fit = self._fit()
        if fit is None:
            raise CalError("Fit the lens first.")
        geom = _tilt_geom(fit["intr"])
        frame = CAMERA.raw
        if frame is None or geom is None:
            raise CalError("No picture from the camera.")
        h, w = frame.shape[:2]
        gray = cv2.GaussianBlur(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32)
        x = int(round(geom["cx"] * w))
        half = max(6, w // 60)
        prof = gray[:, max(0, x - half):min(w, x + half + 1)].mean(axis=1)
        grad = np.abs(np.diff(prof))
        lo, hi = int(geom["v0"] * h + 0.08 * h), h - 3
        if lo >= hi:
            return {"v": None}
        i = int(np.argmax(grad[lo:hi])) + lo
        if grad[i] < 3.0:
            return {"v": None}
        return {"v": round((i + 1.0) / h, 4)}

    # ---- the file
    def save(self, file: str, keep_tilt: bool, keep_boresight: bool, confirm_poor: bool = False) -> Dict[str, Any]:
        fit = self._fit()
        if fit is None or self.status != "fitted":
            raise CalError("Nothing to save: fit a calibration first.")
        per = ((self.verify or {}).get("per") or {}).get(fit["id"]) or {}
        if (fit["summary"]["verdict"] == "high" or per.get("verdict") == "poor") and not confirm_poor:
            raise CalError("This fit was marked Recapture. Confirm to save it anyway.")
        file = (file or "").strip()
        if not FILE_RE.fullmatch(file):
            raise CalError("File name: letters, digits, dots, dashes and underscores, ending in .json, "
                           "no folders (e.g. camera_3.5in_cinewhoop.json).")
        d = agent.agent_dir()
        if d is None:
            raise CalError("Set the drone_agent folder first (Setup → Flight stack).")
        p = _profile(self.drone_id)
        old = _read_cal(p.get("intrinsics", ""))
        data = fit["intr"].to_dict()
        kept, notes = [], []
        tres = (self.tilt or {}).get("result")
        if tres:
            data["tilt_up_deg"] = tres["tilt_deg"]
            ti = self.tilt["inputs"]
            notes.append(f"tilt measured on a wall: lens {ti['camera_height']:g} m, mark {ti['mark_height']:g} m, "
                         f"wall {tres['distance_m']:.2f} m")
        elif old is not None and keep_tilt and old.get("tilt_up_deg"):
            data["tilt_up_deg"] = old["tilt_up_deg"]
            kept.append(f"tilt {old['tilt_up_deg']}° from {p['intrinsics']}")
        if old is not None and keep_boresight and old.get("boresight"):
            data["boresight"] = old["boresight"]
            kept.append(f"boresight from {p['intrinsics']}")
        if kept:
            notes.append(f"kept {', '.join(kept)}")
        if notes:
            data["note"] = f"{data.get('note', '')}; {'; '.join(notes)}"
        path = d / file
        backup = None
        if path.exists():
            backup = f"{file}.bak-{time.strftime('%Y%m%d-%H%M%S')}"
            shutil.copy2(path, d / backup)
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_text(json.dumps(data, indent=2))
        tmp.replace(path)
        drones.update(self.drone_id, dict(p, intrinsics=file))
        msg = f"camera calibration saved to {file} and set for {p['name']}"
        BUS.logline("camera", msg + (f" (the old file kept as {backup})" if backup else ""))
        with self._lock:
            self.saved = {"file": file, "path": str(path), "backup": backup, "kept": kept,
                          "tilt_deg": data.get("tilt_up_deg") or 0.0, "tilt_measured": bool(tres),
                          "fit": fit["label"]}
            self.status = "saved"
        self._sim_scene()
        self._publish(True)
        return self.snapshot()

    def thumb(self, i: int) -> Optional[bytes]:
        with self._lock:
            return self.thumbs[i] if 0 <= i < len(self.thumbs) else None


def _thumb(frame: np.ndarray, corners: Any, pattern: Tuple[int, int], width: int = 200) -> bytes:
    h, w = frame.shape[:2]
    s = width / float(w)
    small = cv2.resize(frame, (width, max(1, int(round(h * s)))), interpolation=cv2.INTER_AREA)
    cv2.drawChessboardCorners(small, pattern, (corners.reshape(-1, 1, 2) * s).astype(np.float32), True)
    ok, buf = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 72])
    return buf.tobytes() if ok else b""


def _summarise(mod: Any, intr: Any, err: float, views: List[Dict[str, Any]],
               size: Tuple[int, int], pattern: Tuple[int, int], excluded: List[int]) -> Dict[str, Any]:
    """The figures `intrinsics` and `verify` print, as data, plus how much
    each view's lines stay bent under this fit (left-out views included, so
    it shows whether leaving them out was right)."""
    w, h = size
    ex = set(excluded)
    per_view = []
    for i, v in enumerate(views):
        b = mod._collinearity(intr, v["corners"], pattern, w, h)
        per_view.append({"bow_px": None if b is None else round(b, 2), "out": i in ex})
    bows = [p["bow_px"] for p in per_view if not p["out"] and p["bow_px"] is not None]

    def slope(a: float, b: float) -> float:
        ua, ub = intr.cx + a * (1.0 - intr.cx), intr.cx + b * (1.0 - intr.cx)
        return abs(intr.angles(ub, intr.cy)[0] - intr.angles(ua, intr.cy)[0])

    edge = slope(0.9, 1.0) / max(slope(0.0, 0.1), 1e-9)
    off_x, off_y = abs(intr.cx - 0.5) * w, abs(intr.cy - 0.5) * h
    try:
        naive = mod.CameraIntrinsics.from_hfov(90.0, model="pinhole")
        bearings = [{"u": u, "calibrated": round(intr.angles(u, intr.cy)[0], 1),
                     "assumed": round(naive.angles(u, 0.5)[0], 1)} for u in (0.7, 0.8, 0.9, 0.95)]
    except Exception:           # an older stack without from_hfov
        bearings = []
    vfov = getattr(intr, "vfov_deg", None)
    verdict = "good" if err < 0.5 else "acceptable" if err < 1.0 else "high"
    checks = [
        {"label": "Reprojection error", "value": f"{err:.3f} px",
         "state": "ok" if err < 0.5 else "warn" if err < 1.0 else "bad",
         "hint": ("good" if err < 0.5 else "acceptable for an analog feed" if err < 1.0
                  else "high: some views are bad, or the views do not agree")},
        {"label": "Principal point", "value": f"{off_x:.0f} px, {off_y:.0f} px from centre",
         "state": "bad" if (off_x > 0.12 * w or off_y > 0.12 * h) else "ok",
         "hint": ("a lens is rarely that far off centre: the views did not cover the frame evenly"
                  if (off_x > 0.12 * w or off_y > 0.12 * h) else "near the centre, as it should be")},
        {"label": "Edge linearity", "value": f"{edge:.2f}",
         "state": "bad" if edge < 0.45 else "warn" if edge < 0.70 else "ok",
         "hint": ("saturated: peripheral angles will read too small" if edge < 0.45
                  else "the edges are under-constrained: more views in the corners would help" if edge < 0.70
                  else "the model holds out to the edge of the picture")},
    ]
    med = worst = None
    if bows:
        med, worst = st.median(bows), max(bows)
        checks.append({"label": "Board lines after undistortion",
                       "value": f"{med:.2f} px median, {worst:.2f} px worst",
                       "state": "ok" if med < 1.0 and worst < 4.0 else "warn" if med < 2.0 else "bad",
                       "hint": "a straight line must stay straight; what is left is error. These are the "
                               "views the fit saw: the check below uses new ones."})
    return {
        "model": intr.model, "width_px": w, "height_px": h,
        "hfov_deg": round(intr.hfov_deg, 1), "vfov_deg": round(vfov, 1) if vfov is not None else None,
        "reproj_err_px": round(err, 3), "verdict": verdict,
        "views": len(views), "used": len(views) - len(ex), "dropped": len(ex),
        "median_px": None if med is None else round(med, 2), "worst_px": None if worst is None else round(worst, 2),
        "per_view": per_view,
        "fx": intr.fx, "fy": intr.fy, "cx": intr.cx, "cy": intr.cy,
        "k": [intr.k1, intr.k2, intr.k3, intr.k4], "note": intr.note,
        "checks": checks, "bearings": bearings,
    }


CAMCAL = CamCal()
