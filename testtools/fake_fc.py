"""Pretends to be ArduCopter behind an ELRS backpack: telemetry to UDP 14550
(or RF_UDP_PORT), obeys mode changes, descends and disarms in LAND, and serves its parameter
table.

  python fake_fc.py [seconds] [--armed] [--mode GUIDED] [--alt 0.8] [--no-loiter]

--armed      start in the air (default: disarmed on the ground)
--no-loiter  refuse LOITER/POSHOLD like a copter without a position estimate
--prearm-fail TEXT  refuse arming with this STATUSTEXT (e.g. "PreArm: Throttle too high")
--booting S  for S seconds after every start it is still starting up: it says so
             in its heartbeat, sends no other telemetry, and its parameter
             list is not complete yet
--pose=R,P,Y,V,C  sit or fly like this all the time: roll, pitch and yaw in
             degrees, ground speed and climb in m/s (default: nearly level,
             turning slowly)
--battery=V,PCT  the battery's voltage and what is left in it (default: 15.8,72)
--gps=FIX,SATS,HDOP  also report a GPS, e.g. 3,14,0.8 for a 3D fix
--ekf=V,P,H,C,T[,FLAGS]  what the EKF reports about velocity, position, height,
             compass and terrain, 0 is good and 1 is bad (default:
             0.12,0.08,0.05,0.21,0.03 and flags 0x6F, a drone that goes by its
             flow sensor)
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
import argparse, math, os, random, socket, time
from pymavlink import mavutil

ap = argparse.ArgumentParser()
ap.add_argument("seconds", nargs="?", type=float, default=60)
ap.add_argument("--armed", action="store_true")
ap.add_argument("--mode", default=None)
ap.add_argument("--alt", type=float, default=0.8)
ap.add_argument("--no-loiter", action="store_true")
ap.add_argument("--prearm-fail", default="")
ap.add_argument("--booting", type=float, default=0.0)
ap.add_argument("--pose", default="")
ap.add_argument("--battery", default="15.8,72")
ap.add_argument("--gps", default="")
ap.add_argument("--ekf", default="0.12,0.08,0.05,0.21,0.03")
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
ap.add_argument("--board-id", type=int, default=1179)
ap.add_argument("--fw", default="ArduCopter V4.7.1 (3eff1e1a)")
# a link ArduPilot considers private or unicast: it drops every STATUSTEXT
# bound for it, including the boot banner, while telemetry and commands
# carry on working. See GCS::statustext_send_channel_mask().
ap.add_argument("--mute", action="store_true")
# how long the board stays off the air after a reboot command
ap.add_argument("--reboot-s", type=float, default=4.0)
# a wire instead of the radio: the path of a serial device to speak MAVLink
# over. A pseudo-terminal from pty_pair.py stands in for the USB port, which
# is what the real board presents -- a CDC-ACM device, where the baud rate is
# ignored because there is no UART behind it to configure.
ap.add_argument("--serial", default="")
a = ap.parse_args()
pose = [float(v) for v in a.pose.split(",")] if a.pose else None
volts, left = [float(v) for v in a.battery.split(",")]
gps = [float(v) for v in a.gps.split(",")] if a.gps else None
*ekf, ekf_flags = [float(v) for v in a.ekf.split(",")[:5]] + [int((a.ekf.split(",") + ["0x6F"])[5], 0)]

ml = mavutil.mavlink
NUM = {v: k for k, v in mavutil.mode_mapping_acm.items()}
NAME = dict(mavutil.mode_mapping_acm)
mav = ml.MAVLink(None, srcSystem=1, srcComponent=1)
parser = ml.MAVLink(None)
parser.robust_parsing = True     # what is not MAVLink is ignored, as by the real board
if a.serial:
    import serial as pyserial
    port = pyserial.Serial(a.serial, 921600, timeout=0.05)
    s = dst = None
else:
    port = None
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind(("127.0.0.1", 0)); s.settimeout(0.05)
    dst = ("127.0.0.1", int(os.environ.get("RF_UDP_PORT", "14550")))
armed = a.armed
mode = NUM[a.mode or ("GUIDED" if armed else "STABILIZE")]
alt = a.alt if armed else 0.0
t0, got, last = time.time(), {}, time.time()
boot = t0                        # when the board was started, or restarted
armed_at = time.time() if armed else 0.0
ARMABLE = ("STABILIZE", "ACRO", "ALT_HOLD", "LOITER", "POSHOLD", "FLOWHOLD", "GUIDED")


def send(m):
    if down_until and time.time() < down_until:
        return                     # rebooting: nothing leaves the board
    if port is not None:
        port.write(m.pack(mav))
    else:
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
        # SERIAL0 is the USB console, and it is MAVLink: ArduPilot counts it
        # when it hands out MAV1..MAVn, so leaving it out of the table hides
        # the off-by-one this board is here to test. SERIAL8 is the telemetry
        # link on the real MicoAir743v2.
        ("SERIAL0_PROTOCOL", 2, 2), ("SERIAL0_BAUD", 115, 3),
        ("SERIAL1_PROTOCOL", 2, 2), ("SERIAL1_BAUD", 115, 3), ("SERIAL1_OPTIONS", 0, 3),
        ("SERIAL2_PROTOCOL", -1, 2), ("SERIAL2_BAUD", 57, 3), ("SERIAL2_OPTIONS", 0, 3),
        ("SERIAL3_PROTOCOL", 5, 2), ("SERIAL3_BAUD", 230, 3), ("SERIAL3_OPTIONS", 0, 3),
        ("SERIAL6_PROTOCOL", 2, 2), ("SERIAL6_BAUD", 460, 3), ("SERIAL6_OPTIONS", 0, 3),
        ("SERIAL7_PROTOCOL", 16, 2), ("SERIAL7_BAUD", 115, 3), ("SERIAL7_OPTIONS", 0, 3),
        ("SERIAL8_PROTOCOL", 2, 2), ("SERIAL8_BAUD", 460, 3), ("SERIAL8_OPTIONS", 0, 3),
        ("MAV1_OPTIONS", 0, 6), ("MAV2_OPTIONS", 2, 6),
        ("MAV3_OPTIONS", 0, 6), ("MAV4_OPTIONS", 0, 6),
        # what the accelerometer and compass pages read: the board's
        # orientation, two IMUs' calibrations, two compasses
        ("AHRS_ORIENTATION", 0, 1), ("AHRS_TRIM_X", 0.004, 9),
        ("AHRS_TRIM_Y", -0.011, 9),
        ("INS_USE", 1, 1), ("INS_USE2", 1, 1), ("INS_USE3", 0, 1),
        ("INS_ACC1_CALTEMP", 41.2, 9), ("INS_ACC2_CALTEMP", 42.8, 9),
        ("INS_ACCOFFS_X", 0.0312, 9), ("INS_ACCOFFS_Y", -0.0877, 9),
        ("INS_ACCOFFS_Z", 0.1402, 9),
        ("INS_ACCSCAL_X", 1.0021, 9), ("INS_ACCSCAL_Y", 0.9984, 9),
        ("INS_ACCSCAL_Z", 1.0007, 9),
        ("INS_ACC2OFFS_X", -0.0411, 9), ("INS_ACC2OFFS_Y", 0.0233, 9),
        ("INS_ACC2OFFS_Z", 0.0918, 9),
        ("INS_ACC2SCAL_X", 0.9996, 9), ("INS_ACC2SCAL_Y", 1.0038, 9),
        ("INS_ACC2SCAL_Z", 0.9971, 9),
        ("COMPASS_USE2", 1, 1), ("COMPASS_USE3", 0, 1),
        ("COMPASS_EXTERNAL", 0, 1), ("COMPASS_EXTERN2", 1, 1),
        ("COMPASS_AUTO_ROT", 2, 1), ("COMPASS_OFFS_MAX", 1800, 4),
        ("COMPASS_LEARN", 0, 1),
        ("COMPASS_OFS_X", -31.5, 9), ("COMPASS_OFS_Y", 88.0, 9),
        ("COMPASS_OFS_Z", 142.5, 9),
        ("COMPASS_OFS2_X", 12.0, 9), ("COMPASS_OFS2_Y", -40.5, 9),
        ("COMPASS_OFS2_Z", 97.5, 9)]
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


def starting():
    return time.time() - boot < a.booting


def listed():
    """The parameters there are now. A board that is still starting adds some
    as it finds its sensors."""
    return names[:-20] if starting() else names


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
                                len(listed()), i if as_list else 65535))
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
# ── sensors and calibration, the Configure tab's two calibration pages
# Two IMUs and two compasses, like the MicoAir743v2. RAW_IMU is instance 0,
# SCALED_IMU2 is 1; a third is never sent, which is how a ground station
# learns there are two.
sensor_every = 0.0        # seconds between sensor messages; 0 = not asked for
sensor_next = 0.0
magcal_every = 0.0
magcal_next = 0.0
cal = {"kind": None, "step": 0, "at": 0.0, "asked": 0.0, "pct": 0,
       "reported": False}
# Which way is down, in body axes. An accelerometer at rest reads -g times
# this, so level is (0, 0, 1) and reads (0, 0, -g). Sent an
# ACCELCAL_VEHICLE_POS while no calibration is running, the fake board moves
# itself into that attitude -- there is no other way for a test to pick the
# drone up.
POSE_DOWN = {1: (0, 0, 1), 2: (0, -1, 0), 3: (0, 1, 0),
             4: (1, 0, 0), 5: (-1, 0, 0), 6: (0, 0, -1)}
pose_down = (0, 0, 1)
ACCEL_NAMES = {1: "level", 2: "on its LEFT side", 3: "on its RIGHT side",
               4: "nose DOWN", 5: "nose UP", 6: "on its BACK"}


def send_sensors(t, armed):
    for inst in range(2):
        # -g times the down vector, in milli-g: a level board reads -1000 on z
        xacc = int(-1000 * pose_down[0] + random.gauss(0, 20))
        yacc = int(-1000 * pose_down[1] + random.gauss(0, 20))
        zacc = int(-1000 * pose_down[2] + random.gauss(0, 20))
        gyro = [int(random.gauss(0, 8 if armed else 2)) for _ in range(3)]
        yaw = math.radians(30 + t)
        mag = [int(480 * math.cos(yaw)), int(-480 * math.sin(yaw)), 190]
        # no temperature: it is a MAVLink 2 extension field and the
        # dashboard parses with the 1.0 dialect, which drops extensions
        if inst == 0:
            send(mav.raw_imu_encode(int(t * 1e6), xacc, yacc, zacc,
                                    gyro[0], gyro[1], gyro[2],
                                    mag[0], mag[1], mag[2]))
        else:
            send(mav.scaled_imu2_encode(int(t * 1000), xacc, yacc, zacc,
                                        gyro[0], gyro[1], gyro[2],
                                        mag[0], mag[1], mag[2]))


while time.time() - t0 < a.seconds:
    now = time.time(); dt, last = now - last, now; t = now - t0
    if down_until and now >= down_until:
        down_until = 0.0
        boot = now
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
                                  ml.MAV_STATE_BOOT if starting() else
                                  ml.MAV_STATE_ACTIVE if armed else ml.MAV_STATE_STANDBY))
    roll, pitch, yaw, speed, climb = pose or (0.57, -1.15, 30 + t, 0.0, 0.0)
    up_ms = int((now - boot) * 1000)     # every restart begins at 0 again
    if not starting():
        send(mav.attitude_encode(up_ms, *map(math.radians, (roll, pitch, yaw)), 0, 0, 0))
        send(mav.vfr_hud_encode(0, speed, int(yaw) % 360, 40 if armed else 0, alt, climb))
        send(mav.distance_sensor_encode(up_ms, 2, 700, max(2, int(alt * 100)), 10, 1,
                                        ml.MAV_SENSOR_ROTATION_PITCH_270, 0))
        send(mav.sys_status_encode(0, 0, 0, 500, int(volts * 1000), 950, int(left), 0, 0, 0, 0, 0, 0))
        send(mav.ekf_status_report_encode(ekf_flags, *ekf))
        if gps:
            send(mav.gps_raw_int_encode(int((now - boot) * 1e6), int(gps[0]), 0, 0, 0, int(gps[2] * 100), 0, 0, 0,
                                        int(gps[1])))
    if sensor_every and now >= sensor_next:
        sensor_next = now + sensor_every
        send_sensors(t, armed)
    if cal["kind"] == "level" and now - cal["at"] > 1.5:
        cal["kind"] = None
        say("Calibration successful")
        send(mav.command_long_encode(0, 0, 42429, 0, 16777215, 0, 0, 0, 0, 0, 0))
    elif cal["kind"] == "accel" and now - cal["asked"] > 2.0:
        # AP_AccelCal asks for the position every two seconds until the
        # ground station sends the same position back
        cal["asked"] = now
        if cal["step"] == 0:
            cal["step"] = 1
        if cal["step"] <= 6:
            pose_down = POSE_DOWN[cal["step"]]
            say(f"Place vehicle {ACCEL_NAMES[cal['step']]} and press any key.")
            send(mav.command_long_encode(0, 0, 42429, 0, cal["step"],
                                         0, 0, 0, 0, 0, 0))
        else:
            say("Calibration successful")
            send(mav.command_long_encode(0, 0, 42429, 0, 16777215,
                                         0, 0, 0, 0, 0, 0))
            cal["kind"] = None
    elif cal["kind"] == "compass" and magcal_every and now >= magcal_next:
        magcal_next = now + magcal_every
        cal["pct"] = min(100, int((now - cal["at"]) / 0.12))
        for i in range(2):
            if cal["pct"] < 100:
                send(mav.mag_cal_progress_encode(i, 0b11, 2 if cal["pct"] < 50
                                                 else 3, 1, cal["pct"], bytes(10),
                                                 0.0, 0.0, 0.0))
            elif not cal["reported"]:
                # the last four fields (orientation and scale) are MAVLink
                # 2 extensions and have no place in a 1.0 frame
                send(mav.mag_cal_report_encode(i, 0b11, 4, 1, 4.2 + i,
                                               -31.5, 88.0, 142.5,
                                               1.0, 1.0, 1.0, 0.0, 0.0, 0.0))
        if cal["pct"] >= 100:
            cal["reported"] = True
            cal["kind"] = None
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
        if port is not None:
            data = port.read(max(1, min(port.in_waiting or 1, 4096)))
            if not data:
                raise socket.timeout
        else:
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
                queue = list(range(len(listed())))
                say(f"sending {len(queue)} parameters")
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
            elif m.get_type() == "COMMAND_LONG" and m.command == 512:
                # REQUEST_MESSAGE: what firmware this is, for which board
                if int(m.param1) == 148:
                    send(mav.autopilot_version_encode(0, 0x040701FF, 0, 0, a.board_id << 16, bytes(8), bytes(8), bytes(8), 0x1209, 0x5740, 0))
                    send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "COMMAND_LONG" and m.command == 246:
                # PREFLIGHT_REBOOT_SHUTDOWN. The real board never acks this:
                # it is already gone. It comes back a few seconds later having
                # re-read its parameters, and prints its banner again. 3 is for
                # staying in the bootloader, which web_server.mjs plays.
                if armed:
                    send(mav.command_ack_encode(m.command, ml.MAV_RESULT_FAILED))
                elif float(m.param1) >= 1:
                    print(f"FAKE FC: rebooting for {a.reboot_s:g} s", flush=True)
                    down_until = time.time() + a.reboot_s
            elif m.get_type() == "COMMAND_LONG" and m.command == 511:
                # SET_MESSAGE_INTERVAL: -1 stops a message, otherwise the
                # interval is in microseconds
                mid, every = int(m.param1), float(m.param2)
                secs = 0.0 if every < 0 else every / 1e6
                if mid in (27, 116, 129):
                    sensor_every, sensor_next = secs, now
                elif mid in (191, 192):
                    magcal_every, magcal_next = secs, now
                send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "COMMAND_LONG" and m.command == 241:
                # PREFLIGHT_CALIBRATION. param5 = 1 accelerometer, 2 level
                if armed:
                    send(mav.command_ack_encode(m.command, ml.MAV_RESULT_FAILED))
                    say("Disarm to allow calibration", 4)
                else:
                    which = int(m.param5)
                    cal.update(kind="accel" if which == 1 else "level",
                               step=0, at=now, asked=0.0, pct=0, reported=False)
                    send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "COMMAND_LONG" and m.command == 42429:
                # ACCELCAL_VEHICLE_POS coming back: the vehicle is in place
                if cal["kind"] == "accel" and int(m.param1) == cal["step"]:
                    say(f"Sample {cal['step']} collected")
                    pose_down = POSE_DOWN.get(cal["step"], pose_down)
                    cal["step"] += 1
                    cal["asked"] = 0.0
                elif cal["kind"] is None and int(m.param1) in POSE_DOWN:
                    # no calibration running: a test picking the drone up
                    pose_down = POSE_DOWN[int(m.param1)]
            elif m.get_type() == "COMMAND_LONG" and m.command == 42424:
                if armed:
                    send(mav.command_ack_encode(m.command, ml.MAV_RESULT_FAILED))
                    say("Disarm to allow compass calibration", 4)
                else:
                    cal.update(kind="compass", at=now, pct=0, reported=False)
                    say("Compass calibration started")
                    send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "COMMAND_LONG" and m.command == 42425:
                say("Compass calibration saved")
                send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
            elif m.get_type() == "COMMAND_LONG" and m.command == 42426:
                cal["kind"] = None
                say("Compass calibration cancelled")
                send(mav.command_ack_encode(m.command, ml.MAV_RESULT_ACCEPTED))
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
