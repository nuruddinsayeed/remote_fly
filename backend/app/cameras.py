"""Camera discovery per operating system, one open capture device, and the
MJPEG feed the browser (and, optionally, the mission's detector) reads.

The number shown for each camera is the number to pass as --camera N:
- macOS: OpenCV's AVFoundation index. The names macOS reports
  (system_profiler) come in a different order, so names are NOT attached to
  numbers there; a probe shows each number's picture instead. An iPhone used
  as a Continuity Camera takes a number too and can shift the others.
- Linux: N of /dev/videoN (a USB card has two nodes; the first gives video);
- Windows: DirectShow index (no names).
"""
from __future__ import annotations

import base64

import json
import platform
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np

try:
    import cv2
except ImportError:  # the dashboard still runs; cameras are unavailable
    cv2 = None

from . import agent
from .bus import BUS
from .settings import SETTINGS, SIM


def host_os() -> str:
    s = platform.system().lower()
    return {"darwin": "macos", "linux": "linux", "windows": "windows"}.get(s, s)


def _backend(os_name: str) -> int:
    if cv2 is None:
        return 0
    return {"macos": cv2.CAP_AVFOUNDATION, "linux": cv2.CAP_V4L2,
            "windows": cv2.CAP_DSHOW}.get(os_name, cv2.CAP_ANY)


# ───────────────────────── discovery ─────────────────────────

def _mac_names() -> List[str]:
    """Device names as macOS reports them. NOT in OpenCV's index order."""
    try:
        out = subprocess.run(["system_profiler", "-json", "SPCameraDataType"],
                             capture_output=True, text=True, timeout=15).stdout
        return [str(i.get("_name", "?")) for i in json.loads(out).get("SPCameraDataType", [])]
    except Exception:
        return []


def _linux_nodes() -> List[Dict[str, Any]]:
    rows = []
    for d in sorted(Path("/sys/class/video4linux").glob("video*"),
                    key=lambda p: int(p.name[5:]) if p.name[5:].isdigit() else 999):
        n = int(d.name[5:])
        name = (d / "name").read_text().strip() if (d / "name").exists() else "?"
        idx = (d / "index").read_text().strip() if (d / "index").exists() else "0"
        rows.append({"index": n, "name": name, "path": f"/dev/video{n}",
                     # node index 1+ of a USB device is metadata, not video
                     "video_node": idx == "0"})
    return rows


def _thumb(frame: np.ndarray, width: int = 224) -> str:
    h = int(frame.shape[0] * width / frame.shape[1])
    ok, buf = cv2.imencode(".jpg", cv2.resize(frame, (width, h)), [cv2.IMWRITE_JPEG_QUALITY, 70])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode() if ok else ""


def _probe(index: int, os_name: str) -> Dict[str, Any]:
    """Open a camera, keep one picture so the operator can see which it is."""
    if cv2 is None:
        return {"opens": False}
    if CAMERA.index == index and CAMERA.jpeg:       # already open: use its frame
        frame = cv2.imdecode(np.frombuffer(CAMERA.jpeg, np.uint8), cv2.IMREAD_COLOR)
        return {"opens": True, "frames": True, "width": CAMERA.size[0],
                "height": CAMERA.size[1], "thumb": _thumb(frame), "in_use": True}
    cap = cv2.VideoCapture(index, _backend(os_name))
    try:
        if not cap.isOpened():
            return {"opens": False}
        ok, frame = False, None
        for _ in range(8):              # some cameras send a few black frames first
            ok, frame = cap.read()
            if ok and frame is not None and frame.mean() > 4:
                break
        if not ok or frame is None:
            return {"opens": True, "frames": False}
        return {"opens": True, "frames": True, "width": int(frame.shape[1]),
                "height": int(frame.shape[0]), "thumb": _thumb(frame)}
    finally:
        cap.release()


def discover(os_name: str, probe: bool = False, max_index: int = 6) -> Dict[str, Any]:
    host = host_os()
    note = ""
    if os_name in ("auto", "", None):
        os_name = host
    if os_name != host:
        note = (f"The cameras belong to the computer running the backend, which "
                f"runs {host}. Showing {host} cameras.")
        os_name = host
    cams: List[Dict[str, Any]] = []
    os_devices: List[str] = []
    if SIM:
        cams.append({"index": 0, "name": "Simulated FPV feed", "video_node": True,
                     "hint": "simulator", "sim": True})
    if os_name == "linux":
        for row in _linux_nodes():
            row["hint"] = ("capture card?" if "integrated" not in row["name"].lower()
                           and "webcam" not in row["name"].lower() else "built-in camera")
            if not row["video_node"]:
                row["hint"] = "metadata node (no pictures)"
            cams.append(row)
    elif os_name == "macos":
        names = _mac_names()
        os_devices = names
        for i in range(max(len(names), 2)):
            cams.append({"index": i, "name": f"Camera {i}", "video_node": True,
                         "hint": "press Probe to see its picture"})
    else:  # windows or unknown: indices only
        cams += [{"index": i, "name": f"Camera {i}", "video_node": True}
                 for i in range(max_index)]
    if probe:
        for c in cams:
            if c.get("sim"):
                if CAMERA.index == c["index"] and CAMERA.jpeg:
                    c.update(_probe(c["index"], os_name))
            elif c.get("video_node", True):
                c.update(_probe(c["index"], os_name))
    if SIM:  # in the simulator the simulated feed takes index 0
        cams = [c for c in cams if c.get("sim") or c["index"] != 0]
    return {"os": os_name, "host_os": host, "note": note, "cameras": cams,
            "os_devices": os_devices, "probed": probe}


# ───────────────────────── capture ─────────────────────────

def requested_size():
    """(width, height, where it came from) the camera should be opened at."""
    cfg = SETTINGS.get()["camera"]
    if cfg.get("size_from_intrinsics", True):
        got = agent.intrinsics_size()
        if got:
            return got[0], got[1], got[2]
    return int(cfg.get("width") or 0), int(cfg.get("height") or 0), "Setup"

class CameraManager:
    """Holds at most one device open and keeps the newest JPEG."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._cv = threading.Condition(self._lock)
        self._thread: Optional[threading.Thread] = None
        self._stop = threading.Event()
        self.index: Optional[int] = None
        self.jpeg: Optional[bytes] = None
        # The frame as the card delivered it. Camera calibration reads this,
        # not the JPEG: compression moves checkerboard corners by a fraction
        # of a pixel, which is the size of the error being measured.
        self.raw: Optional[np.ndarray] = None
        # Simulator only: a callable that returns the next picture to show
        # instead of the test scene (the calibration's synthetic board).
        self.sim_source: Optional[Any] = None
        self.frame_id = 0
        self.size = (0, 0)
        self.fps = 0.0
        self.error = ""
        self.released_for_mission = False

    # -- control
    def open(self, index: Optional[int]) -> Dict[str, Any]:
        self.close()
        self.index, self.error = index, ""
        if index is None:
            return self.status()
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, args=(index,), daemon=True)
        self._thread.start()
        for _ in range(40):           # wait up to 4 s for the first frame
            if self.frame_id or self.error:
                break
            time.sleep(0.1)
        return self.status()

    def close(self) -> None:
        self._stop.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3)
        self._thread = None
        with self._cv:
            self.jpeg, self.raw, self.frame_id, self.fps = None, None, 0, 0.0
            self._cv.notify_all()

    def release_for_mission(self) -> None:
        self.close()
        self.released_for_mission = True

    def reclaim(self) -> None:
        self.released_for_mission = False
        idx = SETTINGS.get()["camera"]["index"]
        if idx is not None:
            self.open(idx)

    def status(self) -> Dict[str, Any]:
        rw, rh, src = requested_size()
        return {"index": self.index, "open": self.frame_id > 0, "width": self.size[0],
                "height": self.size[1], "fps": round(self.fps, 1), "error": self.error,
                "requested": [rw, rh], "size_source": src,
                "size_matches": (not self.frame_id) or (rw, rh) == tuple(self.size)
                or abs(rw / rh - self.size[0] / max(1, self.size[1])) < 0.01,
                "released_for_mission": self.released_for_mission,
                "sim": SIM and self.index == 0}

    # -- frames
    def wait_frame(self, after: int, timeout: float = 2.0):
        with self._cv:
            self._cv.wait_for(lambda: self.frame_id != after or self._stop.is_set(),
                              timeout=timeout)
            return self.frame_id, self.jpeg

    def wait_raw(self, after: int, timeout: float = 2.0):
        """(frame id, the uncompressed frame) once a newer one than `after`
        has arrived. The array is never written to again, so it needs no copy."""
        with self._cv:
            self._cv.wait_for(lambda: self.frame_id != after or self._stop.is_set(),
                              timeout=timeout)
            return self.frame_id, self.raw

    def _publish(self, frame: np.ndarray, q: int) -> None:
        ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, q])
        if not ok:
            return
        with self._cv:
            self.raw = frame
            self.jpeg = buf.tobytes()
            self.frame_id += 1
            self.size = (int(frame.shape[1]), int(frame.shape[0]))
            self._cv.notify_all()

    def _run(self, index: int) -> None:
        cfg = SETTINGS.get()["camera"]
        q = int(cfg.get("jpeg_quality", 80))
        if cv2 is None:
            self.error = "opencv-python is not installed"
            return
        if SIM and index == 0:
            return self._run_sim(cfg, q)
        os_name = host_os()
        cap = cv2.VideoCapture(index, _backend(os_name))
        if not cap.isOpened():
            self.error = f"camera {index} did not open"
            BUS.logline("camera", self.error, "warn")
            return
        w, h, src = requested_size()
        if w and h:
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, w)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, h)
        BUS.logline("camera", f"camera {index} opened, asked for {w}x{h} ({src})")
        n, t0 = 0, time.monotonic()
        try:
            while not self._stop.is_set():
                ok, frame = cap.read()
                if not ok or frame is None:
                    self.error = "the camera stopped delivering frames"
                    time.sleep(0.2)
                    continue
                self.error = ""
                self._publish(frame, q)
                n += 1
                if time.monotonic() - t0 >= 2.0:
                    self.fps, n, t0 = n / (time.monotonic() - t0), 0, time.monotonic()
        finally:
            cap.release()

    def _run_sim(self, cfg: Dict[str, Any], q: int) -> None:
        """A moving test picture: horizon, grid and a 'person' box, 25 fps."""
        from .mavlink_link import HUB
        w, h, _ = requested_size()
        w, h = (w or 720), (h or 576)
        t0 = time.monotonic()
        while not self._stop.is_set():
            src = self.sim_source
            if src is not None:
                img = src()
                if img is not None:
                    self._publish(img, q)
                    self.fps = 25.0
                    time.sleep(1 / 25)
                    continue
            t = time.monotonic() - t0
            tel = HUB.telemetry()
            yaw = (tel.get("heading_deg") or 0.0)
            img = np.zeros((h, w, 3), np.uint8)
            img[: h // 2] = (70, 52, 40)
            img[h // 2:] = (60, 66, 72)
            for gx in range(-8, 9):
                x = int(w / 2 + (gx * 60 - (yaw * 6) % 60))
                cv2.line(img, (x, h // 2), (int(w / 2 + (x - w / 2) * 3), h), (80, 88, 96), 1)
            cv2.line(img, (0, h // 2), (w, h // 2), (120, 130, 140), 1)
            # a "person" that is in view between headings 30 and 90
            rel = ((95 - yaw + 180) % 360) - 180
            if abs(rel) < 45:
                cx = int(w / 2 - rel / 45 * w / 2)
                alt = tel.get("altitude", {}).get("relative_m") or 0
                size = int(120 + 40 * (HUB.sim_progress()))
                cv2.rectangle(img, (cx - size // 4, h // 2 - size), (cx + size // 4, h // 2 + size // 2 - int(alt * 10)),
                              (90, 140, 200), -1)
            cv2.putText(img, f"SIMULATED FEED {time.strftime('%H:%M:%S')}", (w // 2 - 150, h - 60),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 200, 200), 1, cv2.LINE_AA)
            noise = np.random.randint(0, 18, (h, w, 1), np.uint8)
            img = cv2.add(img, np.repeat(noise, 3, axis=2))
            self._publish(img, q)
            self.fps = 25.0
            time.sleep(1 / 25)


CAMERA = CameraManager()
