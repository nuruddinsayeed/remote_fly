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
import random
import socket
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from pymavlink import mavutil

from .bus import BUS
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
        "statustext": [],
    }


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
        fresh = lambda k: now - self._seen.get(k, -1e9) < 2.0
        with self._lock:
            T = self._t
            if t == "HEARTBEAT":
                if m.get_srcComponent() != 1 or m.type == ml.MAV_TYPE_GCS:
                    return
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
            elif t == "STATUSTEXT":
                text = m.text if isinstance(m.text, str) else m.text.decode(errors="replace")
                T["statustext"] = (T["statustext"] + [{"t": time.time(), "severity": m.severity,
                                                       "text": text.strip("\x00")}])[-8:]
                BUS.logline("fc", text.strip("\x00"), "warn" if m.severity <= 4 else "info")

    def telemetry(self) -> Dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            T = {k: (dict(v) if isinstance(v, dict) else v) for k, v in self._t.items()}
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
            time.sleep(1.0)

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
                T["local"] = {"x": round(s["x"], 2), "y": 0.0, "z": -round(s["alt"], 2)}
                T["link"].update(rssi=random.randint(160, 190), rx_packets_s=38.0)
            time.sleep(dt)


HUB = MavlinkHub()
