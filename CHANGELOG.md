# Changelog

All notable changes to RemoteFly Mission Control. Versions follow
[Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`.
New sections are started by `scripts/release.sh`.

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
