# Changelog

All notable changes to RemoteFly Mission Control. Versions follow
[Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`.
New sections are started by `scripts/release.sh`.

## [1.0.2] - 2026-12-13

Added

- Configure → Ports shows the flight controller with what is wired to each
  serial port. Press a port to choose a device (ExpressLRS, VTX, flow sensor,
  rangefinder, GPS, external VIO) and its protocol, baud rate and options are
  filled in.
- A line along the top of every page while parameters are being read. It grows
  from left to right as they arrive, and disappears when they are all in.

Fixed

- The Measure it button on the Accelerometer page sat higher than the dropdown
  beside it.
- Baud rates on the Ports page are the real speeds: 57600, not 57000.

## [1.0.1] - 2026-12-13

Added

- **Status** tab: a live 3D drone with a button to reset its front, the state
  of every sensor, battery, radio link, GPS and the log on one screen.
- Guided camera calibration in Setup → Drones: capture, fit, straightness
  check, tilt, and the saved `camera_<drone>.json`.
- A connect button in the top bar: the radio, or USB on the computer running
  the browser (Chrome and Edge).

Changed

- Over USB the drone's attitude comes 50 times a second instead of 4, and the
  3D drone follows it in about 60 ms instead of 500.
- Flight gives more room to the log and a little less to the video; the log on
  Mission no longer runs all the way down the screen.
- Emergency Land is a red outline rather than a solid red block while armed.

Fixed

- The newest log lines fell off the bottom of the screen on monitors wider
  than 2200 px.
- Reconnecting over USB could leave telemetry waiting for up to 15 seconds.
- Emergency Land was cut off at the bottom of phone screens, and windows
  1001 to 1200 px wide had no view tabs.
- The text on the ARMED button was unreadable in the light theme.

## [1.0.0] - 2026-12-08

First tagged release.

- Mission planning from typed or spoken instructions with a local LLM, plan
  review and approval, live FPV video, telemetry and logs.
- Quick missions (arm check, hover, hover and turn) without the LLM or camera.
- Arm/disarm switch, flight-controller reboot, and an always-visible
  Emergency Land.
- **Params** tab: read, search, edit and verified write of the full parameter
  table, `.param` import/export and automatic backups.
- **Configure** tab: frame type, motors (test, guided mapping, direction),
  ports, RC input, accelerometer and compass calibration with board
  orientation detection, auto tuning, EKF and failsafes.
- **Logs** tab: dataflash log download over the radio and a filter review for
  tuning the harmonic notch filters.
- USB/serial connection option in Setup, alongside the ELRS radio link.
- Dark and light themes, layout tuned for large screens.
