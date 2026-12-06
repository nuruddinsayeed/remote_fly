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

# what the dashboard asks for when no mission is running (Hz); kept low
# because the ELRS link is narrow
STREAMS = {ml.MAVLINK_MSG_ID_HEARTBEAT: 0, ml.MAVLINK_MSG_ID_ATTITUDE: 4,
           ml.MAVLINK_MSG_ID_VFR_HUD: 4, ml.MAVLINK_MSG_ID_GLOBAL_POSITION_INT: 2,
           ml.MAVLINK_MSG_ID_LOCAL_POSITION_NED: 2, ml.MAVLINK_MSG_ID_DISTANCE_SENSOR: 4,
           ml.MAVLINK_MSG_ID_SYS_STATUS: 1, ml.MAVLINK_MSG_ID_BATTERY_STATUS: 1,
           ml.MAVLINK_MSG_ID_GPS_RAW_INT: 1}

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
        "heading_deg": None,
        "attitude": {"roll_deg": None, "pitch_deg": None, "yaw_deg": None},
        "local": {"x": None, "y": None, "z": None},
        "link": {"rssi": None, "remrssi": None, "rx_packets_s": 0,
                 "drone_addr": None, "mission_attached": False},
        # what the flight controller says it is, from its boot banner
        "fc": {"board": None, "vehicle": None, "version": None, "os": None,
               "git": None},
        # RC input and servo output, streamed only while the Configure tab's
        # RC page is open: on this radio they are not worth the bandwidth the
        # rest of the time
        "rc": {"channels": [], "rssi": None, "t": None},
        "servo": {"outputs": [], "t": None},
        # A motor test arms the motors: ArduPilot does that itself for the
        # duration. Without knowing a test is what armed them, the dashboard
        # reads its own bench test as an aircraft in the air -- so the test is
        # recorded here and the armed state is read in that light.
        "motor_test": {"until": None, "seq": None, "active": False},
        "statustext": [],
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
        self._sock: Optional[socket.socket] = None
        self._relay: Optional[socket.socket] = None
        self._drone_addr: Optional[Tuple[str, int]] = None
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
            return
        host, port = SETTINGS.get()["link"]["listen"].rsplit(":", 1)
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            self._sock.bind((host, int(port)))
        except OSError as e:
            BUS.logline("link", f"cannot listen on {host}:{port}: {e}. Is "
                        f"QGroundControl or another program using it?", "error")
            raise
        self._sock.settimeout(0.5)
        self._relay = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._relay.bind(("127.0.0.1", 0))
        self._relay.settimeout(0.5)
        threading.Thread(target=self._rx_drone, daemon=True).start()
        threading.Thread(target=self._rx_mission, daemon=True).start()
        threading.Thread(target=self._housekeeping, daemon=True).start()
        BUS.logline("link", f"listening for MAVLink on {host}:{port}")

    def stop(self) -> None:
        self._stop.set()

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
            try:
                data, addr = self._sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            self._drone_addr = addr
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
            if self._drone_addr:
                try:
                    self._sock.sendto(data, self._drone_addr)
                except OSError:
                    pass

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
        fresh = lambda k: now - self._seen.get(k, -1e9) < 2.0
        with self._lock:
            T = self._t
            if t == "HEARTBEAT":
                if m.get_srcComponent() != 1 or m.type == ml.MAV_TYPE_GCS:
                    return
                # a link coming up from nothing, or back after a gap long
                # enough that the board may have rebooted: start the counts
                # again, and let the banner be asked for afresh
                if not self._last_hb or now - self._last_hb > 5.0:
                    self._link_up_at = now
                    self._st = {"count": 0, "last": None}
                    self._quiet = {"asked": 0.0, "tries": 0}
                    self._quiet_result = {"checked": False, "suspects": []}
                    self._banner = {"after_os": False, "asked": 0.0, "tries": 0}
                self._last_hb = now
                self._target = (m.get_srcSystem(), m.get_srcComponent())
                T["sysid"] = m.get_srcSystem()
                T["armed"] = bool(m.base_mode & ml.MAV_MODE_FLAG_SAFETY_ARMED)
                T["mode"] = COPTER_MODES.get(m.custom_mode, f"MODE {m.custom_mode}")
                T["system_status"] = m.system_status
                T["autopilot"] = "ArduPilot" if m.autopilot == ml.MAV_AUTOPILOT_ARDUPILOTMEGA else str(m.autopilot)
            elif t == "SYS_STATUS":
                self._seen["battery"] = now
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
            elif t == "RADIO_STATUS":
                T["link"]["rssi"], T["link"]["remrssi"] = m.rssi, m.remrssi
            elif t == "COMMAND_ACK":
                self._ack[m.command] = (m.result, now)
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

    def note_motor_test(self, seq: int, secs: float) -> None:
        """A motor test has just been asked for, and it will arm the motors
        for about this long."""
        with self._lock:
            self._t["motor_test"] = {"until": time.time() + float(secs) + 1.0,
                                     "seq": int(seq), "active": True}

    def clear_motor_test(self) -> None:
        with self._lock:
            self._t["motor_test"] = {"until": None, "seq": None, "active": False}

    def telemetry(self) -> Dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            T = {k: (dict(v) if isinstance(v, dict) else v) for k, v in self._t.items()}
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
                T["link"]["drone_addr"] = (f"{self._drone_addr[0]}:{self._drone_addr[1]}"
                                           if self._drone_addr else None)
                # seconds since each group last arrived (None: never)
                T["ages"] = {k: round(now - self._seen[k], 1) if k in self._seen else None
                             for k in ("battery", "gps", "attitude", "range", "local", "hud")}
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
        if not self._drone_addr:
            return False
        try:
            self._sock.sendto(msg.pack(self._enc), self._drone_addr)
            return True
        except OSError:
            return False

    def _housekeeping(self) -> None:
        """GCS heartbeat once a second; stream requests while idle."""
        while not self._stop.is_set():
            self._send(self._enc.heartbeat_encode(ml.MAV_TYPE_GCS, ml.MAV_AUTOPILOT_INVALID, 0, 0, 0))
            now = time.monotonic()
            # not during a parameter read: the whole table has to come down
            # the same narrow ELRS link and telemetry would crowd it out
            if (SETTINGS.get()["link"]["request_streams"] and not self._mission_addr
                    and not self.params.reading()
                    and self._last_hb and now - self._last_stream_req > 15):
                self._last_stream_req = now
                sysid, comp = self._target
                for mid, hz in STREAMS.items():
                    if hz:
                        self._send(self._enc.command_long_encode(
                            sysid, comp, ml.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                            mid, int(1e6 / hz), 0, 0, 0, 0, 0))
            self._ask_banner(now)
            self._check_quiet(now)
            time.sleep(1.0)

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
        if not self._drone_addr:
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
        if not self._drone_addr:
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
        """Is there an address to send to? The simulator always is."""
        return bool(SIM or self._drone_addr)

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
        if not self._drone_addr:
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
        self.params.invalidate("the flight controller is rebooting")
        with self._lock:
            self._last_hb = 0.0      # so the heartbeat coming back reads as new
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
                T["attitude"] = {"roll_deg": random.uniform(-1.5, 1.5),
                                 "pitch_deg": -6 * s["vx"] / 0.35 + random.uniform(-1, 1),
                                 "yaw_deg": s["yaw"]}
                T["gps"] = {"fix_type": 1, "fix_label": "no fix", "satellites": 4,
                            "lat": None, "lon": None, "hdop": None}
                T["fc"] = {"board": "MicoAir743v2", "vehicle": "ArduCopter",
                           "version": "4.7.1", "os": "simulated", "git": None}
                T["local"] = {"x": round(s["x"], 2), "y": 0.0, "z": -round(s["alt"], 2)}
                T["link"].update(rssi=random.randint(160, 190), rx_packets_s=38.0)
            time.sleep(dt)


HUB = MavlinkHub()
