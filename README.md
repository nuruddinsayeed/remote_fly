# RemoteFly Mission Control

![version](https://img.shields.io/badge/version-1.3.2-2D89CC)
[![changelog](https://img.shields.io/badge/changelog-CHANGELOG.md-555)](CHANGELOG.md)

A web dashboard for flying and setting up an ArduPilot drone with the
`drone_agent` stack. Tell the drone what to do in plain English (typed or
spoken), a local LLM turns it into a plan, you review and approve it, and then
watch the flight with live FPV video, telemetry and logs.

![The Status tab: the drone's live attitude, sensors, battery, link and logs](docs/status.png)

[![Watch the demo video](https://img.youtube.com/vi/ula6TBf8P14/hqdefault.jpg)](https://youtu.be/ula6TBf8P14)

▶️ *Click the thumbnail to watch the demo on YouTube.*

| Mission | Plan review | Configure | Params | Light theme |
|---|---|---|---|---|
| ![](docs/mission.png) | ![](docs/plan-review.png) | ![](docs/configure.png) | ![](docs/params.png) | ![](docs/flight-light.png) |

## Two versions

| | Start it with | What it has | What it needs |
|---|---|---|---|
| **Set up a drone** | [the website](https://nuruddinsayeed.github.io/remote_fly/), or `./start.sh` | Status, Configure, Params and Logs, the arm switch and **Emergency Land**, over USB or the ELRS radio. Everything happens in your browser. | Chrome or Edge on a computer; Python 3.8+ for the radio |
| **With Auto-Flight** | `./start.sh --with-auto-flight` | All of that, and Flight, Mission and Setup. | also Python 3.10+, `drone_agent` and an LLM server |

Both can run at the same time, on different ports, but only one of them can
have the radio.

## What it's for

- **Fly missions by instruction.** *"Find the person and land 2 m in front of
  them"* → plan → approve → fly. Nothing flies until you approve the plan.
- **Quick missions.** Arm check, hover, hover and turn, with no LLM or camera
  needed.
- **Missions with camera.** Find a person, a drone, a chair and more, and land
  1.5 m away. Ready-made plans, no LLM; you approve them like any plan.
- **The drone at a glance.** A live 3D view of how the drone is sitting or
  flying, a flight display with horizon, speed, height and heading, which of
  its sensors are fitted and healthy, battery, radio link, GPS and the log, on
  one screen.
- **Safety first.** An **Emergency Land** button is on every screen, plus an
  arm/disarm switch and a reboot button for the flight controller.
- **Set up the flight controller.** Frame type, motor test and direction,
  calibrations, RC, ports, EKF, failsafes and a starting tune.
- **Parameters and logs.** Read, search, edit and back up every parameter;
  download dataflash logs and tune notch filters from them.
- **Works over ELRS radio or a USB cable**, in dark or light theme, on a
  desktop, tablet or phone.

## ArduPilot configuration

Set up an ArduPilot flight controller step by step, with every control naming
the parameter it writes.

| Guided board orientation | Guided calibration |
|---|---|
| ![Guided board orientation](docs/board-orientation.png) | ![Guided accelerometer calibration](docs/calibration.png) |
| Measures `AHRS_ORIENTATION` from two or three known attitudes instead of guessing it. | Six-position accelerometer, level and compass calibration, showing which way to hold the drone at each step. |

| Guided motor mapping and reversal | Built-in filter review |
|---|---|
| ![Guided motor mapping and reversal](docs/motor-setup.png) | ![Filter review](docs/filter-review.png) |
| Spin each motor, click the one that turned, and the correct motor outputs are worked out. Reverse motors over DShot without rewiring. | Load a flight log to see the gyro spectrum before and after filtering, tune the notch filters, and write the settings straight to the board. |

## Set up a drone

Open **<https://nuruddinsayeed.github.io/remote_fly/>** in Chrome or Edge, on
Windows, Mac or Linux. There is nothing to install. After the first visit it
also opens without internet, and the browser's *Install* button makes an app
of it. Your parameters and logs stay in your browser. It starts in German if
your browser is set to German, otherwise in English; the flag at the top right
switches.

Close QGroundControl / Mission Planner, since only one program can use the
link, and press **Connect** (top right):

- **USB:** plug in the flight controller and press **Choose port**. Many
  flight controllers show two ports: if nothing arrives on one, choose the
  other. An external ELRS module on a USB cable works the same way, at
  460800 baud.
- **Radio:** join the ELRS backpack's Wi-Fi ("ExpressLRS TX Backpack …",
  password "expresslrs") and choose **Radio**. In the ELRS Lua script, *Link
  Mode* has to be MAVLink and *Backpack → Telemetry* WiFi.

A board that restarts, or a cable that is plugged in again, is connected again
by itself. The parameter backups and the fetched logs are kept in your
browser, for this address only: save what you want to keep as a file.

A web page cannot receive the radio's UDP data. A small program,
[remotefly_radio.py](radio/remotefly_radio.py), passes it on. The page gives
it to you, with instructions, when you choose **Radio** for the first time. It
needs nothing but Python 3.8+, and takes orders only from the website it was
downloaded from and from pages that are served by the same computer.

To run it all from this repository instead, with Node 18+ and without a
website:

```bash
git clone git@github.com:nuruddinsayeed/remote_fly.git
cd remote_fly
./start.sh                  # builds the web app on first run, and runs the radio helper
```

Then open <http://localhost:8080>.

## Auto-Flight

Requirements: **Python 3.10+**, **Node 18+**, and for real flights the
`drone_agent` stack and an LLM server (e.g. [Ollama](https://ollama.com)).

```bash
git clone git@github.com:nuruddinsayeed/remote_fly.git
cd remote_fly
pip install -r backend/requirements.txt   # use the same Python env as drone_agent
```

### Try it without a drone

```bash
DRONE_SIM=1 ./start.sh --with-auto-flight      # builds the web app on first run
```

Open <http://localhost:8000>. The simulator provides a test video feed,
telemetry and an example plan, and nothing is sent to a real drone.

### With the drone

```bash
ollama serve                # with gpt-oss:20b (or another model) pulled
./start.sh --with-auto-flight
```

1. Join the ELRS backpack's WiFi (MAVLink on UDP 14550). The dashboard
   connects to the radio by itself.
2. Close QGroundControl / Mission Planner, since only one program can use the link.
3. Open <http://localhost:8000>.

**Connect** (top right) shows the link and lets you disconnect, go back to
the radio, or use a **USB cable on your own computer**. Your browser asks
which port, so this works even when the backend runs on a remote server. It
needs Chrome or Edge, and the page must be on `https` or `localhost`.
**Setup → Connection** still lists the backend machine's own serial ports.

## How to use

Setup, Flight and Mission are in the version with Auto-Flight only.

1. **Setup.** Point *drone_agent folder* at your stack, pick your drone,
   press **Check** for the stack's Python, test the LLM, and **Probe** to
   choose the camera. The camera button on a drone calibrates its lens:
   print the board it offers, hold it in front of the drone's camera, and
   the views, the fit, the check and the `camera_<drone>.json` file are done
   for you. For the camera's tilt, face the drone at a wall, measure two
   heights and click where the wall meets the floor.
   *Always look for* (`person,chair`) is what the camera looks for in every
   mission: the obstacles a move checks for. With drone_agent 0.42 or later
   an instruction can name any other object as well ("approach the
   backpack"), unless *A plan may look for* is set to *Only the classes
   above*, which is how planning worked before 0.42.
   *Approach steps* (drone_agent 0.43 or later) is how the drone closes in on
   a target: the longest step, the most steps and the most travel. A bigger
   step is not faster, it stops to measure less often. Empty fields use the
   stack's own values, and an instruction can name its own ("approach the
   person in 1.5 m steps").
2. **Flight.** Type or speak an instruction and press **Plan**.
3. **Review.** Read the steps, then press **Approve & fly** (or **Reject**).
4. **Watch.** Follow progress on **Mission**, and the drone itself on
   **Status**. An approach step that the stack stopped in flight, because it
   would have ended too close for example, is listed with its reason. Use **Stop mission** to land through the stack, or
   **Emergency Land** to command LAND directly.
5. **Configure / Params / Logs.** Use these on the ground to set up and tune
   the aircraft. Writes are refused while armed.

> ⚠️ There is no login. `start.sh` listens on `127.0.0.1` only. Use
> `HOST=0.0.0.0 ./start.sh --with-auto-flight` only on a network you trust.
> Your radio remains the primary safety device.

## Development

```bash
cd backend  && uvicorn app.main:app --reload       # API on :8000
cd frontend && npm install && npm run dev          # UI on :5173
cd frontend && npm install && npm run dev:web      # the version without the backend
```

Frontend: React 18 + Vite, and three.js for the 3D drone. Backend: FastAPI +
pymavlink + OpenCV. The API reference and a map of the backend code are in
[backend/README.md](backend/README.md).

Both versions are built from the same pages. In the one without the backend, a
file `X.web.jsx` or `X.web.js` takes the place of `X`, what it says differently
is in [i18n/web.js](frontend/src/i18n/web.js), and the drone code is
[frontend/src/engine](frontend/src/engine), which runs in the browser. That
code is the counterpart of `backend/app`: a change to how the drone is spoken
to belongs in both, and [testtools](testtools/README.md) compares them.

## Versioning

The version lives in [`VERSION`](VERSION) and follows
[Semantic Versioning](https://semver.org). It is shown in the app (hover the
logo), in `GET /api/system`, and in the startup log. To cut a release:

```bash
scripts/release.sh patch    # bug fixes      1.0.0 → 1.0.1
scripts/release.sh minor    # new features   1.0.0 → 1.1.0
scripts/release.sh major    # breaking       1.0.0 → 2.0.0
git push && git push origin v1.0.1
```

The script bumps the version, adds the commits since the last release to
[`CHANGELOG.md`](CHANGELOG.md), commits, and creates a `vX.Y.Z` git tag.

## The website

GitHub builds and publishes the version without a backend
([website.yml](.github/workflows/website.yml)) when a push to `main` changes
`VERSION`. Any other push leaves the website as it is. To publish without a new
version: *Actions → Website → Run workflow*.

To be set once: *Settings → Pages → Source: GitHub Actions*.

A domain of its own is entered in *Settings → Pages → Custom domain*. Nothing
in the code changes, and visitors of the old address are sent to the new one.
But parameter backups and logs that they have kept in their browser belong to
the old address and stay behind, and they have to download the radio helper
again.
