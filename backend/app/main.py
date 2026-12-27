"""RemoteFly Mission Control: FastAPI backend.

Run:  uvicorn app.main:app --host 0.0.0.0 --port 8000      (from backend/)
      DRONE_SIM=1 uvicorn app.main:app --port 8000           (no drone)
"""
from __future__ import annotations

import asyncio
import os
import platform
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import FastAPI, File, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import agent, camcal, camera_missions, cameras, drones, llm, quick, voice
from .bus import BUS
from .camcal import CAMCAL
from .cameras import CAMERA
from .mavlink_link import HUB, BrowserLink, serial_ports
from .mission import MISSION
from .settings import SETTINGS, SIM, check_approach
from .version import VERSION

DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


async def _telemetry_pump() -> None:
    while True:
        BUS.publish("telemetry", HUB.telemetry())
        BUS.publish("camera", CAMERA.status())
        await asyncio.sleep(0.2)


@asynccontextmanager
async def lifespan(app: FastAPI):
    BUS.bind(asyncio.get_running_loop())
    try:
        HUB.start()
    except OSError:
        pass                      # logged; the UI shows "no link"
    idx = SETTINGS.get()["camera"]["index"]
    if SIM and idx is None:
        SETTINGS.update({"camera": {"index": 0}})
        idx = 0
    if idx is not None:
        await asyncio.to_thread(CAMERA.open, idx)
    task = asyncio.create_task(_telemetry_pump())
    BUS.logline("system", f"backend v{VERSION} up ({'SIMULATOR' if SIM else 'live'}, {cameras.host_os()})")
    yield
    task.cancel()
    MISSION.abort("backend shutting down")
    CAMCAL.stop()
    CAMERA.close()
    HUB.stop()


app = FastAPI(title="RemoteFly Mission Control", version=VERSION, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])


# ───────────────────────── system & settings
@app.get("/api/system")
def system() -> Dict[str, Any]:
    py, how = agent.stack_python()
    return {"version": VERSION, "host_os": cameras.host_os(), "platform": platform.platform(),
            "python": platform.python_version(), "sim": SIM,
            "drone_agent": agent.info(), "stack_python": {"path": py, "how": how},
            "voice": voice.status(), "time": time.time()}


@app.get("/api/stack/check")
async def stack_check(refresh: bool = False) -> Dict[str, Any]:
    """Can the stack's Python import what run_mission.py needs?"""
    return await asyncio.to_thread(agent.check_stack, refresh)


@app.get("/api/settings")
def get_settings() -> Dict[str, Any]:
    return SETTINGS.public()


async def _reopen_if_resized(before: Any) -> None:
    """A new intrinsics file or size: reopen the camera at the new size."""
    if (cameras.requested_size() != before and CAMERA.index is not None
            and MISSION.state["status"] not in ("starting", "running", "landing")):
        await asyncio.to_thread(CAMERA.open, CAMERA.index)


@app.put("/api/settings")
async def put_settings(patch: Dict[str, Any]) -> Dict[str, Any]:
    before = cameras.requested_size()
    if isinstance(patch.get("mission"), dict):
        try:
            patch["mission"].update(check_approach(patch["mission"]))
        except ValueError as e:
            raise HTTPException(400, str(e))
    SETTINGS.update(patch)
    await _reopen_if_resized(before)
    return SETTINGS.public()


# ───────────────────────── drone profiles
def _drone_call(fn: Any, *args: Any) -> Any:
    try:
        return fn(*args)
    except drones.DroneError as e:
        raise HTTPException(400, str(e))
    except drones.NotFound:
        raise HTTPException(404, "no such drone (it may have been deleted)")


def _not_while_flying(drone_id: str) -> None:
    if MISSION.active() and drones.selected_id() == drone_id:
        raise HTTPException(409, "A mission is flying with this drone: change it after the landing.")


@app.get("/api/drones")
async def list_drones() -> Dict[str, Any]:
    return await asyncio.to_thread(drones.overview)


@app.post("/api/drones")
async def create_drone(body: Dict[str, Any]) -> Dict[str, Any]:
    before = cameras.requested_size()
    new_id = _drone_call(drones.create, body)
    BUS.logline("operator", f"drone added: {body.get('name')}")
    await _reopen_if_resized(before)
    return dict(await asyncio.to_thread(drones.overview), created=new_id)


@app.put("/api/drones/{drone_id}")
async def update_drone(drone_id: str, body: Dict[str, Any]) -> Dict[str, Any]:
    _not_while_flying(drone_id)
    before = cameras.requested_size()
    _drone_call(drones.update, drone_id, body)
    await _reopen_if_resized(before)
    return await asyncio.to_thread(drones.overview)


@app.delete("/api/drones/{drone_id}")
async def delete_drone(drone_id: str) -> Dict[str, Any]:
    _not_while_flying(drone_id)
    _drone_call(drones.delete, drone_id)
    BUS.logline("operator", f"drone deleted: {drone_id}")
    return await asyncio.to_thread(drones.overview)


@app.post("/api/drones/{drone_id}/select")
async def select_drone(drone_id: str) -> Dict[str, Any]:
    if MISSION.active():
        raise HTTPException(409, "A mission is flying: change the drone after the landing.")
    before = cameras.requested_size()
    _drone_call(drones.select, drone_id)
    BUS.logline("operator", f"drone in use: {drone_id}")
    await _reopen_if_resized(before)
    return await asyncio.to_thread(drones.overview)


@app.get("/api/intrinsics/check")
async def check_intrinsics(file: str = "") -> Dict[str, Any]:
    return await asyncio.to_thread(drones.intrinsics_info, file)


# ───────────────────────── LLM
class LlmTest(BaseModel):
    url: str
    model: str
    api_key: Optional[str] = ""
    chat: bool = True


@app.post("/api/llm/test")
async def llm_test(body: LlmTest) -> Dict[str, Any]:
    key = body.api_key or SETTINGS.get()["llm"].get("api_key", "")
    return await asyncio.to_thread(llm.test_connection, body.url, body.model, key, body.chat)


class PlanRequest(BaseModel):
    instruction: str


@app.post("/api/plan")
async def make_plan(body: PlanRequest) -> Dict[str, Any]:
    text = body.instruction.strip()
    if not text:
        raise HTTPException(400, "the instruction is empty")
    if MISSION.state["status"] in ("starting", "running", "landing", "aborting"):
        raise HTTPException(409, "a mission is running")
    BUS.logline("operator", f"instruction: {text}")
    BUS.publish("planning", {"instruction": text, "started": time.time()})
    try:
        res = await asyncio.to_thread(llm.plan, text)
    except RuntimeError as e:
        BUS.logline("planner", str(e), "error")
        BUS.publish("planning", None)
        raise HTTPException(502, str(e))
    MISSION.present(res)
    return MISSION.snapshot()


# ───────────────────────── mission
class PlanId(BaseModel):
    plan_id: str


@app.get("/api/mission")
def mission_state() -> Dict[str, Any]:
    return MISSION.snapshot()


@app.post("/api/mission/approve")
def approve(body: PlanId) -> Dict[str, Any]:
    try:
        return MISSION.approve(body.plan_id)
    except RuntimeError as e:
        raise HTTPException(409, str(e))


@app.post("/api/mission/reject")
def reject(body: PlanId) -> Dict[str, Any]:
    try:
        return MISSION.reject(body.plan_id)
    except RuntimeError as e:
        raise HTTPException(409, str(e))


@app.post("/api/mission/abort")
def abort() -> Dict[str, Any]:
    return MISSION.abort()


@app.get("/api/logs")
def logs(n: int = 300):
    return BUS.recent_log(n)


# ───────────────────────── emergency landing (no LLM, no planner)
@app.post("/api/emergency/land")
async def emergency_land() -> Dict[str, Any]:
    """LAND to the flight controller, and stop the mission process right
    after it goes out. Nothing is sent (200, skipped) when the drone reports
    disarmed and no mission is running."""
    res = await asyncio.to_thread(HUB.emergency_land, MISSION.active(), MISSION.emergency)
    if res.get("skipped"):
        return res
    if not res.get("sent"):
        raise HTTPException(503, res.get("error", "not sent"))
    return res


@app.post("/api/arm")
async def arm() -> Dict[str, Any]:
    """Arm from the top bar. Not while a mission runs: the stack arms itself."""
    if MISSION.active():
        raise HTTPException(409, "A mission is running and controls arming. Use Stop or Emergency Land.")
    res = await asyncio.to_thread(HUB.arm)
    if not res.get("ok"):
        raise HTTPException(422, f"Arming refused: {res.get('error')}")
    return res


@app.post("/api/reboot")
async def reboot() -> Dict[str, Any]:
    """Restart the flight controller.

    Parameters marked RebootRequired -- the notch filters, the ESC protocol,
    the reversed-motor mask -- are read once at startup and do nothing until
    then. Refused while armed or while a mission is running.
    """
    if MISSION.active():
        raise HTTPException(409, "A mission is running. Stop it before rebooting.")
    res = await asyncio.to_thread(HUB.reboot)
    if not res.get("ok"):
        raise HTTPException(422, res.get("error", "reboot refused"))
    return res


@app.post("/api/disarm")
async def disarm() -> Dict[str, Any]:
    """Disarm without forcing: ArduCopter refuses it while flying."""
    if MISSION.active():
        raise HTTPException(409, "A mission is running and controls arming. Use Stop or Emergency Land.")
    res = await asyncio.to_thread(HUB.disarm)
    if not res.get("ok"):
        raise HTTPException(422, f"Disarm refused: {res.get('error')}")
    return res


# ───────────────────────── quick missions (no LLM, no camera)
@app.get("/api/quick")
async def quick_missions() -> Dict[str, Any]:
    return {"missions": quick.catalogue(float(SETTINGS.get()["mission"]["alt_max"]))}


@app.post("/api/quick/{qid}")
async def run_quick(qid: str) -> Dict[str, Any]:
    try:
        return MISSION.start_quick(qid)
    except KeyError:
        raise HTTPException(404, "no such quick mission")
    except RuntimeError as e:
        raise HTTPException(409, str(e))


# ───────────────────────── camera missions (fixed plans, approved like any plan)
@app.get("/api/camera-missions")
async def camera_mission_list() -> Dict[str, Any]:
    return {"missions": camera_missions.catalogue(SETTINGS.get()["mission"])}


@app.post("/api/camera-missions/{mid}")
async def plan_camera_mission(mid: str) -> Dict[str, Any]:
    if mid not in camera_missions.TARGETS:
        raise HTTPException(404, "no such camera mission")
    if MISSION.state["status"] in ("starting", "running", "landing", "aborting"):
        raise HTTPException(409, "a mission is running")
    why = camera_missions.unavailable(mid, SETTINGS.get()["mission"])
    q = camera_missions.mission(mid)
    if why:
        raise HTTPException(409, f"{q['label']}: {why}")
    BUS.logline("operator", f"camera mission: {q['label']}")
    try:
        res = await asyncio.to_thread(llm.plan_fixed, q["instruction"], q["understood"],
                                      q["steps"], camera_missions.LLM_LABEL)
    except RuntimeError as e:
        BUS.logline("planner", str(e), "error")
        raise HTTPException(502, str(e))
    MISSION.present(res)
    return MISSION.snapshot()


@app.post("/api/emergency/cancel")
async def cancel_emergency_land() -> Dict[str, Any]:
    """Leave LAND after an emergency landing: a mode that holds altitude if
    the drone is in the air, the previous mode (or STABILIZE) on the ground.
    The mission stays stopped."""
    res = await asyncio.to_thread(HUB.cancel_land)
    if not res.get("sent"):
        raise HTTPException(409 if res.get("not_in_land") else 503, res.get("error", "not sent"))
    return res


# ───────────────────────── telemetry
@app.get("/api/telemetry")
def telemetry() -> Dict[str, Any]:
    return HUB.telemetry()


# ───────────────────────── flight-controller parameters (the Params tab)
# The whole table comes down the same ELRS link the mission flies on, and a
# write lands in EEPROM at once, so both wait for the aircraft to be idle.
def _params_need_idle_link() -> None:
    if MISSION.active():
        raise HTTPException(409, "A mission is flying on this link. Read or "
                                 "write parameters after the landing.")


@app.get("/api/params")
def params_table() -> Dict[str, Any]:
    """The table as last heard from the aircraft, with each parameter's group,
    description, unit, range and options. It is read by itself when a drone
    connects, and again after a reboot."""
    return HUB.params.snapshot()


@app.post("/api/params/read")
async def params_read() -> Dict[str, Any]:
    """Start reading. Returns at once; progress arrives on the WebSocket."""
    _params_need_idle_link()
    res = await asyncio.to_thread(HUB.params.start_read)
    if not res.get("started"):
        raise HTTPException(409, res.get("error", "the read could not start"))
    return dict(res, progress=HUB.params.progress())


@app.post("/api/params/cancel")
def params_cancel() -> Dict[str, Any]:
    res = HUB.params.cancel_read()
    if not res.get("cancelled"):
        raise HTTPException(409, res.get("error", "nothing to cancel"))
    return res


@app.post("/api/params/write")
async def params_write(body: Dict[str, Any]) -> Dict[str, Any]:
    """Write the named parameters, each confirmed by the flight controller's
    own echo. A full backup of what was on the aircraft is written first.

    200 is returned even when every parameter was refused: `results` says what
    happened to each one and the browser shows it on that row. 409 is kept for
    a refusal about the aircraft rather than about any parameter -- armed, a
    mission running, no link, no table read yet -- where there is nothing to
    show per row."""
    _params_need_idle_link()
    changes = body.get("changes")
    if not isinstance(changes, list) or not changes:
        raise HTTPException(400, "no changes were sent")
    if len(changes) > 200:
        raise HTTPException(400, "too many parameters at once: 200 at most")
    try:
        res = await asyncio.to_thread(HUB.params.write, changes)
    except OSError as e:
        raise HTTPException(500, f"nothing was written: the backup could not "
                                 f"be saved first ({e})")
    if res.get("blocked"):
        raise HTTPException(409, res["blocked"])
    return res


@app.get("/api/params/export")
def params_export() -> Response:
    """The table as a `.param` file, the format Mission Planner writes and
    this project's own parameter files use."""
    if not HUB.params.count():
        raise HTTPException(404, "no parameters have been read yet")
    name = time.strftime("params_%Y-%m-%d_%H%M.param")
    return Response(HUB.params.as_param_file(), media_type="text/plain",
                    headers={"Content-Disposition":
                             f'attachment; filename="{name}"'})


@app.post("/api/params/compare")
async def params_compare(file: UploadFile = File(...)) -> Dict[str, Any]:
    """What a `.param` file would change. Nothing is written: the differences
    come back and the operator stages and confirms them like any others."""
    if not HUB.params.count():
        raise HTTPException(409, "read the parameters from the drone first: "
                                 "without them a file cannot be compared "
                                 "against anything")
    raw = await file.read()
    if len(raw) > 4_000_000:
        raise HTTPException(413, "that file is too large to be a parameter "
                                 "list")
    return HUB.params.compare_file(raw.decode("utf-8", "replace"))


@app.post("/api/params/descriptions")
async def params_descriptions() -> Dict[str, Any]:
    """Download ArduPilot's own parameter definitions for the connected
    aircraft and use them from here on. The backend fetches them, so it is
    the computer running this that needs to reach ardupilot.org."""
    res = await asyncio.to_thread(HUB.params.fetch_descriptions)
    if not res.get("ok"):
        raise HTTPException(502, res.get("error", "download failed")
                            + "".join(f"\n{t['url']}: {t['error']}"
                                      for t in res.get("tried", [])))
    return res


@app.get("/api/params/backups")
def params_backups() -> Dict[str, Any]:
    return {"dir": str(HUB.params.backup_dir()),
            "files": HUB.params.backups()}


@app.get("/api/params/backups/{name}")
def params_backup(name: str) -> Dict[str, Any]:
    """What one of the automatic pre-write backups would change if it were
    written back: how a parameter change made here is undone."""
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}\.param", name):
        raise HTTPException(404, "no such backup")
    path = (HUB.params.backup_dir() / name).resolve()
    if not path.is_file() or path.parent != HUB.params.backup_dir().resolve():
        raise HTTPException(404, "no such backup")
    if not HUB.params.count():
        raise HTTPException(409, "read the parameters from the drone first")
    return dict(HUB.params.compare_file(path.read_text(errors="replace")),
                file=name)


# ───────────────────────── Configure: motor test and RC streaming
# Everything else the Configure tab does is parameter writes, which go through
# the Params endpoints above and get the same backup, read-back and refusal
# while armed. These two are the exceptions: they move motors and they cost
# link bandwidth.
MOTOR_TEST_MAX_PCT = 25.0
MOTOR_TEST_MAX_S = 8.0


@app.post("/api/config/motor_test")
def motor_test(body: Dict[str, Any]) -> Dict[str, Any]:
    """Spin one motor, named by its place in the frame's test order.

    ArduPilot arms the motors for the duration of this and turns off the
    throttle, GCS and EKF failsafes while it runs. So: refused during a
    mission, refused if the aircraft is already armed, and refused unless the
    request says the propellers are off. Throttle and duration are clamped
    here as well, because a slip of a decimal point should not become a
    minute at full power.
    """
    if MISSION.active():
        raise HTTPException(409, "A mission is running.")
    if not body.get("props_off"):
        raise HTTPException(400, "the request must confirm the propellers are off")
    armed, mode, fresh = HUB.state_for_params()
    if armed:
        raise HTTPException(409, "the drone is armed. Disarm before testing motors.")
    if not SIM and not fresh:
        raise HTTPException(409, "no fresh heartbeat from the flight controller")
    if not SIM and not HUB.link_ready():
        raise HTTPException(409, "no MAVLink link to the drone")
    try:
        seq = int(body["seq"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(400, "seq must be a motor test-order number")
    if not 1 <= seq <= 32:
        raise HTTPException(400, "seq is out of range")
    pct = min(MOTOR_TEST_MAX_PCT, max(1.0, float(body.get("throttle_pct", 8))))
    secs = min(MOTOR_TEST_MAX_S, max(0.5, float(body.get("timeout_s", 2))))
    BUS.logline("config", f"motor test: spinning test-order motor {seq} at "
                f"{pct:.0f}% for {secs:.0f} s", "warn")
    # Recorded before it is sent: ArduPilot arms the motors for the duration,
    # and the dashboard has to know that this is why, or it reports a bench
    # test as an aircraft that has armed itself.
    HUB.note_motor_test(seq, secs)
    if SIM:
        return {"ok": True, "seq": seq, "throttle_pct": pct, "timeout_s": secs,
                "simulated": True}
    if not HUB.motor_test(seq, pct, secs):
        HUB.clear_motor_test()
        raise HTTPException(502, "nothing could be sent to the drone")
    return {"ok": True, "seq": seq, "throttle_pct": pct, "timeout_s": secs}


@app.post("/api/config/motor_test/stop")
def motor_test_stop() -> Dict[str, Any]:
    if not SIM:
        HUB.motor_test_stop()
    HUB.clear_motor_test()
    BUS.logline("config", "motor test stopped", "warn")
    return {"ok": True}


@app.post("/api/config/rc_stream")
def rc_stream(body: Dict[str, Any]) -> Dict[str, Any]:
    """Turn RC_CHANNELS and SERVO_OUTPUT_RAW on or off. The RC page asks for
    them while it is open and gives them back when it is not."""
    on = bool(body.get("on"))
    if not SIM:
        HUB.rc_stream(on)
    return {"ok": True, "on": on}


# ───────────────────────── how the dashboard reaches the drone
#
# UDP is the default and needs nothing: the backend binds the port at startup
# and the drone turns up on its own. A wire is always something the operator
# chose, so it happens here and nowhere else, and the backend comes back up on
# UDP however it went down.
def _link_switchable() -> None:
    """Changing how the dashboard reaches the drone is a bench job.

    Mid-flight it would drop telemetry and the operator's view of the aircraft
    at the one moment both matter, and no wire reaches a drone that is in the
    air anyway.
    """
    if SIM:
        raise HTTPException(409, "the backend is running the simulator")
    if MISSION.active():
        raise HTTPException(409, "a mission is running")
    armed, _mode, _fresh = HUB.state_for_params()
    if armed:
        raise HTTPException(409, "the drone is armed — disarm before changing "
                                 "how the dashboard reaches it")


@app.get("/api/link")
def link_state() -> Dict[str, Any]:
    """What the link is now, and what else it could be."""
    t = HUB.telemetry()
    return {
        "sim": SIM,
        "link": t.get("link", {}),
        "connected": bool(t.get("connected")),
        "ports": [] if SIM else serial_ports(),
        "bauds": [57600, 115200, 230400, 460800, 921600, 1500000],
        "default_baud": 921600,
    }


@app.post("/api/link/serial")
def link_serial(body: Dict[str, Any]) -> Dict[str, Any]:
    """Talk to the flight controller over a wire instead of the radio."""
    _link_switchable()
    device = str(body.get("device") or "").strip()
    if not device:
        raise HTTPException(400, "no serial port given")
    try:
        baud = int(body.get("baud") or 921600)
    except (TypeError, ValueError):
        raise HTTPException(400, "baud must be a number")
    if not 1200 <= baud <= 4000000:
        raise HTTPException(400, "baud is out of range")
    # Deliberately not checked against the listing above. comports() does not
    # see everything that is a perfectly good serial port: pseudo-terminals,
    # some virtual ports, and -- the one that matters in practice -- the
    # /dev/serial/by-id/* symlinks, which are the only names on Linux that
    # survive replugging the cable. Opening the thing is the real test, and
    # it gives a better error than a guess from a list would.
    if not os.path.exists(device):
        raise HTTPException(404, f"there is no {device} on the machine running "
                                 "the backend")
    res = HUB.use_serial(device, baud)
    if not res.get("ok"):
        raise HTTPException(502, res.get("error", "could not open the port"))
    return res


@app.post("/api/link/udp")
def link_udp() -> Dict[str, Any]:
    """Put the radio back."""
    _link_switchable()
    res = HUB.use_udp()
    if not res.get("ok"):
        raise HTTPException(502, res.get("error", "could not listen again"))
    return res


@app.post("/api/link/disconnect")
def link_disconnect() -> Dict[str, Any]:
    """Drop the link entirely; nothing is picked up until Connect is used."""
    _link_switchable()
    return HUB.disconnect()


@app.websocket("/ws/serial")
async def ws_serial(socket: WebSocket, label: str = "USB", baud: int = 115200) -> None:
    """A wire on the operator's computer, relayed by the browser (Web Serial).

    Binary frames both ways carry raw MAVLink bytes. The socket closes with
    code 4409 and the reason when the switch is refused, and closing it from
    the browser (or unplugging the cable) puts the backend back on the radio,
    as an unplugged wire on the backend's own port does.
    """
    await socket.accept()
    try:
        _link_switchable()
    except HTTPException as e:
        await socket.close(code=4409, reason=str(e.detail)[:120])
        return

    loop = asyncio.get_running_loop()
    out: "asyncio.Queue[Optional[bytes]]" = asyncio.Queue()

    def send_cb(data: bytes) -> bool:            # called from hub threads
        try:
            loop.call_soon_threadsafe(out.put_nowait, data)
            return True
        except RuntimeError:                     # the loop is gone
            return False

    def on_close() -> None:
        try:
            loop.call_soon_threadsafe(out.put_nowait, None)
        except RuntimeError:
            pass

    link = BrowserLink(label[:60] or "USB", baud, send_cb, on_close)
    res = HUB.use_browser(link)
    if not res.get("ok"):
        await socket.close(code=4502, reason=str(res.get("error", "refused"))[:120])
        return
    await socket.send_json({"ok": True, **res})     # the browser waits for this

    async def pump_out() -> None:
        while True:
            data = await out.get()
            if data is None:                     # the hub let go of this link
                break
            await socket.send_bytes(data)

    sender = asyncio.create_task(pump_out())
    try:
        while not sender.done():
            recv = asyncio.create_task(socket.receive())
            done, _ = await asyncio.wait({recv, sender}, return_when=asyncio.FIRST_COMPLETED)
            if recv not in done:
                recv.cancel()
                break
            msg = recv.result()
            if msg.get("type") == "websocket.disconnect":
                break
            if msg.get("bytes"):
                link.feed(msg["bytes"])
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        sender.cancel()
        # The browser went away while this was still the link: treat it as an
        # unplugged cable. If the hub had already switched away, this is a no-op.
        link.close()
        try:
            await socket.close()
        except Exception:                        # noqa: BLE001
            pass


@app.post("/api/config/sensor_stream")
def sensor_stream(body: Dict[str, Any]) -> Dict[str, Any]:
    """Turn the per-instance IMU and compass readings on or off. The
    accelerometer and compass pages ask for them while they are open."""
    on = bool(body.get("on"))
    hz = min(20.0, max(1.0, float(body.get("hz", 10))))
    HUB.sensor_stream(on, hz)
    return {"ok": True, "on": on, "hz": hz}


# ───────────────────────── accelerometer and compass calibration
# Both are only ever done on the bench, so both refuse an armed aircraft and
# a running mission. Neither can be hurried: the flight controller drives the
# conversation and the page follows telemetry["calibration"].
def _cal_ready(what: str) -> None:
    if MISSION.active():
        raise HTTPException(409, "A mission is running.")
    armed, _mode, fresh = HUB.state_for_params()
    if armed:
        raise HTTPException(409, f"the drone is armed. Disarm before {what}.")
    if not SIM and not fresh:
        raise HTTPException(409, "no fresh heartbeat from the flight controller")
    if not SIM and not HUB.link_ready():
        raise HTTPException(409, "no MAVLink link to the drone")


@app.get("/api/config/calibration")
def calibration() -> Dict[str, Any]:
    return HUB.calibration()


@app.post("/api/config/calibrate/level")
def calibrate_level() -> Dict[str, Any]:
    """Level the board where it stands: one position, no conversation.

    This writes AHRS_TRIM_* so the attitude the board reports matches the
    frame sitting level. It needs the drone still and on a level surface.
    """
    _cal_ready("calibrating")
    BUS.logline("config", "calibrate level: starting", "warn")
    if not HUB.calibrate_level():
        raise HTTPException(502, "nothing could be sent to the drone")
    return {"ok": True, "kind": "level"}


@app.post("/api/config/calibrate/accel")
def calibrate_accel() -> Dict[str, Any]:
    """Start the guided six-position accelerometer calibration.

    The board asks for each position in turn and waits; the page shows which
    one and posts /position when the drone is in it.
    """
    _cal_ready("calibrating")
    BUS.logline("config", "accelerometer calibration: starting", "warn")
    if not HUB.calibrate_accel():
        raise HTTPException(502, "nothing could be sent to the drone")
    return {"ok": True, "kind": "accel"}


@app.post("/api/config/calibrate/accel/position")
def calibrate_accel_position(body: Dict[str, Any]) -> Dict[str, Any]:
    """Confirm the drone is in the position the board asked for."""
    try:
        pos = int(body["position"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(400, "position must be 1-6")
    if not 1 <= pos <= 6:
        raise HTTPException(400, "position must be 1-6")
    if not HUB.accel_position(pos):
        raise HTTPException(502, "nothing could be sent to the drone")
    if SIM:
        HUB.sim_accel_position(pos)
    return {"ok": True, "position": pos}


@app.post("/api/config/calibrate/compass")
def calibrate_compass(body: Dict[str, Any]) -> Dict[str, Any]:
    """Start a compass calibration on every compass, or on a mask of them."""
    _cal_ready("calibrating")
    mask = int(body.get("mask", 0) or 0)
    if not 0 <= mask <= 255:
        raise HTTPException(400, "mask is out of range")
    BUS.logline("config", "compass calibration: starting", "warn")
    if not HUB.compass_cal_start(
            mask, retry=bool(body.get("retry", True)),
            autosave=bool(body.get("autosave", True)),
            delay=float(body.get("delay", 0) or 0)):
        raise HTTPException(502, "nothing could be sent to the drone")
    return {"ok": True, "kind": "compass", "mask": mask}


@app.post("/api/config/calibrate/compass/accept")
def calibrate_compass_accept(body: Dict[str, Any]) -> Dict[str, Any]:
    mask = int(body.get("mask", 0) or 0)
    if not HUB.compass_cal_accept(mask):
        raise HTTPException(502, "nothing could be sent to the drone")
    BUS.logline("config", "compass calibration: offsets accepted", "info")
    return {"ok": True}


@app.post("/api/config/calibrate/compass/cancel")
def calibrate_compass_cancel(body: Dict[str, Any]) -> Dict[str, Any]:
    mask = int(body.get("mask", 0) or 0)
    HUB.compass_cal_cancel(mask)
    BUS.logline("config", "compass calibration: stopped", "warn")
    return {"ok": True}


# ───────────────────────── the flight controller's own logs (the Logs tab)
# These are the `.bin` dataflash logs. They come down the same link the
# aircraft flies on and a megabyte takes tens of minutes over this radio, so
# everything here waits for the aircraft to be on the ground and idle.
def _logs_need_idle_link() -> None:
    if MISSION.active():
        raise HTTPException(409, "A mission is flying on this link. Fetch "
                                 "logs after the landing.")


@app.get("/api/logs/fc")
def fc_logs() -> Dict[str, Any]:
    """The log list as last heard from the drone, the transfer in progress,
    and the logs already saved here."""
    return HUB.logs.snapshot()


@app.post("/api/logs/fc/refresh")
async def fc_logs_refresh() -> Dict[str, Any]:
    _logs_need_idle_link()
    res = await asyncio.to_thread(HUB.logs.refresh)
    if not res.get("ok"):
        raise HTTPException(409, res.get("error", "could not list the logs"))
    return res


@app.post("/api/logs/fc/{log_id}/download")
async def fc_log_download(log_id: int) -> Dict[str, Any]:
    """Start fetching one log. Returns at once; progress arrives on the
    WebSocket, and what has already arrived is kept if it is stopped."""
    _logs_need_idle_link()
    res = await asyncio.to_thread(HUB.logs.start_download, log_id)
    if not res.get("ok"):
        raise HTTPException(409, res.get("error", "could not start"))
    return res


@app.post("/api/logs/fc/cancel")
def fc_log_cancel() -> Dict[str, Any]:
    res = HUB.logs.cancel()
    if not res.get("ok"):
        raise HTTPException(409, res.get("error", "nothing to stop"))
    return res


@app.post("/api/logs/fc/erase")
async def fc_logs_erase() -> Dict[str, Any]:
    """Erase every log on the flight controller. Refused while armed."""
    _logs_need_idle_link()
    res = await asyncio.to_thread(HUB.logs.erase)
    if not res.get("ok"):
        raise HTTPException(409, res.get("error", "not erased"))
    return res


@app.get("/api/logs/files/{name}")
def fc_log_file(name: str) -> FileResponse:
    """A log already fetched, for the browser to save."""
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,120}\.bin", name):
        raise HTTPException(404, "no such log")
    path = (HUB.logs.dir() / name).resolve()
    if not path.is_file() or path.parent != HUB.logs.dir().resolve():
        raise HTTPException(404, "no such log")
    return FileResponse(path, media_type="application/octet-stream",
                        filename=name)


# ───────────────────────── cameras
@app.get("/api/cameras")
async def list_cameras(os: str = "auto", probe: bool = False) -> Dict[str, Any]:
    if probe and CAMERA.index is not None:
        # a device that is open cannot be probed reliably on every OS
        pass
    return await asyncio.to_thread(cameras.discover, os, probe)


class CameraSelect(BaseModel):
    index: Optional[int]


@app.post("/api/camera/select")
async def select_camera(body: CameraSelect) -> Dict[str, Any]:
    if MISSION.state["status"] in ("starting", "running", "landing"):
        raise HTTPException(409, "the camera cannot be changed during a mission")
    SETTINGS.update({"camera": {"index": body.index}})
    return await asyncio.to_thread(CAMERA.open, body.index)


@app.get("/api/camera/status")
def camera_status() -> Dict[str, Any]:
    return CAMERA.status()


@app.get("/api/camera/snapshot.jpg")
def snapshot() -> Response:
    if not CAMERA.jpeg:
        raise HTTPException(404, "no frame")
    return Response(CAMERA.jpeg, media_type="image/jpeg")


@app.get("/api/camera/stream.mjpg")
async def stream(request: Request) -> StreamingResponse:
    async def gen():
        last = -1
        while True:
            if await request.is_disconnected():
                break
            fid, jpg = await asyncio.to_thread(CAMERA.wait_frame, last, 1.0)
            if jpg is None or fid == last:
                continue
            last = fid
            yield (b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                   + str(len(jpg)).encode() + b"\r\n\r\n" + jpg + b"\r\n")
    return StreamingResponse(gen(), media_type="multipart/x-mixed-replace; boundary=frame",
                             headers={"Cache-Control": "no-store"})


# ───────────────────────── camera calibration (Setup → Drones → Calibrate camera)
def _cal(fn: Any, *args: Any) -> Any:
    try:
        return fn(*args)
    except camcal.CalError as e:
        raise HTTPException(409, str(e))


class CamCalStart(BaseModel):
    drone_id: str
    cols: int = 9
    rows: int = 6
    square_mm: float = 55.0


class CamCalSave(BaseModel):
    file: str
    keep_tilt: bool = True
    keep_boresight: bool = True
    confirm_poor: bool = False


class CamCalFit(BaseModel):
    exclude: Optional[list] = None       # 0-based views to leave out; None keeps the last choice


class CamCalChoose(BaseModel):
    fit: str


class CamCalTilt(BaseModel):
    mark_height: float
    camera_height: float
    junction_v: Optional[float] = None
    distance: Optional[float] = None


@app.get("/api/camcal")
async def camcal_state(drone: str = "") -> Dict[str, Any]:
    out = await asyncio.to_thread(CAMCAL.state)
    if drone:
        out["drone"] = await asyncio.to_thread(_cal, CAMCAL.drone_info, drone)
    return out


@app.post("/api/camcal/start")
async def camcal_start(body: CamCalStart) -> Dict[str, Any]:
    return await asyncio.to_thread(_cal, CAMCAL.start, body.drone_id, body.cols, body.rows, body.square_mm)


@app.post("/api/camcal/resume")
async def camcal_resume() -> Dict[str, Any]:
    return await asyncio.to_thread(_cal, CAMCAL.resume)


@app.post("/api/camcal/stop")
async def camcal_stop() -> Dict[str, Any]:
    return await asyncio.to_thread(CAMCAL.stop)


@app.post("/api/camcal/reset")
async def camcal_reset() -> Dict[str, Any]:
    return await asyncio.to_thread(CAMCAL.reset)


@app.post("/api/camcal/take")
def camcal_take() -> Dict[str, Any]:
    return _cal(CAMCAL.take)


@app.post("/api/camcal/fit")
async def camcal_fit(body: Optional[CamCalFit] = None) -> Dict[str, Any]:
    return await asyncio.to_thread(_cal, CAMCAL.fit, body.exclude if body else None)


@app.post("/api/camcal/choose")
def camcal_choose(body: CamCalChoose) -> Dict[str, Any]:
    return _cal(CAMCAL.choose, body.fit)


@app.post("/api/camcal/verify")
async def camcal_verify() -> Dict[str, Any]:
    return await asyncio.to_thread(_cal, CAMCAL.start_verify)


@app.post("/api/camcal/tilt")
async def camcal_tilt(body: CamCalTilt) -> Dict[str, Any]:
    return await asyncio.to_thread(_cal, CAMCAL.set_tilt, body.mark_height, body.camera_height,
                                   body.junction_v, body.distance)


@app.post("/api/camcal/tilt/clear")
def camcal_tilt_clear() -> Dict[str, Any]:
    return CAMCAL.clear_tilt()


@app.get("/api/camcal/tilt/suggest")
async def camcal_tilt_suggest() -> Dict[str, Any]:
    return await asyncio.to_thread(_cal, CAMCAL.suggest_junction)


@app.post("/api/camcal/save")
async def camcal_save(body: CamCalSave) -> Dict[str, Any]:
    if MISSION.active():
        raise HTTPException(409, "A mission is flying: save the calibration after the landing.")
    before = cameras.requested_size()
    out = await asyncio.to_thread(_cal, CAMCAL.save, body.file, body.keep_tilt, body.keep_boresight,
                                  body.confirm_poor)
    await _reopen_if_resized(before)
    return out


@app.get("/api/camcal/view/{i}.jpg")
def camcal_view(i: int) -> Response:
    jpg = CAMCAL.thumb(i)
    if not jpg:
        raise HTTPException(404, "no such view")
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/api/camcal/board.pdf")
async def camcal_board(paper: str = "a2", cols: int = 9, rows: int = 6, square_mm: float = 55.0) -> Response:
    pdf, name = await asyncio.to_thread(_cal, camcal.board_pdf, paper.lower(), cols, rows, square_mm)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


# ───────────────────────── voice
@app.get("/api/voice/status")
def voice_status() -> Dict[str, Any]:
    return voice.status()


@app.post("/api/voice/transcribe")
async def transcribe(audio: UploadFile = File(...)) -> Dict[str, Any]:
    data = await audio.read()
    try:
        return await asyncio.to_thread(voice.transcribe, data, audio.filename or "speech.webm")
    except LookupError as e:
        raise HTTPException(501, str(e))
    except Exception as e:
        raise HTTPException(502, f"transcription failed: {e}")


# ───────────────────────── live updates
@app.websocket("/ws")
async def ws(socket: WebSocket) -> None:
    await socket.accept()
    q = BUS.subscribe()
    try:
        await socket.send_json({"type": "hello", "t": time.time(),
                                "data": {"mission": MISSION.snapshot(), "log": BUS.recent_log(200),
                                         "telemetry": HUB.telemetry(), "camera": CAMERA.status(),
                                         "params": HUB.params.progress()}})
        # the log tab's own channel, so a reconnecting browser sees a
        # transfer that is already running
        await socket.send_json({"type": "logs", "t": time.time(),
                                "data": {"transfer": HUB.logs.snapshot()["transfer"],
                                         "listing": False}})
        while True:
            await socket.send_json(await q.get())
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        BUS.unsubscribe(q)


# ───────────────────────── the built frontend (npm run build)
if DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        f = DIST / path
        return FileResponse(f if path and f.is_file() else DIST / "index.html")
