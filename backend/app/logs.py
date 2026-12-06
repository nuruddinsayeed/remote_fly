"""The flight controller's own logs: list them, fetch one, erase them all.

    browser ──REST──► [ LogStore ] ──LOG_REQUEST_LIST──► flight controller
                                  ◄──LOG_ENTRY x N──
                                  ──LOG_REQUEST_DATA──►
                                  ◄──LOG_DATA x many──

These are the `.bin` dataflash logs: the IMU, the estimator, the vibration and
everything else the ground-station log does not carry. They are what the
analysis tools in `drone_agent/tools/` read.

Two things govern the design:

  * **It is slow.** A log arrives 90 bytes at a time, and on this aircraft
    those 90 bytes cross an ELRS link meant for telemetry. A megabyte is
    tens of minutes, not seconds. So the transfer reports measured throughput
    and an estimate from it rather than a spinner, it can be stopped, and what
    has already arrived is kept: asking for the same log again carries on from
    the holes rather than starting over. For a log of any size, taking the SD
    card out is faster, and the UI says so.
  * **UDP loses messages.** Each LOG_DATA says which offset it carries, so
    the holes are known exactly. When the stream goes quiet the missing ranges
    are asked for again, and a log is only ever called complete when every
    byte is present -- a `.bin` with a hole in it is not a shorter log, it is
    a corrupt one.

Safety. Erasing is refused unless the aircraft is disarmed with no mission
running, and goes nowhere near the LLM. Downloading is refused while armed:
it floods the same link the aircraft is flying on.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .bus import BUS
from .settings import SETTINGS_FILE, SIM

LIST_TIMEOUT_S = 20.0
LIST_TRIES = 4
QUIET_S = 2.5            # no LOG_DATA for this long: ask for the holes
CHUNK = 90               # bytes per LOG_DATA, fixed by the message
STALL_S = 90.0           # nothing at all for this long: give up
MAX_ROUNDS = 80          # passes over the holes before giving up


def human_size(n: int) -> str:
    if n is None:
        return "—"
    for unit, step in (("MB", 1 << 20), ("kB", 1 << 10)):
        if n >= step:
            return f"{n / step:.1f} {unit}"
    return f"{n} B"


@dataclass
class LogEntry:
    id: int
    size: int = 0
    time_utc: int = 0

    def to_json(self) -> Dict[str, Any]:
        return {"id": self.id, "size": self.size,
                "size_text": human_size(self.size),
                "time_utc": self.time_utc or None}


@dataclass
class Transfer:
    """One log being fetched, and how far it has got.

    What arrived is tracked as one flag per 90-byte piece rather than as a
    list of merged ranges. That matters: a lossy transfer leaves thousands of
    separate pieces, and merging ranges on every arriving message made the
    receiving thread slower than the data, so the socket buffer overflowed
    and the transfer lost far more than the link did. A flag is one array
    write, whatever the state of the rest of the file.
    """

    log_id: int = -1
    size: int = 0
    path: Optional[Path] = None
    buf: bytearray = field(default_factory=bytearray)
    got: bytearray = field(default_factory=bytearray)   # one flag per piece
    n_bytes: int = 0
    started: float = 0.0
    bytes_at_start: int = 0
    last_data: float = 0.0
    status: str = "idle"       # idle | running | done | failed | cancelled
    message: str = ""

    def prepare(self) -> None:
        if len(self.buf) != self.size:
            self.buf = bytearray(self.size)
            self.got = bytearray((self.size + CHUNK - 1) // CHUNK)
            self.n_bytes = 0

    def received(self) -> int:
        return self.n_bytes

    def add(self, ofs: int, data: bytes) -> None:
        end = min(ofs + len(data), self.size)
        if end <= ofs or not self.got:
            return
        self.buf[ofs:end] = data[:end - ofs]
        # only pieces this message covers completely are marked, so a flag
        # always means "these bytes are the drone's"
        for c in range((ofs + CHUNK - 1) // CHUNK, end // CHUNK):
            if not self.got[c]:
                self.got[c] = 1
                self.n_bytes += CHUNK
        if end == self.size:                    # the short piece at the end
            c = (self.size - 1) // CHUNK
            if not self.got[c] and ofs <= c * CHUNK:
                self.got[c] = 1
                self.n_bytes += self.size - c * CHUNK

    def holes(self) -> List[Tuple[int, int]]:
        """What is still missing, as byte ranges. Walked only when a round of
        re-requests is due, not per message."""
        out: List[Tuple[int, int]] = []
        at: Optional[int] = None
        for c, flag in enumerate(self.got):
            if not flag and at is None:
                at = c
            elif flag and at is not None:
                out.append((at * CHUNK, c * CHUNK))
                at = None
        if at is not None:
            out.append((at * CHUNK, self.size))
        return out

    def rate(self) -> float:
        dt = time.monotonic() - self.started
        got = self.received() - self.bytes_at_start
        return got / dt if dt > 1.0 and got > 0 else 0.0

    def to_json(self) -> Dict[str, Any]:
        got, rate = self.received(), self.rate()
        left = max(0, self.size - got)
        return {"log_id": self.log_id, "status": self.status,
                "size": self.size, "received": got,
                "pct": round(100.0 * got / self.size, 1) if self.size else 0.0,
                "rate_bps": round(rate),
                "rate_text": f"{human_size(int(rate))}/s" if rate else "—",
                "eta_s": round(left / rate) if rate > 0 else None,
                "size_text": human_size(self.size),
                "received_text": human_size(got),
                "message": self.message,
                "file": self.path.name if self.path else None}


class LogStore:
    def __init__(self, link: Any) -> None:
        self._link = link
        self._lock = threading.Lock()
        self._entries: Dict[int, LogEntry] = {}
        self._num_logs = 0
        self._listing = False
        self._list_done = 0.0
        self._t = Transfer()
        self._cancel = threading.Event()
        self._thread: Optional[threading.Thread] = None

    # ───────────── where the files land
    def dir(self) -> Path:
        return SETTINGS_FILE.parent / "logs"

    def files(self) -> List[Dict[str, Any]]:
        d = self.dir()
        if not d.is_dir():
            return []
        out = []
        for f in sorted(d.glob("*.bin"), key=lambda p: p.stat().st_mtime
                        if p.exists() else 0, reverse=True):
            try:
                st = f.stat()
            except OSError:
                continue
            out.append({"name": f.name, "size": st.st_size,
                        "size_text": human_size(st.st_size), "t": st.st_mtime})
        return out[:60]

    # ───────────── state
    def busy(self) -> bool:
        with self._lock:
            return self._listing or self._t.status == "running"

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            entries = [e.to_json() for e in
                       sorted(self._entries.values(), key=lambda e: -e.id)]
            transfer = self._t.to_json()
            listing = self._listing
            done = self._list_done
        return {"logs": entries, "listing": listing,
                "listed_at": done or None, "transfer": transfer,
                "files": self.files(), "dir": str(self.dir()),
                "available": self._available()}

    def _available(self) -> Dict[str, Any]:
        armed, mode, fresh = self._link.state_for_params()
        if not SIM and not self._link.link_ready():
            return {"ok": False, "why": "no MAVLink link to the drone"}
        if armed:
            return {"ok": False, "armed": True,
                    "why": "the drone is armed. Logs are fetched on the "
                           "ground: this uses the link it is flying on."}
        if not fresh and not SIM:
            return {"ok": False, "why": "no fresh heartbeat from the flight "
                                        "controller"}
        return {"ok": True, "mode": mode}

    def _publish(self) -> None:
        with self._lock:
            BUS.publish("logs", {"transfer": self._t.to_json(),
                                 "listing": self._listing,
                                 "count": len(self._entries)})

    # ───────────── receiving
    def on_log_entry(self, m: Any) -> None:
        with self._lock:
            self._num_logs = int(m.num_logs)
            if m.num_logs == 0:
                self._listing = False
                self._list_done = time.time()
                return
            self._entries[int(m.id)] = LogEntry(
                id=int(m.id), size=int(m.size), time_utc=int(m.time_utc))
            if len(self._entries) >= self._num_logs:
                self._listing = False
                self._list_done = time.time()

    def on_log_data(self, m: Any) -> None:
        with self._lock:
            t = self._t
            if t.status != "running" or int(m.id) != t.log_id:
                return
            n = int(m.count)
            if n <= 0:
                t.last_data = time.monotonic()
                return
            data = bytes(bytearray(m.data[:n]))
            ofs = int(m.ofs)
            if ofs + len(data) > t.size:        # the tail chunk overruns
                data = data[:max(0, t.size - ofs)]
            if data:
                t.add(ofs, data)
            t.last_data = time.monotonic()

    # ───────────── listing
    def refresh(self) -> Dict[str, Any]:
        gate = self._available()
        if not gate.get("ok"):
            return {"ok": False, "error": gate["why"]}
        if self.busy():
            return {"ok": False, "error": "a log transfer is already running"}
        if SIM:
            return self._sim_list()
        with self._lock:
            self._entries.clear()
            self._listing = True
        BUS.logline("logs", "asking the flight controller for its log list")
        self._publish()
        deadline = time.monotonic() + LIST_TIMEOUT_S
        tries, last_ask = 0, 0.0
        while time.monotonic() < deadline:
            if time.monotonic() - last_ask > 4.0:
                if tries >= LIST_TRIES:
                    break
                tries, last_ask = tries + 1, time.monotonic()
                self._link.log_request_list(0, 0xFFFF)
            time.sleep(0.2)
            with self._lock:
                if not self._listing:
                    break
        with self._lock:
            self._listing = False
            self._list_done = time.time()
            n, want = len(self._entries), self._num_logs
        self._link.log_request_end()
        self._publish()
        if not n:
            BUS.logline("logs", "the flight controller listed no logs", "warn")
            return {"ok": True, "count": 0,
                    "note": "the flight controller listed no logs"}
        BUS.logline("logs", f"{n} log(s) on the flight controller"
                    + (f" (it said {want})" if want and want != n else ""))
        return {"ok": True, "count": n, "expected": want}

    def _sim_list(self) -> Dict[str, Any]:
        now = int(time.time())
        with self._lock:
            self._entries = {i: LogEntry(id=i, size=s, time_utc=now - d)
                             for i, s, d in ((41, 1_452_992, 86400),
                                             (42, 2_883_584, 7200),
                                             (43, 311_296, 600))}
            self._num_logs, self._listing = 3, False
            self._list_done = time.time()
        self._publish()
        return {"ok": True, "count": 3}

    # ───────────── fetching one log
    def start_download(self, log_id: int) -> Dict[str, Any]:
        gate = self._available()
        if not gate.get("ok"):
            return {"ok": False, "error": gate["why"]}
        with self._lock:
            if self._t.status == "running" or self._listing:
                return {"ok": False, "error": "a log transfer is already "
                                              "running"}
            entry = self._entries.get(int(log_id))
        if entry is None:
            return {"ok": False, "error": f"log {log_id} is not in the list. "
                                          f"Refresh the list first."}
        if entry.size <= 0:
            return {"ok": False, "error": f"the flight controller reports log "
                                          f"{log_id} as empty"}
        with self._lock:
            # carry on from what a stopped or failed attempt already has
            same = (self._t.log_id == int(log_id)
                    and len(self._t.buf) == entry.size and self._t.got)
            keep_buf = self._t.buf if same else bytearray()
            keep_got = self._t.got if same else bytearray()
            keep_n = self._t.n_bytes if same else 0
            self._cancel.clear()
            self._t = Transfer(log_id=int(log_id), size=entry.size,
                               buf=keep_buf, got=keep_got, n_bytes=keep_n,
                               started=time.monotonic(),
                               bytes_at_start=keep_n,
                               last_data=time.monotonic(), status="running",
                               message="asking for the log")
            self._t.prepare()
            resumed = self._t.received()
            self._thread = threading.Thread(target=self._download_loop,
                                            args=(int(log_id), entry),
                                            daemon=True)
            self._thread.start()
        BUS.logline("logs", f"fetching log {log_id} ({human_size(entry.size)})"
                    + (f", carrying on from {human_size(resumed)}"
                       if resumed else ""), "warn")
        self._publish()
        return {"ok": True, "log_id": int(log_id), "size": entry.size,
                "resumed": resumed}

    def cancel(self) -> Dict[str, Any]:
        with self._lock:
            running = self._t.status == "running"
        if not running:
            return {"ok": False, "error": "nothing is being fetched"}
        self._cancel.set()
        return {"ok": True}

    def _download_loop(self, log_id: int, entry: LogEntry) -> None:
        if SIM:
            self._sim_download(log_id, entry)
            return
        link = self._link
        start = min((a for a, _ in self._hole_list()), default=0)
        link.log_request_data(log_id, start, 0xFFFFFFFF)
        last_pub, last_fill, rounds = 0.0, time.monotonic(), 0
        note = ""
        while not self._cancel.is_set():
            time.sleep(0.2)
            now = time.monotonic()
            with self._lock:
                t = self._t
                got, quiet = t.received(), now - t.last_data
                # built here each time round, so the note about the gaps is
                # not overwritten a fifth of a second after it is set
                t.message = f"{human_size(got)} of {human_size(t.size)}{note}"
            if now - last_pub > 0.6:
                last_pub = now
                self._publish()
            if got >= entry.size:
                break
            if quiet > STALL_S:
                self._finish("failed", "the flight controller stopped sending "
                             f"after {human_size(got)}. Try again: what has "
                             f"arrived is kept.", "error")
                return
            if quiet < QUIET_S or now - last_fill < QUIET_S:
                continue
            last_fill = now
            holes = self._hole_list()
            if not holes:
                break
            rounds += 1
            if rounds > MAX_ROUNDS:
                self._finish("failed", f"gave up with {human_size(got)} of "
                             f"{human_size(entry.size)} after {MAX_ROUNDS} "
                             f"attempts at the gaps. What arrived is kept.",
                             "error")
                return
            missing = sum(b - a for a, b in holes)
            note = (f" · {human_size(missing)} still missing in "
                    f"{len(holes)} piece(s), asking again (pass {rounds})")
            # ArduPilot keeps one pending transfer at a time, so a second
            # LOG_REQUEST_DATA replaces the first rather than queueing behind
            # it: asking for several ranges in a row would leave only the last
            # one in effect. One range from the first gap onwards re-streams
            # everything after it, and each pass recovers most of what the
            # previous one dropped, so the holes close quickly.
            link.log_request_data(log_id, holes[0][0],
                                  entry.size - holes[0][0])
            with self._lock:
                self._t.last_data = time.monotonic()

        if self._cancel.is_set():
            self._finish("cancelled", "stopped. What arrived is kept: asking "
                         "for this log again carries on from here.", "warn")
            link.log_request_end()
            return
        self._write_out(log_id, entry)
        link.log_request_end()

    def _hole_list(self) -> List[Tuple[int, int]]:
        with self._lock:
            return self._t.holes()

    def _write_out(self, log_id: int, entry: LogEntry) -> None:
        board = (self._link.identity().get("board") or "log")
        when = (time.strftime("%Y-%m-%d_%H%M%S",
                              time.localtime(entry.time_utc))
                if entry.time_utc else time.strftime("%Y-%m-%d_%H%M%S"))
        try:
            d = self.dir()
            d.mkdir(parents=True, exist_ok=True)
            path = d / f"{board}_{log_id:04d}_{when}.bin"
            with self._lock:
                data = bytes(self._t.buf[:entry.size])
            path.write_bytes(data)
            with self._lock:
                self._t.path = path
            self._finish("done", f"saved as {path.name} "
                                 f"({human_size(len(data))})")
        except OSError as e:
            self._finish("failed", f"the log arrived but could not be saved: "
                                   f"{e}", "error")

    def _finish(self, status: str, message: str, level: str = "info") -> None:
        with self._lock:
            self._t.status = status
            self._t.message = message
        BUS.logline("logs", message, level)
        self._publish()

    def _sim_download(self, log_id: int, entry: LogEntry) -> None:
        """A simulated transfer at a believable rate, so the tab can be used
        and watched without an aircraft."""
        blob = bytes(range(256)) * 64
        with self._lock:
            holes = self._t.holes()
        ofs = holes[0][0] if holes else 0
        while ofs < entry.size and not self._cancel.is_set():
            step = min(CHUNK * 20, entry.size - ofs)
            with self._lock:
                self._t.add(ofs, (blob * (step // len(blob) + 1))[:step])
                self._t.last_data = time.monotonic()
                self._t.message = (f"{human_size(self._t.received())} of "
                                   f"{human_size(entry.size)}")
            ofs += step
            self._publish()
            time.sleep(0.05)
        if self._cancel.is_set():
            self._finish("cancelled", "stopped. What arrived is kept.", "warn")
            return
        self._write_out(log_id, entry)

    # ───────────── erasing
    def erase(self) -> Dict[str, Any]:
        gate = self._available()
        if not gate.get("ok"):
            return {"ok": False, "error": gate["why"]}
        if self.busy():
            return {"ok": False, "error": "a log transfer is running"}
        BUS.logline("logs", "ERASING every log on the flight controller",
                    "warn")
        if not SIM:
            for _ in range(3):           # UDP: say it more than once
                self._link.log_erase()
                time.sleep(0.2)
        with self._lock:
            self._entries.clear()
            self._num_logs = 0
        self._publish()
        # ArduPilot erases the dataflash in the background and says nothing
        # when it is done, so the list is simply re-read a moment later
        time.sleep(1.5 if not SIM else 0.2)
        res = self.refresh()
        left = res.get("count", 0)
        BUS.logline("logs", f"erase sent; the flight controller now lists "
                            f"{left} log(s)", "warn" if left else "info")
        return {"ok": True, "remaining": left}
