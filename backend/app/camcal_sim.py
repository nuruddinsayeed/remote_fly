"""A checkerboard seen through a known lens, for the simulator.

Camera calibration cannot be tried in the simulator with its usual test
scene: there is no board in it. This draws one, through a fisheye lens whose
numbers are known (the 3.5" airframe's own calibration), moving between
places in the picture and holding still at each the way a hand would. A
calibration made from it can be checked against the lens that drew it.

Once a lens is fitted, the camera looks at a wall instead (SyntheticWall):
a room drawn through the same lens with a known tilt, for the Tilt step.
"""
from __future__ import annotations

import math
import time
from typing import Dict, List, Optional, Tuple

import numpy as np

try:
    import cv2
except ImportError:      # cameras.py reports the missing package
    cv2 = None

# The lens that draws the board: fx, fy, cx, cy normalised as the stack
# stores them, Kannala-Brandt k1..k4. Taken from camera_3inchDrone.json.
TRUTH = {"fx": 0.6895422582584422, "fy": 0.9182381857825584,
         "cx": 0.5078288568849394, "cy": 0.4764196945679429,
         "k1": -0.12260100295458597, "k2": 0.05451994973300693,
         "k3": -0.06824607613023088, "k4": 0.04192170661220856,
         "model": "fisheye", "width_px": 720, "height_px": 576}

HOLD_S = 1.5        # still at each place: longer than the 0.6 s the gate wants
MOVE_S = 0.6        # between places, so the gate sees the board move
SUBDIV = 6          # points per square edge, so edges curve as the lens bends them


def _rot(rx: float, ry: float, rz: float) -> np.ndarray:
    """Rotation from degrees about x, then y, then z."""
    rx, ry, rz = (math.radians(a) for a in (rx, ry, rz))
    cx, sx, cy, sy, cz, sz = (math.cos(rx), math.sin(rx), math.cos(ry),
                              math.sin(ry), math.cos(rz), math.sin(rz))
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


class SyntheticBoard:
    """Call it for the next frame. `seed` shifts the places, so a check run
    after a calibration does not see the very poses it was fitted from."""

    def __init__(self, pattern: Tuple[int, int], square_m: float,
                 seed: int = 0, curled: Optional[Dict[int, float]] = None) -> None:
        # place number -> curl (1/m): the print bowed into a cylinder there,
        # which is what an unmounted sheet of paper does
        self.curled = dict(curled or {})
        w, h = TRUTH["width_px"], TRUTH["height_px"]
        self.size = (w, h)
        self.K = np.array([[TRUTH["fx"] * w, 0, TRUTH["cx"] * w],
                           [0, TRUTH["fy"] * h, TRUTH["cy"] * h], [0, 0, 1]], float)
        self.D = np.array([TRUTH["k1"], TRUTH["k2"], TRUTH["k3"], TRUTH["k4"]], float)
        self.pattern, self.square = pattern, square_m
        self._squares = self._board_polys()
        self.poses = self._plan(seed)
        self.t0 = time.monotonic()
        rng = np.random.default_rng(seed + 7)
        self._noise = [rng.integers(0, 14, (h, w, 1), np.uint8) for _ in range(4)]
        self._n = 0

    # ---- the board, in its own plane, centred on the origin
    def _board_polys(self) -> List[Tuple[np.ndarray, int]]:
        cols, rows = self.pattern            # inner corners
        s = self.square
        ox, oy = (cols - 1) * s / 2.0, (rows - 1) * s / 2.0

        def quad(x0: float, y0: float, x1: float, y1: float) -> np.ndarray:
            pts = []
            for (ax, ay), (bx, by) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)),
                                       ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
                for k in range(SUBDIV):
                    f = k / SUBDIV
                    pts.append((ax + (bx - ax) * f - ox, ay + (by - ay) * f - oy, 0.0))
            return np.array(pts, float)

        out = [(quad(-1.9 * s, -1.9 * s, cols * s + 0.9 * s, rows * s + 0.9 * s), 235)]
        for a in range(-1, cols):
            for b in range(-1, rows):
                if (a + b) % 2 == 0:
                    out.append((quad(a * s, b * s, (a + 1) * s, (b + 1) * s), 20))
        return out

    # ---- where it is held
    def _plan(self, seed: int) -> List[Tuple[np.ndarray, np.ndarray]]:
        rng = np.random.default_rng(seed)
        w, h = self.size
        # 5 x 4 places, each more than the gate's 60 px from its neighbours,
        # visited in a shuffled order the way a hand would not go row by row
        spots = [(u, v) for v in (0.25, 0.42, 0.58, 0.75) for u in (0.2, 0.35, 0.5, 0.65, 0.8)]
        rng.shuffle(spots)
        poses = []
        for i, (u, v) in enumerate(spots):
            u += rng.uniform(-0.015, 0.015)
            v += rng.uniform(-0.015, 0.015)
            pix = np.array([[[u * w, v * h]]], float)
            ray = cv2.fisheye.undistortPoints(pix, self.K, self.D)[0, 0]
            d = np.array([ray[0], ray[1], 1.0])
            d /= np.linalg.norm(d)
            tilt = 28.0 if i % 3 else 12.0
            roll = rng.uniform(-12, 12)
            dist = 0.62
            for k in range(16):          # until the whole board is in frame:
                # first less tilt, then further away, never so far that it is too small to find
                t = tilt * max(0.0, 1.0 - 0.25 * k)
                R = _rot(t * math.cos(i * 1.7), t * math.sin(i * 1.7), roll)
                C = d * dist
                pts = self._project(np.vstack([p for p, _ in self._squares[:1]]), R, C)
                if (pts[:, 0].min() > 4 and pts[:, 1].min() > 4
                        and pts[:, 0].max() < w - 4 and pts[:, 1].max() < h - 4):
                    break
                if k >= 3:
                    dist = min(dist * 1.06, 0.95)
            poses.append((R, C))
        return poses

    def _project(self, pts: np.ndarray, R: np.ndarray, C: np.ndarray) -> np.ndarray:
        rvec, _ = cv2.Rodrigues(R)
        img, _ = cv2.fisheye.projectPoints(pts.reshape(-1, 1, 3), rvec, C.reshape(3, 1),
                                           self.K, self.D)
        return img.reshape(-1, 2)

    def _pose_at(self, t: float) -> Tuple[np.ndarray, np.ndarray, Optional[int]]:
        """(R, C, the place it is held at, or None while moving)"""
        period = HOLD_S + MOVE_S
        i = int(t // period) % len(self.poses)
        f = (t % period - HOLD_S) / MOVE_S
        R0, C0 = self.poses[i]
        if f <= 0:
            return R0, C0, i
        R1, C1 = self.poses[(i + 1) % len(self.poses)]
        r0, _ = cv2.Rodrigues(R0)
        r1, _ = cv2.Rodrigues(R1)
        R, _ = cv2.Rodrigues(r0 + (r1 - r0) * f)
        return R, C0 + (C1 - C0) * f, None

    def __call__(self) -> Optional[np.ndarray]:
        if cv2 is None:
            return None
        w, h = self.size
        R, C, at = self._pose_at(time.monotonic() - self.t0)
        img = np.full((h, w, 3), 96, np.uint8)
        allpts = np.vstack([p for p, _ in self._squares])
        if at in self.curled:
            allpts = allpts.copy()
            allpts[:, 2] = self.curled[at] * allpts[:, 0] ** 2
        proj = self._project(allpts, R, C)
        k = 0
        for p, shade in self._squares:
            poly = proj[k:k + len(p)]
            k += len(p)
            cv2.fillPoly(img, [np.round(poly * 16).astype(np.int32)], (shade,) * 3,
                         cv2.LINE_AA, shift=4)
        img = cv2.GaussianBlur(img, (3, 3), 0.8)
        self._n += 1
        return cv2.add(img, np.repeat(self._noise[self._n % 4], 3, axis=2))


def truth() -> Dict[str, float]:
    return dict(TRUTH)


# The room the tilt is measured in: the same lens, tilted up, lens height
# above the floor, the wall straight ahead, and the sticky note already on
# the camera's horizon (where the operator would have put it).
WALL = {"tilt_deg": 8.5, "camera_height_m": 0.66, "wall_m": 2.4}
WALL["mark_height_m"] = round(WALL["camera_height_m"] + WALL["wall_m"] * math.tan(math.radians(WALL["tilt_deg"])), 3)


class SyntheticWall:
    """A wall and a floor seen through TRUTH, tilted up by WALL["tilt_deg"]:
    the Tilt step's view in the simulator, so the tilt it works out can be
    compared with the one that drew the picture. Drawn once per process."""

    _base: Optional[np.ndarray] = None
    _noise: List[np.ndarray] = []

    def __init__(self) -> None:
        self._n = 0
        if SyntheticWall._base is None and cv2 is not None:
            SyntheticWall._base = self._draw()
            rng = np.random.default_rng(3)
            h, w = SyntheticWall._base.shape[:2]
            SyntheticWall._noise = [rng.integers(0, 10, (h, w, 1), np.uint8) for _ in range(4)]

    @staticmethod
    def _draw() -> np.ndarray:
        w, h = TRUTH["width_px"], TRUTH["height_px"]
        K = np.array([[TRUTH["fx"] * w, 0, TRUTH["cx"] * w], [0, TRUTH["fy"] * h, TRUTH["cy"] * h], [0, 0, 1]], float)
        D = np.array([TRUTH["k1"], TRUTH["k2"], TRUTH["k3"], TRUTH["k4"]], float)
        # every pixel's ray, in the camera's frame (x right, y down, z ahead)
        uu, vv = np.meshgrid(np.arange(w, dtype=float), np.arange(h, dtype=float))
        und = cv2.fisheye.undistortPoints(np.dstack([uu, vv]).reshape(-1, 1, 2), K, D).reshape(h, w, 2)
        ray = np.dstack([und[..., 0], und[..., 1], np.ones((h, w))])
        # into the room's frame: the same axes, with the camera pitched up
        t = math.radians(WALL["tilt_deg"])
        R = np.array([[1, 0, 0], [0, math.cos(t), -math.sin(t)], [0, math.sin(t), math.cos(t)]])
        d = ray @ R.T
        C, Dw = WALL["camera_height_m"], WALL["wall_m"]
        with np.errstate(divide="ignore", invalid="ignore"):
            s_wall = np.where(d[..., 2] > 1e-6, Dw / d[..., 2], np.inf)
            y_wall = s_wall * d[..., 1]             # below the lens, where the ray meets the wall
            x_wall = s_wall * d[..., 0]
            on_wall = y_wall < C
            s_floor = np.where(d[..., 1] > 1e-6, C / d[..., 1], np.inf)
            z_floor = s_floor * d[..., 2]
        img = np.zeros((h, w, 3), np.float32)
        # a painted wall, a little darker towards the floor
        shade = np.clip(1.0 - 0.06 * (y_wall + 1.5), 0.85, 1.05)[..., None]
        img[on_wall] = (np.array([196.0, 204.0, 210.0]) * shade)[on_wall]
        # a wooden floor, darker further away
        fl = ~on_wall
        far = np.clip(z_floor / Dw, 0.0, 1.0)[..., None]
        img[fl] = (np.array([70.0, 98.0, 132.0]) * (1.0 - 0.18 * far))[fl]
        # the sticky note on the camera's horizon, 76 mm square
        mark_y = C - WALL["mark_height_m"]
        note = on_wall & (np.abs(x_wall) < 0.038) & (np.abs(y_wall - mark_y) < 0.038)
        img[note] = (60.0, 215.0, 245.0)
        img = cv2.resize(cv2.resize(img, (w * 2, h * 2), interpolation=cv2.INTER_NEAREST), (w, h),
                         interpolation=cv2.INTER_AREA)
        return cv2.GaussianBlur(np.clip(img, 0, 255).astype(np.uint8), (3, 3), 0.8)

    def __call__(self) -> Optional[np.ndarray]:
        if SyntheticWall._base is None:
            return None
        self._n += 1
        return cv2.add(SyntheticWall._base, np.repeat(SyntheticWall._noise[self._n % 4], 3, axis=2))
