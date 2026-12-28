# Test tools

A fake ArduCopter, generators for the files the dashboard reads, and the
suites that check it against them. Nothing here ships with the app.

## Against a fake flight controller

    cd backend && python3 -m uvicorn app.main:app --port 8011     # terminal 1
    cd testtools && python3 -I fake_fc.py 900 --params 420        # terminal 2
    python3 -I test_params.py            # 22  parameter read, write, backup
    python3 -I test_logs.py              # 18  log download, resume, identity
    python3 -I test_eland.py             #     the emergency landing

`fake_fc.py` misbehaves on purpose, which is the point: `--drop N` throws away
every Nth parameter message, `--clamp NAME=V` stores something other than what
was asked, `--ignore NAME` never answers at all, `--log-drop N` loses log
chunks, `--prearm-fail TEXT` refuses arming with a reason, `--mute` sends no
STATUSTEXT at all (a link ArduPilot considers private), `--reboot-s N`
decides how long it stays off the air when told to restart, and `--booting N`
how long after that it is still starting up, with a parameter list that is not
complete yet.

It also plays ArduPilot's half of both calibrations: it asks for each
accelerometer position every two seconds until the same position comes back,
and climbs a compass run to 100% before reporting. Outside a calibration it
takes an `ACCELCAL_VEHICLE_POS` as "the drone is now in this attitude" and
tilts its accelerometer accordingly — there is no other way for a test to pick
the drone up.

These start and stop their own backend and flight controller:

    python3 -I test_reboot_grow.py       # 24  reboot, and the parameter list
                                         #     changing shape under the browser
    python3 -I test_quiet_live.py        # 16  a flight controller that never
                                         #     sends a status message
    python3 -I test_calibrate.py         # 30  the live IMU and compass streams,
                                         #     and both calibrations end to end
    python3 -I test_serial.py            # 32  the wire: switching to it, back,
                                         #     and a cable pulled mid-session

The parameters are loaded by themselves when a drone connects. When that has to
happen, and when it must not, has a test of its own. It puts the Python backend
and the browser's drone code through the same cases, each with a fake board of
its own:

    python3 test_autoload.py             # 56  on connecting, after a reboot, a
                                         #     pulled cable, another drone or a
                                         #     dropout; not in the air, not
                                         #     after Stop; and a mission that is
                                         #     started meanwhile (40 seconds)

## The version without a backend

Its drone code (`frontend/src/engine`) is the counterpart of `backend/app` in
JavaScript, so it is held against the Python original wherever it can be:

    python3 -I gen_engine.py --check     #     the message and parameter tables
                                         #     it takes from pymavlink and the
                                         #     backend (without --check: write them)
    python3 -I test_engine_frames.py     #     its MAVLink against pymavlink
    python3 -I test_engine_same.py       # 74  the same questions to both, with a
                                         #     fake board each: same answers,
                                         #     same log lines
    node test_usb_port.mjs               # 20  the USB cable, against a pretend
                                         #     port: restarts, damaged bytes, two
                                         #     ports, another drone beside it
    node test_bluetooth_port.mjs         # 66  Bluetooth, against pretend modules
                                         #     (fake_bluetooth.mjs): their serial
                                         #     ports, messages in pieces, out of
                                         #     reach and back, and a Mac that
                                         #     keeps an answer to itself
    python3 -I test_radio_helper.py      # 60  the radio helper that people run on
                                         #     their computer (radio/), against
                                         #     pretend radios and pages

The flasher (`frontend/src/flash`) has no counterpart in Python: in both
versions it is the browser that flashes.

    node test_firmware.mjs               # 110 against pretend boards
                                         #     (fake_flash.mjs) that hold it to
                                         #     the rules of the real ones, with
                                         #     made-up firmware
                                         #     (fake_firmware.mjs): ArduPilot's
                                         #     bootloader, a chip in DFU mode
                                         #     with its faults, which board it
                                         #     is, also with Betaflight or iNav,
                                         #     ArduPilot's list, damaged files

What pretends to be a chip in DFU mode was written from ST's documents, and
what pretends to be a bootloader from ArduPilot's source. That a real board
does the same can only be seen with one.

`engine_server.mjs` gives that code the backend's addresses, so the suites
above run against it unchanged:

    node engine_server.mjs 8011          # instead of uvicorn, in terminal 1
    RF_ENGINE=js python3 -I test_calibrate.py     # and test_reboot_grow.py,
                                                  # test_quiet_live.py

`RF_UDP_PORT` moves the fake flight controller and the engine to another port
than 14550, and `RF_BACKEND` points `test_eland.py` at another address.

## The planner and the camera's class list, with no model and no camera

    python3 -I test_open_vocab.py ../drone_agent_spine_0.42.0 ../drone_agent_spine_0.41.5
                                         # 21  plans for any object, and the
                                         #     class list the detector is given
                                         #     (14 without the older stack)

Starts and stops its own backend (port 8021) and `fake_llm_any.py` (port
11435), a model that plans for whatever the instruction names. It plans a
backpack, a "human" (sent back, then a person) and, with *Only the classes
above* or a stack older than 0.42 (the second argument, optional), sees the
backpack refused. Each approved plan then goes through `mission_runner.py` and
the stack's real `run_mission.py`, with `fake_ultralytics/` standing in for
YOLOE: it records the class list the detector is given, and the camera fails
to open, so nothing goes past the ground.

    python3 -I test_approach_steps.py ../drone_agent_spine_0.43.0 ../drone_agent_spine_0.42.0
                                         # 50  the approach's step settings, and
                                         #     steps stopped in flight
                                         #     (45 without the older stack)

Runs the backend's own modules in its own process, with its own settings file
and no server: what Setup accepts, the `run_mission.py` flags that come of it
(none for a stack older than 0.43, which would refuse them), the labels of an
approach, and what the mission panel and the log make of a few made-up flight
log lines. The flags go through the real `run_mission.py` of each stack in the
same way as above.

## Over a wire, with no cable

`pty_pair.py` makes two pseudo-terminals and wires them together, which is as
close to a USB lead as a test can get without hardware. It holds both slave
ends open for as long as it runs, on purpose: a pty whose slave nobody holds
discards everything written to it, so a pair that only prints two paths and
exits would look like a cable that quietly ate the traffic.

    python3 -I pty_pair.py               # prints a device path for each end
    python3 -I fake_fc.py 900 --serial /dev/pts/N --board WiredBoard

`test_serial.py` drives the whole lifecycle with a *different* board on the
wire from the one on the radio, so "did the link actually move" cannot be
answered out of a stale cache. It also arms the drone to check that switching
the link is refused mid-flight, and pulls the cable to check the fall-back.

## Arithmetic, with no browser and no aircraft

    node test_dsp.mjs ..                 # 47  FFT, notch and low-pass response
    python3 -I gen_binlog.py _binlogs/known.bin
    python3 -I gen_binlog.py _binlogs/torn.bin --torn
    python3 -I gen_binlog.py _binlogs/twoimu.bin --gyros 2
    python3 -I gen_binlog.py _binlogs/postonly.bin --gyros 2 --bat-opt 2
    node test_binlog.mjs ..              # 56  reading a .bin
    node test_rotations.mjs ..           # 51  board orientation, the six
                                         #     calibration attitudes, and which
                                         #     way the Status tab's pictures turn
    python3 -I test_quiet.py ..          # 26  which option bits silence the FC

`gen_binlog.py` writes a dataflash log whose batch IMU samples are named sine
waves, so the spectra have a right answer to be checked against rather than a
plausible-looking picture. `--gyros N` sets how many IMUs the board pretends
to have and `--bat-opt` what the batch sampler was asked for; between them
they reproduce the case that broke on real hardware, where a two-IMU board
writes its post-filter batches at instance 2 and code assuming three gyros
reads them as a third gyro's raw data.

`gen_rotations.py` reads ArduPilot's `AP_Math/vector3.cpp` and evaluates each
hand-written case of `Vector3::rotate()` on the three basis vectors, which
gives every board orientation's matrix with no interpretation on our part.
`rot_expected.json` is its output, and `test_rotations.mjs` checks the app's
own table against it — so the 44 rotations in `lib/rotations.js` are
answerable to the firmware rather than to a reading of their names. To
regenerate after a firmware bump:

    curl -O https://raw.githubusercontent.com/ArduPilot/ardupilot/Copter-4.7.1/libraries/AP_Math/vector3.cpp
    python3 -I gen_rotations.py vector3.cpp rot_expected.json

The same suite checks the six calibration attitudes, which `lib/rotations.js`
records twice over: once as the direction gravity points in the board's own
frame, and once as the roll/pitch/yaw the drawing is turned by. Either on its
own is a sentence that can be read two ways; together they have to agree, and
the check is that turning the drone by the drawing's angles really does send
gravity where the first number says it goes. That is the invariant the nose
up / nose down drawing was failing.

## In a browser

`browser/run_all.sh` runs every drive, each against a freshly booted backend
and fake board. That matters: the drives write parameters for real, so one run
leaves the board in a state the next would read as a failure.
The app starts in German, the version without a backend only if the browser is
set to German; the drives switch it to English, because that is the text they
look for.

    bash browser/run_all.sh              # all of the below, in order
    bash browser/run_all.sh filter.js    # or just one

    drive.js                             # 67  Params and Configure
    config.js                            # 24  the Configure pages
    motortest.js                         # 20  motor test and ports
    direction.js                         # 21  motor direction, and the MAVLink
                                         #     option bits as plain settings
    calibrate.js                         # 32  accelerometer and compass
    theme.js                             # 14  dark/daylight, and a contrast sweep
    filter.js                            # 40  the filter review end to end
    reallog.js                           # 22  a real flight log

`reallog.js` wants a real `7.BIN`; point `RF_LOG_DIR` at the folder holding
it. `filter.js` reads the generated fixtures from `../_binlogs` unless
`RF_BINLOGS` says otherwise. Screenshots land beside the scripts unless `OUT`
says otherwise. `browser/quietbanner.js` needs its own backend with
`RF_QUIET_AFTER_S=4` and a `--mute` flight controller; see the comment at the
top of it.
`calibrate.js` also reads from the pictures whether the drone lies the way the
text says; `RF_PLAIN=1` does that for the simple drawing, which a computer
without a graphics card gets.

The version without a backend has a drive of its own, and the ones above run
against it as well:

    bash browser/run_web.sh              # 296 connecting, the pages, a cable
                                         #     that is pulled, two ports,
                                         #     Bluetooth, the line that shows
                                         #     the parameters loading, a
                                         #     landing, the drone in 3D, what is
                                         #     below it and the flight display,
                                         #     the floating log, the radio, the
                                         #     website, flashing a board over
                                         #     USB and in DFU mode (two
                                         #     minutes)
    bash browser/run_web.sh cable        #     or one part of it

    RF_PLUGGED=1 node browser/web_server.mjs 8011     # and fake_fc.py, then
    node browser/config.js                            # any of them

`browser/web_server.mjs` serves the built page with a pretend Web Serial and
Web Bluetooth (`web_serial.js`) in place of the browser's, and `fake_fc.py` at
the other end of them. It needs the `ws` package beside playwright. Pretend
ports are as strict as Chrome about how they are opened (`serial_options.mjs`)
and about which ones the page may use without asking. Told to, the pretend
board restarts into a bootloader and takes firmware, and `web_serial.js` has a
chip in DFU mode for WebUSB, both from `fake_flash.mjs`.

Three parts start their own of everything, with what they share in `bench.js`:

- `web_radio.js` runs the real radio helper beside a page that this computer
  serves. There can be only one helper on a computer, so it is left out while
  another one is running.
- `web_site.js` serves the published files over https the way GitHub does, in
  a folder and with its cache and redirects. It comes with browsers in several
  languages, goes offline on the first visit, publishes new versions, half of one too, lets the network hang, moves
  to another address and puts the page into a frame. It needs `openssl` for the
  certificate.
- `web_ble.js` leaves Web Bluetooth as Chromium has it, with its chooser and
  its rules, and has Chromium pretend the modules. No device near the computer
  is looked for.

GitHub also runs `test_radio_helper.py` on Windows, Mac and Linux whenever the
helper changes (`.github/workflows/radio.yml`).

The Android app shows the same pages. What it adds to them is tested in a
simulated phone:

    bash android/run.sh                  # 135 Bluetooth, with and without
                                         #     pairing, out of reach, switched
                                         #     off; the radio, also in a Wi-Fi
                                         #     without internet; a flight
                                         #     controller that is plugged in,
                                         #     restarts and is pulled out;
                                         #     flashing it; saving and opening
                                         #     files; the back button, the
                                         #     keyboard, other sizes of screen
                                         #     (seven minutes)
    bash android/run.sh usb              #     or one part of it

`android/run.sh` says which phone it needs. The pretend radio is the address of
an ELRS backpack that leads to this computer (`host.sh`), and the pretend
flight controller is a real USB device of the phone's own Linux (`board.sh`),
so the app's USB code runs as it does with a cable. Beside ArduPilot's own USB
ports it knows the usual adapter chips, but nothing here pretends to be one.
A Bluetooth module is played by Google's Bumble (`bluetooth.py`), and the phone
finds it, pairs with it and talks to it with its own Bluetooth.

Two drives want a setup of their own rather than the shared one, so they are
not in `run_all.sh`:

    bash browser/run_serial.sh           # 23  the Connection panel over a wire
    bash browser/run_cal.sh              #     the calibration pages, slowly

`run_serial.sh` builds the pty pair, puts a board on each end of it and a
different board on the radio, and points `serial.js` at the backend's end with
`RF_WIRE`. `browser/themes.js` is not a check: it shoots the same views in
both themes so the pair can be compared side by side rather than imagined.
