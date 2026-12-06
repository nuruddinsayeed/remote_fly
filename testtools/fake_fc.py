"""Pretends to be ArduCopter behind an ELRS backpack: telemetry to UDP 14550,
obeys mode changes, descends and disarms in LAND, and serves its parameter
table.

  python fake_fc.py [seconds] [--armed] [--mode GUIDED] [--alt 0.8] [--no-loiter]

--armed      start in the air (default: disarmed on the ground)
--no-loiter  refuse LOITER/POSHOLD like a copter without a position estimate
--prearm-fail TEXT  refuse arming with this STATUSTEXT (e.g. "PreArm: Throttle too high")
Arming obeys MAV_CMD_COMPONENT_ARM_DISARM like ArduCopter: not in LAND/RTL,
no disarm while flying, auto-disarm after 10 s armed on the ground.

Parameters (the Params tab). PARAM_REQUEST_LIST is answered a few messages at
a time, as a narrow link would, and the awkward parts of the real protocol can
be asked for on purpose:

--params N        how many parameters the table holds (default 420)
--drop N          lose every Nth PARAM_VALUE of the burst, so the ground
                  station has to notice the holes and ask again (default 7)
--drop-fill       lose the first answer to each by-index re-request too
--clamp NAME=V    store V whatever is written to NAME, the way ArduPilot
                  clamps a value to a parameter's own limits
--ignore NAME     never answer a PARAM_SET for NAME at all
--burst N         PARAM_VALUEs per 100 ms tick (default 12)

Logs (the Logs tab). A few `.bin` logs are offered and served the way
ArduPilot does, 90 bytes per LOG_DATA, with the same chance to misbehave:

--logs "N:SIZE,..."  the logs to offer (default "41:120000,42:48000")
--log-drop N      lose every Nth LOG_DATA, so the gaps have to be noticed
--log-rate N      LOG_DATA messages per 100 ms tick (default 40)

It also answers MAV_CMD_DO_SEND_BANNER with a boot banner, so the board name
and firmware version can be read the way the dashboard reads them.
"""
import argparse, math, random, socket, time
from pymavlink import mavutil

ap = argparse.ArgumentParser()
ap.add_argument("seconds", nargs="?", type=float, default=60)
ap.add_argument("--armed", action="store_true")
ap.add_argument("--mode", default=None)
ap.add_argument("--alt", type=float, default=0.8)
ap.add_argument("--no-loiter", action="store_true")
ap.add_argument("--prearm-fail", default="")
ap.add_argument("--params", type=int, default=420)
ap.add_argument("--drop", type=int, default=7)
ap.add_argument("--drop-fill", action="store_true")
ap.add_argument("--clamp", default="")
ap.add_argument("--ignore", default="")
ap.add_argument("--burst", type=int, default=12)
ap.add_argument("--logs", default="41:120000,42:48000")
ap.add_argument("--log-drop", type=int, default=5)
ap.add_argument("--log-rate", type=int, default=40)
ap.add_argument("--seed", type=int, default=7)
ap.add_argument("--board", default="MicoAir743v2")
ap.add_argument("--fw", default="ArduCopter V4.7.1 (3eff1e1a)")
# a link ArduPilot considers private or unicast: it drops every STATUSTEXT
# bound for it, including the boot banner, while telemetry and commands
# carry on working. See GCS::statustext_send_channel_mask().
ap.add_argument("--mute", action="store_true")
# how long the board stays off the air after a reboot command
ap.add_argument("--reboot-s", type=float, default=4.0)
a = ap.parse_args()

ml = mavutil.mavlink
NUM = {v: k for k, v in mavutil.mode_mapping_acm.items()}
NAME = dict(mavutil.mode_mapping_acm)
mav = ml.MAVLink(None, srcSystem=1, srcComponent=1)
parser = ml.MAVLink(None)
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.bind(("127.0.0.1", 0)); s.settimeout(0.05)
dst = ("127.0.0.1", 14550)
armed = a.armed
mode = NUM[a.mode or ("GUIDED" if armed else "STABILIZE")]
alt = a.alt if armed else 0.0
t0, got, last = time.time(), {}, time.time()
armed_at = time.time() if armed else 0.0
ARMABLE = ("STABILIZE", "ACRO", "ALT_HOLD", "LOITER", "POSHOLD", "FLOWHOLD", "GUIDED")


def send(m):
    if down_until and time.time() < down_until:
        return                     # rebooting: nothing leaves the board
    s.sendto(m.pack(mav), dst)


def say(text, sev=6):
    if a.mute:                    # a private/unicast link: never leaves the board
        print("FAKE FC (muted):", text, flush=True)
        return
    send(mav.statustext_encode(sev, text.encode()[:50]))
    print("FAKE FC:", text, flush=True)


def set_mode(new, via_cmd, cmd=None):
    global mode
    if a.no_loiter and NAME.get(new) in ("LOITER", "POSHOLD"):
        say(f"Flight mode change failed: {NAME.get(new)} needs position", 4)
        if via_cmd:
            send(mav.command_ack_encode(cmd, ml.MAV_RESULT_FAILED))
        return
    if new != mode:
        say(f"mode {NAME.get(mode)} -> {NAME.get(new)} ({'armed' if armed else 'disarmed'})")
    mode = new
    if via_cmd:
        send(mav.command_ack_encode(cmd, ml.MAV_RESULT_ACCEPTED))


def arm_disarm(want):
    global armed, armed_at
    cmd = ml.MAV_CMD_COMPONENT_ARM_DISARM
    if want and not armed:
        if a.prearm_fail:
            say(a.prearm_fail, 3)
            return send(mav.command_ack_encode(cmd, ml.MAV_RESULT_FAILED))
        if NAME[mode] not in ARMABLE:
            say("Arm: Mode not armable", 3)
            return send(mav.command_ack_encode(cmd, ml.MAV_RESULT_FAILED))
        armed, armed_at = True, time.time()
        say(f"Arming motors ({NAME[mode]})")
    elif not want and armed:
        if alt > 0.05:
            return send(mav.command_ack_encode(cmd, ml.MAV_RESULT_FAILED))   # flying: refused
        armed = False
        say("Disarming motors")
    send(mav.command_ack_encode(cmd, ml.MAV_RESULT_ACCEPTED))


# ── the parameter table. A few real names with their real types, padded out
# to --params so the burst behaves like a full ArduCopter table.
REAL = [("EK3_SRC1_POSXY", 0, 1), ("EK3_SRC1_VELXY", 5, 1), ("EK3_SRC1_POSZ", 2, 1),
        ("EK3_SRC1_YAW", 1, 1), ("EK3_ABIAS_P_NSE", 0.002, 9), ("EK3_RNG_USE_HGT", 70, 2),
        ("FLOW_TYPE", 7, 1), ("FLOW_FXSCALER", 0, 4), ("FLOW_ORIENT_YAW", 0, 4),
        ("RNGFND1_TYPE", 7, 1), ("RNGFND1_MAX_CM", 800, 3), ("RNGFND1_ORIENT", 25, 1),
        ("INS_ACCEL_FILTER", 20, 1), ("INS_HNTCH_ENABLE", 1, 1),
        # the first harmonic notch in full, so the filter review has
        # something real to read and to write back to
        ("INS_HNTCH_MODE", 3, 1), ("INS_HNTCH_FREQ", 80, 9),
        ("INS_HNTCH_BW", 40, 9), ("INS_HNTCH_ATT", 40, 9),
        ("INS_HNTCH_REF", 1, 9), ("INS_HNTCH_FM_RAT", 1, 9),
        ("INS_HNTCH_HMNCS", 1, 6), ("INS_HNTCH_OPTS", 0, 6),
        ("ATC_RAT_RLL_P", 0.105, 9), ("ATC_RAT_PIT_P", 0.108, 9), ("ATC_ANG_RLL_P", 9.0, 9),
        ("PSC_VELXY_P", 2.0, 9), ("PSC_ACCZ_P", 0.35, 9), ("WPNAV_SPEED", 80, 9),
        ("FENCE_ENABLE", 1, 1), ("FENCE_ALT_MAX", 1.2, 9), ("FENCE_ACTION", 2, 1),
        ("ARMING_CHECK", 1, 6), ("MOT_THST_HOVER", 0.31, 9), ("MOT_SPIN_ARM", 0.08, 9),
        ("BATT_CAPACITY", 1300, 6), ("GPS_TYPE", 0, 1), ("COMPASS_USE", 1, 1),
        ("LOG_BITMASK", 180222, 6), ("SCHED_LOOP_RATE", 400, 4), ("ANGLE_MAX", 2000, 6),
        ("FRAME_CLASS", 1, 1), ("FRAME_TYPE", 1, 1),
        ("SERVO1_FUNCTION", 35, 2), ("SERVO2_FUNCTION", 36, 2),
        ("SERVO3_FUNCTION", 33, 2), ("SERVO4_FUNCTION", 34, 2),
        ("SERVO_BLH_BDMASK", 15, 6),
        # motor direction (RVMASK) and the ESC-passthrough fallback
        ("SERVO_BLH_RVMASK", 0, 6), ("SERVO_BLH_MASK", 0, 6),
        ("SERVO_BLH_AUTO", 1, 1), ("SERVO_BLH_PORT", 0, 1),
        ("MOT_PWM_TYPE", 6, 1),
        ("SERIAL1_PROTOCOL", 2, 2), ("SERIAL1_BAUD", 115, 3), ("SERIAL1_OPTIONS", 0, 3),
        ("SERIAL2_PROTOCOL", -1, 2), ("SERIAL2_BAUD", 57, 3), ("SERIAL2_OPTIONS", 0, 3),
        ("SERIAL3_PROTOCOL", 5, 2), ("SERIAL3_BAUD", 230, 3), ("SERIAL3_OPTIONS", 0, 3),
        ("SERIAL6_PROTOCOL", 2, 2), ("SERIAL6_BAUD", 460, 3), ("SERIAL6_OPTIONS", 0, 3),
        ("SERIAL7_PROTOCOL", 16, 2), ("SERIAL7_BAUD", 115, 3), ("SERIAL7_OPTIONS", 0, 3),
        ("MAV1_OPTIONS", 0, 6), ("MAV2_OPTIONS", 2, 6)]
names, vals, types = [], {}, {}
for n, v, ty in REAL[:a.params]:
    names.append(n); vals[n] = float(v); types[n] = ty
for i in range(len(names), a.params):                 # padding, so the table is big
    n = f"TEST_P{i:04d}"
    names.append(n); vals[n] = float(i) / 10.0; types[n] = 9
# ArduPilot grows a whole subtree when an enable-style parameter goes to 1,
# and sheds it again at 0, so the parameter count changes under the ground
# station with nothing in the protocol announcing it. INS_HNTC2_ENABLE is the
# one the operator hit; this reproduces it.
GROWS = {"INS_HNTC2_ENABLE": ["INS_HNTC2_ATT", "INS_HNTC2_BW", "INS_HNTC2_FM_RAT",
                              "INS_HNTC2_FREQ", "INS_HNTC2_HMNCS", "INS_HNTC2_MODE",
                              "INS_HNTC2_OPTS", "INS_HNTC2_REF"]}
for _gate in GROWS:
    if _gate not in vals:
        names.append(_gate); vals[_gate] = 0.0; types[_gate] = 1


def regrow(gate):
    """Add or remove the subtree this gate controls, like AP_Param does."""
    kids = GROWS[gate]
    on = vals.get(gate, 0) >= 0.5
    have = kids[0] in vals
    if on and not have:
        for k in kids:
            names.append(k); vals[k] = 0.0; types[k] = 9
        print(f"FAKE FC: {gate}=1, {len(kids)} parameters appeared "
              f"({len(names)} total)", flush=True)
    elif not on and have:
        for k in kids:
            names.remove(k); vals.pop(k, None); types.pop(k, None)
        print(f"FAKE FC: {gate}=0, {len(kids)} parameters went away "
              f"({len(names)} total)", flush=True)


CLAMP = dict([a.clamp.split("=")] if "=" in a.clamp else [])
IGNORE = {x.strip().upper() for x in a.ignore.split(",") if x.strip()}
queue = []                 # indices still to send for a PARAM_REQUEST_LIST
sent_once = set()          # by-index re-requests already dropped once
pstat = {"list": 0, "read": 0, "set": 0, "dropped": 0, "sent": 0}


def send_param(i, as_list=True):
    """One PARAM_VALUE. param_index 65535 is what says 'this answers a request
    by name', and not a place in the table."""
    n = names[i]
    send(mav.param_value_encode(n.encode()[:16], vals[n], types[n],
                                len(names), i if as_list else 65535))
    pstat["sent"] += 1


def set_param(m):
    n = m.param_id if isinstance(m.param_id, str) else m.param_id.decode()
    n = n.split("\x00")[0].strip().upper()
    pstat["set"] += 1
    if n not in vals:
        return say(f"PARAM_SET for unknown {n}", 4)
    if n in IGNORE:
        print(f"FAKE FC: ignoring PARAM_SET {n} (asked to)", flush=True)
        return
    want = float(m.param_value)
    if n in CLAMP:
        vals[n] = float(CLAMP[n])
        print(f"FAKE FC: {n} clamped {want} -> {vals[n]}", flush=True)
    elif types[n] != 9:
        vals[n] = float(int(want))             # integer parameters truncate
    else:
        vals[n] = want
    send_param(names.index(n), as_list=False)  # the echo, with what was stored
    if n in GROWS:
        regrow(n)


# ── the dataflash logs. Content is generated from the offset, so a download
# can be checked byte for byte without keeping megabytes in memory.
LOGS = {}
for part in a.logs.split(","):
    if ":" in part:
        n, sz = part.split(":", 1)
        LOGS[int(n)] = int(sz)
log_queue = []          # (log_id, ofs) still to send
log_seq = 0
rng = random.Random(a.seed)      # seeded, so a run can be repeated
motor_test_until = 0.0           # ArduPilot arms the motors while a test runs
down_until = 0.0                 # rebooting: off the air until then
lstat = {"list": 0, "data": 0, "sent": 0, "dropped": 0, "erase": 0}


def log_bytes(log_id, ofs, n):
    """Deterministic filler: byte i of log L is (i*7 + L) mod 251."""
    return bytes(((i * 7 + log_id) % 251) for i in range(ofs, ofs + n))


def queue_log(log_id, ofs, count):
    size = LOGS.get(log_id)
    if size is None:
        return
    end = min(size, ofs + count) if count < 0xFFFFFFFF else size
    for at in range(ofs, end, 90):
        log_queue.append((log_id, at))


def send_banner():
    for line in (a.fw, "ChibiOS: 1c2b9a3f",
                 f"{a.board} 002C0036 32375105 32333533",
                 "RCOut: DS600:1-8"):
        say(line)


hb_next = 0.0
while time.time() - t0 < a.seconds:
    now = time.time(); dt, last = now - last, now; t = now - t0
    if down_until and now >= down_until:
        down_until = 0.0
        armed = False
        print("FAKE FC: back up", flush=True)
        send_banner()              # a real board prints it again on boot
    if armed and NAME[mode] == "LAND":
        alt = max(0.0, alt - 0.5 * dt)
        if alt <= 0.0:
            armed = False
            say("Landed, disarming")
    if motor_test_until and now >= motor_test_until:
        motor_test_until = 0.0
        armed = False
        say("finished motor test")
    if armed and not motor_test_until and alt <= 0.05 and now - armed_at > 10:
        armed = False
        say("Disarming: DISARM_DELAY on the ground")
    if now >= hb_next:                   # 1 Hz heartbeat, like ArduPilot
        hb_next = now + 1.0
        base = ml.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED | (ml.MAV_MODE_FLAG_SAFETY_ARMED if armed else 0)
        send(mav.heartbeat_encode(ml.MAV_TYPE_QUADROTOR, ml.MAV_AUTOPILOT_ARDUPILOTMEGA, base, mode,
                                  ml.MAV_STATE_ACTIVE if armed else ml.MAV_STATE_STANDBY))
    send(mav.attitude_encode(int(t * 1000), 0.01, -0.02, math.radians(30 + t), 0, 0, 0))
    send(mav.vfr_hud_encode(0, 0.0, int(30 + t) % 360, 40 if armed else 0, alt, 0.0))
    send(mav.distance_sensor_encode(int(t * 1000), 2, 700, max(2, int(alt * 100)), 10, 1,
                                    ml.MAV_SENSOR_ROTATION_PITCH_270, 0))
    send(mav.sys_status_encode(0, 0, 0, 500, 15800, 950, 72, 0, 0, 0, 0, 0, 0))
    # the parameter table goes out a few at a time, and every --drop'th one is
    # thrown away: a ground station that does not notice the gaps ends up with
    # a table full of silent holes
    for _ in range(max(1, a.burst)):
        if not queue:
            break
        i = queue.pop(0)
        if a.drop > 0 and i % a.drop == a.drop - 1:
            pstat["dropped"] += 1
            continue
        send_param(i)
    # log data, the same way: a few per tick, some of them lost
    for _ in range(max(1, a.log_rate)):
        if not log_queue:
            break
        log_id, ofs = log_queue.pop(0)
        size = LOGS.get(log_id, 0)
        n = min(90, size - ofs)
        if n <= 0:
            continue
        log_seq += 1
        # Random, not every Nth. A strict modulo of a counter lines up with
        # the re-stream: the ground station asks again for exactly the pieces
        # that were dropped, and the counter drops exactly those again, so a
        # correct implementation never finishes. Real loss does not conspire.
        if a.log_drop > 0 and rng.random() < 1.0 / a.log_drop:
            lstat["dropped"] += 1
            continue
        payload = log_bytes(log_id, ofs, n)
        send(mav.log_data_encode(log_id, ofs, n, payload + b"\x00" * (90 - n)))
        lstat["sent"] += 1
    try:
        data, _ = s.recvfrom(4096)
        for m in parser.parse_buffer(data) or []:
            got[m.get_type()] = got.get(m.get_type(), 0) + 1
            if m.get_type() == "SET_MODE":
                set_mode(m.custom_mode, False)
            elif m.get_type() == "COMMAND_LONG" and m.command == ml.MAV_CMD_DO_SET_MODE:
                set_mode(int(m.param2), True, m.command)
            elif m.get_type() == "COMMAND_LONG" and m.command == ml.MAV_CMD_COMPONENT_ARM_DISARM:
                arm_disarm(m.param1 >= 0.5)
            elif m.get_type() == "PARAM_REQUEST_LIST":
                pstat["list"] += 1
                queue = list(range(len(names)))
                say(f"sending {len(names)} parameters")
            elif m.get_type() == "PARAM_REQUEST_READ":
                pstat["read"] += 1
                idx = int(m.param_index)
                if idx >= 0:
                    if 0 <= idx < len(names):
                        if a.drop_fill and idx not in sent_once:
                            sent_once.add(idx)       # lose the first answer
                        else:
                            send_param(idx)
                else:
                    n = (m.param_id if isinstance(m.param_id, str)
                         else m.param_id.decode()).split("\x00")[0].strip()
                    if n in vals:
                        send_param(names.index(n), as_list=False)
            elif m.get_type() == "PARAM_SET":
                set_param(m)
            elif m.get_type() == "COMMAND_LONG" and m.command == 209:
                # DO_MOTOR_TEST. ArduPilot arms the motors for the duration of
                # the test and disarms when it ends, which is exactly the
                # behaviour a ground station has to expect rather than read as
                # an aircraft arming itself.
                secs = float(m.param4)
                if secs <= 0:
                    motor_test_until = 0.0
                    armed = False
                    say("finished motor test")
                else:
                    motor_test_until = time.time() + min(secs, 600)
                    armed, armed_at = True, time.time()
                    say(f"starting motor test (seq {int(m.param1)})")
                send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "COMMAND_LONG" and m.command == 246:
                # PREFLIGHT_REBOOT_SHUTDOWN. The real board never acks this:
                # it is already gone. It comes back a few seconds later having
                # re-read its parameters, and prints its banner again.
                if float(m.param1) >= 1:
                    print(f"FAKE FC: rebooting for {a.reboot_s:g} s", flush=True)
                    down_until = time.time() + a.reboot_s
            elif m.get_type() == "COMMAND_LONG" and m.command == 42428:
                send_banner()                      # DO_SEND_BANNER
                send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "LOG_REQUEST_LIST":
                lstat["list"] += 1
                ids = sorted(LOGS)
                if not ids:
                    send(mav.log_entry_encode(0, 0, 0, 0, 0))
                for k, n in enumerate(ids):
                    send(mav.log_entry_encode(n, len(ids), max(ids),
                                              int(time.time()) - 3600 * (len(ids) - k),
                                              LOGS[n]))
            elif m.get_type() == "LOG_REQUEST_DATA":
                lstat["data"] += 1
                queue_log(int(m.id), int(m.ofs), int(m.count))
            elif m.get_type() == "LOG_REQUEST_END":
                log_queue.clear()
            elif m.get_type() == "LOG_ERASE":
                lstat["erase"] += 1
                LOGS.clear()
                log_queue.clear()
                say("Erasing logs")
    except socket.timeout:
        pass
    time.sleep(0.1)
print("FAKE FC received:", got, flush=True)
print("FAKE FC parameters:", pstat, flush=True)
print("FAKE FC logs:", lstat, flush=True)
