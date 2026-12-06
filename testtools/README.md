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

These two start and stop their own backend and flight controller:

    python3 -I test_reboot_grow.py       # 23  reboot, and the parameter list
                                         #     changing shape under the browser
    python3 -I test_quiet_live.py        # 15  a flight controller that never
                                         #     sends a status message

## Arithmetic, with no browser and no aircraft

    node test_dsp.mjs ..                 # 47  FFT, notch and low-pass response
    python3 -I gen_binlog.py _binlogs/known.bin
    python3 -I gen_binlog.py _binlogs/torn.bin --torn
    python3 -I gen_binlog.py _binlogs/twoimu.bin --gyros 2
    python3 -I gen_binlog.py _binlogs/postonly.bin --gyros 2 --bat-opt 2
    node test_binlog.mjs ..              # 56  reading a .bin
    python3 -I test_quiet.py ..          # 37  which option bits silence the FC

`gen_binlog.py` writes a dataflash log whose batch IMU samples are named sine
waves, so the spectra have a right answer to be checked against rather than a
plausible-looking picture. `--gyros N` sets how many IMUs the board pretends
to have and `--bat-opt` what the batch sampler was asked for; between them
they reproduce the case that broke on real hardware, where a two-IMU board
writes its post-filter batches at instance 2 and code assuming three gyros
reads them as a third gyro's raw data.

## In a browser

`browser/run.sh` starts a backend and a fake flight controller, reads the
table, and runs `drive.js`. The rest run against that same pair:

    bash browser/run.sh                  # 67  Params and Configure
    node browser/motortest.js            # 20  motor test and ports
    node browser/direction.js            # 21  motor direction, quiet-link warning
    node browser/filter.js               # 38  the filter review end to end

`browser/quietbanner.js` needs its own backend with `RF_QUIET_AFTER_S=4` and a
`--mute` flight controller; see the comment at the top of it.
