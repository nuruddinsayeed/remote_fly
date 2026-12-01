"""Speech to text for spoken instructions. The transcript goes into the
instruction box for the operator to read; it is never planned or flown
without the operator pressing Plan and then Approve.

Engines, in the order 'auto' tries them:
  openai  - any OpenAI-compatible /v1/audio/transcriptions server, e.g. a
            local faster-whisper server (set Voice > STT address);
  whisper - faster-whisper inside this backend (pip install faster-whisper);
  browser - the browser's own speech recognition (the frontend falls back to
            it; in Chrome this sends audio to Google, so it is not local).
"""
from __future__ import annotations

import io
import json
import tempfile
import threading
import urllib.request
import uuid
from typing import Any, Dict, Optional

from .settings import SETTINGS

_model = None
_model_name: Optional[str] = None
_lock = threading.Lock()


def _have_faster_whisper() -> bool:
    try:
        import faster_whisper  # noqa: F401
        return True
    except ImportError:
        return False


def status() -> Dict[str, Any]:
    v = SETTINGS.get()["voice"]
    engines = []
    if v.get("stt_url"):
        engines.append("openai")
    if _have_faster_whisper():
        engines.append("whisper")
    engine = v.get("engine", "auto")
    if engine == "auto":
        engine = engines[0] if engines else "browser"
    return {"engine": engine, "server_engines": engines,
            "server_available": engine in engines, "language": v.get("language", "en")}


def _openai(audio: bytes, filename: str, v: Dict[str, Any]) -> str:
    boundary = uuid.uuid4().hex
    body = io.BytesIO()
    for name, value in (("model", v.get("stt_model", "whisper-1")),
                        ("language", v.get("language", "en"))):
        body.write(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
    body.write(f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
               f"Content-Type: application/octet-stream\r\n\r\n".encode())
    body.write(audio)
    body.write(f"\r\n--{boundary}--\r\n".encode())
    url = v["stt_url"].rstrip("/") + "/audio/transcriptions"
    req = urllib.request.Request(url, data=body.getvalue(),
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode()).get("text", "").strip()


def _whisper(audio: bytes, v: Dict[str, Any]) -> str:
    global _model, _model_name
    from faster_whisper import WhisperModel
    name = v.get("whisper_model", "base")
    with _lock:
        if _model is None or _model_name != name:
            _model, _model_name = WhisperModel(name, device="auto", compute_type="int8"), name
        with tempfile.NamedTemporaryFile(suffix=".webm") as f:
            f.write(audio)
            f.flush()
            segments, _ = _model.transcribe(f.name, language=v.get("language") or None,
                                            vad_filter=True)
            return " ".join(s.text.strip() for s in segments).strip()


def transcribe(audio: bytes, filename: str = "speech.webm") -> Dict[str, Any]:
    v = SETTINGS.get()["voice"]
    st = status()
    if not st["server_available"]:
        raise LookupError("no speech-to-text engine on the server; the browser's is used")
    text = _openai(audio, filename, v) if st["engine"] == "openai" else _whisper(audio, v)
    return {"text": text, "engine": st["engine"]}
