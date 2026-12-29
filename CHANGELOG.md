# Changelog

All notable changes to RemoteFly Mission Control. Versions follow
[Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`.
New sections are started by `scripts/release.sh`.

## [1.5.1] - 2026-12-29

Changed

- Top bar: all buttons have the same height, on every screen. On a computer
  Connect and Reboot are also equally wide.

Fixed

- The restart button stays amber under the mouse while it waits for the second
  click.

## [1.5.0] - 2026-12-29

Added

- **Firmware** tab, in both versions and in the Android app: it puts ArduPilot
  on a flight controller, any version for every board that ArduPilot has
  firmware for. How to use it:
  <https://github.com/nuruddinsayeed/remote_fly#firmware>.
- *Flash* changes the version of a board that has ArduPilot, over the normal
  USB cable. *Erase and flash* is for any other board, with Betaflight or iNav
  for example: in DFU mode the whole chip is erased first. *Erase only* leaves
  it empty.
- The board is detected or searched for, or you use a file of your own. An
  armed drone and firmware for another board are refused, and what was written
  is checked.

Changed

- Top bar: **Connect** is the biggest button on every screen and has a plug as
  its icon. Without a drone, the arm switch is smaller and shows that there is
  no link.
- **Configure**: Ports and Motors have icons of their own.

Fixed

- Light theme: the antennas of the 3D drone are black like the drone, no longer
  white on white.
- The restart button says that it wants a second click on narrow screens too, no
  longer only by its colour.

## [1.4.5] - 2026-12-28

Added

- The website and the Android app link to an Impressum (site notice) and a
  privacy page, at the end of every page. The links are hidden while the drone
  is armed. A copy at another address does not show them, and neither does
  `./start.sh`.

Fixed

- Status tab: after a quick scroll, the floating log line could stay and cover
  the end of the page although the log itself was in sight.

## [1.4.4] - 2026-12-28

Changed

- The website has an address of its own: <https://app.remotefly.de/>. Backups
  and logs that a browser has saved stay with the old address, and the radio
  helper has to be downloaded again from the new one. The Android app is not
  affected.

## [1.4.3] - 2026-12-28

Fixed

- **Bluetooth on the website:** a module that is paired with the computer, like
  the one on the MicoAir743 v2 or an HC-05, could not be connected at all
  ("Required member is undefined").
- On a Mac the browser does not hear that such a module has answered. RemoteFly
  now asks a second time and is connected within seconds. What a browser on a
  Mac still cannot do is open the same port again: then the page says to quit
  the browser with ⌘Q first.
- On the website and in the Android app, a module that misses some calls, as
  happens beside a radio, is called more often.
- In a low window the connection panel can be scrolled.

## [1.4.2] - 2026-12-28

Added

- **Bluetooth**, on the website and in the Android app, for every flight
  controller with a Bluetooth module: built in, like on the MicoAir743 v2, or
  on a serial port, like an HC-05 or an HM-10. Both kinds of Bluetooth work.
  A module that was out of reach, or whose board restarts, is connected again
  by itself. How to set it up:
  <https://github.com/nuruddinsayeed/remote_fly#bluetooth>.
- **Configure → Ports** knows Bluetooth modules, in both versions: choosing one
  sets the port to MAVLink 2 and 115200 baud, and a built-in module whose port
  is off is shown as such.

Fixed

- Without Auto-Flight: switching from a working connection to a USB port on
  which nothing arrives did not bring up the help for that.

## [1.4.1] - 2026-12-28

Added

- **Status** tab, right below the drone: the flight mode, the battery's
  voltage, the number of satellites, and five bars for how well the EKF gets
  on with its measurements: velocity, position, height, compass and terrain.
  Short and green is good, long and red is bad. In both versions and on every
  screen.
- **Status** tab on a phone, a tablet or in a small window: while the log is
  out of sight, its newest line floats at the bottom. A tap opens the whole
  log there.

Changed

- A new logo, a drone on its landing legs: on the phone's home screen, in the
  top bar, on the website and on the browser's tab.

Fixed

- On a phone the top bar was too wide while it asked whether to arm or disarm.
- German: some buttons still said "Close".

## [1.4.0] - 2026-12-27

Added

- An Android app for phones and tablets, with the same pages as the website.
  It uses the USB cable and the ELRS radio by itself, without the Python
  program. Plugging in a flight controller opens the app and connects it.
  GitHub has the file to install:
  <https://github.com/nuruddinsayeed/remote_fly/releases/latest>.
- The parameters are loaded by themselves as soon as a drone connects, in both
  versions: over USB or the radio, after a reboot, and when another drone is
  connected. An armed drone is left alone until it is disarmed, a short radio
  dropout does not start it again, and what you have stopped stays stopped.

Changed

- The line that shows the loading is now directly below the top bar. When it
  is done, it says for a moment how many parameters were loaded.
- A mission that is started while the parameters are still loading waits until
  they have arrived, because the stack needs the radio link to itself.
- Filter review: the button that writes to the flight controller is off while
  the parameters are still loading.

Fixed

- **Stop mission** or **Emergency Land** pressed in the first seconds of a
  camera mission, while the detector was still being checked, was forgotten
  and the mission started all the same. Now it does not start.
- **Params** on a phone, on a tablet or in a narrow window: the names of the
  parameters were cut off, so that some looked the same.

## [1.3.2] - 2026-12-27

Added

- **Status** tab: a flight display beside the drone, with the horizon, roll,
  pitch, heading, ground speed, height and climb.

Changed

- A new 3D drone, in both versions. In the **Status** tab it moves like the
  real one. In the accelerometer calibration and the board orientation it
  shows how to lay the drone down, and turns to the next position. Its front
  is blue, its back is red and has two thick white antennas, so that they are
  easy to tell apart. A computer without a graphics card gets a simple
  drawing.

Fixed

- Accelerometer calibration and board orientation: the pictures for the left
  and the right side were swapped. The text was right.

## [1.3.1] - 2026-12-27

Added

- A second version of the app that needs no backend, for setting up a drone:
  Status, Configure, Params and Logs, the arm switch and Emergency Land.
  Everything happens in the browser (Chrome or Edge).
- It is a website for anybody, on Windows, Mac and Linux:
  <https://nuruddinsayeed.github.io/remote_fly/>. After the first visit it
  opens without internet, and it can be installed like an app.
- USB: the browser opens the flight controller's port itself, and connects
  again when the board restarts or the cable is plugged in again.
- Radio: a small Python program (`radio/remotefly_radio.py`), which the page
  offers, passes the ELRS backpack's data on to it.
- This version starts in German if the browser is set to German, otherwise in
  English. The flag at the top right switches.

Changed

- `./start.sh` starts the new version. The one with Flight, Mission and Setup
  starts with `./start.sh --with-auto-flight`, and is the same as in 1.2.1.

## [1.2.1] - 2026-12-22

Changed

- The German translation now covers every page: Setup, Configure with Ports,
  Params, Logs, the filter review and the camera calibration wizard, and the
  reasons the backend and the plan check give. Log lines, parameter names,
  flight modes and ArduPilot's own descriptions stay English.

Fixed

- In German, the emergency landing button never showed that the drone was
  landing. The landing itself was always sent.
- Phone: long paths, the drone list, the compass results and the filter
  review no longer run past the edge of the screen.
- Info tips stay on the screen next to a long label.

## [1.2.0] - 2026-12-17

Added

- Setup → Mission: **Approach steps** sets the longest step, the most steps
  and the most travel of an approach (drone_agent 0.43 or later). Empty
  fields keep the stack's own values. An older stack flies with its own, and
  the mission log says so.
- An instruction can name a step size or a number of steps ("approach the
  person in 1.5 m steps"). The review and the mission show them in words.
- Mission: the steps an approach was stopped in, and why, are listed under
  it, with the step settings it flew with. Each stop is also a warning in the
  log.

Fixed

- A plan whose approach does not say how close to come could not be shown.
- A long step name pushed the battery off the camera picture.
- The *Now* line cut off long messages after one line; it has two.

## [1.1.0] - 2026-12-15

Added

- Missions can look for any object with drone_agent 0.42 or later: an
  instruction may name a backpack, a drone or anything else, not only the
  classes in Setup. Older stacks plan from the fixed list as before.
- Setup → Mission: *A plan may look for* chooses between any object and only
  the classes above (how planning worked before 0.42).
- **Mission with camera** on the Flight tab: ready-made missions that find a
  person, a drone, a chair, a backpack, a bottle or a laptop and land 1.5 m
  away. No LLM is needed; the stack checks each plan and it waits for your
  approval like any other.

Changed

- Setup's *Classes* field is now *Always look for*: what the camera looks for
  in every mission, besides whatever the plan names. An approved plan is
  flown with the class list it was planned with.
- The Flight tab is quieter: the Mission planner and Quick missions lost
  their explanations (the buttons' tooltips keep them), and the review header
  of a ready-made plan just says "no LLM".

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
