# Test tools

A fake ArduCopter, generators for the files the dashboard reads, and the
suites that check it against them. Nothing here ships with the app.

## Against a fake flight controller

    cd backend && python3 -m uvicorn app.main:app --port 8011     # terminal 1
    cd testtools && python3 -I fake_fc.py 900 --params 420        # terminal 2
    python3 -I test_params.py            # 24  parameter read, write, backup
    python3 -I test_logs.py              # 18  log download, resume, identity
    python3 -I test_eland.py             #     the emergency landing

`fake_fc.py` misbehaves on purpose, which is the point: `--drop N` throws away
every Nth parameter message, `--clamp NAME=V` stores something other than what
was asked, `--ignore NAME` never answers at all, `--log-drop N` loses log
chunks, `--prearm-fail TEXT` refuses arming with a reason, `--mute` sends no
STATUSTEXT at all (a link ArduPilot considers private), and `--reboot-s N`
decides how long it stays off the air when told to restart.

It also plays ArduPilot's half of both calibrations: it asks for each
accelerometer position every two seconds until the same position comes back,
and climbs a compass run to 100% before reporting. Outside a calibration it
takes an `ACCELCAL_VEHICLE_POS` as "the drone is now in this attitude" and
tilts its accelerometer accordingly — there is no other way for a test to pick
the drone up.

These start and stop their own backend and flight controller:

    python3 -I test_reboot_grow.py       # 23  reboot, and the parameter list
                                         #     changing shape under the browser
    python3 -I test_quiet_live.py        # 15  a flight controller that never
                                         #     sends a status message
    python3 -I test_calibrate.py         # 30  the live IMU and compass streams,
                                         #     and both calibrations end to end

## Arithmetic, with no browser and no aircraft

    node test_dsp.mjs ..                 # 47  FFT, notch and low-pass response
    python3 -I gen_binlog.py _binlogs/known.bin
    python3 -I gen_binlog.py _binlogs/torn.bin --torn
    python3 -I gen_binlog.py _binlogs/twoimu.bin --gyros 2
    python3 -I gen_binlog.py _binlogs/postonly.bin --gyros 2 --bat-opt 2
    node test_binlog.mjs ..              # 56  reading a .bin
    node test_rotations.mjs ..           # 26  board orientation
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

## In a browser

`browser/run_all.sh` runs every drive, each against a freshly booted backend
and fake board. That matters: the drives write parameters for real, so one run
leaves the board in a state the next would read as a failure.

    bash browser/run_all.sh              # all of the below, in order
    bash browser/run_all.sh filter.js    # or just one

    drive.js                             # 67  Params and Configure
    config.js                            # 24  the Configure pages
    motortest.js                         # 20  motor test and ports
    direction.js                         # 21  motor direction, quiet-link warning
    calibrate.js                         # 30  accelerometer and compass
    theme.js                             # 14  dark/daylight, and a contrast sweep
    filter.js                            # 40  the filter review end to end
    reallog.js                           # 22  a real flight log

`reallog.js` wants a real `7.BIN`; point `RF_LOG_DIR` at the folder holding
it. `filter.js` reads the generated fixtures from `../_binlogs` unless
`RF_BINLOGS` says otherwise. Screenshots land beside the scripts unless `OUT`
says otherwise. `browser/quietbanner.js` needs its own backend with
`RF_QUIET_AFTER_S=4` and a `--mute` flight controller; see the comment at the
top of it.
