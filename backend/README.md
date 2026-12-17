# RemoteFly Mission Control: backend

FastAPI + pymavlink + OpenCV. It owns the MAVLink link to the drone (ELRS
radio on UDP 14550, or a USB/serial cable), the camera, the planner and the
mission process, and serves the built web app from `../frontend/dist`.

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload              # live: MAVLink on UDP 14550
DRONE_SIM=1 uvicorn app.main:app --reload  # simulator: no drone, no camera
```

| Environment variable | Purpose |
|---|---|
| `DRONE_SIM=1` | Simulated telemetry, video and missions; nothing is sent to a drone |
| `DASHBOARD_SETTINGS` | Path of the settings file (default `backend/settings.json`) |

Interactive API docs are at <http://localhost:8000/docs> while it runs.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/system` | Dashboard version, backend OS, simulator flag, drone_agent found (and `open_vocabulary`: whether it lets a plan name any object, 0.42+; `approach_steps`: whether it takes the approach step settings, 0.43+), voice engine |
| GET | `/api/stack/check?refresh=` | Can the stack's Python import what `run_mission.py` needs? |
| GET/PUT | `/api/settings` | Settings (saved to `backend/settings.json`; the API key is never sent back). 400 for an approach step setting that `run_mission.py` would refuse |
| POST | `/api/llm/test` | `GET {url}/models` and a one-word chat |
| POST | `/api/plan` | Instruction → checked plan, waiting for approval. `targets` is what it looks for; `camera` is the class list it was planned with (`{"always": [...]}` or `{"only": [...]}`, drone_agent 0.42+), and the mission is flown with that list; `watches` is what the camera looks for besides the targets |
| POST | `/api/mission/approve` · `/reject` · `/abort` | Operator decisions |
| GET | `/api/mission` | Mission state and checklist. With drone_agent 0.43+ an approach in the checklist also has `stops`, the steps stopped in flight (`why`, and once it has ended `kind` and the rest of the stack's record), and `approach`, the step settings it flew with |
| GET | `/api/logs?n=` | The most recent lines of the live log panel (default 300) |
| POST | `/api/emergency/land` | LAND straight to the flight controller (`skipped` when disarmed with no mission) |
| POST | `/api/emergency/cancel` | Leave LAND after an emergency landing (409 if the FC is not in LAND) |
| POST | `/api/arm` · `/api/disarm` | Not forced; 409 during a mission, 422 with the FC's reason if refused |
| POST | `/api/reboot` | Restart the flight controller (refused while armed or during a mission) |
| GET/POST | `/api/drones` | List (with each calibration file checked) · add a drone |
| PUT/DELETE | `/api/drones/{id}` | Edit · delete a drone |
| POST | `/api/drones/{id}/select` | Fly with this drone |
| GET | `/api/intrinsics/check?file=` | Size, model and tilt of a calibration file (never its contents) |
| GET | `/api/camcal?drone=` | The camera calibration in progress, whether the stack's tools load, the camera, paper sizes, and the drone's current file. Live progress is the `camcal` message on `/ws` |
| POST | `/api/camcal/start` · `/resume` · `/stop` · `/reset` | Start capturing board views for a drone (`drone_id`, `cols`, `rows` inner corners, `square_mm`) · go on after a pause · pause, keeping the views · discard |
| POST | `/api/camcal/take` · `/fit` | Take the view in front of the camera now · fit with the views so far (at least 6 left in); `{"exclude": [i, …]}` leaves those views out (0-based). When the stack names outlier views but keeps them, a second fit without them is made too |
| POST | `/api/camcal/choose` | Use the other fit (`fit`: `a` or `b`) |
| POST | `/api/camcal/verify` | Six new views for the straightness test, against every fit; the straightest is chosen |
| POST | `/api/camcal/tilt` · `/tilt/clear` | Work out the camera's tilt from a wall (`mark_height`, `camera_height` in m, and `junction_v`, where the wall meets the floor as a fraction of the height, or `distance`) with the stack's `solve_from_floor` · forget it |
| GET | `/api/camcal/tilt/suggest` | Where the wall seems to meet the floor on the centre column, for the operator to confirm |
| POST | `/api/camcal/save` | Write the fit (`file`, `keep_tilt`, `keep_boresight`, `confirm_poor`) into the drone_agent folder, backing up a file of the same name, and set it on the drone. A measured tilt goes in; a fit marked Recapture needs `confirm_poor` |
| GET | `/api/camcal/view/{i}.jpg` · `/api/camcal/board.pdf?paper=&cols=&rows=&square_mm=` | A captured view · the printable board |
| GET | `/api/quick` | Quick missions and whether each is available |
| POST | `/api/quick/{id}` | Start one (409 with the reason if it cannot) |
| GET | `/api/camera-missions` | Missions with camera (find an object, land 1.5 m away) and whether each is available |
| POST | `/api/camera-missions/{id}` | Plan one without a model: the stack's planner checks it and it waits for approval like any plan (409 with the reason if it cannot) |
| GET | `/api/telemetry` | Latest telemetry. `sensors` is what SYS_STATUS says of each sensor and subsystem (`present`, `enabled`, `healthy`; `null` until the first one); `ages` is how many seconds old each part is (`ages.sys` for `sensors`) |
| GET | `/api/link` | How the drone is reached now, the backend's serial ports, and the baud list |
| POST | `/api/link/serial` | Use a wire: `device` plus optional `baud` (default 921600). 404 if the path is not there, 502 with the reason if it will not open |
| POST | `/api/link/udp` | Back to the radio. Both refuse with 409 while armed, during a mission, or under the simulator |
| POST | `/api/link/disconnect` | No link at all until one is chosen again (409 as above) |
| WS | `/ws/serial?label=&baud=` | A USB port on the *browser's* computer (Web Serial), relayed as raw MAVLink in binary frames. Answers `{"ok": true}` once it is the link; closes with 4409 and the reason if refused. Closing it falls back to the radio |
| GET | `/api/params` | The table as last heard from the drone, with group, description, unit, range and options |
| POST | `/api/params/read` · `/api/params/cancel` | Start · stop a read (409 during a mission) |
| POST | `/api/params/write` | Write named parameters, each confirmed by the FC's echo. 200 with a per-parameter `results` even when all were refused; 409 only when the aircraft itself refuses the request (armed, mission, no link, nothing read) |
| GET | `/api/params/export` | The table as a `.param` file |
| POST | `/api/params/compare` | What a `.param` file would change (writes nothing) |
| GET | `/api/params/backups` · `/{name}` | The automatic pre-write backups · what one would change |
| POST | `/api/params/descriptions` | Download ArduPilot's own parameter definitions for the connected firmware |
| GET | `/api/logs/fc` | The flight controller's log list, the transfer in progress, and the logs already fetched |
| POST | `/api/logs/fc/refresh` | Ask the flight controller for its log list |
| POST | `/api/logs/fc/{id}/download` | Start fetching one log (fetching it again resumes from the gaps) |
| POST | `/api/logs/fc/cancel` | Stop the transfer in progress (what arrived is kept) |
| POST | `/api/logs/fc/erase` | Erase every log on the flight controller (refused while armed) |
| GET | `/api/logs/files/{name}` | A fetched log, for the browser to save |
| POST | `/api/config/motor_test` · `/stop` | Spin one motor by its frame test-order number; refused while armed or without a propellers-off confirmation, throttle and duration clamped |
| POST | `/api/config/rc_stream` | Start or stop RC_CHANNELS and SERVO_OUTPUT_RAW |
| POST | `/api/config/sensor_stream` | Start or stop RAW_IMU, SCALED_IMU2 and SCALED_IMU3 |
| GET | `/api/config/calibration` | How the calibration in progress is going: kind, state, the position being asked for, progress per compass |
| POST | `/api/config/calibrate/level` · `/accel` | Start a level or a six-position accelerometer calibration (refused while armed) |
| POST | `/api/config/calibrate/accel/position` | Confirm the drone is in the position the board asked for (1–6) |
| POST | `/api/config/calibrate/compass` · `/accept` · `/cancel` | Start a compass calibration, save the offsets it found, or stop it |
| GET | `/api/cameras?os=&probe=` | Camera discovery |
| POST | `/api/camera/select` | Open a camera (`index` or `null`) |
| GET | `/api/camera/status` | The open camera, its size and frame rate |
| GET | `/api/camera/stream.mjpg` · `/snapshot.jpg` | Live video |
| GET/POST | `/api/voice/status` · `/api/voice/transcribe` | Speech to text |
| WS | `/ws` | Live: telemetry (5 Hz), `attitude` as it arrives (50 Hz over USB, 4 Hz over the radio), camera, mission, detections, log |

## Where to extend

| Integration point | File |
|---|---|
| Routes | `app/main.py` |
| LLM test and planning | `app/llm.py` |
| drone_agent discovery and import | `app/agent.py` |
| Camera discovery, capture, MJPEG | `app/cameras.py` |
| Camera calibration: drives the stack's `tools/calibrate_camera.py` on the open camera; the printable board | `app/camcal.py` |
| The simulator's synthetic board and wall, drawn through a known lens (the wall with a known tilt) | `app/camcal_sim.py` |
| MAVLink relay, telemetry, arm/disarm, emergency LAND and its cancel, simulator | `app/mavlink_link.py` |
| Transports: radio (`UdpLink`), backend serial port (`SerialLink`), browser USB (`BrowserLink`) | `app/mavlink_link.py` |
| Parameter read, verified write, `.param` files, backups | `app/params.py` |
| What a parameter means: groups, units, options, `apm.pdef` and its download | `app/params_meta.py` |
| Flight-controller log list, download with gap-filling, erase | `app/logs.py` |
| Drone profiles and calibration files | `app/drones.py` |
| Quick missions | `app/quick.py` |
| Missions with camera | `app/camera_missions.py`, `llm.plan_fixed` |
| Mission execution and progress | `app/mission.py`, `mission_runner.py` |
| Speech to text | `app/voice.py` |
| Settings and `DRONE_SIM` | `app/settings.py` |
| Version (read from `../VERSION`) | `app/version.py` |
