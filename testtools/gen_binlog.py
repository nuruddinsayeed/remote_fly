"""Write an ArduPilot dataflash .bin holding a signal we know the answer to.

The filter review stands or falls on reading these files correctly, and a log
off a real aircraft tells you nothing about whether the parser is right --
there is no independent answer to check against. So this builds one: batch
IMU samples that are a sum of named sine waves, logged exactly the way
AP_InertialSensor::BatchSampler writes them, with the post-filter instances
offset by the gyro count as the firmware does it.

A parser that gets the multiplier, the sequence stitching, the instance
offset or the sample rate wrong cannot produce peaks at the right frequencies.

    python3 -I gen_binlog.py out.bin [--torn]
"""
import argparse
import math
import random
import struct
import sys

HEAD = b"\xa3\x95"
FMT_TYPE = 0x80

# type, name, format, labels -- the types are ours to choose: the FMT messages
# in the file are what tell a reader how to decode it
MSGS = [
    (FMT_TYPE, "FMT", "BBnNZ", "Type,Length,Name,Format,Columns"),
    (0xa5, "ISBH", "QHBBHHQf", "TimeUS,N,type,instance,mul,smp_cnt,SampleUS,smp_rate"),
    (0xa6, "ISBD", "QHHaaa", "TimeUS,N,seqno,x,y,z"),
    (0x1e, "ATT", "QccccCC", "TimeUS,DesRoll,Roll,DesPitch,Pitch,DesYaw,Yaw"),
    (0x40, "PARM", "QNf", "TimeUS,Name,Value"),
    (0x11, "IMU", "QBffffff", "TimeUS,I,GyrX,GyrY,GyrZ,AccX,AccY,AccZ"),
    (0x1b, "CTUN", "Qffff", "TimeUS,ThI,ThO,Alt,DAlt"),
]
SIZES = {"b": 1, "B": 1, "h": 2, "H": 2, "i": 4, "I": 4, "f": 4, "d": 8,
         "n": 4, "N": 16, "Z": 64, "c": 2, "C": 2, "e": 4, "E": 4, "L": 4,
         "M": 1, "q": 8, "Q": 8, "a": 64}
PACK = {"b": "b", "B": "B", "h": "h", "H": "H", "i": "i", "I": "I", "f": "f",
        "d": "d", "c": "h", "C": "H", "e": "i", "E": "I", "L": "i", "M": "B",
        "q": "q", "Q": "Q"}

BY_NAME = {m[1]: m for m in MSGS}


def body_size(fmt):
    return sum(SIZES[c] for c in fmt)


def pack_msg(name, values):
    """One message: header, type, then each field in the declared format."""
    type_, _, fmt, labels = BY_NAME[name]
    # A message shorter than its FMT says runs into the next one, which a
    # reader can only recover from by resyncing -- so the symptom is a
    # *different* message going missing. Catch it here instead.
    if len(values) != len(fmt):
        raise SystemExit(f"{name}: {len(values)} values for format {fmt!r} "
                         f"({len(fmt)} fields)")
    if len(labels.split(",")) != len(fmt):
        raise SystemExit(f"{name}: {len(labels.split(','))} labels for "
                         f"format {fmt!r} ({len(fmt)} fields)")
    out = bytearray(HEAD + bytes([type_]))
    for ch, v in zip(fmt, values):
        if ch in ("n", "N", "Z"):
            out += bytes(v, "ascii")[:SIZES[ch]].ljust(SIZES[ch], b"\0")
        elif ch == "a":
            out += struct.pack("<32h", *v)
        elif ch in ("c", "C", "e", "E"):
            out += struct.pack("<" + PACK[ch], int(round(v * 100)))
        else:
            out += struct.pack("<" + PACK[ch], v)
    return bytes(out)


def fmt_msgs():
    out = b""
    for type_, name, fmt, labels in MSGS:
        out += pack_msg("FMT", [type_, 3 + body_size(fmt), name, fmt, labels])
    return out


# ── the signal. Two tones per axis, one of which the "post filter" removes,
#    so a reader that mixes up pre and post gets a visibly wrong answer.
TONES = {"x": [(100.0, 1.0), (300.0, 0.4)],
         "y": [(150.0, 0.8), (450.0, 0.25)],
         "z": [(220.0, 0.6)]}
POST_KILL = {"x": 100.0, "y": 150.0, "z": 220.0}   # removed in the post data


def sample(axis, t, post):
    v = 0.0
    for f, a in TONES[axis]:
        if post and abs(f - POST_KILL[axis]) < 1e-9:
            a *= 0.01                      # 40 dB down, as a notch would
        v += a * math.sin(2 * math.pi * f * t)
    return v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    # 2048 Hz with a 1024-point window puts every bin on a whole number of
    # Hz, so each test tone lands exactly on a bin and reads its own amplitude
    ap.add_argument("--rate", type=float, default=2048.0)
    ap.add_argument("--batches", type=int, default=6)
    ap.add_argument("--count", type=int, default=1024)
    ap.add_argument("--mul", type=int, default=16000)
    # how many inertial sensors the board has. The batch sampler offsets its
    # post-filter instances by exactly this, so a reader that assumes the
    # wrong number reads the post-filter batches as another gyro's raw data.
    ap.add_argument("--gyros", type=int, default=3)
    ap.add_argument("--bat-opt", type=int, default=4,
                    help="INS_LOG_BAT_OPT: 4 = pre and post, 2 = post only")
    ap.add_argument("--torn", action="store_true",
                    help="splice in a block of rubbish, as a pulled SD card does")
    a = ap.parse_args()

    out = bytearray(fmt_msgs())
    for name, value in [("INS_HNTCH_ENABLE", 1.0), ("INS_HNTCH_MODE", 3.0),
                        ("INS_HNTCH_FREQ", 80.0), ("INS_HNTCH_BW", 40.0),
                        ("INS_HNTCH_ATT", 40.0), ("INS_HNTCH_HMNCS", 21.0),
                        ("INS_HNTCH_OPTS", 6.0), ("INS_HNTCH_REF", 1.0),
                        ("INS_HNTCH_FM_RAT", 1.0),
                        ("INS_HNTC2_ENABLE", 0.0),
                        ("INS_GYRO_FILTER", 51.0), ("SCHED_LOOP_RATE", 400.0),
                        ("INS_LOG_BAT_MASK", 1.0),
                        ("INS_LOG_BAT_OPT", float(a.bat_opt))]:
        out += pack_msg("PARM", [1000, name, value])

    seq = 0
    t_us = 1_000_000
    both = bool(a.bat_opt & 4)
    post_only = not both and bool(a.bat_opt & 2)
    sets = (False, True) if both else (True,) if post_only else (False,)
    for b in range(a.batches):
        for post in sets:
            instance = a.gyros if (post and both) else 0
            t0 = t_us / 1e6
            out += pack_msg("ISBH", [t_us, seq, 1, instance, a.mul, a.count,
                                     t_us, a.rate])
            chunks = (a.count + 31) // 32
            for k in range(chunks):
                xs, ys, zs = [], [], []
                for j in range(32):
                    i = k * 32 + j
                    t = t0 + i / a.rate
                    for axis, acc in (("x", xs), ("y", ys), ("z", zs)):
                        v = sample(axis, t, post)
                        acc.append(max(-32768, min(32767, int(round(v * a.mul)))))
                out += pack_msg("ISBD", [t_us, seq, k, xs, ys, zs])
            seq += 1
        # attitude and throttle between batches, for the flight-data plot
        for k in range(10):
            tt = t_us + k * 20000
            for imu in range(a.gyros):
                out += pack_msg("IMU", [tt, imu, 0.01, 0.02, 0.0, 0.0, 0.0, -9.8])
            out += pack_msg("ATT", [tt, 0.0, 2.0 * math.sin(b + k / 10),
                                    0.0, -1.5, 0.0, 90.0])
            out += pack_msg("CTUN", [tt, 0.5, 0.42 + 0.03 * math.sin(b), 1.6, 1.5])
        t_us += 250_000

    if a.torn:
        # a block of rubbish in the middle: the parser must step over it and
        # carry on, not give up on the rest of the flight
        at = len(out) // 2
        rng = random.Random(7)
        out = out[:at] + bytes(rng.randrange(256) for _ in range(997)) + out[at:]

    with open(a.out, "wb") as f:
        f.write(out)
    print(f"{a.out}: {len(out)} bytes, {a.batches} batches x 2 (pre+post), "
          f"{a.count} samples at {a.rate:g} Hz")
    print("tones: " + "; ".join(
        f"{ax} {', '.join(f'{f:g} Hz @ {amp:g}' for f, amp in tt)}"
        for ax, tt in TONES.items()))


if __name__ == "__main__":
    sys.exit(main())
