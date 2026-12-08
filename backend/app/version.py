"""The dashboard's version, read from the VERSION file at the repository root."""
from pathlib import Path

_FILE = Path(__file__).resolve().parents[2] / "VERSION"

try:
    VERSION = _FILE.read_text(encoding="utf-8").strip() or "0.0.0"
except OSError:
    VERSION = "0.0.0"
