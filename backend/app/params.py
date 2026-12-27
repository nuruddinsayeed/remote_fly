"""Flight-controller parameters: read the whole table, write changes back
with a read-back check, and move them to and from `.param` files.

    browser ──REST──► [ ParamStore ] ──PARAM_REQUEST_LIST──► flight controller
                                     ◄──PARAM_VALUE x ~1100──
                                     ──PARAM_SET──►
                                     ◄──PARAM_VALUE (the echo) ──

Three things make this harder than it looks, and each one is handled here
rather than hoped away:

  * The link is narrow. A full ArduCopter table is around 1100 parameters,
    and these reach the ground through an ELRS backpack rather than a
    telemetry radio, so a complete read takes tens of seconds. Progress goes
    to the browser over the WebSocket the dashboard already has, the read can
    be cancelled, and the hub stops asking for telemetry streams while it
    runs.
  * UDP loses messages, and a parameter table with holes in it is worse than
    no table: the gaps are silent. PARAM_VALUE carries its own index and the
    length of the table, so the holes are known exactly. When the stream goes
    quiet the missing indices are asked for individually, in small batches,
    until the table is whole or the attempts run out -- and the result says
    which it was.
  * A write that is not read back is a guess. ArduPilot answers every
    PARAM_SET with a PARAM_VALUE carrying what it actually stored, which is
    not always what was asked for: a value outside a parameter's own limits
    comes back clamped. Every write here waits for that echo and compares it,
    so "written" means the flight controller said so.

Safety. Writes are refused while the aircraft is armed and while a mission is
running: a parameter lands in EEPROM the moment it is accepted, and some take
effect on the next loop. Every write is preceded by a full backup of what was
on the aircraft, so a change can be undone from a file rather than from
memory. Nothing in this module goes through the LLM or the planner, and
nothing is written that was not named in the request.
"""
from __future__ import annotations

import math
import re
import struct
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from .bus import BUS
from .settings import SETTINGS, SETTINGS_FILE, SIM

# MAV_PARAM_TYPE: the integer kinds, and the float everything else uses
INT_TYPES = {1, 2, 3, 4, 5, 6, 7, 8}       # (u)int8/16/32/64
TYPE_NAMES = {1: "uint8", 2: "int8", 3: "uint16", 4: "int16", 5: "uint32",
              6: "int32", 7: "uint64", 8: "int64", 9: "float", 10: "double"}

READ_TIMEOUT_S = 240.0      # the whole read, generous for a slow link
QUIET_S = 2.0               # no PARAM_VALUE for this long: fill the holes
FILL_BATCH = 16             # indices asked for at a time
FILL_ROUNDS = 25            # how many times holes are chased
LIST_TRIES = 4              # PARAM_REQUEST_LIST attempts before giving up
SET_TRIES = 3
SET_ECHO_S = 1.2            # how long one PARAM_SET waits for its echo
BACKUPS_KEPT = 40


def _f32(x: float) -> float:
    """What a float becomes once it has been through a MAVLink message."""
    return struct.unpack("<f", struct.pack("<f", x))[0]


def _mtime(p: Path) -> float:
    try:
        return p.stat().st_mtime
    except OSError:
        return 0.0


def _name_of(raw: Any) -> str:
    """A 16-character param_id is not null-terminated, so pymavlink hands
    back either a str with padding or raw bytes."""
    if isinstance(raw, bytes):
        raw = raw.decode("ascii", "replace")
    return str(raw).split("\x00")[0].strip()


def fmt(value: float, ptype: int = 9) -> str:
    """A value as a person should read it: integers without a decimal point,
    floats without a tail of noise."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return "—"
    if ptype in INT_TYPES or float(value).is_integer() and abs(value) < 1e7:
        return str(int(round(value)))
    text = f"{value:.6f}".rstrip("0").rstrip(".")
    return text or "0"


def same_value(got: Optional[float], want: float, ptype: int) -> bool:
    """Did the flight controller store what was asked for? Integers must
    match exactly; floats only to what a 32-bit float can carry, because that
    is all the wire has room for."""
    if got is None:
        return False
    if ptype in INT_TYPES:
        return round(got) == round(want)
    a, b = _f32(got), _f32(want)
    return abs(a - b) <= max(1e-6, abs(b) * 1e-6)


# Parameters that make ArduPilot grow or shed a whole subtree when they
# change. ArduPilot marks these internally with AP_PARAM_FLAG_ENABLE, which
# is not carried over MAVLink and is in none of the metadata, so they are
# recognised by name -- the naming is a firm convention across the codebase.
# Getting this list wrong is cheap in one direction (an unnecessary count
# check, one small packet) and merely means a missed prompt in the other.
_GROWS = re.compile(
    r"""^(
        .*_ENABLE          # INS_HNTC2_ENABLE, EK3_ENABLE, FENCE_ENABLE...
      | .*_TYPE            # RNGFND1_TYPE, GPS1_TYPE, FLOW_TYPE...
      | .*_PROTOCOL        # SERIALn_PROTOCOL
      | .*_MONITOR         # BATTn_MONITOR
      | .*_DRIVER          # CAN_Pn_DRIVER
      | FRAME_CLASS
      | AHRS_EKF_TYPE
      | SCR_ENABLE
      | SIM_.*
    )$""", re.X)


def grows_the_table(name: str) -> bool:
    """Would writing this parameter change which parameters exist?"""
    return bool(_GROWS.match((name or "").strip().upper()))


@dataclass
class Param:
    name: str
    value: float
    ptype: int = 9
    index: int = -1
    t: float = 0.0          # monotonic, when this value last arrived

    def to_json(self) -> Dict[str, Any]:
        return {"name": self.name, "value": self.value, "type": self.ptype,
                "type_name": TYPE_NAMES.get(self.ptype, str(self.ptype)),
                "index": self.index}


@dataclass
class Progress:
    status: str = "idle"    # idle | reading | ready | partial | failed | cancelled
    phase: str = ""
    received: int = 0
    count: int = 0
    started: float = 0.0
    finished: float = 0.0

    def to_json(self) -> Dict[str, Any]:
        pct = (100.0 * self.received / self.count) if self.count else 0.0
        return {"status": self.status, "phase": self.phase,
                "received": self.received, "count": self.count,
                "pct": round(min(100.0, pct), 1),
                "started": self.started or None,
                "finished": self.finished or None}


class ParamStore:
    """The parameter table as last heard from the aircraft, and the three
    operations on it: read, write, and move to or from a file.

    `link` is the MavlinkHub. It is used only to send: the hub hands every
    PARAM_VALUE to on_param_value(), and it does that outside its own lock so
    the two locks can never be taken in both orders.
    """

    def __init__(self, link: Any) -> None:
        self._link = link
        self._lock = threading.Lock()
        self._p: Dict[str, Param] = {}
        self._by_index: Dict[int, str] = {}
        self._count = 0
        self._prog = Progress()
        self._t_last = 0.0
        self._cancel = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._writing = False
        # the table of the drone that is there has not been read yet: the hub
        # starts that by itself (_load_params in mavlink_link.py)
        self._wanted = True
        self._pdef: Dict[str, Dict[str, Any]] = {}
        self._pdef_note = ""
        self._pdef_from = "__unread__"
        # the descriptions are fetched once, by themselves, after the first
        # read; this stops a second read starting a second download
        self._pdef_auto = False

    # ───────────── state the rest of the backend asks about
    def reading(self) -> bool:
        with self._lock:
            return self._prog.status == "reading"

    def busy(self) -> bool:
        with self._lock:
            return self._prog.status == "reading" or self._writing

    def wanted(self) -> bool:
        with self._lock:
            return self._wanted

    def arriving(self) -> bool:
        """Is the flight controller still sending its list? It cannot be told
        to stop, so it goes on for a while after a read was stopped here."""
        with self._lock:
            return (self._prog.status == "reading"
                    or bool(self._t_last) and time.monotonic() - self._t_last < 1.0)

    def progress(self) -> Dict[str, Any]:
        with self._lock:
            return self._progress()

    def _progress(self) -> Dict[str, Any]:
        """How far the read has come. `due`: one will start by itself. Called
        with the lock held."""
        return {**self._prog.to_json(), "due": self._wanted}

    # ───────────── receiving
    def on_param_value(self, m: Any) -> None:
        """One PARAM_VALUE from the aircraft. Called from the hub's receive
        thread for every one of them, during a read and after a write."""
        name = _name_of(m.param_id)
        if not name:
            return
        now = time.monotonic()
        with self._lock:
            if m.param_count:
                self._count = int(m.param_count)
            p = self._p.get(name)
            if p is None:
                p = Param(name=name, value=0.0)
                self._p[name] = p
            p.value = float(m.param_value)
            p.ptype = int(m.param_type) or p.ptype
            p.t = now
            idx = int(m.param_index)
            # 65535 marks a reply to a request by name: it is a value, not a
            # place in the list, and counting it as one would hide a hole
            if 0 <= idx < 65535:
                p.index = idx
                self._by_index[idx] = name
            self._t_last = now

    # ───────────── reading the table
    def start_read(self) -> Dict[str, Any]:
        with self._lock:
            if self._prog.status == "reading":
                return {"started": False, "error": "a read is already running"}
            if self._writing:
                return {"started": False,
                        "error": "a write is in progress: try again in a moment"}
            self._wanted = False
            self._cancel.clear()
            self._p.clear()
            self._by_index.clear()
            self._count = 0
            self._t_last = time.monotonic()
            self._prog = Progress(status="reading", phase="asking the flight "
                                  "controller for its parameter list",
                                  started=time.time())
            self._thread = threading.Thread(target=self._read_loop, daemon=True)
            self._thread.start()
        BUS.logline("params", "reading the parameter list from the flight "
                              "controller")
        self._publish()
        return {"started": True}

    def cancel_read(self) -> Dict[str, Any]:
        if not self.reading():
            return {"cancelled": False, "error": "no read is running"}
        self._cancel.set()
        return {"cancelled": True}

    def invalidate(self, why: str) -> None:
        """The table in hand no longer describes the aircraft -- it rebooted,
        or something changed underneath. Keep the values (they are still the
        best guess, and the UI would otherwise go blank) but say plainly that
        they are stale, so nothing is written against them unknowingly."""
        self._mark_stale(why)

    def forget(self, why: str) -> None:
        """The drone went away or restarted, and the next one to answer may be
        another. A read that is still running ends here, so that two tables
        are never mixed; the next one starts by itself."""
        self.cancel_read()
        with self._lock:
            self._wanted = True
        self._mark_stale(why, "It is read again as soon as a drone is there.")

    def retry(self) -> None:
        """The same drone is back after a gap. A read that lost it on the way
        starts again; one that was stopped by hand does not."""
        with self._lock:
            if self._prog.status not in ("failed", "partial") or self._cancel.is_set():
                return
            self._wanted = True
        self._publish()

    def _mark_stale(self, why: str, then: str = "Read the table again.") -> None:
        """Say the table no longer matches the aircraft, keeping the values."""
        with self._lock:
            if self._prog.status in ("idle", "reading"):
                return
            if self._prog.status == "stale" and self._prog.phase == why:
                return
            self._prog.status = "stale"
            self._prog.phase = why
        BUS.logline("params", f"{why}. {then}", "warn")
        self._publish()

    def recount(self, wait: float = 2.0) -> Dict[str, Any]:
        """Ask the aircraft how many parameters it has, and say whether that
        is still the number in hand.

        Enabling a subtree -- INS_HNTC2_ENABLE, a second battery monitor, a
        rangefinder -- makes ArduPilot grow parameters that did not exist a
        moment ago, and disabling one takes them away. The table then has
        holes in it, or rows for parameters the aircraft no longer has, and
        nothing in the protocol announces either. The count does change
        though, and every PARAM_VALUE carries it, so one parameter read by
        name is enough to find out.
        """
        with self._lock:
            before, have = self._count, len(self._p)
            probe = min(self._p) if self._p else None
            t0 = self._t_last
        if probe is None or SIM or not self._link.link_ready():
            return {"checked": False, "changed": False, "before": before,
                    "after": before, "have": have}
        deadline, sent = time.monotonic() + wait, 0.0
        answered = False
        while time.monotonic() < deadline:
            now = time.monotonic()
            if now - sent > 0.6:
                self._link.param_request_read_name(probe)
                sent = now
            with self._lock:
                if self._t_last > t0:
                    answered = True
                    break
            time.sleep(0.05)
        with self._lock:
            after = self._count
        changed = bool(answered and before and after and after != before)
        if changed:
            grew = after > before
            self._mark_stale(
                f"the flight controller now reports {after} parameters, not "
                f"{before}: {'new ones appeared' if grew else 'some went away'}")
        return {"checked": answered, "changed": changed, "before": before,
                "after": after, "have": have}

    def _finish(self, status: str, phase: str, level: str = "info") -> None:
        with self._lock:
            self._prog.status = status
            self._prog.phase = phase
            self._prog.received = len(self._p)
            self._prog.count = self._count or len(self._p)
            self._prog.finished = time.time()
        BUS.logline("params", phase, level)
        self._publish()
        if status in ("ready", "partial"):
            self._descriptions_once()

    def _descriptions_once(self) -> None:
        """Pull ArduPilot's parameter descriptions as soon as there is a table
        to attach them to.

        They are what makes the list readable -- the units, the option names,
        which parameters need a reboot -- and until they arrive every row is
        just a name and a number. Nobody wants to ask for that separately, so
        it happens on the first read and then never again in this session:
        the file is cached on disk and keyed to the firmware that is actually
        connected. It runs on its own thread because it goes to the internet,
        and a slow or absent connection must not hold up the parameter list,
        which is already complete without it.
        """
        from . import params_meta as meta

        # Already have a definitions file -- downloaded earlier, or named in
        # Setup -- or tried once this session already. The test is the file,
        # not the in-memory table: reading /api/params loads whatever is on
        # disk as a side effect, so an in-memory sentinel would be cleared by
        # the browser merely looking at the list.
        if meta.cached_pdef(self.meta_dir()):
            return
        if (SETTINGS.get().get("params") or {}).get("pdef_file"):
            return
        with self._lock:
            if self._pdef_auto:
                return
            self._pdef_auto = True
        def go() -> None:
            try:
                self.fetch_descriptions()
            except Exception as e:                      # never fatal
                BUS.logline("params", f"descriptions not downloaded: {e}", "warn")
            finally:
                self._publish()
        threading.Thread(target=go, name="pdef", daemon=True).start()

    def _publish(self) -> None:
        BUS.publish("params", self.progress())

    def _missing(self) -> List[int]:
        with self._lock:
            return [i for i in range(self._count) if i not in self._by_index]

    def _read_loop(self) -> None:
        if SIM:
            self._read_sim()
            return
        link = self._link
        if not link.link_ready():
            self._finish("failed", "no MAVLink link to the drone: nothing to "
                                   "read parameters from", "error")
            return
        # A mission needs the link for itself. It waits until the list has
        # arrived (mission.py), and nothing more is asked for meanwhile: what
        # is missing then is read after the landing.
        if not link.mission_active():
            link.param_request_list()
        deadline = time.monotonic() + READ_TIMEOUT_S
        list_tries, fills, last_pub = 1, 0, 0.0
        while not self._cancel.is_set() and time.monotonic() < deadline:
            time.sleep(0.15)
            now = time.monotonic()
            with self._lock:
                count, have = self._count, len(self._by_index)
                quiet = now - self._t_last
                self._prog.received, self._prog.count = len(self._p), count
            if now - last_pub > 0.5:
                last_pub = now
                self._publish()
            if count and have >= count:
                self._finish("ready", f"{have} parameters read from the "
                                      f"flight controller")
                return
            if quiet < QUIET_S:
                continue
            if link.mission_active():
                with self._lock:
                    self._wanted = True
                break
            if not count:
                # nothing at all has come back: ask again
                if list_tries >= LIST_TRIES:
                    self._finish("failed", "the flight controller did not "
                                 "answer the parameter request. Is it "
                                 "connected and out of a mission?", "error")
                    return
                list_tries += 1
                self._set_phase(f"no answer yet: asking again "
                                f"({list_tries}/{LIST_TRIES})")
                link.param_request_list()
                with self._lock:
                    self._t_last = time.monotonic()
                continue
            fills += 1
            if fills > FILL_ROUNDS:
                break
            holes = self._missing()
            self._set_phase(f"{have} of {count}; asking again for "
                            f"{min(len(holes), FILL_BATCH)} of {len(holes)} "
                            f"that did not arrive")
            for idx in holes[:FILL_BATCH]:
                if self._cancel.is_set():
                    break
                link.param_request_read_index(idx)
                time.sleep(0.04)
            with self._lock:
                self._t_last = time.monotonic()

        if self._cancel.is_set():
            with self._lock:
                have, count = len(self._p), self._count
            self._finish("partial" if have else "cancelled",
                         f"read cancelled with {have} of {count or '?'} "
                         f"parameters", "warn")
            return
        with self._lock:
            have, count = len(self._by_index), self._count
        if have and count and have >= count:
            self._finish("ready", f"{have} parameters read")
        elif have:
            self._finish("partial", f"{count - have} of {count} parameters "
                         f"never arrived: the rest are shown, and another "
                         f"read will fill them in", "warn")
        else:
            self._finish("failed", "no parameters arrived", "error")

    def _set_phase(self, text: str) -> None:
        with self._lock:
            self._prog.phase = text
        self._publish()

    def _read_sim(self) -> None:
        """The simulator's own table, so the tab can be used, tested and
        photographed without an aircraft. The values are this project's
        indoor configuration."""
        table = sim_table()
        with self._lock:
            self._count = self._prog.count = len(table)
        for i, (name, value, ptype) in enumerate(table):
            if self._cancel.is_set():
                break
            with self._lock:
                self._p[name] = Param(name=name, value=float(value),
                                      ptype=ptype, index=i,
                                      t=time.monotonic())
                self._by_index[i] = name
                self._prog.received = len(self._p)
            if i % 12 == 0:
                self._set_phase(f"{len(self._p)} of {len(table)} "
                                f"(simulated)")
                time.sleep(0.04)
        if self._cancel.is_set():
            self._finish("partial", f"read cancelled with {len(self._p)} "
                                    f"parameters", "warn")
        else:
            self._finish("ready", f"{len(self._p)} parameters read "
                                  f"(simulator)")

    # ───────────── the table, for the browser
    def snapshot(self, include_values: bool = True) -> Dict[str, Any]:
        from . import params_meta as meta

        pdef = self._pdef_table()
        vehicle = self._link.identity().get("vehicle")
        with self._lock:
            params = sorted(self._p.values(), key=lambda p: p.name)
            prog = self._progress()
        out: List[Dict[str, Any]] = []
        groups: Dict[str, int] = {}
        for p in params:
            info = meta.describe(p.name, pdef)
            groups[info["group"]] = groups.get(info["group"], 0) + 1
            if not include_values:
                continue
            row = p.to_json()
            row["group"] = info["group"]
            for key in ("desc", "unit", "range", "values", "bits", "reboot",
                        "step", "human", "readonly", "note"):
                if key in info:
                    row[key] = (list(info[key]) if key == "range"
                                else info[key])
            row["docs"] = meta.docs_url(p.name, info, vehicle)
            out.append(row)
        described = sum(1 for r in out if r.get("desc"))
        return {"progress": prog, "params": out,
                "groups": [{"name": k, "count": v}
                           for k, v in sorted(groups.items())],
                "meta": {"source": self._pdef_note or
                         "built-in descriptions for the parameters this "
                         "aircraft is tuned on; others show their group and "
                         "value",
                         "pdef_count": len(pdef), "described": described,
                         "downloaded": bool(meta.cached_pdef(self.meta_dir())),
                         "vehicle": vehicle},
                "writable": self.writable()}

    def meta_dir(self) -> Path:
        return SETTINGS_FILE.parent / "param_meta"

    def _pdef_table(self) -> Dict[str, Dict[str, Any]]:
        """ArduPilot's own definitions: the file named in Setup if there is
        one, otherwise whatever was downloaded here. Re-read when either
        changes."""
        from . import params_meta as meta

        path = str((SETTINGS.get().get("params") or {}).get("pdef_file", ""))
        path = path or (meta.cached_pdef(self.meta_dir()) or "")
        if path != self._pdef_from:
            self._pdef, self._pdef_note = meta.load_any(path)
            self._pdef_from = path
            if self._pdef_note:
                BUS.logline("params", self._pdef_note)
        return self._pdef

    def fetch_descriptions(self) -> Dict[str, Any]:
        """Download ArduPilot's definitions for the aircraft that is actually
        connected, and use them from here on."""
        from . import params_meta as meta

        fc = self._link.identity()
        BUS.logline("params", "downloading ArduPilot's parameter descriptions"
                    + (f" for {fc.get('vehicle')} {fc.get('version')} on "
                       f"{fc.get('board')}" if fc.get("board") else ""))
        res = meta.fetch_pdef(self.meta_dir(), fc.get("vehicle"),
                              fc.get("version"), fc.get("board"))
        if res.get("ok"):
            self._pdef_from = "__unread__"      # pick the new file up
            self._pdef_table()
            BUS.logline("params", f"{res['note']} (from {res['url']})")
        else:
            BUS.logline("params", res.get("error", "download failed"), "error")
        return res

    def get(self, name: str) -> Optional[Param]:
        with self._lock:
            p = self._p.get(name)
            return Param(**vars(p)) if p else None

    def count(self) -> int:
        with self._lock:
            return len(self._p)

    # ───────────── writing
    def writable(self) -> Dict[str, Any]:
        """Whether a write would be accepted, and why not when it would not.
        The browser disables Save on this, and the write path checks it
        again: the answer can change between the two."""
        armed, mode, fresh = self._link.state_for_params()
        if self.reading():
            return {"ok": False, "why": "a parameter read is running"}
        if not SIM and not self._link.link_ready():
            return {"ok": False, "why": "no MAVLink link to the drone"}
        if armed:
            return {"ok": False, "armed": True,
                    "why": "the drone is armed. Parameters are written on the "
                           "ground: disarm first."}
        if not fresh and not SIM:
            return {"ok": False,
                    "why": "no fresh heartbeat from the flight controller, so "
                           "whether it is armed is unknown"}
        if not self.count():
            return {"ok": False, "why": "no parameters have been read yet"}
        return {"ok": True, "mode": mode}

    def write(self, changes: Iterable[Dict[str, Any]]) -> Dict[str, Any]:
        """Write named parameters, one at a time, each confirmed by the
        flight controller's own echo.

        Every parameter is checked before anything is sent: a name the
        aircraft never reported has an unknown type, and guessing a type is
        how a float lands in an integer parameter. A value that is not
        integral for an integer parameter is refused rather than rounded
        silently.
        """
        want: List[Tuple[Param, float]] = []
        rejected: List[Dict[str, Any]] = []
        for ch in changes or []:
            name = str(ch.get("name", "")).strip().upper()
            p = self.get(name)
            if p is None:
                rejected.append({"name": name, "ok": False,
                                 "error": "not a parameter this flight "
                                          "controller reported"})
                continue
            try:
                value = float(ch["value"])
            except (KeyError, TypeError, ValueError):
                rejected.append({"name": name, "ok": False,
                                 "error": f"{ch.get('value')!r} is not a "
                                          f"number"})
                continue
            if not math.isfinite(value):
                rejected.append({"name": name, "ok": False,
                                 "error": "not a finite number"})
                continue
            if p.ptype in INT_TYPES and abs(value - round(value)) > 1e-9:
                rejected.append({"name": name, "ok": False,
                                 "error": f"{fmt(value)} is not a whole "
                                          f"number, and {name} is "
                                          f"{TYPE_NAMES.get(p.ptype)}"})
                continue
            want.append((p, round(value) if p.ptype in INT_TYPES else value))

        # Nothing valid to send, but the reasons belong to individual
        # parameters and the browser shows them per row: this is a result,
        # not a failure of the request.
        if not want:
            return {"ok": False, "results": rejected, "written": 0,
                    "asked": len(rejected), "refused": len(rejected)}

        # `blocked` is the other kind of no: it is about the aircraft rather
        # than about any parameter, so the request itself is refused.
        gate = self.writable()
        if not gate.get("ok"):
            return {"ok": False, "blocked": gate.get("why"), "results": rejected}

        with self._lock:
            if self._writing:
                return {"ok": False, "blocked": "another write is in progress",
                        "results": rejected}
            self._writing = True
        try:
            backup = self._backup([p.name for p, _ in want])
            BUS.logline("params", f"writing {len(want)} parameter(s) to the "
                        f"flight controller: "
                        + ", ".join(f"{p.name}={fmt(v, p.ptype)}"
                                    for p, v in want), "warn")
            results = list(rejected)
            for p, value in want:
                res = self._write_one(p, value)
                res["name"] = p.name
                results.append(res)
                level = "info" if res.get("ok") else "error"
                BUS.logline("params", (
                    f"{p.name}: {fmt(res.get('before'), p.ptype)} → "
                    f"{fmt(value, p.ptype)}" if res.get("ok") else
                    f"{p.name} not written: {res.get('error')}"), level)
            done = [r for r in results if r.get("ok")]
            if any(r.get("reboot") for r in done):
                BUS.logline("params", "some of those take effect only after "
                            "the flight controller reboots", "warn")
            # asked counts everything the browser sent, including what was
            # refused before anything went out: "1 of 1" alongside three
            # rejections would be a lie about what happened
            asked = len(want) + len(rejected)
            # Did any of that change which parameters exist?
            #
            # An enable-style parameter is enough on its own: ArduPilot caches
            # its parameter count and only rebuilds it lazily, so asking a
            # second later often still gets the old number even though the
            # subtree has already appeared. Waiting for the count to move is
            # how this came to say nothing at all on a real board. So the name
            # decides, and the count is reported alongside as corroboration
            # when it happens to have caught up.
            table = {"checked": False, "changed": False}
            gates = [r["name"] for r in done if grows_the_table(r["name"])]
            if gates:
                table = self.recount()
                table["changed"] = True
                table["because"] = gates
                self._mark_stale(
                    f"{', '.join(gates[:3])} changed which parameters exist"
                    + (f" (+{len(gates) - 3} more)" if len(gates) > 3 else ""))
            return {"ok": len(done) == asked, "results": results,
                    "written": len(done), "asked": asked,
                    "refused": asked - len(done), "backup": backup,
                    "reboot": any(r.get("reboot") for r in done),
                    "table": table}
        finally:
            with self._lock:
                self._writing = False

    def _write_one(self, p: Param, value: float) -> Dict[str, Any]:
        from . import params_meta as meta

        info = meta.describe(p.name, self._pdef)
        reboot = bool(info.get("reboot"))
        before = p.value
        last_seen: Optional[float] = None
        for attempt in range(1, SET_TRIES + 1):
            t_req = time.monotonic()
            if not self._link.param_set(p.name, value, p.ptype):
                return {"ok": False, "before": before,
                        "error": "nothing could be sent to the drone"}
            if SIM:
                with self._lock:
                    q = self._p.get(p.name)
                    if q:
                        q.value, q.t = float(value), time.monotonic()
                return {"ok": True, "before": before, "value": float(value),
                        "attempts": attempt, "reboot": reboot}
            while time.monotonic() < t_req + SET_ECHO_S:
                time.sleep(0.02)
                with self._lock:
                    q = self._p.get(p.name)
                    got, t_got = (q.value, q.t) if q else (None, 0.0)
                if t_got < t_req:
                    continue
                last_seen = got
                if same_value(got, value, p.ptype):
                    return {"ok": True, "before": before, "value": got,
                            "attempts": attempt, "reboot": reboot}
                # ArduPilot answers with what it stored, so a different value
                # here is the flight controller's own refusal, not a lost
                # message: it has clamped the value to the parameter's limits
                return {"ok": False, "before": before, "value": got,
                        "error": f"the flight controller stored "
                                 f"{fmt(got, p.ptype)}, not "
                                 f"{fmt(value, p.ptype)}. That is usually its "
                                 f"own limit on this parameter."}
            # No echo at all: the request or the answer was lost, so send the
            # same PARAM_SET again. It used to ask for the parameter by name
            # here as well, which was worse than useless -- the answer to that
            # read is an ordinary PARAM_VALUE carrying the *current* value,
            # and if it arrived a moment later it was read as the next
            # attempt's echo. A parameter the flight controller had quietly
            # ignored was then reported as one it had clamped, which is the
            # exact misreading this whole loop exists to prevent. Re-sending
            # the set is idempotent and produces an echo of its own.
            time.sleep(0.15)
        return {"ok": False, "before": before, "value": last_seen,
                "error": f"no confirmation from the flight controller after "
                         f"{SET_TRIES} attempts"}

    # ───────────── files
    def as_param_file(self, note: str = "") -> str:
        """The table in the `.param` format Mission Planner and MAVProxy
        read, which is also the format of the files this project already
        keeps."""
        with self._lock:
            rows = sorted(self._p.values(), key=lambda p: p.name)
            count, status = self._count, self._prog.status
        m = SETTINGS.get()["mission"]
        head = [
            "# RemoteFly Mission Control: flight-controller parameters",
            f"# {time.strftime('%Y-%m-%d %H:%M:%S')}"
            + (f", {m.get('airframe')}" if m.get("airframe") else ""),
            f"# {len(rows)} parameters"
            + (f" of {count} reported by the flight controller"
               if count and len(rows) != count else "")
            + (f" ({status})" if status != "ready" else ""),
        ]
        if status != "ready":
            head.append("# INCOMPLETE: this is not a full backup.")
        if note:
            head.append(f"# {note}")
        body = [f"{p.name},{fmt(p.value, p.ptype)}" for p in rows]
        return "\n".join(head + body) + "\n"

    def backup_dir(self) -> Path:
        return SETTINGS_FILE.parent / "param_backups"

    def _backup(self, about: List[str]) -> Optional[str]:
        """A full copy of what is on the aircraft, written before the change.
        A parameter write cannot be undone from memory, so this is what makes
        it reversible: load the file back and write it."""
        if self.count() < 10:
            return None
        names = ", ".join(about[:4]) + ("…" if len(about) > 4 else "")
        try:
            d = self.backup_dir()
            d.mkdir(parents=True, exist_ok=True)
            # Two writes inside one second must not share a filename: the
            # second would overwrite the only record of what the first
            # changed, which is the one thing this file exists to keep. The
            # counter is padded and always present so that a plain listing of
            # the folder is in the order the writes happened.
            stamp = time.strftime("%Y-%m-%d_%H%M%S")
            path = d / f"before_{stamp}_01.param"
            for n in range(1, 100):
                path = d / f"before_{stamp}_{n:02d}.param"
                if not path.exists():
                    break
            path.write_text(self.as_param_file(f"saved before changing "
                                               f"{names}"))
            # oldest first by the clock, not by the name: a name can be
            # anything once someone has copied a file in here by hand
            old = sorted(d.glob("*.param"), key=_mtime)
            for stale in old[:-BACKUPS_KEPT]:
                stale.unlink(missing_ok=True)
            BUS.logline("params", f"the parameters as they were are saved in "
                                  f"{path}")
            return str(path)
        except OSError as e:
            BUS.logline("params", f"could not save a backup first ({e}); "
                                  f"nothing was written", "error")
            raise

    def backups(self) -> List[Dict[str, Any]]:
        """Newest first, by the clock."""
        d = self.backup_dir()
        if not d.is_dir():
            return []
        out = []
        for f in sorted(d.glob("*.param"), key=_mtime, reverse=True):
            try:
                st = f.stat()
            except OSError:
                continue
            out.append({"name": f.name, "size": st.st_size, "t": st.st_mtime})
        return out[:60]

    def compare_file(self, text: str) -> Dict[str, Any]:
        """Read a `.param` file and say what it would change. Nothing is
        written: the browser stages the differences and the operator chooses,
        exactly as if they had typed them."""
        pairs, bad = parse_param_file(text)
        changes, unchanged, unknown = [], [], []
        for name, value in pairs:
            p = self.get(name)
            if p is None:
                unknown.append(name)
                continue
            if same_value(p.value, value, p.ptype):
                unchanged.append({"name": name, "value": p.value})
            else:
                changes.append({"name": name, "current": p.value,
                                "value": value, "type": p.ptype,
                                "type_name": TYPE_NAMES.get(p.ptype, "?")})
        return {"changes": sorted(changes, key=lambda c: c["name"]),
                "unchanged": len(unchanged), "unknown": sorted(unknown),
                "unreadable": bad[:20], "read": len(pairs)}


def parse_param_file(text: str) -> Tuple[List[Tuple[str, float]], List[str]]:
    """`NAME,VALUE` as Mission Planner writes it, `NAME VALUE` as MAVProxy
    does, tabs, and `#` or `//` comments. Returns the pairs and the lines it
    could not read, because a silently skipped line in a parameter file is a
    parameter that does not get restored."""
    pairs: List[Tuple[str, float]] = []
    bad: List[str] = []
    seen: Dict[str, int] = {}
    for raw in (text or "").splitlines():
        line = raw.split("#", 1)[0].split("//", 1)[0].strip()
        if not line:
            continue
        parts = [x for x in line.replace(",", " ").replace("\t", " ").split()
                 if x]
        if len(parts) < 2:
            bad.append(raw.strip()[:80])
            continue
        name = parts[0].strip().upper()
        try:
            value = float(parts[1])
        except ValueError:
            bad.append(raw.strip()[:80])
            continue
        if not math.isfinite(value):
            bad.append(raw.strip()[:80])
            continue
        if name in seen:                 # a later line wins, as in a patch
            pairs[seen[name]] = (name, value)
        else:
            seen[name] = len(pairs)
            pairs.append((name, value))
    return pairs, bad


def sim_table() -> List[Tuple[str, float, int]]:
    """A parameter table for the simulator: this project's own indoor
    configuration, so the tab can be exercised without an aircraft.

    Flow-only EKF3 sources, a downward rangefinder as the height source, no
    GPS and no compass-dependent heading beyond the first compass, a 1.2 m
    ceiling in the fence, and the 3.5-inch cinewhoop's loops.
    """
    T = [
        # estimator
        ("AHRS_EKF_TYPE", 3, 1), ("EK3_ENABLE", 1, 1), ("EK2_ENABLE", 0, 1),
        ("EK3_SRC1_POSXY", 0, 1), ("EK3_SRC1_VELXY", 5, 1),
        ("EK3_SRC1_POSZ", 2, 1), ("EK3_SRC1_VELZ", 0, 1),
        ("EK3_SRC1_YAW", 1, 1),
        ("EK3_SRC2_POSXY", 0, 1), ("EK3_SRC2_VELXY", 0, 1),
        ("EK3_SRC2_POSZ", 1, 1), ("EK3_SRC2_VELZ", 0, 1),
        ("EK3_SRC2_YAW", 0, 1),
        ("EK3_SRC3_POSXY", 0, 1), ("EK3_SRC3_VELXY", 0, 1),
        ("EK3_SRC3_POSZ", 1, 1), ("EK3_SRC3_VELZ", 0, 1),
        ("EK3_SRC3_YAW", 0, 1), ("EK3_SRC_OPTIONS", 0, 1),
        ("EK3_FLOW_USE", 1, 1), ("EK3_FLOW_M_NSE", 0.25, 9),
        ("EK3_FLOW_I_GATE", 300, 3), ("EK3_FLOW_DELAY", 10, 1),
        ("EK3_RNG_USE_HGT", 70, 2), ("EK3_RNG_M_NSE", 0.05, 9),
        ("EK3_RNG_I_GATE", 500, 3), ("EK3_RNG_USE_SPD", 2.0, 9),
        ("EK3_ABIAS_P_NSE", 0.002, 9), ("EK3_ACC_P_NSE", 0.35, 9),
        ("EK3_GYRO_P_NSE", 0.015, 9), ("EK3_ALT_M_NSE", 2.0, 9),
        ("EK3_GPS_CHECK", 0, 1), ("EK3_IMU_MASK", 3, 1),
        ("EK3_PRIMARY", 0, 2), ("EK3_MAG_CAL", 5, 1),
        ("EK3_VEL_I_GATE", 500, 3), ("EK3_POS_I_GATE", 500, 3),
        ("EK3_HGT_I_GATE", 500, 3), ("EK3_WIND_P_NSE", 0.1, 9),
        ("EK3_GLITCH_RAD", 25, 1), ("EK3_YAW_M_NSE", 0.5, 9),
        # optical flow
        ("FLOW_TYPE", 7, 1), ("FLOW_FXSCALER", 0, 4),
        ("FLOW_FYSCALER", 0, 4), ("FLOW_ORIENT_YAW", 0, 4),
        ("FLOW_POS_X", 0.0, 9), ("FLOW_POS_Y", 0.0, 9),
        ("FLOW_POS_Z", 0.02, 9), ("FLOW_ADDR", 0, 1),
        # rangefinders
        ("RNGFND1_TYPE", 7, 1), ("RNGFND1_ORIENT", 25, 1),
        ("RNGFND1_MIN", 0.05, 9), ("RNGFND1_MAX", 8.0, 9),
        ("RNGFND1_GNDCLEAR", 10, 1), ("RNGFND1_ADDR", 0, 1),
        ("RNGFND1_POS_X", 0.0, 9), ("RNGFND1_POS_Y", 0.0, 9),
        ("RNGFND1_POS_Z", 0.02, 9), ("RNGFND1_OFFSET", 0.0, 9),
        ("RNGFND1_SCALING", 1.0, 9),
        ("RNGFND2_TYPE", 0, 1), ("RNGFND2_ORIENT", 0, 1),
        ("RNGFND2_MIN", 0.1, 9), ("RNGFND2_MAX", 15.0, 9),
        # inertial sensors
        ("INS_ACCEL_FILTER", 20, 1), ("INS_GYRO_FILTER", 42, 1),
        ("INS_USE", 1, 1), ("INS_USE2", 1, 1), ("INS_USE3", 0, 1),
        ("INS_HNTCH_ENABLE", 1, 1), ("INS_HNTCH_MODE", 3, 1),
        ("INS_HNTCH_FREQ", 120, 9), ("INS_HNTCH_BW", 60, 9),
        ("INS_HNTCH_REF", 0.35, 9), ("INS_HNTCH_HMNCS", 3, 1),
        ("INS_LOG_BAT_MASK", 1, 1), ("INS_LOG_BAT_OPT", 2, 1),
        ("INS_GYR_CAL", 1, 1),
        ("INS_ACC1SCAL_X", 1.0012, 9), ("INS_ACC1SCAL_Y", 0.9987, 9),
        ("INS_ACC1SCAL_Z", 1.0041, 9), ("INS_ACC1OFFS_X", 0.0214, 9),
        ("INS_ACC1OFFS_Y", -0.0431, 9), ("INS_ACC1OFFS_Z", 0.1122, 9),
        # attitude
        ("ATC_ANG_RLL_P", 9.0, 9), ("ATC_ANG_PIT_P", 9.0, 9),
        ("ATC_ANG_YAW_P", 5.5, 9),
        ("ATC_RAT_RLL_P", 0.105, 9), ("ATC_RAT_RLL_I", 0.105, 9),
        ("ATC_RAT_RLL_D", 0.0048, 9), ("ATC_RAT_PIT_P", 0.108, 9),
        ("ATC_RAT_PIT_I", 0.108, 9), ("ATC_RAT_PIT_D", 0.0051, 9),
        ("ATC_RAT_YAW_P", 0.9, 9), ("ATC_RAT_YAW_I", 0.09, 9),
        ("ATC_RAT_YAW_D", 0.0, 9), ("ATC_INPUT_TC", 0.15, 9),
        ("ATC_ACCEL_R_MAX", 110000, 4), ("ATC_ACCEL_P_MAX", 110000, 4),
        ("ATC_ACCEL_Y_MAX", 27000, 4), ("ATC_SLEW_YAW", 6000, 4),
        ("ATC_THR_MIX_MIN", 0.12, 9), ("ATC_THR_MIX_MAX", 0.5, 9),
        ("ANGLE_MAX", 2000, 6),
        # position control and navigation
        ("PSC_NE_POS_P", 1.0, 9), ("PSC_NE_VEL_P", 2.0, 9),
        ("PSC_NE_VEL_I", 1.0, 9), ("PSC_NE_VEL_D", 0.25, 9),
        ("PSC_D_POS_P", 1.0, 9), ("PSC_D_VEL_P", 5.0, 9),
        ("PSC_D_ACC_P", 0.35, 9), ("PSC_D_ACC_I", 0.7, 9),
        ("PSC_ANGLE_MAX", 15, 9),
        ("WPNAV_SPD", 80, 9), ("WPNAV_SPD_UP", 60, 9),
        ("WPNAV_SPD_DN", 40, 9), ("WPNAV_ACC", 80, 9),
        ("WPNAV_ACC_Z", 100, 9), ("WPNAV_RADIUS_M", 0.3, 9),
        ("PILOT_SPD_UP", 60, 6), ("PILOT_SPD_DN", 40, 6),
        ("PILOT_ACC_Z", 100, 6), ("PILOT_TKO_ALT_M", 0.8, 9),
        ("LAND_SPEED", 40, 6), ("LAND_SPEED_HIGH", 0, 6),
        ("LAND_ALT_LOW", 80, 6), ("SURFTRAK_MODE", 1, 1),
        # fence and failsafes
        ("FENCE_ENABLE", 1, 1), ("FENCE_TYPE", 9, 1),
        ("FENCE_ACTION", 2, 1), ("FENCE_ALT_MAX", 1.2, 9),
        ("FENCE_ALT_MIN", -0.5, 9), ("FENCE_RADIUS", 6.0, 9),
        ("FENCE_MARGIN", 0.5, 9),
        ("FS_THR_ENABLE", 3, 1), ("FS_THR_VALUE", 975, 6),
        ("FS_GCS_ENABLE", 5, 1), ("FS_EKF_ACTION", 1, 1),
        ("FS_EKF_THRESH", 0.8, 9), ("FS_OPTIONS", 0, 6),
        ("FS_CRASH_CHECK", 1, 1), ("FS_VIBE_ENABLE", 1, 1),
        ("ARMING_CHECK", 1, 6), ("ARMING_RUDDER", 0, 1),
        ("DISARM_DELAY", 10, 1), ("BRD_SAFETY_DEFLT", 0, 1),
        ("BRD_SAFETYOPTION", 3, 1),
        # motors and battery
        ("MOT_SPIN_ARM", 0.08, 9), ("MOT_SPIN_MIN", 0.12, 9),
        ("MOT_SPIN_MAX", 0.95, 9), ("MOT_THST_HOVER", 0.31, 9),
        ("MOT_THST_EXPO", 0.55, 9), ("MOT_HOVER_LEARN", 2, 1),
        ("MOT_PWM_TYPE", 6, 1), ("MOT_BAT_VOLT_MAX", 16.8, 9),
        ("MOT_BAT_VOLT_MIN", 13.2, 9),
        ("BATT_MONITOR", 4, 1), ("BATT_CAPACITY", 1300, 6),
        ("BATT_LOW_VOLT", 14.0, 9), ("BATT_CRT_VOLT", 13.5, 9),
        ("BATT_LOW_MAH", 0, 6), ("BATT_FS_LOW_ACT", 1, 1),
        ("BATT_FS_CRT_ACT", 1, 1),
        # compass, GPS, ports, logging
        ("COMPASS_ENABLE", 1, 1), ("COMPASS_USE", 1, 1),
        ("COMPASS_USE2", 0, 1), ("COMPASS_USE3", 0, 1),
        ("COMPASS_LEARN", 0, 1), ("COMPASS_ORIENT", 0, 1),
        ("GPS_TYPE", 0, 1), ("GPS1_TYPE", 0, 1),
        ("SERIAL0_BAUD", 115, 3), ("SERIAL0_PROTOCOL", 2, 2),
        ("SERIAL1_BAUD", 57, 3), ("SERIAL1_PROTOCOL", 2, 2),
        ("SERIAL2_BAUD", 115, 3), ("SERIAL2_PROTOCOL", 2, 2),
        ("SERIAL3_BAUD", 115, 3), ("SERIAL3_PROTOCOL", 5, 2),
        ("SERIAL4_BAUD", 115, 3), ("SERIAL4_PROTOCOL", 23, 2),
        ("SCHED_LOOP_RATE", 400, 4),
        ("LOG_BITMASK", 180222, 6), ("LOG_DISARMED", 0, 1),
        ("LOG_FILE_DSRMROT", 1, 1),
        ("RSSI_TYPE", 0, 1), ("OSD_TYPE", 1, 1), ("OSD_TYPE2", 0, 1),
        ("VTX_ENABLE", 0, 1),
        ("FRAME_CLASS", 1, 1), ("FRAME_TYPE", 1, 1),
        ("AHRS_ORIENTATION", 0, 1), ("AHRS_TRIM_X", 0.0021, 9),
        ("AHRS_TRIM_Y", -0.0113, 9), ("AHRS_TRIM_Z", 0.0, 9),
        ("BARO_PRIMARY", 0, 1), ("BARO1_GND_PRESS", 100124.5, 9),
        ("RC1_MIN", 1000, 3), ("RC1_MAX", 2000, 3), ("RC1_TRIM", 1500, 3),
        ("RC5_OPTION", 0, 3), ("RC6_OPTION", 0, 3), ("RC7_OPTION", 7, 3),
        ("RC8_OPTION", 0, 3), ("RC9_OPTION", 0, 3),
        ("FLTMODE1", 2, 1), ("FLTMODE2", 5, 1), ("FLTMODE3", 15, 1),
        ("FLTMODE4", 4, 1), ("FLTMODE5", 9, 1), ("FLTMODE6", 0, 1),
        ("FLTMODE_CH", 5, 1), ("SIMPLE", 0, 1), ("SUPER_SIMPLE", 0, 3),
        ("THR_DZ", 100, 6), ("TUNE", 0, 3),
        ("SERVO1_FUNCTION", 35, 2), ("SERVO2_FUNCTION", 36, 2),
        ("SERVO3_FUNCTION", 33, 2), ("SERVO4_FUNCTION", 34, 2),
        ("SERVO5_FUNCTION", 0, 2), ("SERVO6_FUNCTION", 0, 2),
        ("SERVO7_FUNCTION", 0, 2), ("SERVO8_FUNCTION", 0, 2),
        ("SERVO_BLH_BDMASK", 15, 6), ("SERVO_BLH_AUTO", 1, 1),
        # motor direction and the ESC-passthrough fallback behind it
        ("SERVO_BLH_RVMASK", 0, 6), ("SERVO_BLH_MASK", 0, 6),
        ("SERVO_BLH_PORT", 0, 1), ("SERVO_BLH_3DMASK", 0, 6),
        ("SERVO_DSHOT_RATE", 0, 1),
        # one group per MAVLink port, counted from SERIAL0: five of them here
        *[(f"MAV{k}_{what}", 2 if (k, what) == (2, "OPTIONS") else 0,
           6 if what == "OPTIONS" else 3)
          for k in range(1, 6)
          for what in ("OPTIONS", "RAW_SENS", "EXT_STAT", "RC_CHAN", "RAW_CTRL",
                       "POSITION", "EXTRA1", "EXTRA2", "EXTRA3", "PARAMS",
                       "ADSB")],
        ("SERIAL1_OPTIONS", 0, 3), ("SERIAL2_OPTIONS", 0, 3),
        ("SERIAL3_OPTIONS", 0, 3), ("SERIAL4_OPTIONS", 0, 3),
        ("SERIAL5_OPTIONS", 0, 3), ("SERIAL6_OPTIONS", 0, 3),
        ("SERIAL7_OPTIONS", 0, 3), ("SERIAL8_OPTIONS", 0, 3),
        ("SERIAL5_PROTOCOL", -1, 2), ("SERIAL5_BAUD", 57, 3),
        ("SERIAL6_PROTOCOL", 2, 2),
        ("SERIAL6_BAUD", 460, 3), ("SERIAL7_PROTOCOL", 16, 2),
        ("SERIAL7_BAUD", 115, 3), ("SERIAL8_PROTOCOL", 2, 2),
        ("SERIAL8_BAUD", 921, 3),
        ("RC10_OPTION", 0, 3),
        ("RC11_OPTION", 0, 3), ("RC12_OPTION", 0, 3),
        ("BATT_VOLT_MULT", 21.12, 9), ("BATT_AMP_PERVLT", 40.2, 9),
        ("RTL_ALT_M", 15.0, 9), ("RTL_ALT_FINAL_M", 0.0, 9),
        ("RTL_LOIT_TIME", 5000, 5), ("RTL_SPEED_MS", 0.0, 9),
        ("RTL_ALT_TYPE", 0, 1),
        ("STAT_BOOTCNT", 412, 3), ("STAT_FLTTIME", 10947, 5),
        ("STAT_RUNTIME", 139882, 5),
    ]
    return [(n, float(v), int(t)) for n, v, t in T]
