"""MAVLink: one UDP socket to the drone (ELRS backpack -> UDP 14550), a relay
so the mission process can share that link, telemetry for the dashboard, and
the emergency landing.

    drone ──UDP 14550──► [ dashboard hub ] ──UDP 127.0.0.1:14560──► run_mission.py
          ◄───────────── (parses telemetry) ◄───────────────────────

The emergency landing is sent from this hub straight to the flight
controller. It does not go through the LLM, the planner or the mission
process, and it works while a mission is running. It is not sent when the
drone is known to be disarmed on the ground with no mission running, and it
can be cancelled (cancel_land) into a mode that holds altitude by itself.
"""
from __future__ import annotations

import math
import os
import queue
import random
import re
import socket
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from pymavlink import mavutil

from .bus import BUS
from .logs import LogStore
from .params import ParamStore
from .settings import SETTINGS, SIM

ml = mavutil.mavlink
COPTER_MODES = dict(mavutil.mode_mapping_acm)          # number -> name
MODE_NUM = {v: k for k, v in COPTER_MODES.items()}     # name -> number
LAND_MODE = MODE_NUM["LAND"]                            # 9
# modes that hold altitude by themselves: a low throttle stick does not drop
# the drone, so these are the only ones a landing in the air is cancelled into
HOLD_MODES = ("ALT_HOLD", "LOITER", "POSHOLD", "FLOWHOLD")
# modes that are fine to restore on the ground (ArduCopter will not arm in LAND)
GROUND_MODES = ("STABILIZE", "ACRO") + HOLD_MODES
# a heartbeat younger than this counts as knowing whether the drone is armed
HB_FRESH_S = 2.0
# modes ArduCopter arms in from a ground station (LAND, RTL, BRAKE... do not)
ARMABLE = ("STABILIZE", "ACRO", "ALT_HOLD", "LOITER", "POSHOLD", "FLOWHOLD",
           "GUIDED", "GUIDED_NOGPS", "SPORT", "DRIFT")
SIM_DISARM_DELAY_S = 10.0      # like ArduCopter's DISARM_DELAY
GPS_FIX = {0: "no GPS", 1: "no fix", 2: "2D fix", 3: "3D fix", 4: "DGPS",
           5: "RTK float", 6: "RTK fixed", 7: "static", 8: "PPP"}

# SYS_STATUS says, for each sensor and subsystem, whether the board has it
# (present), uses it (enabled) and finds it working (health): three bitmasks
# with MAVLink's MAV_SYS_STATUS_SENSOR values. ArduPilot fills them in
# GCS_Common.cpp (update_sensor_status_flags), and a copter adds its downward
# rangefinder in GCS_MAVLink_Copter.cpp as LASER_POSITION. Two of its rules
# show on a bench: GPS is healthy only with a 3D fix, and PREARM_CHECK is
# healthy only while the pre-arm checks pass.
SYS_SENSORS = (("gyro", 0x01), ("accel", 0x02), ("mag", 0x04), ("baro", 0x08),
               ("gps", 0x20), ("flow", 0x40), ("vision", 0x80), ("rangefinder", 0x100),
               ("motors", 0x8000), ("rc", 0x10000), ("ahrs", 0x200000),
               ("logging", 0x1000000), ("battery", 0x2000000), ("proximity", 0x4000000),
               ("prearm", 0x10000000))


def _sensor_flags(present: int, enabled: int, health: int) -> Dict[str, Dict[str, bool]]:
    return {k: {"present": bool(present & b), "enabled": bool(enabled & b), "healthy": bool(health & b)}
            for k, b in SYS_SENSORS}

# what the dashboard asks for when no mission is running (Hz); kept low
# because the ELRS link is narrow
STREAMS = {ml.MAVLINK_MSG_ID_HEARTBEAT: 0, ml.MAVLINK_MSG_ID_ATTITUDE: 4,
           ml.MAVLINK_MSG_ID_VFR_HUD: 4, ml.MAVLINK_MSG_ID_GLOBAL_POSITION_INT: 2,
           ml.MAVLINK_MSG_ID_LOCAL_POSITION_NED: 2, ml.MAVLINK_MSG_ID_DISTANCE_SENSOR: 4,
           ml.MAVLINK_MSG_ID_SYS_STATUS: 1, ml.MAVLINK_MSG_ID_BATTERY_STATUS: 1,
           ml.MAVLINK_MSG_ID_GPS_RAW_INT: 1, ml.MAVLINK_MSG_ID_EKF_STATUS_REPORT: 1}

# A wire is not narrow, so attitude comes fast enough over it for the Status
# tab's drone to move with the real one: 50 messages of 40 bytes are 2 kB/s,
# a sixth of even a 115200 baud UART and nothing to a USB port.
WIRE_ATTITUDE_HZ = 50
WIRE_FAST_BAUD = 115200         # below this a "wire" is usually a telemetry radio

# ───────────── live inertial and magnetic readings
#
# ArduPilot carries the raw sensors in three messages, one per instance:
# RAW_IMU is instance 0, SCALED_IMU2 is 1, SCALED_IMU3 is 2. All three have
# the same fields and the same units (GCS_Common.cpp, send_raw_imu and
# send_scaled_imu): acceleration in milli-g, angular rate in milli-rad/s,
# magnetic field in milliGauss, temperature in centi-degrees. The instance
# also indexes the compass, so one stream feeds both calibration pages. A
# message is not sent at all when that instance has no sensor of any kind,
# which is how the number of IMUs and compasses becomes visible.
#
# Their `temperature` is a MAVLink 2 extension field, and this dashboard
# parses with pymavlink's 1.0 dialect: a MAVLink 2 frame from the board is
# accepted and its core fields are correct, but the extension bytes are
# dropped. So there is no live sensor temperature here, and none is
# pretended. INS_ACCn_CALTEMP -- already in the parameter table -- holds the
# temperature the last calibration was done at, which is the one worth
# comparing anything against. The same goes for MAG_CAL_REPORT: its fitness
# and offsets are core fields and arrive, its orientation does not.
SENSOR_MSGS = (ml.MAVLINK_MSG_ID_RAW_IMU,
               ml.MAVLINK_MSG_ID_SCALED_IMU2,
               ml.MAVLINK_MSG_ID_SCALED_IMU3)
SENSOR_INSTANCE = {"RAW_IMU": 0, "SCALED_IMU2": 1, "SCALED_IMU3": 2}
# MAG_CAL_PROGRESS and MAG_CAL_REPORT ride in EXTRA3, which this dashboard
# never asks for, so a compass calibration has to request them by name.
MAG_CAL_MSGS = (ml.MAVLINK_MSG_ID_MAG_CAL_PROGRESS,
                ml.MAVLINK_MSG_ID_MAG_CAL_REPORT)

# ───────────── guided accelerometer calibration
#
# A six-position accelerometer calibration is a conversation, not a command.
# The board answers MAV_CMD_PREFLIGHT_CALIBRATION (param5 = 1) by asking for
# a position every two seconds as a COMMAND_LONG of its own --
# MAV_CMD_ACCELCAL_VEHICLE_POS with the position in param1 (AP_AccelCal.cpp,
# send_accelcal_vehicle_position) -- and waits. The ground station sends the
# same command back, with the same position, once the vehicle is actually in
# it. Two out-of-band values end the run: SUCCESS and FAILED.
ACCEL_POS = {1: "level", 2: "left", 3: "right", 4: "nose_down",
             5: "nose_up", 6: "back"}
ACCEL_POS_SUCCESS = ml.ACCELCAL_VEHICLE_POS_SUCCESS   # 16777215
ACCEL_POS_FAILED = ml.ACCELCAL_VEHICLE_POS_FAILED     # 16777216
# CompassCalibrator::Status (AP_Compass/CompassCalibrator.h)
MAG_CAL_STATUS = {0: "not_started", 1: "waiting", 2: "step_one", 3: "step_two",
                  4: "success", 5: "failed", 6: "bad_orientation",
                  7: "bad_radius"}
MAG_CAL_DONE = ("success", "failed", "bad_orientation", "bad_radius")

# ───────────── why a flight controller can go silent
#
# Every message the flight controller writes for a human -- a mode change, a
# refused arming and its reason, "EKF3 IMU0 is using GPS" -- is a STATUSTEXT.
# ArduPilot decides which links may receive one in
# GCS::statustext_send_channel_mask() (libraries/GCS_MAVLink/GCS.cpp):
#
#     (active | streaming)  minus private  minus unicast
#
# A link counts as *active* as soon as any MAVLink message has been received
# on it, and this dashboard sends a GCS heartbeat every second, so its link is
# always active. That leaves exactly two ways to be cut out of the mask:
#
#   * private -- GCS_Common.cpp marks a channel private when MAVn_OPTIONS has
#     bit 1 set ("don't forward MAVLink to/from"). Before 4.7 that bit lived
#     in SERIALn_OPTIONS instead, as bit 10.
#   * unicast -- MAVn_OPTIONS bit 4, struck out of the mask by name.
#
# Either one makes the flight controller drop every status message bound for
# this link, silently, while telemetry and commands keep working normally. So
# a dashboard that sees no flight-controller messages at all is nearly always
# looking at one of these two bits, and it is worth saying so out loud rather
# than leaving the operator to wonder.
STATUSTEXT_BITS: Dict[str, Dict[int, str]] = {
    "MAV": {1: "don’t forward MAVLink — this marks the link private",
            4: "unicast — no unrequested telemetry on this link"},
    "SERIAL": {10: "don’t forward MAVLink — this marks the link private"},
}
OPTION_PARAMS = ([f"MAV{i}_OPTIONS" for i in range(1, 6)]
                 + [f"SERIAL{i}_OPTIONS" for i in range(0, 9)])
# A link up this long with not one status message on it is treated as quiet.
# Long enough that a board still booting, or a link that has only just come
# up, is never accused. Shortened in tests, which cannot wait half a minute.
QUIET_AFTER_S = float(os.environ.get("RF_QUIET_AFTER_S", "25"))


# When the parameters are read by themselves; see _load_params().
BOOTING_S = 10.0        # how long a board that is still starting is waited for
NAME_S = 3.0            # and how long for what the board is
REBOOT_S = 4.0          # over the radio, what comes this early after a reboot
                        # command was sent before the restart
SILENT_S = 3.0          # see _check_clock()


def statustext_suspects(value_of: Callable[[str], Optional[float]]
                        ) -> List[Dict[str, Any]]:
    """The option parameters whose bits would stop status messages reaching
    this dashboard, given a way to look a parameter's value up."""
    out: List[Dict[str, Any]] = []
    for name in OPTION_PARAMS:
        v = value_of(name)
        if v is None:
            continue
        fam = "MAV" if name.startswith("MAV") else "SERIAL"
        why = [text for bit, text in STATUSTEXT_BITS[fam].items()
               if int(v) & (1 << bit)]
        if why:
            out.append({"param": name, "value": int(v), "why": why})
    return out


class _SimMag:
    """A stand-in MAG_CAL_PROGRESS / MAG_CAL_REPORT for the simulator, so the
    simulated run goes through exactly the same handlers as a real one."""

    def __init__(self, compass_id: int, pct: int, report: bool = False) -> None:
        self.compass_id = compass_id
        self.completion_pct = pct
        self.attempt = 1
        self.cal_status = 4 if report else (2 if pct < 50 else 3)
        self.fitness = 4.2 + compass_id
        self.autosaved = 1
        self.ofs_x, self.ofs_y, self.ofs_z = -31.5, 88.0, 142.5


# ───────────── how the bytes get to the drone
#
# Two ways in, one at a time. UDP is the one that is always there: the ELRS
# backpack sends MAVLink to a port and the dashboard listens, which is what
# makes the drone appear on its own with nothing to click. A wire is the other
# -- the flight controller's USB port, or a USB-to-serial adapter on one of
# its UARTs -- and it only ever happens because somebody asked for it.
#
# Both are the same two operations, so the rest of this file does not care
# which one it is talking through.

class Transport:
    """One way of moving MAVLink bytes to and from the drone."""

    kind = "?"

    def recv(self) -> Optional[bytes]:
        """Up to one read's worth of bytes, or None if nothing came."""
        raise NotImplementedError

    def send(self, data: bytes) -> bool:
        raise NotImplementedError

    def ready(self) -> bool:
        """Is there somewhere to send to? Not the same as "is it alive" --
        that is what the heartbeat age is for."""
        raise NotImplementedError

    def close(self) -> None:
        pass

    def describe(self) -> Dict[str, Any]:
        return {"transport": self.kind}


class UdpLink(Transport):
    """Listen on a port and answer whoever last sent us something.

    The drone's address is learned rather than configured, because an ELRS
    backpack picks its own source port and a telemetry radio moved between
    machines would otherwise need the setting changed every time.
    """

    kind = "udp"

    def __init__(self, host: str, port: int) -> None:
        self.host, self.port = host, int(port)
        self.peer: Optional[Tuple[str, int]] = None
        self._s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._s.bind((host, int(port)))
        self._s.settimeout(0.5)

    def recv(self) -> Optional[bytes]:
        try:
            data, addr = self._s.recvfrom(65535)
        except socket.timeout:
            return None
        except OSError:
            raise ConnectionError("udp socket closed")
        self.peer = addr
        return data

    def send(self, data: bytes) -> bool:
        if not self.peer:
            return False
        try:
            self._s.sendto(data, self.peer)
            return True
        except OSError:
            return False

    def ready(self) -> bool:
        return self.peer is not None

    def close(self) -> None:
        try:
            self._s.close()
        except OSError:
            pass

    def describe(self) -> Dict[str, Any]:
        return {"transport": "udp",
                "listen": f"{self.host}:{self.port}",
                "drone_addr": (f"{self.peer[0]}:{self.peer[1]}"
                               if self.peer else None)}


class SerialLink(Transport):
    """A wire: the flight controller's USB port, or a UART behind an adapter.

    On the USB port the baud rate is a fiction. That port is USB CDC-ACM --
    a serial port emulated over USB -- and the number is handed to a device
    that has no UART behind it to configure, so it is ignored and the link
    runs at USB speed either way. It is real, and worth getting right, on a
    USB-to-serial adapter wired to one of the board's own UARTs, where it has
    to match that port's SERIALn_BAUD.
    """

    kind = "serial"

    def __init__(self, device: str, baud: int = 921600) -> None:
        import serial                      # pyserial, imported where it is used
        self.device, self.baud = device, int(baud)
        # A read timeout rather than a blocking read, so switching away from
        # this link does not wait on a silent wire. inter_byte_timeout lets a
        # read return as soon as a burst ends instead of waiting out the whole
        # timeout, which keeps latency down without spinning.
        self._p = serial.Serial(device, int(baud), timeout=0.2,
                                inter_byte_timeout=0.01)
        try:
            self._p.reset_input_buffer()
        except Exception:                                      # noqa: BLE001
            pass

    def recv(self) -> Optional[bytes]:
        try:
            n = max(1, min(self._p.in_waiting or 1, 4096))
            data = self._p.read(n)
        except Exception as e:                                 # noqa: BLE001
            raise ConnectionError(f"serial read failed: {e}") from e
        return data or None

    def send(self, data: bytes) -> bool:
        try:
            self._p.write(data)
            return True
        except Exception:                                      # noqa: BLE001
            return False

    def ready(self) -> bool:
        try:
            return bool(self._p.is_open)
        except Exception:                                      # noqa: BLE001
            return False

    def close(self) -> None:
        try:
            self._p.close()
        except Exception:                                      # noqa: BLE001
            pass

    def describe(self) -> Dict[str, Any]:
        return {"transport": "serial", "device": self.device,
                "baud": self.baud, "drone_addr": None}


class BrowserLink(Transport):
    """A wire plugged into the operator's computer, not the backend's.

    The backend may run on another machine entirely, so the browser opens the
    port itself (Web Serial) and relays the raw MAVLink bytes over a
    WebSocket: whatever arrives from the browser is fed in here, and whatever
    the hub sends goes out through `send_cb`, which hands it back to the
    socket. When the socket goes, recv() raises ConnectionError, which is how
    an unplugged wire looks to the receive thread already.
    """

    kind = "browser"

    def __init__(self, label: str, baud: int,
                 send_cb: Callable[[bytes], bool],
                 on_close: Callable[[], None]) -> None:
        self.device, self.baud = label, int(baud)
        self._in: "queue.Queue[Optional[bytes]]" = queue.Queue()
        self._send_cb, self._on_close = send_cb, on_close
        self._closed = False

    def feed(self, data: bytes) -> None:
        if not self._closed:
            self._in.put(data)

    def recv(self) -> Optional[bytes]:
        if self._closed:
            raise ConnectionError("the browser's wire was closed")
        try:
            data = self._in.get(timeout=0.5)
        except queue.Empty:
            return None
        if data is None:
            raise ConnectionError("the browser's wire was closed")
        return data

    def send(self, data: bytes) -> bool:
        return not self._closed and self._send_cb(data)

    def ready(self) -> bool:
        return not self._closed

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        self._in.put(None)            # wake a recv() that is waiting
        try:
            self._on_close()          # and tell the socket to hang up
        except Exception:                                      # noqa: BLE001
            pass

    def describe(self) -> Dict[str, Any]:
        return {"transport": "browser", "device": self.device,
                "baud": self.baud, "drone_addr": None}


def _by_id(dev: str) -> Optional[str]:
    """The /dev/serial/by-id name for a port, when the system has one."""
    root = "/dev/serial/by-id"
    try:
        for n in os.listdir(root):
            full = os.path.join(root, n)
            if os.path.realpath(full) == os.path.realpath(dev):
                return full
    except OSError:
        pass
    return None


def serial_ports() -> list:
    """Every serial port on the machine running this backend.

    Worth saying plainly: these are the backend's ports, not the browser's.
    The dashboard can be open on a tablet while the backend sits on the
    laptop with the cable in it, and it is the laptop's ports that matter.
    """
    try:
        from serial.tools import list_ports
    except ImportError:
        return []
    out = []
    for p in list_ports.comports():
        dev = p.device or ""
        # macOS exposes every port twice: /dev/tty.* blocks on carrier detect,
        # /dev/cu.* does not. Only one of them is any use here.
        if dev.startswith("/dev/tty.") and os.path.exists(
                dev.replace("/dev/tty.", "/dev/cu.", 1)):
            continue
        vid = f"{p.vid:04x}:{p.pid:04x}" if p.vid and p.pid else None
        out.append({
            "device": dev,
            # On Linux /dev/ttyACM0 is whatever was plugged in first, and
            # moves when something else is. The by-id name does not.
            "stable": _by_id(dev),
            "label": p.description if p.description
            and p.description != "n/a" else (p.product or dev),
            "manufacturer": p.manufacturer or None,
            "serial_number": p.serial_number or None,
            "vid_pid": vid,
            # a flight controller on USB is a CDC-ACM device; a UART adapter
            # is not, and is the case where the baud rate matters
            "usb": bool(p.vid),
        })
    out.sort(key=lambda r: (not r["usb"], r["device"]))
    return out


def _blank() -> Dict[str, Any]:
    return {
        "connected": False, "source": "sim" if SIM else "mavlink",
        "heartbeat_age_s": None, "sysid": None, "autopilot": None,
        "armed": False, "mode": None, "system_status": None,
        "battery": {"voltage": None, "current": None, "remaining_pct": None},
        "altitude": {"relative_m": None, "rangefinder_m": None, "source": None},
        "speed": {"ground_mps": None, "vertical_mps": None},
        "gps": {"fix_type": None, "fix_label": None, "satellites": None,
                "lat": None, "lon": None, "hdop": None},
        # how far each measurement is from what the EKF expects: 0 is a perfect
        # match, and from 1 on it is not believed
        "ekf": {"flags": None, "velocity": None, "position": None, "height": None,
                "compass": None, "terrain": None},
        "heading_deg": None,
        "attitude": {"roll_deg": None, "pitch_deg": None, "yaw_deg": None},
        "local": {"x": None, "y": None, "z": None},
        "link": {"rssi": None, "remrssi": None, "rx_packets_s": 0,
                 "drone_addr": None, "mission_attached": False,
                 "transport": "udp", "device": None, "baud": None},
        # what the flight controller says it is, from its boot banner
        "fc": {"board": None, "vehicle": None, "version": None, "os": None,
               "git": None},
        # RC input and servo output, streamed only while the Configure tab's
        # RC page is open: on this radio they are not worth the bandwidth the
        # rest of the time
        "rc": {"channels": [], "rssi": None, "t": None},
        "servo": {"outputs": [], "t": None},
        # per-instance inertial and magnetic readings, for the calibration
        # pages. Only populated while someone is watching them.
        "imu": {},          # index -> {acc: [x,y,z] m/s², gyro: [..] rad/s, t}
        "mag": {},          # index -> {field: [x,y,z] mGauss, t}
        "calibration": {
            "kind": None,        # None | "accel" | "level" | "compass"
            "state": None,       # "running" | "done" | "failed" | "cancelled"
            "step": None,        # which position the board is asking for
            "steps": [],         # the positions it has asked for so far
            "progress": None,    # 0..1 for a compass run
            "per_compass": {},   # index -> {pct, state, fitness}
            "message": None,
            "started": None,
        },
        # A motor test arms the motors: ArduPilot does that itself for the
        # duration. Without knowing a test is what armed them, the dashboard
        # reads its own bench test as an aircraft in the air -- so the test is
        # recorded here and the armed state is read in that light.
        "motor_test": {"until": None, "seq": None, "active": False},
        "statustext": [],
        # SYS_STATUS's sensor bits, by name (see SYS_SENSORS); None until the
        # first one arrives
        "sensors": None,
        # whether the flight controller is saying anything at all, and what
        # would be stopping it (see STATUSTEXT_BITS)
        "fc_quiet": {"quiet": False, "lines": 0, "since_s": None,
                     "last_s": None, "checked": False, "suspects": []},
    }


def _banner(text: str, fc: Dict[str, Any], state: Dict[str, Any]) -> None:
    """Pick the board and the firmware out of ArduPilot's boot banner.

    The banner is the only place the board's name appears; it is not in
    AUTOPILOT_VERSION and not in any parameter. ArduPilot prints it at boot,
    and resends it on MAV_CMD_DO_SEND_BANNER, in this order:

        ArduCopter V4.7.1 (3eff1e1a)
        ChibiOS: 1c2b9a3f
        MicoAir743v2 002C0036 32375105 32333533
        RCOut: DS600:1-8
        IMU0: fast sampling enabled 8.0kHz/1.0kHz

    so the line after the ChibiOS one begins with the board's name. `state`
    carries that one-line memory between calls.
    """
    line = text.strip()
    if not line:
        return
    m = re.match(r"^(Ardu[A-Za-z]+|APM:[A-Za-z]+)\s+[Vv]?(\d+\.\d+(?:\.\d+)?\S*)"
                 r"(?:\s+\(([0-9a-f]+)\))?", line)
    if m:
        fc["vehicle"] = m.group(1).replace("APM:", "Ardu")
        fc["version"] = m.group(2)
        fc["git"] = m.group(3)
        state["after_os"] = False
        return
    m = re.match(r"^ChibiOS:\s*(\S+)", line)
    if m:
        fc["os"] = m.group(1)
        state["after_os"] = True          # the next line names the board
        return
    if state.get("after_os"):
        state["after_os"] = False
        word = line.split()[0]
        if re.fullmatch(r"[A-Za-z][A-Za-z0-9_\-]{2,29}", word):
            fc["board"] = word


class MavlinkHub:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._t = _blank()
        self._last_hb = 0.0
        self._stop = threading.Event()
        self._link: Optional[Transport] = None
        self._link_lock = threading.Lock()
        self._relay: Optional[socket.socket] = None
        self._mission_addr: Optional[Tuple[str, int]] = None
        self._parser = ml.MAVLink(None)
        self._parser.robust_parsing = True
        self._enc = ml.MAVLink(None, srcSystem=253, srcComponent=190)
        self._target = (1, 1)
        self._rx = 0
        self._rx_t0 = time.monotonic()
        self._last_stream_req = 0.0
        self._ack: Dict[int, Tuple[int, float]] = {}
        # the boot banner: asked for once the link is up, because the board's
        # name is in no other message
        self._banner = {"after_os": False, "asked": 0.0, "tries": 0}
        # status messages from the flight controller: how many have arrived on
        # this link, when the link came up, and -- if none ever arrive -- which
        # parameter bits are stopping them (see STATUSTEXT_BITS)
        self._st: Dict[str, Any] = {"count": 0, "last": None}
        self._link_up_at: Optional[float] = None
        # the board's own clock (s since its start), and when it was heard
        self._clock: Optional[Tuple[float, float]] = None
        self._load_from = 0.0     # no parameters by themselves before this
        # is a mission starting or flying? (set by mission.py)
        self.mission_active: Callable[[], bool] = lambda: False
        self._quiet = {"asked": 0.0, "tries": 0}
        self._quiet_result: Dict[str, Any] = {"checked": False, "suspects": []}
        # when each group last arrived: during a mission run_mission.py mutes
        # the default streams to save the ELRS link, so some values go stale
        self._seen: Dict[str, float] = {}
        # the dashboard's own emergency landing: the mode before it, so the
        # operator can cancel back into something sensible
        self._eland: Dict[str, Any] = {"active": False, "prev_mode": None, "t": 0.0, "wall": None}
        # the parameter table (the Params tab). It keeps its own lock and is
        # fed from _handle outside this one, so the two can never be taken in
        # both orders.
        self.params = ParamStore(self)
        # the flight controller's own `.bin` logs (the Logs tab), same rule
        self.logs = LogStore(self)
        # simulator state
        self._sim = {"alt": 0.0, "yaw": 10.0, "x": 0.0, "y": 0.0, "vx": 0.0,
                     "batt": 16.6, "armed": False, "mode": "STABILIZE",
                     "target_alt": 0.0, "target_yaw": None, "target_x": None,
                     "progress": 0.0, "armed_at": 0.0}

    # ───────────── lifecycle
    def start(self) -> None:
        if SIM:
            threading.Thread(target=self._sim_loop, daemon=True).start()
            self.params.start_read()       # its drone is there from the start
            return
        host, port = SETTINGS.get()["link"]["listen"].rsplit(":", 1)
        try:
            self._link = UdpLink(host, int(port))
        except OSError as e:
            BUS.logline("link", f"cannot listen on {host}:{port}: {e}. Is "
                        f"QGroundControl or another program using it?", "error")
            raise
        self._relay = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._relay.bind(("127.0.0.1", 0))
        self._relay.settimeout(0.5)
        threading.Thread(target=self._rx_drone, daemon=True).start()
        threading.Thread(target=self._rx_mission, daemon=True).start()
        threading.Thread(target=self._housekeeping, daemon=True).start()
        BUS.logline("link", f"listening for MAVLink on {host}:{port}")

    def stop(self) -> None:
        self._stop.set()
        with self._link_lock:
            if self._link:
                self._link.close()

    # ───────────── choosing a wire or the radio
    #
    # The radio is the default and needs no choosing: start() binds the UDP
    # port and the drone turns up on its own. A wire is always a deliberate
    # act, so nothing here runs unless somebody asked for it, and the backend
    # comes back up on UDP however it went down.

    def _swap(self, make: Any, done: str, trying: str) -> Dict[str, Any]:
        """Put a new transport in place of the current one.

        The receive thread reads self._link afresh each time round, and
        closing the old one makes its pending read fail, so the handover is
        just: build the new one, swap it in, close the old.
        """
        with self._link_lock:
            old = self._link
            try:
                new = make()
            except ImportError:
                return {"ok": False, "error":
                        "pyserial is not installed on the machine running the "
                        "backend. Install it with: pip install pyserial"}
            except Exception as e:                             # noqa: BLE001
                return {"ok": False, "error": f"{trying}: {e}"}
            self._link = new
            if old is not None and old is not new:
                old.close()
        # whatever we knew came from the other link, and none of it is true
        # of this one until it says so itself
        self.forget_drone()
        self._last_stream_req = 0.0      # ask the new link for its streams at once
        BUS.logline("link", done)
        return {"ok": True, **new.describe()}

    def use_serial(self, device: str, baud: int = 921600) -> Dict[str, Any]:
        return self._swap(
            lambda: SerialLink(device, baud),
            f"connected over the wire: {device} at {baud} baud",
            f"could not open {device}")

    def use_udp(self) -> Dict[str, Any]:
        host, port = SETTINGS.get()["link"]["listen"].rsplit(":", 1)
        return self._swap(
            lambda: UdpLink(host, int(port)),
            f"listening for MAVLink on {host}:{port}",
            f"could not listen on {host}:{port}")

    def use_browser(self, link: "BrowserLink") -> Dict[str, Any]:
        return self._swap(
            lambda: link,
            f"connected over the wire on the operator's computer: {link.device}",
            "could not use the browser's wire")

    def disconnect(self) -> Dict[str, Any]:
        """No link at all, until somebody connects again. Nothing listens on
        UDP meanwhile, so a drone on the radio is not picked up by itself."""
        with self._link_lock:
            old, self._link = self._link, None
            if old is not None:
                old.close()
        self.forget_drone()
        BUS.logline("link", "disconnected from the drone")
        return {"ok": True, "transport": None}

    def _fall_back(self, dead: "Transport") -> None:
        """A wire that has been unplugged. Go back to listening on UDP."""
        with self._link_lock:
            if self._link is not dead:
                return                       # somebody already switched away
            self._link = None
            dead.close()
        BUS.logline("link", f"the wire on {getattr(dead, 'device', '?')} went "
                    "away — listening on UDP again", "warn")
        self.use_udp()

    def forget_drone(self) -> None:
        """Drop everything learned about the aircraft, short of the settings.

        Called when the link changes underneath us: the board identity, the
        parameter table and the last telemetry all belong to whatever was on
        the other end of the old link, and keeping them would be a quiet way
        to show one drone's numbers while talking to another.
        """
        with self._lock:
            keep = self._t["link"]["mission_attached"]
            self._t.clear()
            self._t.update(_blank())
            self._t["link"]["mission_attached"] = keep
        self._seen.clear()
        self._last_hb = 0.0      # the file's way of saying "none yet"
        self._link_up_at = None
        self._clock = None
        # The parser is deliberately left alone. Half a frame from the old
        # link does get glued to the first bytes off the new one, and robust
        # parsing spends a message resyncing on the next start byte -- but the
        # parser belongs to the receive thread, and reaching into its buffer
        # from here, which is the API thread, corrupts a parse already in
        # flight. One lost message against a race is not a trade worth making,
        # and the heartbeat that follows is a second behind.
        self.params.forget("the link changed")

    def _link_up(self, now: float) -> None:
        """A drone is there that was not a moment ago, or that has restarted:
        start the counts again, and ask afresh for its telemetry and what it
        is. Called with the lock held."""
        self._link_up_at = now
        self._st = {"count": 0, "last": None}
        self._quiet = {"asked": 0.0, "tries": 0}
        self._quiet_result = {"checked": False, "suspects": []}
        self._banner = {"after_os": False, "asked": 0.0, "tries": 0}
        self._last_stream_req = 0.0

    # ───────────── relay to the mission process
    def attach_mission(self, port: int) -> None:
        self._mission_addr = ("127.0.0.1", int(port))
        with self._lock:
            self._t["link"]["mission_attached"] = True

    def detach_mission(self) -> None:
        self._mission_addr = None
        with self._lock:
            self._t["link"]["mission_attached"] = False

    def _rx_drone(self) -> None:
        while not self._stop.is_set():
            link = self._link
            if link is None:
                time.sleep(0.1)
                continue
            try:
                data = link.recv()
            except ConnectionError:
                # the link was closed under us, which is what switching
                # between a wire and the radio looks like from in here
                if self._link is link:
                    self._fall_back(link)
                continue
            if data is None:
                continue
            self._rx += 1
            if self._mission_addr:
                try:
                    self._relay.sendto(data, self._mission_addr)
                except OSError:
                    pass
            try:
                for msg in self._parser.parse_buffer(data) or []:
                    self._handle(msg)
            except Exception:
                pass

    def _rx_mission(self) -> None:
        while not self._stop.is_set():
            try:
                data, _ = self._relay.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            link = self._link
            if link is not None:
                link.send(data)

    # ───────────── telemetry
    def _handle(self, m: Any) -> None:
        t = m.get_type()
        now = time.monotonic()
        if t == "PARAM_VALUE":
            # the parameter store has its own table and its own lock: this
            # must not run while this thread holds the hub's
            self.params.on_param_value(m)
            return
        if t == "LOG_DATA":
            self.logs.on_log_data(m)
            return
        if t == "LOG_ENTRY":
            self.logs.on_log_entry(m)
            return
        if t == "ATTITUDE":
            self._check_clock(m.time_boot_ms / 1000, now)
        fresh = lambda k: now - self._seen.get(k, -1e9) < 2.0
        back = False
        with self._lock:
            T = self._t
            if t == "HEARTBEAT":
                if m.get_srcComponent() != 1 or m.type == ml.MAV_TYPE_GCS:
                    return
                # a link coming up from nothing, or back after a gap long
                # enough that the board may have rebooted (_check_clock tells
                # whether it has)
                if not self._last_hb or now - self._last_hb > 5.0:
                    self._link_up(now)
                    back = True
                self._last_hb = now
                self._target = (m.get_srcSystem(), m.get_srcComponent())
                T["sysid"] = m.get_srcSystem()
                T["armed"] = bool(m.base_mode & ml.MAV_MODE_FLAG_SAFETY_ARMED)
                T["mode"] = COPTER_MODES.get(m.custom_mode, f"MODE {m.custom_mode}")
                T["system_status"] = m.system_status
                T["autopilot"] = "ArduPilot" if m.autopilot == ml.MAV_AUTOPILOT_ARDUPILOTMEGA else str(m.autopilot)
            elif t == "SYS_STATUS":
                self._seen["battery"] = now
                self._seen["sys"] = now
                T["sensors"] = _sensor_flags(m.onboard_control_sensors_present,
                                             m.onboard_control_sensors_enabled,
                                             m.onboard_control_sensors_health)
                if m.voltage_battery not in (0, 65535):
                    T["battery"]["voltage"] = m.voltage_battery / 1000
                if m.current_battery != -1:
                    T["battery"]["current"] = m.current_battery / 100
                if m.battery_remaining != -1:
                    T["battery"]["remaining_pct"] = m.battery_remaining
            elif t == "BATTERY_STATUS":
                self._seen["battery"] = now
                if m.battery_remaining != -1:
                    T["battery"]["remaining_pct"] = m.battery_remaining
            elif t == "VFR_HUD":
                self._seen["hud"] = now
                T["speed"]["ground_mps"] = m.groundspeed
                T["speed"]["vertical_mps"] = m.climb
                if not fresh("attitude"):
                    T["heading_deg"] = m.heading
            elif t == "ATTITUDE":
                self._seen["attitude"] = now
                T["attitude"] = {"roll_deg": math.degrees(m.roll),
                                 "pitch_deg": math.degrees(m.pitch),
                                 "yaw_deg": math.degrees(m.yaw)}
                T["heading_deg"] = math.degrees(m.yaw) % 360
                # straight to the browser, not at the next telemetry tick
                BUS.publish("attitude", T["attitude"])
            elif t == "GLOBAL_POSITION_INT":
                self._seen["global"] = now
                T["altitude"]["relative_m"] = m.relative_alt / 1000
                T["altitude"]["source"] = T["altitude"]["source"] or "EKF"
                if m.lat or m.lon:
                    T["gps"]["lat"], T["gps"]["lon"] = m.lat / 1e7, m.lon / 1e7
            elif t == "LOCAL_POSITION_NED":
                self._seen["local"] = now
                T["local"] = {"x": m.x, "y": m.y, "z": m.z}
                if not fresh("global"):
                    T["altitude"]["relative_m"] = -m.z
                if not fresh("hud"):
                    T["speed"]["ground_mps"] = math.hypot(m.vx, m.vy)
                    T["speed"]["vertical_mps"] = -m.vz
            elif t == "DISTANCE_SENSOR":
                if m.orientation == ml.MAV_SENSOR_ROTATION_PITCH_270:
                    self._seen["range"] = now
                    T["altitude"]["rangefinder_m"] = m.current_distance / 100
                    T["altitude"]["source"] = "rangefinder"
            elif t == "RANGEFINDER":
                T["altitude"]["rangefinder_m"] = m.distance
            elif t == "GPS_RAW_INT":
                self._seen["gps"] = now
                T["gps"].update(fix_type=m.fix_type, fix_label=GPS_FIX.get(m.fix_type, "?"),
                                satellites=None if m.satellites_visible == 255 else m.satellites_visible,
                                hdop=None if m.eph == 65535 else m.eph / 100)
            elif t == "EKF_STATUS_REPORT":
                self._seen["ekf"] = now
                off = {"velocity": m.velocity_variance, "position": m.pos_horiz_variance,
                       "height": m.pos_vert_variance, "compass": m.compass_variance,
                       "terrain": m.terrain_alt_variance}
                # an EKF that has come apart sends NaN: as bad as it gets, and no JSON
                T["ekf"] = {"flags": m.flags,
                            **{k: v if math.isfinite(v) else 1.0 for k, v in off.items()}}
            elif t == "RADIO_STATUS":
                if T["link"]["rssi"] is None:
                    self._last_stream_req = 0.0     # a radio after all: see _streams()
                T["link"]["rssi"], T["link"]["remrssi"] = m.rssi, m.remrssi
            elif t == "COMMAND_ACK":
                self._ack[m.command] = (m.result, now)
            elif t == "COMMAND_LONG":
                # the only command the board sends us: the next position it
                # wants the vehicle put in for the accelerometer calibration
                if m.command == ml.MAV_CMD_ACCELCAL_VEHICLE_POS:
                    self._on_accel_pos(int(m.param1))
            elif t in SENSOR_INSTANCE:
                i = str(SENSOR_INSTANCE[t])
                wall, G = time.time(), 9.80665
                # a zeroed triple means "this instance has no such sensor":
                # send_scaled_imu leaves the vector at zero rather than
                # omitting the field, and a real accelerometer at rest always
                # reads one g on some axis.
                if m.xacc or m.yacc or m.zacc or m.xgyro or m.ygyro or m.zgyro:
                    T["imu"][i] = {
                        "acc": [m.xacc * G / 1000, m.yacc * G / 1000,
                                m.zacc * G / 1000],
                        "gyro": [m.xgyro / 1000, m.ygyro / 1000,
                                 m.zgyro / 1000],
                        "t": wall}
                if m.xmag or m.ymag or m.zmag:
                    T["mag"][i] = {"field": [m.xmag, m.ymag, m.zmag],
                                   "t": wall}
            elif t == "MAG_CAL_PROGRESS":
                self._on_mag_progress(m)
            elif t == "MAG_CAL_REPORT":
                self._on_mag_report(m)
            elif t == "RC_CHANNELS":
                T["rc"] = {"channels": [getattr(m, f"chan{i}_raw", 0)
                                        for i in range(1, 17)],
                           "count": int(getattr(m, "chancount", 0)),
                           "rssi": None if m.rssi in (0, 255) else
                                   round(m.rssi * 100 / 254),
                           "t": time.time()}
            elif t == "SERVO_OUTPUT_RAW":
                T["servo"] = {"outputs": [getattr(m, f"servo{i}_raw", 0)
                                          for i in range(1, 17)],
                              "t": time.time()}
            elif t == "AUTOPILOT_VERSION":
                # a fallback for the version when the banner was missed; it
                # carries no board name, which is why the banner is asked for
                v = m.flight_sw_version
                if v and not T["fc"]["version"]:
                    T["fc"]["version"] = f"{(v >> 24) & 0xff}.{(v >> 16) & 0xff}.{(v >> 8) & 0xff}"
            elif t == "STATUSTEXT":
                text = m.text if isinstance(m.text, str) else m.text.decode(errors="replace")
                text = text.strip("\x00")
                _banner(text, T["fc"], self._banner)
                T["statustext"] = (T["statustext"] + [{"t": time.time(), "severity": m.severity,
                                                       "text": text}])[-8:]
                self._st["count"] += 1
                self._st["last"] = now
                BUS.logline("fc", text, "warn" if m.severity <= 4 else "info")
        if back:
            self.params.retry()        # it has a lock of its own, see above

    def _check_clock(self, up: float, now: float) -> None:
        """How long the board has been running, as every ATTITUDE says. When
        that does not go on from where it was, the board has restarted or this
        is another one, although the link is still the same: a new battery, or
        a second drone on the same radio. Its parameters are read again."""
        was = self._clock
        goes_on = was is None or (up > was[0] - 2 and up - was[0] < now - was[1] + 10)
        # two of them at once: stay with the first until it has fallen silent
        if not goes_on and now - was[1] < SILENT_S:
            return
        self._clock = (up, now)
        if goes_on:
            return
        with self._lock:
            self._link_up(now)
            self._t["fc"] = _blank()["fc"]
        if not self.params.wanted():         # or else that is known already
            self.params.forget("the flight controller has restarted")

    def note_motor_test(self, seq: int, secs: float) -> None:
        """A motor test has just been asked for, and it will arm the motors
        for about this long."""
        with self._lock:
            self._t["motor_test"] = {"until": time.time() + float(secs) + 1.0,
                                     "seq": int(seq), "active": True}

    def clear_motor_test(self) -> None:
        with self._lock:
            self._t["motor_test"] = {"until": None, "seq": None, "active": False}

    # A sensor reading older than this is not a live reading. The board goes
    # on sending for a moment after it is told to stop, so those last few
    # messages land after sensor_stream() has cleared the table; ageing them
    # out is what actually makes the readings stop.
    SENSOR_FRESH_S = 3.0

    def telemetry(self) -> Dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            T = {k: (dict(v) if isinstance(v, dict) else v) for k, v in self._t.items()}
            wall = time.time()
            for key in ("imu", "mag"):
                T[key] = {i: r for i, r in T[key].items()
                          if wall - (r.get("t") or 0) < self.SENSOR_FRESH_S}
            mt = T.get("motor_test") or {}
            mt["active"] = bool(mt.get("until") and time.time() < mt["until"])
            T["motor_test"] = mt
            up, st = self._link_up_at, self._st
            # One message from the board disproves the suspicion outright --
            # whichever link those bits are set on, it is not this one -- so
            # the finding is reported only while nothing has been heard.
            found = self._quiet_result if not st["count"] else {"checked": False,
                                                                "suspects": []}
            T["fc_quiet"] = {
                "quiet": bool(not SIM and up and not st["count"]
                              and now - up >= QUIET_AFTER_S),
                "lines": st["count"],
                "since_s": round(now - up, 1) if up else None,
                "last_s": round(now - st["last"], 1) if st["last"] else None,
                **found,
            }
            if not SIM:
                age = now - self._last_hb if self._last_hb else None
                T["heartbeat_age_s"] = round(age, 2) if age is not None else None
                T["connected"] = age is not None and age < 3.0
                # armed/disarmed is known (fresh heartbeat): the UI enables
                # the arm and emergency buttons on this, as the backend does
                T["state_known"] = age is not None and age < HB_FRESH_S
                dt = now - self._rx_t0
                if dt >= 1.0:
                    self._t["link"]["rx_packets_s"] = round(self._rx / dt, 1)
                    self._rx, self._rx_t0 = 0, now
                T["link"].update(self._link.describe() if self._link
                                 else {"transport": None, "drone_addr": None})
                # seconds since each group last arrived (None: never)
                T["ages"] = {k: round(now - self._seen[k], 1) if k in self._seen else None
                             for k in ("battery", "gps", "ekf", "attitude", "range", "local", "hud", "sys")}
            if SIM:
                T["state_known"] = True
            e = self._eland
            # the FC left LAND (radio mode switch, or a cancel): forget it. The
            # grace period covers the heartbeat that still shows the old mode.
            if e["active"] and T["mode"] != "LAND" and now - e["t"] > 3.0:
                e["active"] = False
            T["eland"] = {"active": bool(e["active"] and T["mode"] == "LAND"),
                          "prev_mode": e["prev_mode"], "since": e["wall"],
                          "cancel_target": self._cancel_targets(bool(T["armed"]), e["prev_mode"])[0]}
        return T

    def _send(self, msg: Any) -> bool:
        if SIM:
            return True
        link = self._link
        if link is None:
            return False
        return link.send(msg.pack(self._enc))

    def _housekeeping(self) -> None:
        """GCS heartbeat once a second; stream requests while idle."""
        while not self._stop.is_set():
            self._send(self._enc.heartbeat_encode(ml.MAV_TYPE_GCS, ml.MAV_AUTOPILOT_INVALID, 0, 0, 0))
            now = time.monotonic()
            # not during a parameter read: the whole table has to come down
            # the same narrow ELRS link and telemetry would crowd it out
            if (not self._mission_addr and not self.params.reading()
                    and self._last_hb and now - self._last_stream_req > 15):
                self._ask_streams(now)
            self._ask_banner(now)
            self._check_quiet(now)
            self._load_params(now)
            time.sleep(1.0)

    def _ask_streams(self, now: float) -> None:
        if not SETTINGS.get()["link"]["request_streams"]:
            return
        self._last_stream_req = now
        sysid, comp = self._target
        for mid, hz in self._streams().items():
            if hz:
                self._send(self._enc.command_long_encode(
                    sysid, comp, ml.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                    mid, int(1e6 / hz), 0, 0, 0, 0, 0))

    def _load_params(self, now: float) -> None:
        """The parameters are read by themselves, once for every drone that
        comes. Its telemetry is asked for first, and once more here, because
        it is not asked for again until the table is there and the page should
        be alive meanwhile.

        Not while it is armed or a mission is on: then this waits for the
        landing. And not while the board is still starting, because its list
        grows until it is done. A board that has found a mistake in its
        configuration never gets that far, so the wait ends: its parameters
        are what is needed to mend it.
        """
        armed, _mode, fresh = self._state()
        if (not self.params.wanted() or not fresh or armed or self.mission_active()
                or self.params.busy() or self.logs.busy() or now < self._load_from):
            return
        with self._lock:
            up = now - (self._link_up_at or now)
            booting = (self._t["system_status"] or 0) < ml.MAV_STATE_STANDBY
            named = self._t["fc"]["version"]
        if up < 1 or (booting and up < BOOTING_S) or (not named and up < NAME_S):
            return
        self._ask_streams(now)
        self.params.start_read()

    def _streams(self) -> Dict[int, float]:
        """The rates to ask for on the link in use: STREAMS, with attitude
        much faster over a wire. A radio plugged into USB looks like a wire
        but is as narrow as any radio; it gives itself away by its baud rate
        or by sending RADIO_STATUS, and keeps the slow rate."""
        link = self._link
        with self._lock:
            radio = self._t["link"]["rssi"] is not None
        if (link is None or link.kind not in ("serial", "browser") or radio
                or link.baud < WIRE_FAST_BAUD):
            return STREAMS
        return {**STREAMS, ml.MAVLINK_MSG_ID_ATTITUDE: WIRE_ATTITUDE_HZ}

    def _check_quiet(self, now: float) -> None:
        """Work out why the flight controller is saying nothing.

        Only runs when the link has been up a while and not one status message
        has arrived on it -- the case where something really is wrong. It then
        asks for the dozen option parameters by name (a few small packets,
        three times at most) and grades them against STATUSTEXT_BITS. The
        answers land in the parameter table through the ordinary PARAM_VALUE
        path, so this never has to wait for them: it grades whatever has come
        back so far, every second, and the answer sharpens as they arrive.
        """
        if SIM or not self._last_hb or self._mission_addr:
            return
        if self.params.busy():        # a full read or write owns the link
            return
        with self._lock:
            heard, up = self._st["count"], self._link_up_at
        if heard:
            # The board is talking after all, so whatever those bits are set
            # on, it is not this link: drop the accusation rather than leave
            # a parameter named for a fault that has disproved itself.
            if self._quiet_result["suspects"] or self._quiet_result["checked"]:
                with self._lock:
                    self._quiet_result = {"checked": False, "suspects": []}
            return
        if not up or now - up < QUIET_AFTER_S:
            return
        q = self._quiet
        if q["tries"] < 3 and now - q["asked"] >= 6.0:
            q["asked"], q["tries"] = now, q["tries"] + 1
            for name in OPTION_PARAMS:
                self.param_request_read_name(name)
            if q["tries"] == 1:
                BUS.logline("safety", "No messages from the flight controller since the "
                            "link came up. Checking whether this link is allowed to "
                            "carry them.", "warn")
        # grade outside the hub's lock: params.get() takes the store's
        sus = statustext_suspects(
            lambda n: (lambda p: p.value if p else None)(self.params.get(n)))
        # finding a culprit settles it; otherwise give the answers time to
        # arrive before saying the link has been cleared
        done = bool(sus) or bool(q["tries"] and now - q["asked"] >= 2.0)
        with self._lock:
            was = self._quiet_result.get("suspects")
            self._quiet_result = {"checked": done, "suspects": sus}
        if sus and was != sus:
            names = ", ".join(s["param"] for s in sus)
            BUS.logline("safety", f"{names} stops the flight controller sending status "
                        "messages to this link. Configure → Ports can clear it.", "error")

    def _ask_banner(self, now: float) -> None:
        """Ask the flight controller to say what it is. The board's name is
        only ever printed in the boot banner, which has usually scrolled past
        before the dashboard connects, so it is asked for again -- a few
        times, then left alone, because some builds do not answer."""
        if SIM or not self._last_hb or self._mission_addr:
            return
        with self._lock:
            have = self._t["fc"]["board"] and self._t["fc"]["version"]
        b = self._banner
        if have or b["tries"] >= 5 or now - b["asked"] < 6.0:
            return
        b["asked"], b["tries"] = now, b["tries"] + 1
        sysid, comp = self._target
        self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_DO_SEND_BANNER, 0, 0, 0, 0, 0, 0, 0, 0))
        self._send(self._enc.command_long_encode(      # version, as a fallback
            sysid, comp, ml.MAV_CMD_REQUEST_MESSAGE, 0,
            ml.MAVLINK_MSG_ID_AUTOPILOT_VERSION, 0, 0, 0, 0, 0, 0))

    def identity(self) -> Dict[str, Any]:
        """What the flight controller says it is."""
        with self._lock:
            return dict(self._t["fc"])

    # ───────────── emergency landing
    def _state(self) -> Tuple[bool, Optional[str], bool]:
        """(armed, mode, heartbeat fresh) as last reported by the FC."""
        with self._lock:
            if SIM:
                return bool(self._sim["armed"]), self._sim["mode"], True
            fresh = bool(self._last_hb) and time.monotonic() - self._last_hb < HB_FRESH_S
            return bool(self._t["armed"]), self._t["mode"], fresh

    @staticmethod
    def _cancel_targets(armed: bool, prev: Optional[str]) -> List[str]:
        """Where a cancelled landing goes. In the air: a mode that holds
        altitude by itself (the previous one if it was such a mode, else
        LOITER, and ALT_HOLD if LOITER is refused for lack of a position
        estimate). On the ground: the previous mode, else STABILIZE."""
        if armed:
            first = prev if prev in HOLD_MODES else "LOITER"
            return [first] if first == "ALT_HOLD" else [first, "ALT_HOLD"]
        return [prev if prev in GROUND_MODES else "STABILIZE"]

    def _set_mode_confirmed(self, name: str, timeout: float,
                            after_send: Optional[Callable[[], None]] = None) -> Dict[str, Any]:
        """Send a mode change three times (COMMAND_LONG DO_SET_MODE and the
        older SET_MODE), call after_send, then wait for the heartbeat to show
        the mode or for an ACCEPTED ack. A refusing ack ends the wait about a
        heartbeat later: acks do not say which mode they answer, and a late
        one may belong to an earlier request."""
        num = MODE_NUM[name]
        if SIM:
            with self._lock:
                self._sim_set_mode(name)
            if after_send:
                after_send()
            return {"sent": True, "confirmed": True, "mode": name, "via": "simulator"}
        if not self.link_ready():
            if after_send:
                after_send()
            return {"sent": False, "confirmed": False,
                    "error": "no MAVLink link to the drone: use the radio"}
        sysid, comp = self._target
        t_req = time.monotonic()
        for _ in range(3):
            self._send(self._enc.command_long_encode(
                sysid, comp, ml.MAV_CMD_DO_SET_MODE, 0,
                ml.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, num, 0, 0, 0, 0, 0))
            self._send(self._enc.set_mode_encode(
                sysid, ml.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, num))
            time.sleep(0.1)
        if after_send:
            after_send()
        deadline = time.monotonic() + timeout
        refused_at: Optional[float] = None
        while time.monotonic() < deadline:
            with self._lock:
                mode = self._t["mode"]
            ack = self._ack.get(ml.MAV_CMD_DO_SET_MODE)
            fresh_ack = ack is not None and ack[1] >= t_req
            if mode == name or (fresh_ack and ack[0] == ml.MAV_RESULT_ACCEPTED):
                return {"sent": True, "confirmed": True, "mode": name}
            if fresh_ack and ack[0] != ml.MAV_RESULT_ACCEPTED:
                refused_at = refused_at or time.monotonic()
                if time.monotonic() - refused_at > 1.2:
                    return {"sent": True, "confirmed": False, "refused": True, "mode": mode,
                            "error": f"the flight controller refused {name}"}
            time.sleep(0.05)
        return {"sent": True, "confirmed": False, "mode": self._t["mode"],
                "error": f"{name} not confirmed within {timeout:g} s"}

    def emergency_land(self, mission_active: bool = False,
                       after_send: Optional[Callable[[], None]] = None) -> Dict[str, Any]:
        """LAND mode, straight to the flight controller, three times.

        Not sent when the FC reports (fresh heartbeat) that it is disarmed and
        no mission is running: LAND does nothing on the ground, and ArduCopter
        will not arm in LAND, so it would only leave the pilot stuck until
        the mode switch is flipped. With a stale or missing heartbeat the
        state is unknown, so LAND is sent. after_send (stopping the mission
        process) runs right after the commands go out."""
        armed, mode, fresh = self._state()
        if fresh and not armed and not mission_active:
            BUS.logline("safety", "Emergency land pressed, but the drone is disarmed on the "
                        "ground and no mission is running: nothing sent", "info")
            return {"sent": False, "skipped": "disarmed", "confirmed": False,
                    "mode": mode, "armed": False}
        BUS.logline("safety", "EMERGENCY LANDING requested by the operator", "error")
        with self._lock:
            if mode and mode != "LAND":
                prev = mode
            else:                      # already in LAND: keep what was before it
                prev = self._eland["prev_mode"] if self._eland["active"] else None
        res = self._set_mode_confirmed("LAND", 2.5, after_send)
        if res.get("sent"):
            with self._lock:
                self._eland = {"active": True, "prev_mode": prev,
                               "t": time.monotonic(), "wall": time.time()}
        if res.get("confirmed"):
            BUS.logline("safety", "flight controller is in LAND"
                        + ("" if armed else " (it reported disarmed)"), "warn")
        elif res.get("sent"):
            BUS.logline("safety", "LAND sent, but not confirmed within 2.5 s: use the radio", "error")
            res["error"] = "not confirmed: take over with the radio"
        res["armed"] = armed
        return res

    def cancel_land(self) -> Dict[str, Any]:
        """Leave LAND after the dashboard's emergency landing (see
        _cancel_targets). The mission stays stopped; the radio flies it."""
        armed, mode, fresh = self._state()
        if mode != "LAND":
            return {"sent": False, "confirmed": False, "mode": mode, "armed": armed, "not_in_land": True,
                    "error": f"the flight controller is not in LAND (it is in {mode or 'an unknown mode'})"}
        with self._lock:
            prev = self._eland["prev_mode"]
        targets = self._cancel_targets(armed, prev)
        BUS.logline("operator", f"cancel the emergency landing: switching to {targets[0]}"
                    + (" (in the air)" if armed else " (on the ground)"), "warn")
        res: Dict[str, Any] = {}
        for name in targets:
            res = self._set_mode_confirmed(name, 2.5)
            if res.get("confirmed") or not res.get("sent"):
                break
            BUS.logline("safety", f"{name}: {res.get('error')}", "warn")
            time.sleep(0.3)            # let late acks for this attempt arrive first
        if res.get("confirmed"):
            with self._lock:
                self._eland = {"active": False, "prev_mode": None, "t": 0.0, "wall": None}
            BUS.logline("safety", f"landing cancelled: flight controller in {res['mode']}"
                        + (". Fly it with the radio; the mission stays stopped." if armed
                           else ". It can be armed again."), "warn")
        else:
            BUS.logline("safety", f"cancel failed ({res.get('error')}): still in LAND", "error")
        res["armed"] = armed
        return res

    # ───────────── arm / disarm (operator buttons and the arm check)
    def _fc_texts_since(self, t_wall: float) -> List[str]:
        with self._lock:
            return [x["text"] for x in self._t["statustext"] if x["t"] >= t_wall - 0.05]

    def arm(self) -> Dict[str, Any]:
        """Arm without forcing: the FC's own pre-arm checks decide. A mode
        that cannot arm (LAND after a landing, RTL...) is first switched to
        the mode before the emergency landing, or STABILIZE."""
        armed, mode, fresh = self._state()
        if not fresh:
            return {"ok": False, "armed": armed, "mode": mode,
                    "error": "no fresh heartbeat from the flight controller"}
        if armed:
            return {"ok": True, "armed": True, "mode": mode, "note": "already armed"}
        switched = None
        if mode not in ARMABLE:
            with self._lock:
                prev = self._eland["prev_mode"] if self._eland["active"] else None
            target = self._cancel_targets(False, prev)[0]
            r = self._set_mode_confirmed(target, 2.5)
            if not r.get("confirmed"):
                return {"ok": False, "armed": False, "mode": mode,
                        "error": f"{mode} cannot arm, and switching to {target} failed: {r.get('error')}"}
            switched = f"{mode} → {target}"
            BUS.logline("operator", f"{mode} cannot arm: switched to {target} first", "warn")
            with self._lock:
                self._eland["active"] = False
            mode = target
        BUS.logline("operator", f"arm requested ({mode})", "warn")
        res = self._arm_disarm(True)
        res.update(mode=mode, switched=switched)
        return res

    def disarm(self) -> Dict[str, Any]:
        """Disarm without forcing: ArduCopter refuses while it is flying."""
        armed, mode, fresh = self._state()
        if not fresh:
            return {"ok": False, "armed": armed, "mode": mode,
                    "error": "no fresh heartbeat from the flight controller"}
        if not armed:
            return {"ok": True, "armed": False, "mode": mode, "note": "already disarmed"}
        BUS.logline("operator", "disarm requested", "warn")
        res = self._arm_disarm(False)
        res["mode"] = mode
        return res

    def _arm_disarm(self, arm: bool) -> Dict[str, Any]:
        want = "armed" if arm else "disarmed"
        if SIM:
            with self._lock:
                s = self._sim
                if not arm and s["alt"] > 0.05:
                    return {"ok": False, "armed": True,
                            "error": "the flight controller refused: it is flying"}
                s["armed"] = self._t["armed"] = arm
                if arm:
                    s["target_alt"], s["armed_at"] = 0.0, time.monotonic()
            BUS.logline("fc", f"SIM: {want}")
            return {"ok": True, "armed": arm}
        if not self.link_ready():
            return {"ok": False, "armed": not arm, "error": "no MAVLink link to the drone"}
        sysid, comp = self._target
        t_req, t_wall = time.monotonic(), time.time()
        next_send, refused_at = t_req, None
        while time.monotonic() < t_req + 3.5:
            now = time.monotonic()
            if now >= next_send and refused_at is None:
                self._send(self._enc.command_long_encode(
                    sysid, comp, ml.MAV_CMD_COMPONENT_ARM_DISARM, 0,
                    1 if arm else 0, 0, 0, 0, 0, 0, 0))
                next_send = now + 1.2          # once more if nothing came back
            with self._lock:
                is_armed, hb = self._t["armed"], self._last_hb
            ack = self._ack.get(ml.MAV_CMD_COMPONENT_ARM_DISARM)
            fresh_ack = ack is not None and ack[1] >= t_req
            if (is_armed == arm and hb >= t_req) or (fresh_ack and ack[0] == ml.MAV_RESULT_ACCEPTED):
                BUS.logline("safety", f"flight controller {want}", "warn" if arm else "info")
                return {"ok": True, "armed": arm}
            if fresh_ack and ack[0] != ml.MAV_RESULT_ACCEPTED:
                refused_at = refused_at or now
                if now - refused_at > 0.6:     # its reason (STATUSTEXT) follows the ack
                    break
            time.sleep(0.05)
        texts = self._fc_texts_since(t_wall)
        why = [x for x in texts if x.lower().startswith(("prearm", "arm", "disarm"))] or texts[-2:]
        reason = "; ".join(why[-3:]) or ("the flight controller refused" if refused_at
                                         else "no answer from the flight controller")
        BUS.logline("safety", f"{'arming' if arm else 'disarming'} failed: {reason}", "error")
        return {"ok": False, "armed": not arm, "error": reason}

    # ───────────── parameters (the Params tab; ParamStore drives these)
    def link_ready(self) -> bool:
        """Is there somewhere to send to? The simulator always is."""
        return bool(SIM or (self._link is not None and self._link.ready()))

    def state_for_params(self) -> Tuple[bool, Optional[str], bool]:
        """(armed, mode, heartbeat fresh), for the write gate."""
        return self._state()

    def param_request_list(self) -> bool:
        sysid, comp = self._target
        return self._send(self._enc.param_request_list_encode(sysid, comp))

    def param_request_read_index(self, index: int) -> bool:
        """One parameter by its place in the list: how a gap left by a lost
        message is filled."""
        sysid, comp = self._target
        return self._send(self._enc.param_request_read_encode(
            sysid, comp, b"", int(index)))

    def param_request_read_name(self, name: str) -> bool:
        """One parameter by name. Index -1 is what says 'use the name'."""
        sysid, comp = self._target
        return self._send(self._enc.param_request_read_encode(
            sysid, comp, name.encode("ascii", "replace")[:16], -1))

    def param_set(self, name: str, value: float, ptype: int) -> bool:
        """ArduPilot carries every parameter as a float on the wire, whatever
        its own type, and answers with a PARAM_VALUE holding what it stored.
        ParamStore waits for that answer; this only sends."""
        sysid, comp = self._target
        return self._send(self._enc.param_set_encode(
            sysid, comp, name.encode("ascii", "replace")[:16], float(value),
            int(ptype)))

    # ───────────── the Configure tab
    def rc_stream(self, on: bool, hz: float = 5.0) -> bool:
        """Start or stop RC_CHANNELS and SERVO_OUTPUT_RAW.

        These are only wanted while someone is watching the RC page. On an
        ELRS link they are expensive enough to be worth turning off again,
        which is why this is a switch rather than a line in STREAMS.
        """
        sysid, comp = self._target
        every = int(1e6 / hz) if on else -1          # -1 stops the message
        ok = True
        for mid in (ml.MAVLINK_MSG_ID_RC_CHANNELS,
                    ml.MAVLINK_MSG_ID_SERVO_OUTPUT_RAW):
            ok = self._send(self._enc.command_long_encode(
                sysid, comp, ml.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                mid, every, 0, 0, 0, 0, 0)) and ok
        if not on:
            with self._lock:
                self._t["rc"] = {"channels": [], "rssi": None, "t": None}
                self._t["servo"] = {"outputs": [], "t": None}
        return ok

    def sensor_stream(self, on: bool, hz: float = 10.0) -> bool:
        """Start or stop the per-instance IMU and compass readings.

        Same bargain as rc_stream: three messages at 10 Hz is real bandwidth
        on an ELRS link, so the calibration pages ask for them while they are
        open and give them back when they are not.
        """
        sysid, comp = self._target
        every = int(1e6 / hz) if on else -1
        if SIM:
            with self._lock:
                self._sim["sensors"] = on
        ok = True
        for mid in SENSOR_MSGS:
            ok = self._send(self._enc.command_long_encode(
                sysid, comp, ml.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                mid, every, 0, 0, 0, 0, 0)) and ok
        if not on:
            with self._lock:
                self._t["imu"] = {}
                self._t["mag"] = {}
        return ok

    # ───────────── calibration
    #
    # Both calibrations are conversations rather than commands, so each one
    # keeps its progress in telemetry["calibration"] and the pages read it
    # from there. _on_* are fed from _handle and so are called with the hub's
    # lock already held; they must not take it again.
    def _cal(self, **kw: Any) -> None:
        """Replace the calibration record. Takes the lock itself."""
        with self._lock:
            self._t["calibration"] = {
                "kind": None, "state": None, "step": None, "steps": [],
                "progress": None, "per_compass": {}, "message": None,
                "started": time.time(), **kw}

    def _on_accel_pos(self, pos: int) -> None:
        cal = self._t["calibration"]
        if cal["kind"] not in ("accel", "level"):
            return                       # not ours: an echo, or a stale run
        if pos == ACCEL_POS_SUCCESS:
            cal.update(state="done", step=None,
                       message="Accelerometer calibration saved.")
        elif pos == ACCEL_POS_FAILED:
            cal.update(state="failed", step=None,
                       message="Accelerometer calibration failed.")
        elif pos in ACCEL_POS:
            name = ACCEL_POS[pos]
            cal.update(state="running", step=name)
            if name not in cal["steps"]:
                cal["steps"] = cal["steps"] + [name]

    def _on_mag_progress(self, m: Any) -> None:
        cal = self._t["calibration"]
        if cal["kind"] != "compass":
            return
        i = str(int(m.compass_id))
        per = dict(cal["per_compass"])
        per[i] = {"pct": int(m.completion_pct),
                  "state": MAG_CAL_STATUS.get(int(m.cal_status), "?"),
                  "attempt": int(m.attempt),
                  "fitness": None}
        cal["per_compass"] = per
        pcts = [c["pct"] for c in per.values()]
        cal["progress"] = (min(pcts) / 100) if pcts else None
        cal["state"] = "running"

    def _on_mag_report(self, m: Any) -> None:
        cal = self._t["calibration"]
        if cal["kind"] != "compass":
            return
        i = str(int(m.compass_id))
        state = MAG_CAL_STATUS.get(int(m.cal_status), "?")
        per = dict(cal["per_compass"])
        per[i] = {**per.get(i, {}), "state": state,
                  "pct": 100 if state == "success" else per.get(i, {}).get("pct", 0),
                  "fitness": round(float(m.fitness), 1),
                  "autosaved": bool(m.autosaved),
                  "offsets": [round(m.ofs_x, 1), round(m.ofs_y, 1),
                              round(m.ofs_z, 1)],
                  # only present when the link is parsed as MAVLink 2; see
                  # the note above the sensor messages
                  "orientation": (int(m.new_orientation)
                                  if hasattr(m, "new_orientation") else None)}
        cal["per_compass"] = per
        # the run as a whole is only over once every compass has reported
        done = [c.get("state") for c in per.values()]
        if done and all(s in MAG_CAL_DONE for s in done):
            good = all(s == "success" for s in done)
            cal["state"] = "done" if good else "failed"
            cal["progress"] = 1.0 if good else cal["progress"]
            if good:
                saved = all(c.get("autosaved") for c in per.values())
                cal["message"] = ("Compass calibration saved. Reboot to use "
                                  "the new offsets." if saved else
                                  "Compass calibration finished — accept it "
                                  "to save the offsets.")
            else:
                bad = {"bad_orientation": "a compass is mounted or rotated "
                                          "differently than its parameters say",
                       "bad_radius": "the measured field strength is out of "
                                     "range — look for a magnet or a current "
                                     "near the compass"}
                why = next((bad[s] for s in done if s in bad), None)
                cal["message"] = ("Compass calibration failed"
                                  + (f" — {why}." if why else "."))

    def calibration(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self._t["calibration"])

    def calibrate_accel(self) -> bool:
        """Start the guided six-position accelerometer calibration."""
        sysid, comp = self._target
        self._cal(kind="accel", state="running",
                  message="Waiting for the flight controller…")
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_PREFLIGHT_CALIBRATION, 0,
            0, 0, 0, 0, 1, 0, 0))        # param5 = 1: accelerometer

    def calibrate_level(self) -> bool:
        """Level the board where it stands. One position, no conversation."""
        sysid, comp = self._target
        self._cal(kind="level", state="running",
                  message="Hold the drone still and level…")
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_PREFLIGHT_CALIBRATION, 0,
            0, 0, 0, 0, 2, 0, 0))        # param5 = 2: level

    def accel_position(self, pos: int) -> bool:
        """Tell the board the vehicle is now in the position it asked for."""
        sysid, comp = self._target
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_ACCELCAL_VEHICLE_POS, 0,
            float(int(pos)), 0, 0, 0, 0, 0, 0))

    def compass_cal_start(self, mask: int = 0, retry: bool = True,
                          autosave: bool = True, delay: float = 0.0,
                          autoreboot: bool = False) -> bool:
        """Start a compass calibration and ask for its progress messages."""
        sysid, comp = self._target
        self._cal(kind="compass", state="running", progress=0.0,
                  message="Rotate the drone slowly around every axis.")
        ok = True
        for mid in MAG_CAL_MSGS:
            ok = self._send(self._enc.command_long_encode(
                sysid, comp, ml.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                mid, int(1e6 / 2), 0, 0, 0, 0, 0)) and ok
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_DO_START_MAG_CAL, 0,
            int(mask), 1 if retry else 0, 1 if autosave else 0, float(delay),
            1 if autoreboot else 0, 0, 0)) and ok

    def compass_cal_accept(self, mask: int = 0) -> bool:
        sysid, comp = self._target
        with self._lock:
            if self._t["calibration"]["kind"] == "compass":
                self._t["calibration"]["message"] = (
                    "Offsets saved. Reboot to use them.")
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_DO_ACCEPT_MAG_CAL, 0,
            int(mask), 0, 0, 0, 0, 0, 0))

    def compass_cal_cancel(self, mask: int = 0) -> bool:
        sysid, comp = self._target
        ok = self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_DO_CANCEL_MAG_CAL, 0,
            int(mask), 0, 0, 0, 0, 0, 0))
        for mid in MAG_CAL_MSGS:        # and give the bandwidth back
            self._send(self._enc.command_long_encode(
                sysid, comp, ml.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                mid, -1, 0, 0, 0, 0, 0))
        with self._lock:
            if self._t["calibration"]["kind"] == "compass":
                self._t["calibration"].update(
                    state="cancelled", message="Compass calibration stopped.")
        return ok

    def motor_test(self, seq: int, throttle_pct: float, timeout_s: float
                   ) -> bool:
        """Spin one motor, by its place in the frame's test order.

        ArduPilot arms the motors for the duration and turns off the throttle,
        GCS and EKF failsafes while it runs, so this is only ever sent with
        the propellers off and the aircraft already disarmed. The caller
        enforces that; this only sends.
        """
        sysid, comp = self._target
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_DO_MOTOR_TEST, 0,
            int(seq),            # which motor, in the frame's test order
            0,                   # throttle type 0 = percent
            float(throttle_pct),
            float(timeout_s),
            0,                   # one motor, not a sequence
            0, 0))

    def reboot(self) -> Dict[str, Any]:
        """Reboot the flight controller.

        A good many parameters -- the notch filters, the ESC protocol, the
        reversed-motor mask, anything marked RebootRequired -- are only read at
        startup, so writing them changes nothing until the board restarts.

        The board does not answer this: it is already gone by the time an ack
        would be sent. So the link is expected to drop, and the dashboard
        watches for the heartbeat coming back instead. Refused while armed,
        which would drop a flying aircraft out of the sky.
        """
        armed, mode, fresh = self._state()
        if armed:
            return {"ok": False, "error": "the drone is armed: disarm before rebooting"}
        if SIM:
            BUS.logline("fc", "SIM: reboot requested")
            return {"ok": True, "sent": True, "simulated": True}
        if not self.link_ready():
            return {"ok": False, "error": "no MAVLink link to the drone"}
        BUS.logline("operator", "reboot requested: the link will drop for a few seconds", "warn")
        sysid, comp = self._target
        for _ in range(3):           # it may be gone before the second arrives
            self._send(self._enc.command_long_encode(
                sysid, comp, ml.MAV_CMD_PREFLIGHT_REBOOT_SHUTDOWN, 0,
                1,                   # 1 = reboot the autopilot
                0, 0, 0, 0, 0, 0))
            time.sleep(0.08)
        # the parameter table belongs to the firmware that is on its way out
        self.params.forget("the flight controller is rebooting")
        with self._lock:
            self._load_from = time.monotonic() + REBOOT_S
            self._last_hb = 0.0      # so the heartbeat coming back reads as new
            self._clock = None
        return {"ok": True, "sent": True}

    def motor_test_stop(self) -> bool:
        """End the test now: a zero timeout stops it on the next output."""
        sysid, comp = self._target
        return self._send(self._enc.command_long_encode(
            sysid, comp, ml.MAV_CMD_DO_MOTOR_TEST, 0, 1, 0, 0.0, 0.0, 0, 0, 0))

    # ───────────── the flight controller's logs (the Logs tab)
    def log_request_list(self, start: int = 0, end: int = 0xFFFF) -> bool:
        sysid, comp = self._target
        return self._send(self._enc.log_request_list_encode(
            sysid, comp, int(start), int(end)))

    def log_request_data(self, log_id: int, ofs: int, count: int) -> bool:
        """A byte range of one log. ArduPilot streams it back as LOG_DATA in
        90-byte pieces; LogStore keeps track of which arrived."""
        sysid, comp = self._target
        return self._send(self._enc.log_request_data_encode(
            sysid, comp, int(log_id), int(ofs), int(count)))

    def log_request_end(self) -> bool:
        sysid, comp = self._target
        return self._send(self._enc.log_request_end_encode(sysid, comp))

    def log_erase(self) -> bool:
        sysid, comp = self._target
        return self._send(self._enc.log_erase_encode(sysid, comp))

    # ───────────── simulator
    def sim_progress(self) -> float:
        return self._sim["progress"]

    def _sim_set_mode(self, mode: str) -> None:
        s = self._sim
        s["mode"] = mode
        if mode == "LAND":
            s["target_alt"], s["target_x"], s["target_yaw"] = 0.0, None, None
        elif mode in HOLD_MODES:           # hold where it is
            s["target_alt"], s["target_x"], s["target_yaw"] = s["alt"], None, None

    def sim_command(self, **kw: Any) -> None:
        """Used by the simulated mission: arm, takeoff, yaw, move, land."""
        with self._lock:
            s = self._sim
            if s["mode"] == "LAND" and kw.get("mode") != "GUIDED":
                return            # after an e-land the sim ignores the mission
            if "mode" in kw:
                self._sim_set_mode(kw["mode"])
            if kw.get("armed") and not s["armed"]:
                s["armed_at"] = time.monotonic()
            for k in ("armed", "target_alt", "target_yaw", "target_x", "progress"):
                if k in kw:
                    s[k] = kw[k]

    def _sim_loop(self) -> None:
        dt = 0.1
        while not self._stop.is_set():
            with self._lock:
                s, T = self._sim, self._t
                if s["armed"]:
                    s["alt"] += max(-0.25, min(0.35, (s["target_alt"] - s["alt"]) * 1.2)) * dt
                    if s["target_yaw"] is not None:
                        d = ((s["target_yaw"] - s["yaw"] + 180) % 360) - 180
                        s["yaw"] = (s["yaw"] + max(-30, min(30, d * 2)) * dt) % 360
                    if s["target_x"] is not None:
                        v = max(-0.35, min(0.35, (s["target_x"] - s["x"]) * 0.8))
                        s["vx"] = v
                        s["x"] += v * dt
                    else:
                        s["vx"] = 0.0
                    s["batt"] = max(13.2, s["batt"] - 0.0009)
                    if s["mode"] == "LAND" and s["alt"] < 0.03:
                        s["armed"], s["alt"] = False, 0.0
                        BUS.logline("fc", "SIM: landed, disarmed")
                    elif (s["alt"] < 0.05 and s["target_alt"] <= 0.05
                          and time.monotonic() - s["armed_at"] > SIM_DISARM_DELAY_S):
                        s["armed"] = False
                        BUS.logline("fc", f"SIM: disarmed after {SIM_DISARM_DELAY_S:g} s on the ground")
                else:
                    s["batt"] = min(16.6, s["batt"] + 0.0002)
                T.update(connected=True, heartbeat_age_s=round(random.uniform(0.05, 0.4), 2),
                         sysid=1, autopilot="ArduPilot (sim)", armed=s["armed"], mode=s["mode"])
                T["battery"] = {"voltage": round(s["batt"], 2), "current": 9.5 if s["armed"] else 0.4,
                                "remaining_pct": int(max(0, min(100, (s["batt"] - 13.2) / 3.4 * 100)))}
                rf = round(s["alt"] + random.uniform(-0.01, 0.01), 2)
                T["altitude"] = {"relative_m": round(s["alt"], 2), "rangefinder_m": max(0.02, rf),
                                 "source": "rangefinder"}
                T["speed"] = {"ground_mps": round(abs(s["vx"]), 2),
                              "vertical_mps": round((s["target_alt"] - s["alt"]) * 0.8, 2) if s["armed"] else 0.0}
                T["heading_deg"] = round(s["yaw"], 1)
                # In the air, the slow wobble of a hover and the nose-down lean
                # of moving forward; on the bench, still (a bench is rarely
                # quite level). Smooth, so a picture of it does not shake.
                tt = time.monotonic()
                if s["armed"] and s["alt"] > 0.05:
                    roll = 2.0 * math.sin(tt * 1.3) + 0.7 * math.sin(tt * 3.1 + 1.0)
                    pitch = -6 * s["vx"] / 0.35 + 1.4 * math.sin(tt * 1.1 + 0.5)
                else:
                    roll, pitch = 0.6 + 0.05 * math.sin(tt * 2.0), -0.9 + 0.05 * math.sin(tt * 1.7)
                T["attitude"] = {"roll_deg": round(roll, 2), "pitch_deg": round(pitch, 2),
                                 "yaw_deg": s["yaw"]}
                T["gps"] = {"fix_type": 1, "fix_label": "no fix", "satellites": 4,
                            "lat": None, "lon": None, "hdop": None}
                # indoors the EKF goes by the flow sensor and the rangefinder:
                # attitude, speed, height, and a position relative to the start
                T["ekf"] = {"flags": 0x6F, "velocity": round(0.12 + 0.04 * math.sin(tt * 0.9), 2),
                            "position": round(0.08 + 0.03 * math.sin(tt * 0.7), 2),
                            "height": round(0.05 + 0.02 * math.sin(tt * 1.1), 2),
                            "compass": round(0.21 + 0.05 * math.sin(tt * 0.5), 2), "terrain": 0.03}
                # what the simulated board would report in SYS_STATUS: the
                # MicoAir743v2's own sensors, a flow sensor and a rangefinder,
                # no external vision. Indoors, so no 3D fix, so GPS unhealthy.
                bits = dict(SYS_SENSORS)
                have = ("gyro", "accel", "mag", "baro", "gps", "flow", "rangefinder", "motors", "rc",
                        "ahrs", "logging", "battery", "prearm")
                present = sum(bits[k] for k in have)
                T["sensors"] = _sensor_flags(present, present, present & ~bits["gps"])
                T["fc"] = {"board": "MicoAir743v2", "vehicle": "ArduCopter",
                           "version": "4.7.1", "os": "simulated", "git": None}
                T["local"] = {"x": round(s["x"], 2), "y": 0.0, "z": -round(s["alt"], 2)}
                T["link"].update(rssi=random.randint(160, 190), rx_packets_s=38.0)
                self._sim_sensors(T)
                self._sim_cal(T)
                BUS.publish("attitude", T["attitude"])
            time.sleep(dt)

    # ───────────── the simulated board's sensors and calibrations
    #
    # Two IMUs and two compasses, which is what the MicoAir743v2 carries, so
    # the calibration pages have the same shape in the simulator as on the
    # bench. Only fed while someone has asked for the stream.
    def _sim_sensors(self, T: Dict[str, Any]) -> None:
        if not self._sim.get("sensors"):
            return
        s, wall = self._sim, time.time()
        tilt = math.radians(T["attitude"]["roll_deg"])
        shake = 2.5 if s["armed"] else 0.25     # motors running is motors felt
        for i in range(2):
            n = lambda w=1.0: random.gauss(0, 0.02 * shake * w)
            T["imu"][str(i)] = {
                "acc": [round(9.80665 * math.sin(tilt) + n(), 3),
                        round(n(), 3),
                        round(-9.80665 * math.cos(tilt) + n(), 3)],
                "gyro": [round(n(0.4), 4), round(n(0.4), 4), round(n(0.4), 4)],
                "temp_c": round(41.0 + i * 1.5 + random.uniform(-0.1, 0.1), 1),
                "t": wall}
            yaw = math.radians(T["heading_deg"])
            T["mag"][str(i)] = {
                "field": [round(480 * math.cos(yaw) + random.gauss(0, 4), 1),
                          round(-480 * math.sin(yaw) + random.gauss(0, 4), 1),
                          round(190 + random.gauss(0, 4), 1)],
                "t": wall}

    def _sim_cal(self, T: Dict[str, Any]) -> None:
        """Play the flight controller's half of a calibration.

        A level calibration finishes after a couple of seconds. An
        accelerometer calibration asks for each position in turn and waits for
        the page to confirm it. A compass calibration climbs to 100%.
        """
        cal = T["calibration"]
        if cal["state"] != "running":
            return
        age = time.time() - (cal["started"] or time.time())
        if cal["kind"] == "level":
            if age > 2.5:
                cal.update(state="done", message="Level calibration saved.")
        elif cal["kind"] == "accel":
            # the first position is asked for a moment after the command, the
            # rest only once the page has confirmed the one before
            if cal["step"] is None and not cal["steps"] and age > 0.6:
                self._on_accel_pos(1)
        elif cal["kind"] == "compass":
            pct = min(100, int(age / 0.25))
            for i in range(2):
                self._on_mag_progress(_SimMag(i, pct))
            if pct >= 100:
                for i in range(2):
                    self._on_mag_report(_SimMag(i, pct, report=True))

    def sim_accel_position(self, pos: int) -> None:
        """The page has put the simulated drone in a position: take the
        sample, and ask for the next one."""
        with self._lock:
            cal = self._t["calibration"]
            if cal["kind"] != "accel" or cal["step"] != ACCEL_POS.get(pos):
                return
            self._on_accel_pos(pos + 1 if pos < 6 else ACCEL_POS_SUCCESS)


HUB = MavlinkHub()
