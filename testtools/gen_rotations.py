#!/usr/bin/env python3
"""Derive every board-rotation matrix from ArduPilot's own source.

Vector3::rotate() (AP_Math/vector3.cpp) writes each rotation out by hand as
assignments to x, y and z. Applying a case to the three basis vectors gives
its matrix, with no interpretation on our part. The result is the fixture
test_rotations.mjs checks lib/rotations.js against, so the table in the app
is answerable to the firmware rather than to a reading of the names.

Usage: gen_rotations.py <path to vector3.cpp> [out.json]
"""
import json
import math
import re
import sys


def blocks(body):
    out, cur = [], None
    for line in body.splitlines():
        line = line.strip()
        m = re.match(r"case (ROTATION_\w+):\s*\{?", line)
        if m:
            if cur is None or cur["stmts"]:
                cur = {"names": [], "stmts": []}
                out.append(cur)
            cur["names"].append(m.group(1))
            continue
        line = re.sub(r"//.*$", "", line).strip()   # drop trailing comments
        if cur is None or not line:
            continue
        if line in ("{", "}", "return;", "default:", "break;"):
            continue
        if "switch" in line:
            continue
        cur["stmts"].append(line)
    return [b for b in out if b["stmts"]]


def apply(stmts, v):
    env = {"x": float(v[0]), "y": float(v[1]), "z": float(v[2]), "tmp": 0.0,
           "H": math.sqrt(2) / 2}
    for st in stmts:
        st = st.replace("HALF_SQRT_2", "H").replace("(ftype)", "")
        # C++ declarations: "const T sin_pitch = ..." is a plain assignment
        st = re.sub(r"\bconst\s+", "", st)
        st = re.sub(r"\bT\s+(?=\w)", "", st)
        for part in st.rstrip(";").split(";"):
            part = part.strip()
            if part and not part.startswith("return"):
                exec(part, {}, env)              # noqa: S102 — ArduPilot's own
    return env["x"], env["y"], env["z"]


def main(argv):
    src = open(argv[1]).read()
    body = src[src.index("void Vector3<T>::rotate(enum Rotation rotation)"):]
    body = body[:body.index("\n}\n")]
    got = {}
    for b in blocks(body):
        try:
            cols = [apply(b["stmts"], e)
                    for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]
        except Exception as e:                   # noqa: BLE001
            print(f"  skipped {b['names']}: {e}", file=sys.stderr)
            continue
        m = [[round(cols[c][r], 12) for c in range(3)] for r in range(3)]
        for nm in b["names"]:
            got[nm.replace("ROTATION_", "")] = m
    # ROTATION_NONE only returns, so it never has a body of its own
    got["NONE"] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    out = argv[2] if len(argv) > 2 else "rot_expected.json"
    with open(out, "w") as f:
        json.dump(got, f, indent=1, sort_keys=True)
    print(f"{len(got)} rotations -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
