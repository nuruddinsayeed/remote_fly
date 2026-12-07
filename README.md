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
   `run_mission.py`. MAVLink arrives on UDP 14550. (On the bench you can use a
   USB cable instead — see [Over a wire](#over-a-wire). The radio stays the
   default; the wire is only used if you ask for it.)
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

### Over a wire

On the bench a USB cable is far quicker than the radio: parameter reads and log
downloads finish in a fraction of the time, because ELRS has a few hundred
kilobits per second to give and a cable has megabits.

The radio stays the default. The dashboard listens on UDP 14550 at start-up and
connects to whatever appears there on its own, exactly as before — a wire is
used only when you pick a port in **Setup → Connection** and press **Connect
over the wire**. **Disconnect, back to the radio** returns. The ports listed
are the ones on the machine running the *backend*, which is the machine the
cable is plugged into, not necessarily the one with the browser open.

A few things worth knowing:

- **Baud only matters on an adapter.** 921600 is the default, and the fastest
  baud ArduPilot offers, but the flight controller's own USB socket is a
  CDC-ACM device: there is no UART behind it, so the rate is ignored and the
  link runs at USB speed whatever you pick. The setting matters when you wire a
  USB-to-serial adapter to one of the board's own UARTs (TELEM1, TELEM2), where
  it has to match that port's `SERIALn_BAUD`.
- **The names move.** On Linux a board can come up as `/dev/ttyACM0` today and
  `/dev/ttyACM1` tomorrow. The list shows `/dev/serial/by-id/...` where it
  exists, which stays the same across replugging; choose *Other — type the
  path* to enter one by hand.
- **Not in the air.** Switching the link is refused while the drone is armed or
  a mission is running: it drops telemetry and your view of the aircraft at the
  one moment both matter, and no cable reaches a drone that is flying anyway.
- **Nothing is carried over.** On a switch the dashboard forgets the board it
  was talking to — version, parameters, the lot — and learns it again from the
  new link, so what you see on screen is always what is on the other end of
  the cable.
- **A cable that goes away falls back by itself.** Unplug it and the backend
  returns to UDP rather than sitting there with a dead port.
- Needs `pyserial`, which is in `backend/requirements.txt`.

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

Sections down the left, roughly the order a drone is set up in — what it is,
how it is wired, what its sensors read, what flies it, then tuning and the
things that catch a flight going wrong:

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
- **Checked against ArduPilot's own tool.** The same flight log read by both
  gives the same numbers: at 317 Hz on gyro 1's Y axis, post-filter, their
  Filter Review reads −91.87 dB and this reads −91.99 dB, the difference
  being windowing rather than arithmetic.

- **Motor direction** — with **Guided reverse**, the frame diagram itself is
  the control: click a propeller and it flips, and the arrow redraws to show
  which way that motor will really turn. The table beside it does the same
  thing by motor number. ArduPilot can reverse a motor the way Betaflight does,
  with no rewiring: `SERVO_BLH_RVMASK` is a bitmask of channels whose ESCs are
  told to run backwards, sent over DShot at startup. The bits are output
  channels rather than motor numbers, so the rows here are motors, each
  resolved through `SERVOn_FUNCTION` to the channel that actually drives it —
  on a board where motor 1 sits on CH3, ticking motor 1 sets bit 2. Each row
  shows the direction the frame expects and what a tick would change it to,
  with a Spin button to check. Two conditions, both stated on the page:
  `MOT_PWM_TYPE` must be DShot (ArduPilot ANDs the mask with the digital
  outputs), and the board has to be rebooted, because the command only goes
  out at boot. Staging a change raises a reminder saying exactly that, and
  **REBOOT** is in the top bar next to the arm switch.
- **ESC passthrough** — the fallback when the ESCs are not on DShot:
  `SERVO_BLH_AUTO`, `SERVO_BLH_MASK` and `SERVO_BLH_PORT` bridge them to
  BLHeliSuite, ESC Configurator or AM32 over USB so direction can be set in
  the ESC itself.
- **Accelerometer** — board orientation first, then the two calibrations,
  then the sensors themselves.

  **`AHRS_ORIENTATION` can be measured rather than guessed.** It says how the
  flight controller is mounted in the frame, every attitude the drone reports
  is turned by it, and a wrong value makes the accelerometer calibration, the
  compass and the EKF wrong together — yet on a finished drone there is no way
  to check it by eye. So **Measure it** asks for the drone in two or three
  known attitudes and works out which rotation explains all of them. The
  readings are already in body frame — ArduPilot applies the orientation
  inside `AP_InertialSensor` before anything sees them — so a board whose
  orientation is right reads one g straight down its body z when the drone is
  level, and a board whose orientation is wrong puts that g on the wrong axis
  by exactly the rotation that is missing. Every one of ArduPilot's 44
  orientations is scored, and the best fit wins.

  The 44 matrices are not transcribed. ArduPilot writes each rotation out by
  hand in `Vector3::rotate()`, and all 41 of those cases that can be evaluated
  reproduce `from_euler(roll, pitch, yaw)` of their own name exactly, to 1e-9;
  `testtools/gen_rotations.py` derives the matrices straight from that C++ and
  `test_rotations.mjs` checks the app's table against them. The detector is
  then run against a simulated board in all 44 orientations, with hand-held
  noise, and finds every one.

  Two pairs of those rotations are the same rotation under different names
  (`rotations.h` says so in a comment), and `NONE` and `PITCH_7` are 7° apart,
  which no pair of hands can tell apart. Where several fit equally well the
  one already set wins — there is no sense talking someone into a change that
  measures the same — and the page names the alternatives rather than hiding
  them. A drone that was never actually moved gets no answer at all.

  **Calibrate level** trims where the drone stands now. **Calibrate
  accelerometer** is the six-position run, and it is a conversation rather
  than a command: the board asks for each position in turn and waits, so the
  page draws the drone in the position being asked for and confirms only when
  you say it is there. The drawings are one 3D model of an FPV quad, rotated
  by the pose and dropped onto the ground, projected the same way every time.

  Each of the six attitudes is written down twice — the world-down direction
  in body axes, which the detector scores against, and the roll/pitch/yaw the
  drawing turns the quad by — and `test_rotations.mjs` checks the pair against
  each other: turning a pose by its rotation has to put its own down vector
  straight down. That check exists because the first build of this page kept
  its own copy of the rotations, got the sign of the pitch backwards (positive
  pitch is nose *up* in ArduPilot's convention), and so drew nose up for nose
  down and the other way round. Nothing in the arithmetic noticed — the
  detector never reads the rotation — but the picture was telling the operator
  to hold the drone the opposite way to the one the flight controller was
  waiting for.

  Below that, one tab per IMU with live accelerometer and gyroscope traces and
  what the parameters say about that sensor — whether the EKF uses it, whether
  it has ever been calibrated, at what temperature, and its offsets and scale.
- **Compass** — one tab per compass with a live field trace and its offsets,
  and a guided calibration that reports progress, state and fitness for each
  compass separately as `MAG_CAL_PROGRESS` and `MAG_CAL_REPORT` come in.
  Fitness is the number worth reading afterwards: under about 15 is good, over
  30 usually means something magnetic or current-carrying is too close to the
  sensor, and no amount of turning will fix that. The live field strength is
  checked against the 250–650 mGauss the Earth's field actually is, which is
  the quickest way to spot a compass sitting inside something else's field.

  Both pages ask the flight controller for `RAW_IMU`, `SCALED_IMU2` and
  `SCALED_IMU3` only while they are open, the way the RC page asks for
  `RC_CHANNELS`; on an ELRS link three messages at 10 Hz is real bandwidth. A
  reading older than three seconds is dropped rather than shown, because the
  board keeps sending for a moment after it is told to stop and those last
  messages would otherwise sit on screen for ever.

  One limit, stated rather than papered over: this dashboard parses with
  pymavlink's 1.0 dialect, which drops MAVLink 2 extension fields even out of
  a MAVLink 2 frame. The core fields — acceleration, rotation rate, field
  strength, calibration fitness and offsets — all arrive. Sensor temperature
  and the orientation a compass calibration settled on do not, so neither is
  shown. `INS_ACCn_CALTEMP`, which is the temperature actually worth comparing
  anything against, is in the parameter table and is.
- **RC input** — live channel bars, the six flight-mode slots with the band
  each one answers to, and `RCn_OPTION` for the auxiliary switches.
  `RC_CHANNELS` is streamed only while this page is open; on an ELRS link it
  is not worth the bandwidth otherwise.
- **Ports** — every `SERIALn` with protocol, baud and options. A port set to
  MAVLink is tagged with its MAVLink channel number, and on 4.7 and later it
  also gets `MAVn_OPTIONS`, where the MAVLink-specific bits moved.

  **"Don't forward MAVLink" raises no warning here.** It is `MAVn_OPTIONS`
  bit 1, it marks the link private, and on the dashboard's own telemetry link
  it is what stops mode changes and pre-arm failures ever reaching the screen.
  On a port carrying optical flow, a rangefinder or external vision it is the
  correct setting and usually the required one — and this page has no way to
  tell which port is which. So it names the bit and says nothing more. The one
  place that still speaks up is the log panel, and only once it has evidence:
  no status message has arrived for long enough that something is wrong, which
  is when `statustext_suspects()` names the parameter responsible.

  **The channel numbers count SERIAL0.** ArduPilot hands out MAV1, MAV2 and so
  on across every serial port in order, and SERIAL0 — the USB console — is
  MAVLink by default, so it takes MAV1 and the first port in this list is
  usually MAV2. This page used to start counting at SERIAL1 and so named every
  MAVLink channel one too low: on a MicoAir743v2 it called the telemetry link
  MAV2 when the board, and MicoAir's own configurator, call it MAV3. That
  matters beyond a label, because it is `MAVn_OPTIONS` the quiet-link warning
  below points at. It is right now, and the page says where MAV1 went. Thirteen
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

## Rebooting the flight controller

**REBOOT** sits in the top bar beside the arm switch. A good share of
ArduPilot's parameters are read once at startup and do nothing at all until
the board restarts — the notch filters, the ESC protocol, the reversed-motor
mask, everything the parameter list marks REBOOT — so writing one and flying
on is a reliable way to spend an afternoon wondering why nothing changed.

It takes two clicks, and is refused while armed or while a mission is running.
The board never acknowledges the command (it is gone before an ack could be
sent), so the dashboard watches for the heartbeat to drop and come back rather
than waiting for an answer, and says so if it does not return within 30 s.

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

**Descriptions arrive by themselves.** As soon as the first read finishes the
backend fetches ArduPilot's definitions for the firmware that is actually
connected — the units, the option names, which parameters need a reboot. It
happens once per session, on its own thread, and the list is complete and
usable without it, so a slow or absent internet connection costs nothing but
the descriptions.

**When the list changes shape.** Writing an enable-style parameter makes
ArduPilot grow a whole subtree that did not exist a moment ago —
`INS_HNTC2_ENABLE` brings eight new parameters with it — or take one away.
The list on screen then has holes in it, or rows for parameters the aircraft
no longer has, and nothing in the MAVLink protocol announces either. What does
change is the parameter count, which rides along on every `PARAM_VALUE`, so
after any write that could have moved it the backend reads one parameter by
name, compares the count, and marks the table stale. A banner on both Params
and Configure then offers the re-read. Rebooting marks it stale for the same
reason. Ordinary writes skip the check, so a quick tune change stays quick.

**Finding a parameter.** The left column lists the firmware's own sections by
name prefix. The search box matches names and descriptions, so *vibration* or
*rangefinder* finds the relevant rows. Click a name to open it: the full
description, the options behind the number, the documented range, the type, and
whether it needs a reboot.

**Editing.** A parameter with named options gets a dropdown; a bitmask gets one
chip per bit; everything else is a box. A row that differs from the drone takes
the accent colour and shows `old → new` with a revert button. Values are compared as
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

Two pages, on a vertical rail like Configure: **Flight controller logs**, and
**Filter review**.

### Flight controller logs

Fetches the flight controller's own `.bin` dataflash logs — the IMU,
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

### Filter review

Work out the notch filters on the ground instead of flying the aircraft once
per guess. Drop a `.bin` on the page, or pick one already pulled over the
radio. **The log never leaves the browser** — it is parsed and transformed
here, in a Web Worker so a 40 MB log does not freeze the page.

- **Flight data** — roll, pitch, throttle and altitude over the flight, with
  the analysed slice shaded. Drag across it to move the window. A spectrum
  averaged over a takeoff, a hover and a landing is three different aircraft
  smeared together; the useful one is a steady hover, and this is how you find
  it.
- **IMU spectrum** — the gyro as the sensor saw it, as the filters left it,
  and **as a different set of filters would leave it**. That third trace is
  the point of the page: the pre-filter samples multiplied by the frequency
  response of whatever is in the configuration panel, so a setting can be
  changed and judged against this flight's real vibration. Per axis, in dB or
  linear, against Hz or RPM, with the notch centres marked.
- **Filter configuration** — all four harmonic notches and `INS_GYRO_FILTER`,
  under their real parameter names. **Recalculate** redraws every graph on the
  page for the new settings; **Write to the flight controller** sends them
  through the same verified path as any other parameter change, each one read
  back and compared, then reboot to apply.
- **IMU spectrogram** — frequency against time, amplitude as colour, with the
  notch tracking drawn over it. A dynamic notch chases the motors from one
  loop to the next, so each line is **one notch following one motor through
  the flight** — on a quad tracking three harmonics off ESC telemetry that is
  twelve lines, and they wiggle, because the motors do. Drawing them at the
  window's average frequency instead puts a straight line through a sloping
  band, which is indistinguishable from a notch that is missing the noise.
  Coloured by harmonic, with a dark edge so they read over pale heat; the
  colour range follows each flight's own distribution rather than a fixed
  floor. Drag vertically to zoom, with the selection marked the way a
  screenshot tool marks one — everything outside dimmed, a hard
  black-on-white edge, and the range in a chip — because a translucent fill
  is invisible over a plot that is already every colour.

The filter arithmetic is ArduPilot's own, reimplemented from the firmware's
algorithms rather than copied: `NotchFilter::init_with_A_and_Q` and
`calculate_A_and_Q` for the biquads, `HarmonicNotchFilter::update` and
`set_center_frequency` for how harmonics and composite notches are placed, and
`DigitalBiquadFilter::compute_params` for the low-pass. The details that are
easy to miss are the ones that decide whether the estimate is worth anything,
so they are tested: A and Q come from the bandwidth divided by the number of
composite notches; the spread is applied last so the group stays symmetric; a
notch at or above 0.48 of the sample rate is not run at all; and below
`FM_RAT` of the reference the attenuation fades out linearly rather than
switching off. See `lib/dsp.js`, `lib/notch.js` and `testtools/test_dsp.mjs`.

A log needs batch IMU data in it — `INS_LOG_BAT_MASK`, and
`INS_LOG_BAT_OPT` = 4 (`BATCH_OPT_PRE_POST_FILTER`) to record both the raw
gyro and the filtered one. Without any of it there is nothing to transform,
and the page says so rather than drawing an empty chart.

**Telling pre from post is the subtle part**, and getting it wrong is silent.
ArduPilot writes a post-filter batch under `instance + gyro_count`
(`Write_ISBH`), and only when the logging mode is pre-and-post, or
post-plus-sensor-rate — with post-filter logging alone there is no offset and
*every* batch is post-filter. Both numbers come out of the log rather than
being assumed: the gyro count from the distinct `IMU` instances the board
recorded, and the mode from `INS_LOG_BAT_OPT`. Assuming three gyros on a
two-IMU board reads the post-filter batches as a third gyro's raw data and
reports that the log has no post-filter samples at all, which is exactly what
this did before the count was read properly.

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
| GET | `/api/link` | How the drone is reached now, the backend's serial ports, and the baud list |
| POST | `/api/link/serial` | Use a wire: `device` plus optional `baud` (default 921600). 404 if the path is not there, 502 with the reason if it will not open |
| POST | `/api/link/udp` | Back to the radio. Both refuse with 409 while armed, during a mission, or under the simulator |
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
| POST | `/api/config/sensor_stream` | Start or stop RAW_IMU, SCALED_IMU2 and SCALED_IMU3 |
| GET | `/api/config/calibration` | How the calibration in progress is going: kind, state, the position being asked for, progress per compass |
| POST | `/api/config/calibrate/level` · `/accel` | Start a level or a six-position accelerometer calibration (refused while armed) |
| POST | `/api/config/calibrate/accel/position` | Confirm the drone is in the position the board asked for (1–6) |
| POST | `/api/config/calibrate/compass` · `/accept` · `/cancel` | Start a compass calibration, save the offsets it found, or stop it |
| GET | `/api/cameras?os=&probe=` | Camera discovery |
| POST | `/api/camera/select` | Open a camera (`index` or `null`) |
| GET | `/api/camera/stream.mjpg` · `/snapshot.jpg` | Live video |
| GET/POST | `/api/voice/status` · `/api/voice/transcribe` | Speech to text |
| WS | `/ws` | Live: telemetry (5 Hz), camera, mission, detections, log |

## Colour

There are two themes, and the switch is in the top bar. Dark is easier on the
eyes at a desk for an hour at a time; daylight is the one that works outdoors
next to the aircraft, where a dark screen is a mirror. The choice is kept in
`localStorage` and applied by `lib/theme.js` before the first paint, so the
page never flashes the wrong one; before anyone has chosen, it follows the
machine's own preference. `color-scheme` follows too, so dropdowns and
scrollbars match rather than staying stubbornly dark.

Everything comes from the tokens in `styles/theme.css` — there are no
hard-coded colours left in a component stylesheet, which is what makes a
second theme twenty lines of CSS rather than a rewrite. The one exception is
the video surround, which stays near-black in both: that is letterboxing, not
interface.

The palette is built around the Frankfurt University of Applied Sciences blue,
**#2D89CC**. It is kept exactly, as `--accent-deep`, for the brand mark and
the progress bars — anywhere a solid surface carries no text on it.

`--accent`, the colour that does the work, is the same hue and saturation
lifted to 59% lightness: **#51A1DB**. That is not a liberty taken with the
brand, it is what the background forces. `--accent` is text or a thin stroke
on near-black about seventy times in this interface, and at its own lightness
the logo blue reaches only 5.2:1 there — legible, but visibly dimmer than the
rest of the app is tuned for. Lifted, it reads at 7.0:1. On a white page the
correction would go the other way.

Two other colours moved to make room. A blue accent sits 15° from the cyan
that used to mark live data, and those two meet on the same parameter row —
changed-not-yet-written against live-from-the-aircraft — where they would have
read as one colour. So live went to teal **#2DD4BF** and ok to a truer green
**#4ADE80**. The result is a wider palette than before: every pair of colours
is now at least 31° apart, where the closest pair in the old palette (the
orange accent and the amber warning) was 15°.

Charts do not take their colours from the interface. A data series is not a
brand, and the filter review's spectrum borrowing `--accent` for its
post-filter trace is exactly what made a change of brand colour land in the
middle of a measurement. The three traces now have `--series-1/2/3` of their
own, chosen against each other: teal for what the sensor saw, gold for what
the filters left, violet for what a different filter would leave. The closest
pair of those is 86° apart, where the old cyan/green pair was 32°. The three
sensor axes have `--axis-x/y/z` for the same reason.

Everything else — every tint, border and glow that used to be a hard-coded
`rgba(255, 138, 31, …)` — now goes through `--accent-rgb`. Changing the brand
colour again is one line.

In daylight `--accent` goes the other way, down to 38% lightness (**#1D6DA6**,
5.7:1 on white), and `--accent-ink` flips from near-black to white. `--live`,
`--ok` and `--warn` all darken for the same reason: a teal that reads at 10:1
on near-black reads at 1.9:1 on white. The soft tints gain alpha, because a
14% wash that shows on black vanishes on white.

## Type

The interface is a step larger than it was — base 15px, and every size from
10px to 15px moved up one notch — because the old scale put most of this
dashboard at 11.5 to 13px, which is small on a large monitor. The headline
readouts stayed where they were: they were never the problem, and a step up
only made a word like `CONNECTED` overflow its tile.

On a screen wide enough to be sat back from, the whole interface scales:
`zoom` at 1.12 past 2200px and 1.25 past 3000px. `zoom` reflows, where a
transform would only blur, so nothing had to be re-laid-out for the big
monitor. The top bar sheds its least load-bearing pill first as the window
narrows and the live state last; `shots/theme.js` checks no text is clipped
at thirteen widths from 820px to 3840px.

`--text-2` and `--text-3` were both lifted. `--text-4` is new: the faintest
thing that is still text, for placeholders like the group name shown where a
parameter has no description. That was using `--line-2` — a border colour —
and sat at 2:1 against the panel behind it.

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

- **Rebooting and a parameter list that changes shape**
  (`testtools/test_reboot_grow.py`, 23 checks, all passing): the reboot
  command reaches a board that never acknowledges it, the link drops and comes
  back, the board identifies itself again afterwards, and rebooting is refused
  while armed; writing `INS_HNTC2_ENABLE` is noticed through the parameter
  count, the table is marked stale, re-reading picks up the eight new
  parameters, turning it off again is noticed too, and an ordinary write is
  not count-checked at all; the descriptions are fetched after the first read
  with nobody asking for them.

- **The filter arithmetic** (`testtools/test_dsp.mjs`, 47 checks, all
  passing): a pure tone reads its own amplitude in its own bin and nothing
  anywhere else; a constant signal has no spectrum; an impulse transforms
  flat; a 40 dB notch is 40 dB down at its centre and flat at DC; the gyro
  low-pass is 3 dB down at its cutoff; A and Q match ArduPilot's
  `calculate_A_and_Q` worked by hand; double, triple and quintuple notches
  produce two, three and five biquads with their minima at the spread points;
  harmonics at or above 0.48 of the sample rate are dropped; the low-frequency
  fade and cut-off behave as the firmware does; and throttle tracking scales
  by the square root of throttle over the reference.

- **Reading a .bin** (`testtools/test_binlog.mjs`, 56 checks, all passing),
  against a log built by `gen_binlog.py` whose samples are named sine waves,
  so there is an answer to check against rather than a plausible-looking
  picture: the parameters, the attitude trace, the sample rate off the header,
  the pre-filter batches at their own instance and the post-filter ones offset
  by the gyro count, every batch stitched back to its full sample count, and
  each tone at its own frequency and amplitude in both sets. A log with a torn
  block spliced into it loses at most one batch rather than the rest of the
  flight, and a file that is not a log at all comes back empty instead of
  throwing. The gyro count and the logging mode are checked on logs built for
  both shapes — a three-IMU board and a two-IMU one — including the failure
  that this had on real hardware: assuming three gyros on a two-IMU board
  invents a third gyro, reads the post-filter batches as its raw data, and
  reports that the log has no post-filter samples. A post-filter-only log,
  where there is no instance offset at all, is read as post-filter rather
  than pre.

- **The filter review in a browser** (`shots/filter.js`, 40 checks, all
  passing): the vertical rail, a log loaded through the file
  picker, the sample sets and rate read off it, all three spectrum sets with
  their axes, the configuration seeded from the log's own `PARM` records,
  Recalculate disabled until something changes and alive after, the
  spectrogram with its notch tracking and its pre/post and axis toggles (which
  replaced the dropdowns, and the test checks no dropdown came back), and an
  edited bandwidth written to the flight controller and read back from it — with nothing refused, because the
  write set is narrowed to the parameters the aircraft actually reported and
  the rest are named as left out rather than offered and rejected.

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

- **Board orientation, as arithmetic** (`testtools/test_rotations.mjs`, 41
  checks, all passing): every one of ArduPilot's 44 rotation matrices against
  matrices derived from `Vector3::rotate()` itself (`gen_rotations.py` reads
  the C++ and evaluates each hand-written case on the three basis vectors), a
  check that each is a proper rotation, six spot checks a person can verify by
  hand, and then the detector run against a simulated board in all 44
  orientations — found every time, with the parameter already set to something
  else, and with ±0.75 m/s² of hand-held noise. The cases that *should* fail
  are checked too: one attitude is refused outright, readings that are not one
  g are thrown out, and a drone that was never actually moved gets no answer.
  An unrotated board comes back as `NONE` rather than the 7° camera tilt it
  cannot be told apart from, and a board already set to that tilt is not
  talked out of it. Then the six calibration attitudes: each one's rotation
  against its own down vector, the nose actually pointing up for nose up and
  down for nose down, positive roll putting the right arms on the ground, and
  all six being distinct.

- **Both calibrations over a real MAVLink socket** (`testtools/test_calibrate.py`,
  30 checks, all passing), against a fake board that plays ArduPilot's half of
  each conversation — asking for a position every two seconds until the same
  position comes back, climbing a compass run to 100% and then reporting:
  - nothing is streamed until a page asks, and two IMUs and two compasses turn
    up when one does;
  - the accelerometer reads about −1 g on z, the gyro is in rad/s and near
    zero at rest, the field strength is in the right range for the Earth's
    field, and no sensor temperature is invented;
  - a level calibration finishes and is reported as its own kind;
  - all six accelerometer positions are asked for, in order, each confirmed
    before the next, and the run ends saved;
  - an out-of-range position and an out-of-range compass mask are both
    refused;
  - a compass run climbs, reports per compass, finishes with a fitness each,
    says what to do next, accepts the offsets, and can be cancelled.

- **Both themes in a browser** (`shots/theme.js`, 14 checks, all passing): the
  switch flips the theme, the choice is stored and survives a reload,
  `color-scheme` follows, the accent is re-tuned for the new background, and
  daylight is really light while dark is really dark. Then a contrast sweep
  over every piece of text on three views, against whatever is actually
  painted behind it — which is what caught the parameter group labels sitting
  at 2:1 on a border colour.

- **The two calibration pages in a browser** (`shots/calibrate.js`, 30 checks,
  all passing): the rail in its new order; board orientation first, named by
  its parameter; the live traces and the IMU and compass tabs; the orientation
  wizard measuring a board that the fake flight controller really does tip
  into each attitude, and refusing to answer for one that never moved; the
  six-position run clicked through end to end; a compass calibration from
  start to saved offsets; and the sensor stream stopping when the pages are
  left.

- **The wire, over a virtual cable** (`testtools/test_serial.py` with
  `pty_pair.py`, 32 checks, all passing). Two pseudo-terminals wired together
  stand in for the USB lead, with a *different* board on the wire from the one
  on the radio — so "did the link actually move" cannot be answered by a stale
  cache:
  - the backend starts on UDP with nothing clicked, connects to the drone on
    the radio by itself, and offers 921600 as the baud to default to;
  - the wire is accepted, telemetry and parameter reads both run over it, and
    the board that answers is the one actually on the cable;
  - what the old link had said is dropped on the switch rather than carried
    over;
  - the radio can be put back, and the drone on it comes back;
  - a cable pulled mid-session falls back to the radio on its own, with the
    backend still answering;
  - a wire is refused while the drone is armed, in both directions, and the
    refusal says to disarm;
  - a path that does not exist, a file that is not a serial port, no path at
    all, and a baud out of range are each refused with a reason.
- **The Connection panel in a browser** (`testtools/browser/serial.js`, 23 checks, all
  passing), against a real wire: the panel shows the radio at rest, lists the
  backend's ports with their stable names, defaults the baud to 921600,
  connects, reports the wire and its device in both the panel and the top bar,
  and goes back to the radio.

Not yet tested:
- the wire against the real board: the transport is exercised over a virtual
  cable and a fake ArduCopter, but no MicoAir743v2 has been plugged in through
  this panel yet;
- the two calibrations against the real board: the conversations, the
  parameters and the progress are all exercised against a fake ArduCopter that
  follows the firmware's own sequence, but no real accelerometer or compass
  has been calibrated through this page yet;
- motor reversal against real ESCs: `SERVO_BLH_RVMASK` is written, read back
  and shown correctly, but whether a given ESC honours the DShot reverse
  command has only been checked against the fake flight controller;
- the real drone, including the Params tab against the real flight controller;
- a real capture card through the dashboard;
- the microphone in a browser;
- macOS and Windows.
