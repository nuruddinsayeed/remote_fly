# RemoteFly Mission Control

A web dashboard for the `drone_agent` stack: type or speak an instruction, let a
local LLM plan it, review and approve the plan, and watch the flight with live
FPV video, telemetry and logs. Quick missions (hover, turn, arm check) fly
without the LLM or the camera. The top bar has an **arm/disarm** switch, and a red
**Emergency Land** button is on every screen while there is something to land.

![Flight view](docs/flight.png)

| Plan review | Live detections | Setup | Phone |
|---|---|---|---|
| ![](docs/plan-review.png) | ![](docs/detections.png) | ![](docs/setup.png) | ![](docs/phone.png) |

- **Frontend:** React 18 + Vite, JSX only, CSS Modules.
- **Backend:** FastAPI + pymavlink + OpenCV.
- **Flight logic:** none of its own. Planning uses `drone_agent`'s own planner and
  checks, and flights are flown by `run_mission.py`.

---

## Quick start

### 1. Try it without a drone (simulator)

```bash
cd backend && pip install -r requirements.txt && cd ..
DRONE_SIM=1 ./start.sh            # builds the web app on first run (needs Node 18+)
# open http://localhost:8000
```

The simulator provides:
- a moving test picture;
- simulated telemetry;
- a simulated mission;
- a fixed example plan when no LLM is reachable.

Nothing is sent to a real drone.

### 2. With the drone

1. **Install.** In the same Python environment as `drone_agent`, run
   `pip install -r backend/requirements.txt`.
2. **Start the language model.** For example `ollama serve`, with `gpt-oss:20b` pulled.
3. **Connect to the radio link.** Join the ELRS backpack's WiFi, exactly as for
   `run_mission.py`. MAVLink arrives on UDP 14550.
4. **Close QGroundControl / Mission Planner.** Only one program can listen on 14550.
5. **Start the dashboard.** Run `./start.sh`, then open http://localhost:8000.
6. **Set up, then fly.** In **Setup**:
   1. Point **drone_agent folder** at the folder with `run_mission.py`
      (e.g. `~/Dev/RemoteFly`).
   2. In **Drones**, pick the drone, or add yours (see [Drones](#drones)). This
      sets `--airframe`, `--intrinsics`, `--alt-max` and `--forward-rf` together,
      and the camera then opens at the size the calibration file was made at.
   3. Press **Check** next to *Python for run_mission.py*. All five packages
      should be green (see [The stack's Python](#the-stacks-python)).
   4. Test the LLM.
   5. Press **Probe** and pick the capture card by its picture.
   6. Check classes and target height.

   Then go to **Flight**, type an instruction, press **Plan**, read the plan and
   press **Approve & fly**.

Development with hot reload: run the backend with
`cd backend && uvicorn app.main:app --reload`, and the frontend with
`cd frontend && npm install && npm run dev`. Then open http://localhost:5173;
Vite forwards `/api` and `/ws` to :8000.

---

## How it fits the stack

```
browser ──HTTP/WebSocket──► FastAPI backend ──────────────► drone (ELRS backpack, UDP 14550)
                              │  planner: drone_agent.planner (same prompt + checks)
                              │  mission: mission_runner.py → run_mission.py
                              │           (udpin:127.0.0.1:14560 through the relay)
                              │  camera:  one capture device → MJPEG to browser + detector
                              └─ EMERGENCY LAND: straight to the flight controller
```

### Planning
- `POST /api/plan` builds `drone_agent.planner.Planner` with your URL/model,
  classes and altitude limit.
- The plan you see has passed exactly the checks `run_mission.py --instruction`
  applies.
- Nothing flies at this point.

### Quick missions (no LLM, no camera)
On **Flight**, under the planner: pick one from the list and press **Execute**
(it stays disabled until one is picked). The steps are shown before you press it.

| Mission | What happens | Run by |
|---|---|---|
| Arm check (no takeoff) | Arms, idles 5 s with the props spinning, disarms | the dashboard (MAVLink arm/disarm; the FC's own pre-arm checks apply) |
| Hover at 1 m | Takes off to 1.0 m, holds position 10 s, lands | `run_mission.py` |
| Hover at 1 m and turn 360° | Takes off to 1.0 m, hovers 3 s, turns a full circle on the spot (`rotate_search` with no target, the stack's 20°/s), hovers 3 s, lands | `run_mission.py` |

- **How they fly.** The flying ones go through `run_mission.py` exactly like an
  approved plan: a fixed reply is replayed to the stack's planner, which checks it,
  and the stack's pre-flight checks, envelope and landing logic apply.
  - They run with `--perception none` and `--takeoff-height 1.0`.
  - The flight log's plan event names the model `quick mission (no LLM)`, so these
    flights are never counted as LLM flights.
- **When Execute is refused.**
  - The drone is already armed, the link is down, or a mission is running.
  - The drone's altitude limit is below 1.0 m (for the hover missions).
- **A plan waiting for approval** is dropped when a quick mission starts.
- **Stop and Emergency Land** work as for any mission. During the arm check, Stop
  disarms at once, and Emergency Land sends LAND, in which ArduCopter disarms.
- **To add one,** add an entry to `backend/app/quick.py`. It uses the stack's
  skills and their parameters (`run_mission.py --list`).

### Approval
- **Approve & fly** starts `backend/mission_runner.py`, a small wrapper around
  `run_mission.py`.
- The wrapper swaps the LLM client for one that answers with **the reply you
  approved**. The stack therefore re-checks that same plan and flies it, without
  asking the model again.
- `--yes` skips the terminal question, because you already approved in the UI.
- The flight log is written to `drone_agent/logs/` as usual. The plan event's
  model is shown as `gpt-oss:20b (approved in dashboard)`.

### The stack's Python
The mission runs in the Python you use for `run_mission.py`, which needs
ultralytics and torch. That is usually not the dashboard's own Python. The
interpreter is chosen in this order:
1. *Setup › Flight stack › Python*, if you set it;
2. a `.venv`, `venv` or `env` folder in the stack's folder or the folder above it
   (`~/Dev/RemoteFly/.venv/bin/python`);
3. the dashboard's own Python.

**Check** imports numpy, pymavlink, cv2, torch and ultralytics in that
interpreter and shows the exact error for any that fail.

The same check runs when you approve a plan that uses the camera. If it fails,
nothing starts and the reason is shown. Without this check, `run_mission.py`
only says *"YoloeDetector needs ultralytics and opencv-python"*, whatever the
real cause.

### Progress
The dashboard follows the stack's stdout and its JSONL log, and builds a
checklist from it:
- instruction → plan → approval → start-up → takeoff → each plan step → land;
- detections, with boxes drawn on the video;
- the outcome.

### Shared radio link
The backend owns UDP 14550 and relays packets both ways to the mission process
on `127.0.0.1:14560`. The dashboard keeps telemetry and the emergency button
while a mission runs.

While a mission runs, the stack mutes the flight controller's default streams to
save ELRS bandwidth. Values that stop arriving (battery, GPS) are marked "N s old"
rather than shown as current.

### Shared camera
The dashboard opens the capture card at the calibrated size and serves it as
MJPEG. With *Camera for the detector = Shared* (the default), the detector reads
that feed through `--camera dashboard`, so the FPV picture stays on screen during
the mission.

This adds one JPEG encode and decode per frame. Measure the latency once with
`tools/watch_perception.py latency` if it matters for your evaluation. With
*Hand the device to the mission*, the dashboard releases the camera instead and
the stack opens it itself, exactly as on the command line.

### Arm / disarm (top bar)
The top-right switch shows what the flight controller reports.
- **States.** It reads **ARMED** (green, glowing) or **DISARMED**, or NO LINK when
  there is no fresh heartbeat.
- **Two clicks.** Click it, then click again within 4 s (*CONFIRM ARM* /
  *CONFIRM DISARM*). Arming spins the props, and this corner used to hold the
  emergency button.
- **Arming.**
  - It sends `MAV_CMD_COMPONENT_ARM_DISARM` without forcing, so the FC's
    pre-arm checks decide.
  - If the FC refuses, its own reason is shown (e.g. *PreArm: Throttle too high*).
  - A mode that cannot arm (LAND after a landing, RTL...) is first switched to
    the mode before the emergency landing, or STABILIZE.
  - With no throttle, ArduCopter disarms itself again after `DISARM_DELAY`.
- **Disarming** is not forced either: ArduCopter refuses it while flying.
- **During a mission** the switch is locked and shows *mission in control*: the
  stack arms and disarms itself.

### Stop vs Emergency Land
| | **Stop mission** | **Emergency Land** |
|---|---|---|
| What it does | Sends Ctrl-C (SIGINT) to `run_mission.py`, which lands through its own logic | Sends `DO_SET_MODE LAND` and `SET_MODE LAND` three times, straight to the flight controller |
| Goes through | The stack | The dashboard only. No LLM, no planner, no mission process |
| Afterwards | — | Also stops the mission process, right after LAND goes out. The result is confirmed from the heartbeat or the command ACK |

If an emergency LAND is not confirmed within 2.5 s, the UI says to take over
with the radio. **The radio remains the primary safety device.** The button only
works while the MAVLink link is up.

**Where it is.** At the top of the right column on Flight, and above the progress
on Mission; both stay in view while the page scrolls. On medium widths it sits
above the video. Under 1000 px wide, the tabs and a **LAND** button move to a bar
at the bottom of the screen. On Setup it appears while the drone is armed, a
mission runs or the link has gone stale.

**Disabled on the ground.** When the flight controller reports (heartbeat less
than 2 s old) that it is disarmed and no mission is starting or running, the
button is greyed out (*drone disarmed: nothing to land*), and the backend would
send nothing anyway. LAND would do
nothing there, and ArduCopter does not arm in LAND, so it would only block the
next flight until the mode switch is flipped. With a stale heartbeat the state
is unknown, and LAND is sent. During a mission start-up LAND is always sent, so
the mission is stopped.

**Cancelling an emergency landing.** While the flight controller is in LAND
because of this button, a banner under the top bar offers a way back:

| Drone | Banner | Cancel switches to |
|---|---|---|
| In the air (armed) | red: *Emergency landing* · **Cancel landing**, then **Confirm** within 4 s | A mode that holds altitude by itself: the mode before the landing if it was ALT_HOLD, LOITER, POSHOLD or FLOWHOLD, otherwise LOITER, and ALT_HOLD if LOITER is refused (no position estimate). Never STABILIZE, where a low throttle stick would drop the drone. Centre the throttle stick first. |
| On the ground (disarmed) | amber: *On the ground, still in LAND* · one click, or hide it | The mode before the landing if it was STABILIZE, ACRO or one of the above, otherwise STABILIZE |

The mission stays stopped after a cancel; the radio flies the drone from there.
The banner also disappears when the mode leaves LAND some other way, e.g. the
radio's mode switch. The *LANDING* label only shows while the drone is armed and
in LAND.

---

## Drones

**Setup › Drones** lists the aircraft that share the stack. The 3.5″ and 2.2″
cinewhoops are there to start with.
- **Use one:** click it. Flights then use its values, and the camera reopens at
  its calibration's size.
- **Add, edit, delete:** with the buttons on each row. A drone in use cannot be
  edited or deleted during a mission. Deleting the one in use keeps its values
  until you pick another.

| Field | Passed as | What it is (the (i) next to each field explains more) |
|---|---|---|
| Name | — | Only the dashboard uses it. |
| Airframe | `--airframe` | A label written into every flight log so the drones' logs stay apart. The stack does not tune itself from it. No spaces. |
| Camera calibration file | `--intrinsics` | The JSON from `tools/calibrate_camera.py` (calibrated through the whole video path): lens model, `fx fy cx cy`, distortion `k1`–`k4`, `width_px` × `height_px`, `tilt_up_deg`, boresight. Relative to the drone_agent folder; files found there are suggested, and the form checks the file as you type. |
| Altitude limit | `--alt-max` | The ceiling the stack enforces, 0.5–3 m. Size it to the room. |
| Forward MT-15 fitted | `--forward-rf` | On for a drone with the forward rangefinder. |
| Notes | — | Free text. |

The profiles are stored in `backend/settings.json`.

---

## Parameters

**Params** reads the flight controller's own parameter table, shows what each
one means, and writes changes back. It talks to the same MAVLink hub everything
else uses; it never goes through the LLM or the planner.

**Reading.** *Read from drone* asks for the whole table. It is slow — around
1100 parameters down an ELRS link — so a bar shows the progress and it can be
stopped. UDP loses messages, and a table with silent holes in it is worse than
no table, so the gaps are found from each message's own index and asked for
again individually until the table is whole. If some never arrive the panel
says *INCOMPLETE* and names how many; reading again fills them in. Telemetry
stream requests pause while a read runs, and a read is refused during a
mission: the mission is flying on that link.

**Finding a parameter.** The left column lists the firmware's own sections by
name prefix. The search box matches names and descriptions, so *vibration* or
*rangefinder* finds the relevant rows. Click a name to open it: the full
description, the options behind the number, the documented range, the type, and
whether it needs a reboot.

**Editing.** A parameter with named options gets a dropdown; a bitmask gets one
chip per bit; everything else is a box. A row that differs from the drone turns
orange and shows `old → new` with a revert button. Values are compared as
32-bit floats, which is what the wire carries, so `0.105` read back as
`0.10499999672` is not a change. An integer parameter refuses a fractional
value, and while any box holds something its parameter cannot take, nothing is
written at all — writing the rest and leaving the bad one behind is the quiet
kind of mistake.

**Writing.** Two clicks, like Arm: *Review* lists exactly what would change,
then *Write N to the drone* sends it. Each parameter is written on its own and
confirmed by the flight controller's own `PARAM_VALUE` echo, compared against
what was asked for. ArduPilot answers with what it actually stored, so a value
outside a parameter's own limits comes back clamped and is reported as **not**
written, with the value it kept. Writes are refused while the drone is armed,
while a mission is running, and when it is not known whether the drone is armed.

**Backups.** Every write saves the whole table to
`backend/param_backups/before_<timestamp>.param` first. To undo one, open
*Automatic backups*, compare it, and write the differences back. The last 40 are
kept.

**Files.** *Save all to a file* downloads the table in the `NAME,VALUE` format
Mission Planner writes, which is the format of this project's own `.param`
files. *Compare a file…* reads one and stages its differences — it never writes
directly, so a file and a hand-typed value go through the same confirmation. It
reports what matched, what is not on this flight controller, and any line it
could not read.

**Descriptions.** Built in are the parameters this aircraft is tuned on: the
EKF3 sources, optical flow, rangefinders, the inertial sensors, the attitude and
position loops, the fence, the failsafes, motors and battery. Everything else
shows its group and value. For the firmware's own description of all ~1100,
point **Setup › Flight stack › Parameter descriptions** at the `apm.pdef.xml`
that came with the firmware. Nothing is ever downloaded.

## Cameras per operating system

The OS is detected automatically: from the backend, which is the computer the
camera is plugged into, and from the browser as a fallback. You can override it
in Setup.

| OS | Camera numbering | Names |
|---|---|---|
| macOS | OpenCV's AVFoundation index | Not matched to numbers. macOS lists its cameras (`system_profiler`) in a different order, and an iPhone used as a Continuity Camera takes a number too. Press **Probe** and pick by picture. |
| Linux | N of `/dev/videoN`. USB cards make two nodes; the second is metadata and greyed out. | `/sys/class/video4linux` |
| Windows | DirectShow index | not available. Use the preview. |

**Probe** opens every camera and shows a picture from each, with its size.

On macOS, an iPhone nearby can appear as a camera and move the capture card to
another number between sessions. Check the picture before each flight. You can
also turn off *Continuity Camera* on the iPhone (Settings › General › AirPlay &
Continuity).

The camera opens at the size in the intrinsics file. If the card gives another
size, Setup says so; the stack would refuse to fly anyway.

## Voice instructions

The microphone fills the instruction box. You still press Plan, then Approve.

The backend's speech-to-text is used when available:
- [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) running locally:
  `pip install faster-whisper`, model set in Setup › Voice;
- or any OpenAI-compatible `/v1/audio/transcriptions` server.

Otherwise the browser's own speech recognition is used. In Chrome that sends
audio to an online service, so it is not local.

---

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/system` | Backend OS, simulator flag, drone_agent found, voice engine |
| GET | `/api/stack/check?refresh=` | Can the stack's Python import what `run_mission.py` needs? |
| GET/PUT | `/api/settings` | Settings (saved to `backend/settings.json`; the API key is never sent back) |
| POST | `/api/llm/test` | `GET {url}/models` and a one-word chat |
| POST | `/api/plan` | Instruction → checked plan, waiting for approval |
| POST | `/api/mission/approve` · `/reject` · `/abort` | Operator decisions |
| GET | `/api/mission` | Mission state and checklist |
| POST | `/api/emergency/land` | LAND straight to the flight controller (`skipped` when disarmed with no mission) |
| POST | `/api/emergency/cancel` | Leave LAND after an emergency landing (409 if the FC is not in LAND) |
| POST | `/api/arm` · `/api/disarm` | Not forced; 409 during a mission, 422 with the FC's reason if refused |
| GET/POST | `/api/drones` | List (with each calibration file checked) · add a drone |
| PUT/DELETE | `/api/drones/{id}` | Edit · delete a drone |
| POST | `/api/drones/{id}/select` | Fly with this drone |
| GET | `/api/intrinsics/check?file=` | Size, model and tilt of a calibration file (never its contents) |
| GET | `/api/quick` | Quick missions and whether each is available |
| POST | `/api/quick/{id}` | Start one (409 with the reason if it cannot) |
| GET | `/api/telemetry` | Latest telemetry |
| GET | `/api/params` | The table as last heard from the drone, with group, description, unit, range and options |
| POST | `/api/params/read` · `/cancel` | Start · stop a read (409 during a mission) |
| POST | `/api/params/write` | Write named parameters, each confirmed by the FC's echo. 200 with a per-parameter `results` even when all were refused; 409 only when the aircraft itself refuses the request (armed, mission, no link, nothing read) |
| GET | `/api/params/export` | The table as a `.param` file |
| POST | `/api/params/compare` | What a `.param` file would change (writes nothing) |
| GET | `/api/params/backups` · `/{name}` | The automatic pre-write backups · what one would change |
| GET | `/api/cameras?os=&probe=` | Camera discovery |
| POST | `/api/camera/select` | Open a camera (`index` or `null`) |
| GET | `/api/camera/stream.mjpg` · `/snapshot.jpg` | Live video |
| GET/POST | `/api/voice/status` · `/api/voice/transcribe` | Speech to text |
| WS | `/ws` | Live: telemetry (5 Hz), camera, mission, detections, log |

## Where to extend

| Integration point | File |
|---|---|
| LLM test and planning | `backend/app/llm.py` |
| drone_agent discovery and import | `backend/app/agent.py` |
| Camera discovery, capture, MJPEG | `backend/app/cameras.py` |
| MAVLink relay, telemetry, arm/disarm, emergency LAND and its cancel, simulator | `backend/app/mavlink_link.py` |
| Parameter read, verified write, `.param` files, backups | `backend/app/params.py` |
| What a parameter means: groups, units, options, `apm.pdef.xml` | `backend/app/params_meta.py` |
| Drone profiles and calibration files | `backend/app/drones.py` |
| Quick missions | `backend/app/quick.py` |
| Mission execution and progress | `backend/app/mission.py`, `backend/mission_runner.py` |
| Speech to text | `backend/app/voice.py` |
| Live state in the UI | `frontend/src/context/DroneContext.jsx` |
| Design tokens | `frontend/src/styles/theme.css` |

## Security

There is no login. Anyone who can open the page can plan, fly and land the
drone. `start.sh` therefore listens on `127.0.0.1` only. Use `HOST=0.0.0.0` only
on a network you trust.

## What was tested

These were tested on Linux:
- **Simulator mode, end to end:** plan → approve → takeoff → search → face →
  approach → land; the emergency landing mid-mission; the views at desktop,
  tablet and phone widths.
- **Live code path:** against `drone_agent` 0.40.0, with a fake OpenAI-compatible
  LLM and a fake ArduCopter sending MAVLink to UDP 14550.
  - Telemetry parsing and the LLM test both worked.
  - The plan from the real planner was replayed through `run_mission.py`.
  - The stack connected through the relay.
  - The emergency LAND switched the flight controller to LAND and was confirmed.
  - Emergency landing against the fake ArduCopter (disarmed, armed, and without
    a position estimate):
    - nothing sent while disarmed on the ground;
    - LAND and a cancel to LOITER in the air;
    - land again, touchdown, restore the mode on the ground;
    - LOITER refused, so ALT_HOLD;
    - LAND still sent with a stale heartbeat;
    - during a real `run_mission.py` start-up: the stack was interrupted, and the
      mode was restored afterwards.
  - Arming against the fake ArduCopter:
    - arm and disarm on the ground;
    - a pre-arm refusal shown with the FC's text;
    - LAND switched to STABILIZE before arming;
    - disarm refused in the air;
    - the arm check, including an emergency land during it.
  - Quick missions through the real `run_mission.py`: the stack's planner accepted
    the fixed plan, and the flight log names it `quick mission (no LLM)`. The fake
    FC has no position estimate, so the stack then stopped at its pre-flight
    check, as it should.
- **Simulator:**
  - drone profiles (validation, add, edit, use, delete) and calibration checks;
  - arming and the simulated `DISARM_DELAY`;
  - all three quick missions to completion.

- **Parameters, against a fake ArduCopter that misbehaves on purpose**
  (`testtools/test_params.py` with `fake_fc.py`, 24 checks, all passing):
  - a 420-parameter table read complete while every 7th `PARAM_VALUE` is
    thrown away — the holes are found and asked for again;
  - a write confirmed by the flight controller's echo, old and new value;
  - a value the FC clamps reported as **not** written, with what it stored;
  - a `PARAM_SET` the FC never answers reported as unconfirmed, after a bounded
    number of attempts;
  - a fractional value into a `uint8` refused before anything is sent;
  - writes refused while armed;
  - a backup per write, and comparing it proposes exactly the undo;
  - the exported file holding all 420 in `NAME,VALUE` form.
- **Parameters in a browser** (Playwright, 24 checks, all passing): floats shown
  as `0.105` rather than their 32-bit tail and not flagged as changed; groups
  and search; a row opened for its options and type; dropdowns for named
  options and chips for bitmask bits; a bad value blocking the write and naming
  itself; review-then-write; the written state read back; the layout and the
  staged-changes bar at phone width.

Not yet tested:
- the real drone, including the Params tab against the real flight controller;
- a real capture card through the dashboard;
- the microphone in a browser;
- macOS and Windows.
