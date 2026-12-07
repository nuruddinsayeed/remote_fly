"""Why a flight controller goes quiet, and reversing a motor.

Checks the two tables that encode the ArduPilot behaviour behind the Logs
fix and the Motor direction panel, on both sides of the app:

  backend  statustext_suspects()   -- which option bits silence STATUSTEXT
  frontend SERVO_BLH_RVMASK rows   -- motor -> output channel -> mask bit
  frontend Ports page              -- names the bit, and does not warn about it

Run:  python3 -I test_quiet.py /path/to/drone-dashboard
"""
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1
                    else pathlib.Path(__file__).resolve().parents[1] / "drone-dashboard").resolve()
sys.path.insert(0, str(ROOT / "backend"))

PASS, FAIL = [], []


def check(name, got, want):
    (PASS if got == want else FAIL).append((name, got, want))


# ───────────────────────── backend
import os
os.environ.setdefault("DRONE_SIM", "0")
from app.mavlink_link import OPTION_PARAMS, STATUSTEXT_BITS, statustext_suspects  # noqa: E402


def suspects(table):
    return statustext_suspects(lambda n: table.get(n))


# the bits that matter, straight out of ArduPilot:
#   MAVn_OPTIONS    bit 1 -> set_channel_private()   (GCS_Common.cpp)
#   MAVn_OPTIONS    bit 4 -> UNICAST, struck from the mask (GCS.cpp)
#   SERIALn_OPTIONS bit 10 -> the same private bit, pre-4.7
check("nothing set -> nothing to report", suspects({"MAV1_OPTIONS": 0}), [])
check("an unrelated bit is not a suspect", suspects({"MAV1_OPTIONS": 1 | 4 | 8}), [])
check("MAV2_OPTIONS = 2 is the private bit",
      [s["param"] for s in suspects({"MAV1_OPTIONS": 0, "MAV2_OPTIONS": 2})],
      ["MAV2_OPTIONS"])
check("the reason is named", suspects({"MAV2_OPTIONS": 2})[0]["why"],
      ["don’t forward MAVLink — this marks the link private"])
check("unicast counts too (bit 4 = 16)",
      suspects({"MAV1_OPTIONS": 16})[0]["why"],
      ["unicast — no unrequested telemetry on this link"])
check("both bits on one channel", len(suspects({"MAV1_OPTIONS": 2 | 16})[0]["why"]), 2)
check("SERIALn bit 10 is the pre-4.7 spelling",
      [s["param"] for s in suspects({"SERIAL8_OPTIONS": 1 << 10})], ["SERIAL8_OPTIONS"])
check("SERIALn bit 1 is InvertTX, not ours", suspects({"SERIAL8_OPTIONS": 2}), [])
check("SERIALn bit 4 is a pull-down, not unicast", suspects({"SERIAL8_OPTIONS": 16}), [])
check("a parameter the board does not have is skipped", suspects({}), [])
check("every channel is looked at",
      len(suspects({n: 2 | (1 << 10) for n in OPTION_PARAMS})), len(OPTION_PARAMS))
check("the probe asks for MAV1-5 and SERIAL0-8", len(OPTION_PARAMS), 14)
check("float values from the wire round correctly",
      [s["value"] for s in suspects({"MAV1_OPTIONS": 2.0000001})], [2])

# ───────────────────────── frontend: motor -> channel -> RVMASK bit
NODE2 = r"""
import { layoutFor } from './%s/frontend/src/components/config/frames.js'
import { currentOutputs } from './%s/frontend/src/components/config/motors.js'
const out = []
const T = (name, got, want) => out.push([name, got, want])

// the simulator's mapping: CH1->Motor3, CH2->Motor4, CH3->Motor1, CH4->Motor2,
// so motor number and channel number deliberately disagree
const table = { SERVO1_FUNCTION: 35, SERVO2_FUNCTION: 36,
                SERVO3_FUNCTION: 33, SERVO4_FUNCTION: 34 }
const form = { value: (n, d) => (n in table ? table[n] : d) }
const outs = currentOutputs(form)
T('motor 1 is on CH3', outs.get(1), 3)
T('motor 4 is on CH2', outs.get(4), 2)

// the RVMASK bit for a motor is (its channel - 1), never (its motor number - 1)
const bitFor = (m) => outs.get(m) - 1
T('reversing motor 1 sets bit 2', bitFor(1), 2)
T('reversing motor 3 sets bit 0', bitFor(3), 0)
T('a motor on no channel has no bit', outs.get(7), undefined)

// the frame says which way each position should turn, so the panel can show
// what a tick would change it to
const quad = layoutFor(1, 1)
T('quad X has four motors', quad.length, 4)
T('motor 1 runs CCW on quad X', quad.find(x => x.m === 1).dir, 'CCW')
T('motor 3 runs CW on quad X', quad.find(x => x.m === 3).dir, 'CW')
const flip = (d) => (d === 'NONE' ? '—' : d === 'CW' ? 'CCW' : 'CW')
T('a tick flips the shown direction', flip('CCW'), 'CW')
T('a frame with no defined direction stays blank', flip('NONE'), '—')

console.log(JSON.stringify(out))
"""


def run_node(src):
    p = ROOT.parent / "_quiet_check.mjs"
    p.write_text(src)
    try:
        r = subprocess.run(["node", str(p)], capture_output=True, text=True,
                           cwd=str(ROOT.parent))
        if r.returncode:
            FAIL.append(("node", r.stderr.strip()[-600:], "ran"))
            return []
        return json.loads(r.stdout)
    finally:
        p.unlink(missing_ok=True)


rel = ROOT.name
for name, got, want in run_node(NODE2 % (rel, rel)):
    check(name, got, want)

# The Ports page used to carry its own copy of this table so it could warn
# about the bits. It no longer does, and should not: "don't forward MAVLink"
# is the right setting on a port carrying optical flow, a rangefinder or
# external vision, and the page cannot tell those from the telemetry link.
# Only the backend speaks up, and only once a link has actually gone quiet.
check("the Ports page no longer carries a copy of this table",
      (ROOT / "frontend/src/components/config/statustext.js").exists(), False)
ports = (ROOT / "frontend/src/components/config/sections/PortsSection.jsx").read_text()
check("and raises no warning about a private link",
      bool(re.search(r"stop the flight controller sending", ports)), False)
check("while still naming the bit so it can be set",
      "Don\u2019t forward MAVLink" in ports or "forward MAVLink" in ports, True)

print(f"\n{len(PASS)} passed, {len(FAIL)} failed")
for n, got, want in FAIL:
    print(f"  FAIL {n}\n       got  {got!r}\n       want {want!r}")
sys.exit(1 if FAIL else 0)
