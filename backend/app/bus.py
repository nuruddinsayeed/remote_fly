"""A small publish/subscribe hub. Worker threads (MAVLink, camera, mission)
publish; every open WebSocket gets its own asyncio queue."""
from __future__ import annotations

import asyncio
import collections
import threading
import time
from typing import Any, Deque, Dict, List, Optional, Set


# Kinds where only the newest value matters. Attitude comes 50 times a second
# over a wire: queued up behind a slow browser it would show the past, and
# push log lines out of the queue to do it.
LATEST_ONLY = ("attitude",)


class Outbox(asyncio.Queue):
    """One browser's queue. At most one message of each LATEST_ONLY kind waits
    in it; a newer one takes its place."""

    def __init__(self, maxsize: int = 0) -> None:
        self._waiting: Dict[str, Dict[str, Any]] = {}
        super().__init__(maxsize)

    def offer(self, msg: Dict[str, Any]) -> None:
        kind = msg["type"]
        if kind in self._waiting:
            self._waiting[kind].update(msg)
            return
        if self.full():         # a slow browser loses old frames, not new ones
            self.get_nowait()
        if kind in LATEST_ONLY:
            msg = self._waiting[kind] = dict(msg)
        self.put_nowait(msg)

    def _get(self) -> Dict[str, Any]:       # asyncio.Queue's hook for subclasses
        msg = super()._get()
        self._waiting.pop(msg["type"], None)
        return msg


class Bus:
    def __init__(self) -> None:
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._queues: Set[Outbox] = set()
        self._lock = threading.Lock()
        self.log: Deque[Dict[str, Any]] = collections.deque(maxlen=600)

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self) -> Outbox:
        q = Outbox(maxsize=200)
        with self._lock:
            self._queues.add(q)
        return q

    def unsubscribe(self, q: Outbox) -> None:
        with self._lock:
            self._queues.discard(q)

    def publish(self, kind: str, data: Any) -> None:
        msg = {"type": kind, "t": time.time(), "data": data}
        if self._loop is None:
            return
        with self._lock:
            queues = list(self._queues)
        for q in queues:
            self._loop.call_soon_threadsafe(q.offer, msg)

    def logline(self, source: str, text: str, level: str = "info") -> None:
        entry = {"t": time.time(), "source": source, "level": level,
                 "text": text.rstrip()}
        self.log.append(entry)
        self.publish("log", entry)

    def recent_log(self, n: int = 300) -> List[Dict[str, Any]]:
        return list(self.log)[-n:]


BUS = Bus()
