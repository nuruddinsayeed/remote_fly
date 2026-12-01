"""A small publish/subscribe hub. Worker threads (MAVLink, camera, mission)
publish; every open WebSocket gets its own asyncio queue."""
from __future__ import annotations

import asyncio
import collections
import threading
import time
from typing import Any, Deque, Dict, List, Optional, Set


class Bus:
    def __init__(self) -> None:
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._queues: Set[asyncio.Queue] = set()
        self._lock = threading.Lock()
        self.log: Deque[Dict[str, Any]] = collections.deque(maxlen=600)

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=200)
        with self._lock:
            self._queues.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        with self._lock:
            self._queues.discard(q)

    def publish(self, kind: str, data: Any) -> None:
        msg = {"type": kind, "t": time.time(), "data": data}
        if self._loop is None:
            return
        with self._lock:
            queues = list(self._queues)
        for q in queues:
            self._loop.call_soon_threadsafe(self._offer, q, msg)

    @staticmethod
    def _offer(q: asyncio.Queue, msg: Dict[str, Any]) -> None:
        if q.full():            # a slow browser loses old frames, not new ones
            try:
                q.get_nowait()
            except asyncio.QueueEmpty:
                pass
        q.put_nowait(msg)

    def logline(self, source: str, text: str, level: str = "info") -> None:
        entry = {"t": time.time(), "source": source, "level": level,
                 "text": text.rstrip()}
        self.log.append(entry)
        self.publish("log", entry)

    def recent_log(self, n: int = 300) -> List[Dict[str, Any]]:
        return list(self.log)[-n:]


BUS = Bus()
