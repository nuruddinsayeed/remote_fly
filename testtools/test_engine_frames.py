"""The browser's MAVLink code (frontend/src/engine/mavlink.js) against pymavlink.

    python testtools/test_engine_frames.py

Needs only Node and pymavlink; no backend, no drone. Every message the engine
uses is filled with random values, and:

  1. what JavaScript encodes is byte for byte what pymavlink encodes;
  2. what pymavlink encodes, as MAVLink 1, 2 and signed 2, JavaScript reads
     back with the same values;
  3. that still holds when the stream arrives in random pieces with noise in
     between, and no damaged frame is ever taken for a good one.
"""
import json
import math
import os
import pathlib
import random
import re
import struct
import subprocess
import sys

os.environ["MAVLINK20"] = "1"
from pymavlink.dialects.v10 import ardupilotmega as v1        # noqa: E402
from pymavlink.dialects.v20 import ardupilotmega as v2        # noqa: E402

ENGINE = pathlib.Path(__file__).resolve().parent.parent / "frontend" / "src" / "engine"
rng = random.Random(20)
fails = []


def check(name, ok, detail=""):
    print(f"  {'ok  ' if ok else 'FAIL'} {name}" + (f"  {detail}" if detail and not ok else ""))
    if not ok:
        fails.append(name)


def node(script, data):
    out = subprocess.run(["node", "--input-type=module", "-e",
                          f"import {{ encode, Parser }} from {json.dumps((ENGINE / 'mavlink.js').as_uri())}\n"
                          "import { readFileSync } from 'node:fs'\n"
                          "const data = JSON.parse(readFileSync(0, 'utf8'))\n" + script],
                         input=json.dumps(data), capture_output=True, text=True, timeout=60)
    if out.returncode:
        sys.exit(out.stderr)
    return json.loads(out.stdout)


# the layouts the engine uses, as it has them
layouts = {}
for name, body in re.findall(r"^  (\w+): \{ id: \d+, crc: \d+, size: \d+, fields: '([^']+)' \},$",
                             (ENGINE / "messages.js").read_text(encoding="utf-8"), re.M):
    layouts[name] = re.findall(r"(\w+):(\w+)(?:\[(\d+)\])?@", body)

RANGE = {"u8": (0, 255), "i8": (-128, 127), "u16": (0, 65535), "i16": (-32768, 32767),
         "u32": (0, 2**32 - 1), "i32": (-2**31, 2**31 - 1),
         "u64": (0, 2**53 - 1), "i64": (-2**52, 2**52)}


def value(kind, count):
    if kind == "char":
        return "".join(rng.choice("ABCxyz_019 .:") for _ in range(rng.randint(0, int(count))))
    if kind == "f32":
        one = lambda: struct.unpack("<f", struct.pack("<f", rng.uniform(-1000, 1000)))[0]
    else:
        lo, hi = RANGE[kind]
        one = lambda: rng.choice([lo, hi, 0, rng.randint(lo, hi)])
    return [one() for _ in range(int(count))] if count else one()


def python_message(ns, name, vals):
    cls = {c.msgname: c for c in ns.mavlink_map.values()}[name]
    kind = dict(zip(cls.fieldnames, cls.fieldtypes))
    length = dict(zip(cls.ordered_fieldnames, cls.array_lengths))
    args = []
    for f in cls.fieldnames:
        # fields the engine does not have came with MAVLink 2: leave them zero
        v = vals.get(f, b"" if kind[f] == "char" else [0] * length[f] if length[f] else 0)
        args.append(v.encode() if isinstance(v, str) else v)
    return cls(*args)


cases = [{"name": n, "vals": {f: value(k, c) for f, k, c in fields}, "seq": rng.randint(0, 255)}
         for n, fields in layouts.items() for _ in range(40)]
print(f"{len(layouts)} messages, {len(cases)} random fillings")

# 1. encoding
frames = node("console.log(JSON.stringify(data.map((c) => Buffer.from("
              "encode(c.name, c.vals, { seq: c.seq, sysid: 253, compid: 190 })).toString('hex'))))", cases)
bad = []
for c, hexed in zip(cases, frames):
    mav = v1.MAVLink(None, srcSystem=253, srcComponent=190)
    mav.seq = c["seq"]
    want = python_message(v1, c["name"], c["vals"]).pack(mav)
    if want.hex() != hexed:
        bad.append((c["name"], want.hex(), hexed))
check("encoded the same as pymavlink", not bad, str(bad[:1]))


def same(got, want):
    if isinstance(want, list):
        got = list(got.values()) if isinstance(got, dict) else got
        return len(got) == len(want) and all(same(g, w) for g, w in zip(got, want))
    if isinstance(want, float):
        return math.isclose(got, want, rel_tol=1e-6, abs_tol=1e-9)
    if isinstance(want, str):
        return got == want
    return got == want


def compare(cases, got, what):
    wrong = [(c["name"], c["vals"], g) for c, g in zip(cases, got)
             if g["name"] != c["name"] or g["sysid"] != 7 or g["compid"] != 1
             or not all(same(g["f"][k], v) for k, v in c["vals"].items())]
    check(what, len(got) == len(cases) and not wrong, f"{len(got)} of {len(cases)} read; {str(wrong[:1])[:400]}")


# 2. decoding, each version on its own
READ = ("const p = new Parser(); const out = []\n"
        "const all = Buffer.from(data.stream, 'hex')\n"
        "let at = 0\n"
        "for (const n of data.cuts) { out.push(...p.push(new Uint8Array(all.subarray(at, at + n)))); at += n }\n"
        "console.log(JSON.stringify({ out, skipped: p.skipped, rest: p.rest.length }))")


def pack(ns, c, sign=False):
    mav = ns.MAVLink(None, srcSystem=7, srcComponent=1)
    mav.seq = c["seq"]
    if sign:
        mav.signing.secret_key = bytes(range(32))
        mav.signing.link_id = 1
        mav.signing.timestamp = 1234567
        mav.signing.sign_outgoing = True
    return python_message(ns, c["name"], c["vals"]).pack(mav)


def cuts(n, most):
    out = []
    while n > 0:
        k = min(n, rng.randint(1, most))
        out.append(k)
        n -= k
    return out


for what, ns, sign in (("MAVLink 1", v1, False), ("MAVLink 2", v2, False), ("signed MAVLink 2", v2, True)):
    stream = b"".join(pack(ns, c, sign) for c in cases)
    res = node(READ, {"stream": stream.hex(), "cuts": cuts(len(stream), 300)})
    compare(cases, res["out"], f"{what} read back the same")
    check(f"{what}: no byte left over", res["skipped"] == 0 and res["rest"] == 0, str(res["skipped"]))

# 3. noise in between, and pieces as small as one byte
stream, good = b"", []
for c in cases:
    kind = rng.random()
    if kind < 0.3:                        # random bytes, with false starts among them
        stream += bytes(rng.choice([0xFE, 0xFD, rng.randint(0, 255)]) for _ in range(rng.randint(1, 40)))
    elif kind < 0.4:                      # a frame with one damaged byte
        hurt = bytearray(pack(v1, c))
        hurt[rng.randrange(1, len(hurt))] ^= 1 << rng.randrange(8)
        stream += bytes(hurt)
    stream += pack(rng.choice([v1, v2]), c)
    good.append(c)
stream += b"\x00" * 300                   # so that nothing waits for the rest of a false start
res = node(READ, {"stream": stream.hex(), "cuts": cuts(len(stream), 60)})
compare(good, res["out"], "every good frame found in a noisy stream, and no damaged one")

print("\nall passed" if not fails else f"\n{len(fails)} FAILED: {fails}")
sys.exit(1 if fails else 0)
