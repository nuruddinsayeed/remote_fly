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

## Configure flight controller

**Configure** is a friendlier way to reach the parameters that set an aircraft
up. It is not a second way to change them: every control stages a value, and
the bar at the bottom writes it through the same path as the Params tab —
backed up first, confirmed by the flight controller's own echo, refused while
armed. **Every control shows the parameter it writes**, next to the label, so
a friendly name never hides what is actually changing.

**It follows the firmware, not a fixed spelling.** ArduPilot renames
parameters between releases: 4.7 turned `PSC_POSZ_P` into `PSC_D_POS_P`,
`PSC_VELXY_*` into `PSC_NE_VEL_*`, `RTL_ALT` into `RTL_ALT_M`,
`PILOT_SPEED_UP` into `PILOT_SPD_UP` and `WPNAV_SPEED` into `WPNAV_SPD`. Each
page here is written against a *setting*, and every spelling that setting has
had is listed in `components/config/paramNames.js`; at runtime the first one
the aircraft actually reports wins, and the field shows that name. It works in
both directions, so the same page serves a 4.6 board and a 4.7 one. A setting
that is genuinely absent says so quietly and names the spellings it looked
for — adding a newly renamed parameter is one line in that file.

Sections down the left:

- **Frame type** — `FRAME_CLASS` and `FRAME_TYPE`, as pictures. The diagrams
  are generated from ArduPilot's own motor table (`AP_MotorsMatrix.cpp`): each
  motor at its real angle from the nose, numbered as the firmware numbers it,
  with an arrow for which way its propeller turns. Nothing is traced from a
  screenshot, so frames nobody has drawn still come out right.
- **Motors** — ESC protocol, bidirectional DShot, and the `SERVOn_FUNCTION`
  table with its live output values. **Motor test** spins one motor at a time,
  behind a propellers-off confirmation; throttle is clamped to 25% and eight
  seconds here, whatever is asked for. **Guided mapping** spins each motor in
  turn, you click the propeller that actually moved, and the correct
  `SERVOn_FUNCTION` set is worked out and staged — no wire tracing. The
  arithmetic is in `components/config/motors.js` and is unit-tested.
  Note that a motor test arms the motors and turns off the throttle, GCS and
  estimator failsafes while it runs: that is ArduPilot's behaviour, and the
  page says so. The backend records that a test was asked for, so the
  dashboard can tell its own bench test apart from an aircraft arming to fly —
  without that it hid the test controls and told the operator to disarm the
  thing its own Spin button had just armed. Arming for real still blocks the
  test, and still raises the emergency-landing button; a motor test does
  neither.
- **Motor direction** — ArduPilot can reverse a motor the way Betaflight does,
  with no rewiring: `SERVO_BLH_RVMASK` is a bitmask of channels whose ESCs are
  told to run backwards, sent over DShot at startup. The bits are output
  channels rather than motor numbers, so the rows here are motors, each
  resolved through `SERVOn_FUNCTION` to the channel that actually drives it —
  on a board where motor 1 sits on CH3, ticking motor 1 sets bit 2. Each row
  shows the direction the frame expects and what a tick would change it to,
  with a Spin button to check. Two conditions, both stated on the page:
  `MOT_PWM_TYPE` must be DShot (ArduPilot ANDs the mask with the digital
  outputs), and the board has to be rebooted, because the command only goes
  out at boot.
- **ESC passthrough** — the fallback when the ESCs are not on DShot:
  `SERVO_BLH_AUTO`, `SERVO_BLH_MASK` and `SERVO_BLH_PORT` bridge them to
  BLHeliSuite, ESC Configurator or AM32 over USB so direction can be set in
  the ESC itself.
- **RC input** — live channel bars, the six flight-mode slots with the band
  each one answers to, and `RCn_OPTION` for the auxiliary switches.
  `RC_CHANNELS` is streamed only while this page is open; on an ELRS link it
  is not worth the bandwidth otherwise.
- **Ports** — every `SERIALn` with protocol, baud and options. A port set to
  MAVLink is tagged with its MAVLink channel number, and on 4.7 and later it
  also gets `MAVn_OPTIONS`, where the MAVLink-specific bits moved. Thirteen
  port-option bits times eight ports is not what anyone opens this page to
  read, so each set folds behind a button showing how many bits are set.

  Two of those bits are flagged in red, because they do more than their names
  suggest. ArduPilot chooses which links may receive a status message in
  `GCS::statustext_send_channel_mask()`: `(active | streaming)`, minus private
  links, minus unicast ones. A link counts as active as soon as any MAVLink
  message arrives on it, and the dashboard sends a GCS heartbeat every second,
  so its link always qualifies — which leaves exactly two ways to be cut out.
  `MAVn_OPTIONS` bit 1, "don't forward MAVLink", marks the channel private
  (`SERIALn_OPTIONS` bit 10 before 4.7); bit 4 is unicast. Either one stops
  every mode change and every pre-arm reason reaching the dashboard, silently,
  while telemetry, commands and parameter reads carry on working normally.
  The page says so and offers to clear the bit, leaving the others alone.
- **Auto tuning** — propeller diameter, cell count and chemistry produce a
  starting tune the way ArduPilot's tuning guide derives one. It previews the
  changes before staging them. It is a first-hover set, not a tune: fly it,
  then use AUTOTUNE.
- **EKF** — all three `EK3_SRCn` source sets, the noise and gate settings, with
  the firmware's own option names and every parameter named.
- **Fail safe** — radio and ground-station failsafes, battery monitor and
  thresholds, RTL, fence and arming checks.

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

**Bitmasks.** A bitmask parameter shows a checkbox per bit under its row,
always, and the number stays editable beside them. Tick a box and the number
changes; type a number and the boxes follow. They are two views of one value,
so they cannot disagree.

**Descriptions.** Every row has an ⓘ that opens the parameter's description,
its options, its range and its type, with a link to ArduPilot's own
documentation for it.

Built in are the parameters this aircraft is tuned on: the EKF3 sources,
optical flow, rangefinders, the inertial sensors, the attitude and position
loops, the fence, the failsafes, motors and battery. For every other
parameter — about 1150 of the 1271 on a 4.7 board — press **Get descriptions**
in Parameter files. The backend downloads ArduPilot's own definitions and
keeps them, so it is the computer running the dashboard that needs the
internet, not the drone, and it is done once:

1. `firmware.ardupilot.org/<vehicle>/stable-<version>/<board>/apm.pdef.xml.gz`,
   which is the exact build on the aircraft — the board and version come from
   its boot banner;
2. failing that, `autotest.ardupilot.org/Parameters/<vehicle>/apm.pdef.json.xz`.

Where ArduPilot's text and the built-in note differ, both are shown: the
firmware's description first, then what the parameter means on this aircraft.
A file can also be named by hand in **Setup › Flight stack › Parameter
descriptions**, which takes precedence; `.xml`, `.json`, `.gz` and `.xz` all
work.

---

## Logs

**Logs** fetches the flight controller's own `.bin` dataflash logs — the IMU,
estimator and vibration data the ground-station log does not carry, and what
the analysis tools in `drone_agent/tools/` read.

**It is slow, and the tab says so.** A log arrives 90 bytes per message over
the same ELRS link the aircraft flies on. Measured rate and a time estimate
are on screen from the first seconds; for a whole flight's log the SD card is
faster, and short logs are fine over the air.

**Stopping and resuming.** A transfer can be stopped at any point and what
arrived is kept. Fetching the same log again carries on from the gaps.

**Lost messages.** Each `LOG_DATA` says which offset it carries, so the gaps
are known exactly. When the stream goes quiet the transfer asks again from the
first gap onwards — ArduPilot keeps one pending transfer at a time, so asking
for several ranges at once would leave only the last one in effect. Each pass
recovers most of what the previous one lost. A log is only called complete
when every byte is present: a `.bin` with a hole in it is a corrupt log, not a
short one.

**Where they go.** `backend/logs/<board>_<id>_<date>.bin` on the computer
running the backend, with a Save button to pull one into the browser.

**Erasing** is two clicks and is refused while the drone is armed, as
downloading is.

**The live log panel is a different thing.** The panel beside the video on the
Flight tab carries what is happening now, including everything the flight
controller says about itself — mode changes, the reason an arming was refused
— under the `FC` filter. Those are MAVLink `STATUSTEXT` messages, and
ArduPilot will not send them to a link it has been told to treat as private or
unicast. When none have arrived since the link came up, the dashboard reads
the `MAVn_OPTIONS` and `SERIALn_OPTIONS` parameters by name, works out which
bit is responsible, and says so in the panel instead of simply looking empty.
See the **Ports** notes under *Configure flight controller* for the two bits
and why they do it.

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
| POST | `/api/params/descriptions` | Download ArduPilot's own parameter definitions for the connected firmware |
| GET | `/api/logs/fc` | The flight controller's log list, the transfer in progress, and the logs already fetched |
| POST | `/api/logs/fc/refresh` | Ask the flight controller for its log list |
| POST | `/api/logs/fc/{id}/download` · `/cancel` | Start · stop fetching one log (what arrived is kept) |
| POST | `/api/logs/fc/erase` | Erase every log on the flight controller (refused while armed) |
| GET | `/api/logs/files/{name}` | A fetched log, for the browser to save |
| POST | `/api/config/motor_test` · `/stop` | Spin one motor by its frame test-order number; refused while armed or without a propellers-off confirmation, throttle and duration clamped |
| POST | `/api/config/rc_stream` | Start or stop RC_CHANNELS and SERVO_OUTPUT_RAW |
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
| What a parameter means: groups, units, options, `apm.pdef` and its download | `backend/app/params_meta.py` |
| Flight-controller log list, download with gap-filling, erase | `backend/app/logs.py` |
| Frame layouts from ArduPilot's motor table, motor mapping arithmetic | `frontend/src/components/config/frames.js`, `motors.js` |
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

- **Motor direction and the quiet link** (`testtools/test_quiet.py`, 37 unit
  checks; `testtools/test_quiet_live.py`, 15 over a real MAVLink socket;
  `shots/direction.js`, 21 in a browser; `shots/quietbanner.js`, 8 — all
  passing):
  - which `MAVn_OPTIONS` and `SERIALn_OPTIONS` bits silence `STATUSTEXT`, and
    which neighbouring bits must not be mistaken for them (`SERIALn` bit 1 is
    InvertTX, bit 4 a pull-down — neither is ours);
  - clearing a bit leaves every other bit in the word untouched;
  - the backend and frontend copies of that table agree, checked by reading
    both;
  - a flight controller that never sends a `STATUSTEXT` — heartbeats,
    telemetry and command acks all normal — is noticed after the window,
    the option parameters are fetched by name without a full table read, and
    `MAV2_OPTIONS = 2` is named as the reason, in the Logs panel and on the
    Ports page;
  - one message from the board drops the accusation again, since the bits are
    then evidently set on some other link;
  - reversing motor 1 on a board where motor 1 sits on CH3 sets bit 2 of
    `SERVO_BLH_RVMASK`, not bit 0 — written and read back from the flight
    controller;
  - the Motor direction section sits after Motor test, names the parameter it
    writes, and says a reboot is needed; ESC passthrough is offered behind a
    propellers-off warning.

Not yet tested:
- motor reversal against real ESCs: `SERVO_BLH_RVMASK` is written, read back
  and shown correctly, but whether a given ESC honours the DShot reverse
  command has only been checked against the fake flight controller;
- the real drone, including the Params tab against the real flight controller;
- a real capture card through the dashboard;
- the microphone in a browser;
- macOS and Windows.
