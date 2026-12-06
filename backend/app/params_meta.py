"""What a parameter means: groups, units, ranges and the options behind a
number.

The flight controller sends names and numbers, nothing else. A table of
`EK3_SRC1_VELXY = 5` is not something anyone should edit, so this module adds
the words:

  * GROUPS turns a name into a section the way the firmware's own
    documentation does, by longest matching prefix. Every parameter lands in
    a group, including ones nobody has written a description for.
  * META carries descriptions, units, ranges and enumerations for the
    parameters this aircraft is actually tuned on -- the estimator sources,
    the optical flow, the rangefinder, the attitude and position loops, the
    fence and the failsafes. It is deliberately not the whole firmware: a
    wrong description is worse than none, so a parameter nobody here has
    checked gets its group and its raw value and nothing invented.
  * load_pdef() reads ArduPilot's own `apm.pdef.xml` if the operator drops one
    next to the settings file (Setup names the path). That file ships with
    every firmware build and covers all ~1100 parameters, so with it present
    the whole table is annotated and the curated entries below only fill in
    what it lacks. Nothing is downloaded: it is read from disk or not at all.

Values are never changed here. This module only describes.
"""
from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# ── groups: longest matching prefix wins, so RNGFND1_ beats RNGFND
GROUPS: List[Tuple[str, str]] = [
    ("AHRS_", "AHRS"),
    ("ANGLE_MAX", "Attitude control"),
    ("ARMING_", "Arming checks"),
    ("ARSPD", "Airspeed"),
    ("ATC_", "Attitude control"),
    ("AUTOTUNE_", "AutoTune"),
    ("AVOID_", "Object avoidance"),
    ("BARO", "Barometer"),
    ("BATT", "Battery"),
    ("BRD_", "Board"),
    ("BRD_SAFETY", "Board"),
    ("CAM", "Camera"),
    ("CAN_", "CAN bus"),
    ("CHUTE_", "Parachute"),
    ("CIRCLE_", "Circle mode"),
    ("COMPASS_", "Compass"),
    ("DEV_OPTIONS", "Developer options"),
    ("EAHRS_", "External AHRS"),
    ("EK2_", "EKF2 estimator"),
    ("EK3_", "EKF3 estimator"),
    ("ESC_", "ESC telemetry"),
    ("FENCE_", "Fence"),
    ("FFT_", "In-flight FFT"),
    ("FLIGHT_OPTIONS", "Flight options"),
    ("FLOW_", "Optical flow"),
    ("FOLL_", "Follow mode"),
    ("FRAME_", "Frame"),
    ("FS_", "Failsafes"),
    ("GND_", "Barometer"),
    ("GPS", "GPS"),
    ("GRIP_", "Gripper"),
    ("GUID_", "Guided mode"),
    ("INS_", "Inertial sensors"),
    ("LAND_", "Landing"),
    ("LGR_", "Landing gear"),
    ("LOG_", "Logging"),
    ("LOIT_", "Loiter mode"),
    ("MIS_", "Mission"),
    ("MNT", "Camera mount"),
    ("MOT_", "Motors"),
    ("MSP", "MSP telemetry"),
    ("NTF_", "Notify (LEDs, buzzer)"),
    ("OA_", "Object avoidance"),
    ("PILOT_", "Pilot input"),
    ("PLND_", "Precision landing"),
    ("PRX", "Proximity sensors"),
    ("PSC_", "Position control"),
    ("RC", "RC input"),
    ("RELAY", "Relays"),
    ("RNGFND", "Rangefinders"),
    ("RPM", "RPM sensors"),
    ("RTL_", "RTL mode"),
    ("SCHED_", "Scheduler"),
    ("SCR_", "Scripting"),
    ("SERIAL", "Serial ports"),
    ("SERVO", "Servo outputs"),
    ("SIM_", "Simulation"),
    ("SPRAY_", "Sprayer"),
    ("SR", "Telemetry stream rates"),
    ("STAT_", "Statistics"),
    ("SURFTRAK_", "Surface tracking"),
    ("TERRAIN_", "Terrain"),
    ("TKOFF_", "Takeoff"),
    ("TUNE", "Transmitter tuning"),
    ("VISO_", "Visual odometry"),
    ("VTX_", "Video transmitter"),
    ("WINCH_", "Winch"),
    ("WPNAV_", "Waypoint navigation"),
    ("WP_", "Waypoint navigation"),
]

# EKF3 source selections, shared by the three source sets
_SRC_POSXY = {0: "None", 3: "GPS", 4: "Beacon", 6: "ExternalNav"}
_SRC_VELXY = {0: "None", 3: "GPS", 5: "OpticalFlow", 6: "ExternalNav",
              7: "WheelEncoder"}
_SRC_POSZ = {0: "None", 1: "Barometer", 2: "RangeFinder", 3: "GPS",
             4: "Beacon", 6: "ExternalNav"}
_SRC_VELZ = {0: "None", 3: "GPS", 4: "Beacon", 6: "ExternalNav"}
_SRC_YAW = {0: "None", 1: "Compass", 2: "GPS", 3: "GPS with compass fallback",
            6: "ExternalNav", 8: "GSF (gaussian sum filter)"}
_OFF_ON = {0: "Disabled", 1: "Enabled"}

# ── descriptions. Keys ending in a digit range like SRC1/2/3 are expanded
# below so one entry covers all three source sets.
META: Dict[str, Dict[str, Any]] = {
    # ── the estimator, and what it believes
    "AHRS_EKF_TYPE": {
        "desc": "Which estimator flies the aircraft. 3 is EKF3.",
        "values": {2: "EKF2", 3: "EKF3", 11: "External AHRS"},
        "reboot": True},
    "EK3_ENABLE": {"desc": "Run the EKF3 estimator.", "values": _OFF_ON,
                   "reboot": True},
    "EK3_SRC{n}_POSXY": {
        "desc": "Where source set {n} takes horizontal position from. None "
                "is the GPS-denied setting: the estimator then has no "
                "absolute position and holds station on velocity alone.",
        "values": _SRC_POSXY},
    "EK3_SRC{n}_VELXY": {
        "desc": "Where source set {n} takes horizontal velocity from. "
                "OpticalFlow is what makes indoor station-keeping possible, "
                "and also what a biased flow sensor corrupts: the estimator "
                "cannot tell false motion from real.",
        "values": _SRC_VELXY},
    "EK3_SRC{n}_POSZ": {
        "desc": "Where source set {n} takes height from. RangeFinder is the "
                "indoor choice; the barometer drifts metres indoors.",
        "values": _SRC_POSZ},
    "EK3_SRC{n}_VELZ": {"desc": "Where source set {n} takes vertical "
                                "velocity from.", "values": _SRC_VELZ},
    "EK3_SRC{n}_YAW": {"desc": "Where source set {n} takes heading from.",
                       "values": _SRC_YAW},
    "EK3_SRC_OPTIONS": {
        "desc": "Options for how the sources are used.",
        "bits": {0: "Fuse all velocities"}},
    "EK3_FLOW_USE": {
        "desc": "What the optical flow is used for.",
        "values": {0: "None", 1: "Navigation", 2: "Terrain"}},
    "EK3_FLOW_M_NSE": {
        "desc": "Measurement noise the estimator assumes for the flow "
                "sensor. Larger means it trusts the flow less.",
        "unit": "rad/s", "range": (0.05, 1.0)},
    "EK3_FLOW_I_GATE": {
        "desc": "How far a flow measurement may sit from the prediction and "
                "still be accepted, in standard deviations x100.",
        "range": (100, 1000)},
    "EK3_FLOW_DELAY": {"desc": "Age of a flow measurement when it arrives.",
                       "unit": "ms", "range": (0, 250), "reboot": True},
    "EK3_RNG_M_NSE": {
        "desc": "Measurement noise the estimator assumes for the "
                "rangefinder.", "unit": "m", "range": (0.01, 10.0)},
    "EK3_RNG_I_GATE": {
        "desc": "How far a rangefinder measurement may sit from the "
                "prediction and still be accepted, in standard deviations "
                "x100.", "range": (100, 1000)},
    "EK3_RNG_USE_HGT": {
        "desc": "Use the rangefinder as the primary height source below this "
                "percentage of its maximum range. -1 disables it, which "
                "leaves height to whatever SRCn_POSZ names.",
        "unit": "%", "range": (-1, 70)},
    "EK3_RNG_USE_SPD": {
        "desc": "Above this ground speed the rangefinder is no longer used "
                "for height.", "unit": "m/s", "range": (2.0, 6.0)},
    "EK3_ABIAS_P_NSE": {
        "desc": "Process noise for the accelerometer bias states: how fast "
                "the estimator is allowed to learn that an accelerometer "
                "reads light or heavy. Too small and a vibration-induced "
                "bias is integrated as real motion for seconds before the "
                "estimator catches up.",
        "unit": "m/s/s/s", "range": (0.00001, 0.02)},
    "EK3_ACC_P_NSE": {
        "desc": "Accelerometer noise the estimator assumes, for velocity and "
                "position prediction.", "unit": "m/s/s", "range": (0.01, 1.0)},
    "EK3_GYRO_P_NSE": {"desc": "Gyro noise the estimator assumes.",
                       "unit": "rad/s", "range": (0.0001, 0.1)},
    "EK3_ALT_M_NSE": {"desc": "Barometer noise the estimator assumes.",
                      "unit": "m", "range": (0.1, 10.0)},
    "EK3_GPS_CHECK": {
        "desc": "GPS quality checks that must pass before the estimator will "
                "use GPS. All bits clear means fly without GPS.",
        "bits": {0: "Satellite count", 1: "HDOP", 2: "Speed error",
                 3: "Horizontal position error", 4: "Horizontal drift",
                 5: "Vertical drift", 6: "Horizontal speed",
                 7: "Vertical speed"}},
    "EK3_IMU_MASK": {"desc": "Which IMUs get their own estimator core.",
                     "reboot": True},
    "EK3_PRIMARY": {"desc": "Which core is used first, counting from 0.",
                    "reboot": True},
    "EK3_MAG_CAL": {
        "desc": "When the estimator learns compass offsets in flight.",
        "values": {0: "When flying", 1: "When manoeuvring", 2: "Never",
                   3: "After first climb (yaw reset)", 4: "Always", 5: "Never (use assumed)"}},

    # ── optical flow: the sensor the indoor estimate rests on
    "FLOW_TYPE": {
        "desc": "Which optical-flow sensor is fitted.",
        "values": {0: "None", 1: "PX4Flow", 2: "Pixart", 3: "Bebop",
                   4: "CXOF", 5: "MAVLink", 6: "DroneCAN", 7: "MSP",
                   8: "UPFLOW"},
        "reboot": True},
    "FLOW_FXSCALER": {
        "desc": "Scale correction for flow about the X axis, in 0.1%. "
                "Calibrated, not guessed: fly the FLOW_CAL procedure.",
        "range": (-200, 200)},
    "FLOW_FYSCALER": {"desc": "Scale correction for flow about the Y axis, in "
                              "0.1%.", "range": (-200, 200)},
    "FLOW_ORIENT_YAW": {
        "desc": "Rotation of the flow sensor about the vehicle's Z axis. A "
                "sensor mounted 90 deg out sends the aircraft sideways.",
        "unit": "cdeg", "range": (-17999, 18000)},
    "FLOW_POS_X": {"desc": "Flow sensor position forward of the IMU.",
                   "unit": "m", "range": (-5.0, 5.0)},
    "FLOW_POS_Y": {"desc": "Flow sensor position right of the IMU.",
                   "unit": "m", "range": (-5.0, 5.0)},
    "FLOW_POS_Z": {"desc": "Flow sensor position below the IMU.",
                   "unit": "m", "range": (-5.0, 5.0)},
    "FLOW_ADDR": {"desc": "I2C address of the flow sensor, 0 for the "
                          "default.", "reboot": True},

    # ── rangefinders. ArduPilot 4.6 renamed the centimetre pairs to metres,
    # so both spellings are described and the unit says which is which.
    "RNGFND{n}_TYPE": {
        "desc": "Which rangefinder is fitted on instance {n}.",
        "reboot": True},
    "RNGFND{n}_ORIENT": {
        "desc": "Which way rangefinder {n} points. 25 is straight down; 0 is "
                "forward.",
        "values": {0: "Forward", 24: "Up", 25: "Down"}},
    "RNGFND{n}_MIN_CM": {"desc": "Shortest distance rangefinder {n} is "
                                 "believed at.", "unit": "cm"},
    "RNGFND{n}_MAX_CM": {"desc": "Longest distance rangefinder {n} is "
                                 "believed at. Readings beyond it are "
                                 "discarded.", "unit": "cm"},
    "RNGFND{n}_MIN": {"desc": "Shortest distance rangefinder {n} is believed "
                              "at (ArduPilot 4.6 and later).", "unit": "m"},
    "RNGFND{n}_MAX": {"desc": "Longest distance rangefinder {n} is believed "
                              "at (ArduPilot 4.6 and later).", "unit": "m"},
    "RNGFND{n}_GNDCLEAR": {
        "desc": "What rangefinder {n} reads with the aircraft on the ground: "
                "its height above the floor when landed.", "unit": "cm"},
    "RNGFND{n}_OFFSET": {"desc": "Offset added to rangefinder {n}.",
                         "unit": "m or V"},
    "RNGFND{n}_SCALING": {"desc": "Scale factor for rangefinder {n}."},
    "RNGFND{n}_ADDR": {"desc": "I2C address of rangefinder {n}.",
                       "reboot": True},
    "RNGFND{n}_POS_X": {"desc": "Rangefinder {n} position forward of the "
                                "IMU.", "unit": "m"},
    "RNGFND{n}_POS_Y": {"desc": "Rangefinder {n} position right of the IMU.",
                        "unit": "m"},
    "RNGFND{n}_POS_Z": {"desc": "Rangefinder {n} position below the IMU.",
                        "unit": "m"},

    # ── inertial sensors and vibration
    "INS_ACCEL_FILTER": {
        "desc": "Low-pass cutoff for the accelerometers. Lower rejects more "
                "vibration but delays the estimate.",
        "unit": "Hz", "range": (5, 80), "reboot": True},
    "INS_GYRO_FILTER": {
        "desc": "Low-pass cutoff for the gyros.",
        "unit": "Hz", "range": (5, 100), "reboot": True},
    "INS_USE": {"desc": "Use the first IMU.", "values": _OFF_ON},
    "INS_USE2": {"desc": "Use the second IMU.", "values": _OFF_ON},
    "INS_USE3": {"desc": "Use the third IMU.", "values": _OFF_ON},
    "INS_HNTCH_ENABLE": {
        "desc": "Harmonic notch filter: removes the motors' own frequency "
                "from the gyros, which is the main cure for vibration "
                "feeding into the estimate.",
        "values": _OFF_ON, "reboot": True},
    "INS_HNTCH_MODE": {
        "desc": "What the notch follows.",
        "values": {0: "Fixed", 1: "Throttle", 2: "RPM sensor",
                   3: "ESC telemetry", 4: "FFT", 5: "Second RPM sensor"},
        "reboot": True},
    "INS_HNTCH_FREQ": {"desc": "Centre (or minimum) frequency of the notch.",
                       "unit": "Hz", "range": (10, 495)},
    "INS_HNTCH_BW": {"desc": "Bandwidth of the notch.", "unit": "Hz",
                     "range": (5, 250)},
    "INS_HNTCH_REF": {"desc": "Reference value for the notch's frequency "
                              "tracking (hover throttle, for throttle "
                              "mode)."},
    "INS_HNTCH_HMNCS": {"desc": "Which harmonics are notched.",
                        "bits": {0: "1st", 1: "2nd", 2: "3rd", 3: "4th"}},
    "INS_LOG_BAT_MASK": {"desc": "Which IMUs write raw batch samples to the "
                                 "log, for vibration analysis."},
    "INS_LOG_BAT_OPT": {"desc": "What the raw batch logging records.",
                        "bits": {0: "Sensor-rate accel", 1: "Filtered gyro",
                                 2: "Post-filter", 3: "Pre-filter"}},
    "INS_ACC{n}SCAL_X": {"desc": "Accelerometer {n} scale factor, X axis. "
                                 "From calibration; do not type one."},
    "INS_ACC{n}OFFS_X": {"desc": "Accelerometer {n} offset, X axis. From "
                                 "calibration."},
    "INS_GYR_CAL": {"desc": "When the gyros are calibrated.",
                    "values": {0: "Never", 1: "At startup only"}},

    # ── attitude loops
    "ATC_ANG_RLL_P": {"desc": "Roll angle to roll rate demand.",
                      "range": (3.0, 12.0)},
    "ATC_ANG_PIT_P": {"desc": "Pitch angle to pitch rate demand.",
                      "range": (3.0, 12.0)},
    "ATC_ANG_YAW_P": {"desc": "Yaw angle to yaw rate demand.",
                      "range": (3.0, 12.0)},
    "ATC_RAT_RLL_P": {"desc": "Roll rate P gain.", "range": (0.01, 0.5)},
    "ATC_RAT_RLL_I": {"desc": "Roll rate I gain.", "range": (0.01, 2.0)},
    "ATC_RAT_RLL_D": {"desc": "Roll rate D gain.", "range": (0.0, 0.05)},
    "ATC_RAT_PIT_P": {"desc": "Pitch rate P gain.", "range": (0.01, 0.5)},
    "ATC_RAT_PIT_I": {"desc": "Pitch rate I gain.", "range": (0.01, 2.0)},
    "ATC_RAT_PIT_D": {"desc": "Pitch rate D gain.", "range": (0.0, 0.05)},
    "ATC_RAT_YAW_P": {"desc": "Yaw rate P gain.", "range": (0.1, 2.5)},
    "ATC_RAT_YAW_I": {"desc": "Yaw rate I gain.", "range": (0.01, 1.0)},
    "ATC_RAT_YAW_D": {"desc": "Yaw rate D gain.", "range": (0.0, 0.02)},
    "ATC_INPUT_TC": {
        "desc": "How sharply the aircraft answers the sticks. Larger is "
                "softer.", "unit": "s", "range": (0.0, 1.0)},
    "ATC_ACCEL_R_MAX": {"desc": "Maximum roll acceleration.",
                        "unit": "cdeg/s/s"},
    "ATC_ACCEL_P_MAX": {"desc": "Maximum pitch acceleration.",
                        "unit": "cdeg/s/s"},
    "ATC_ACCEL_Y_MAX": {"desc": "Maximum yaw acceleration.",
                        "unit": "cdeg/s/s"},
    "ATC_SLEW_YAW": {"desc": "Maximum commanded yaw rate in the automatic "
                             "modes.", "unit": "cdeg/s"},
    "ATC_THR_MIX_MIN": {"desc": "Attitude authority against throttle at the "
                                "minimum.", "range": (0.1, 0.25)},
    "ATC_THR_MIX_MAX": {"desc": "Attitude authority against throttle at the "
                                "maximum.", "range": (0.5, 0.9)},
    "ANGLE_MAX": {"desc": "Maximum lean angle in any mode.", "unit": "cdeg",
                  "range": (1000, 8000)},

    # ── position control and navigation speeds
    "PSC_POSXY_P": {"desc": "Horizontal position error to velocity demand.",
                    "range": (0.5, 2.0)},
    "PSC_VELXY_P": {"desc": "Horizontal velocity P gain.",
                    "range": (0.1, 6.0)},
    "PSC_VELXY_I": {"desc": "Horizontal velocity I gain.",
                    "range": (0.02, 1.0)},
    "PSC_VELXY_D": {"desc": "Horizontal velocity D gain.",
                    "range": (0.0, 1.0)},
    "PSC_POSZ_P": {"desc": "Height error to climb-rate demand.",
                   "range": (1.0, 3.0)},
    "PSC_VELZ_P": {"desc": "Climb-rate P gain.", "range": (1.0, 8.0)},
    "PSC_ACCZ_P": {"desc": "Vertical acceleration P gain. Usually the hover "
                           "throttle's companion; retune after a weight "
                           "change.", "range": (0.2, 1.5)},
    "PSC_ACCZ_I": {"desc": "Vertical acceleration I gain.",
                   "range": (0.0, 3.0)},
    "PSC_ANGLE_MAX": {"desc": "Lean angle the position controller may ask "
                              "for, 0 to use ANGLE_MAX.", "unit": "deg",
                      "range": (0, 45)},
    "WPNAV_SPEED": {"desc": "Horizontal speed in the automatic modes.",
                    "unit": "cm/s", "range": (20, 2000)},
    "WPNAV_SPEED_UP": {"desc": "Climb rate in the automatic modes.",
                       "unit": "cm/s", "range": (10, 1000)},
    "WPNAV_SPEED_DN": {"desc": "Descent rate in the automatic modes.",
                       "unit": "cm/s", "range": (10, 500)},
    "WPNAV_ACCEL": {"desc": "Horizontal acceleration in the automatic "
                            "modes.", "unit": "cm/s/s", "range": (50, 500)},
    "WPNAV_ACCEL_Z": {"desc": "Vertical acceleration in the automatic "
                              "modes.", "unit": "cm/s/s"},
    "WPNAV_RADIUS": {"desc": "How close counts as reaching a waypoint.",
                     "unit": "cm", "range": (5, 1000)},
    "PILOT_SPEED_UP": {"desc": "Climb rate the pilot can ask for.",
                       "unit": "cm/s"},
    "PILOT_SPEED_DN": {"desc": "Descent rate the pilot can ask for, 0 to use "
                               "PILOT_SPEED_UP.", "unit": "cm/s"},
    "PILOT_ACCEL_Z": {"desc": "Vertical acceleration under pilot control.",
                      "unit": "cm/s/s"},
    "PILOT_TKOFF_ALT": {"desc": "Height an automatic takeoff climbs to.",
                        "unit": "cm"},
    "LAND_SPEED": {"desc": "Descent rate for the final part of a landing.",
                   "unit": "cm/s", "range": (30, 200)},
    "LAND_SPEED_HIGH": {"desc": "Descent rate until the slow-down height, 0 "
                                "for WPNAV_SPEED_DN.", "unit": "cm/s"},
    "LAND_ALT_LOW": {"desc": "Height at which a landing slows to LAND_SPEED.",
                     "unit": "cm"},
    "SURFTRAK_MODE": {"desc": "Whether the aircraft holds height above the "
                              "ground rather than above home.",
                      "values": {0: "Disabled", 1: "Ground"}},

    # ── fence and failsafes: what stops the aircraft
    "FENCE_ENABLE": {"desc": "Arm the geofence.", "values": _OFF_ON},
    "FENCE_TYPE": {"desc": "Which fences are active.",
                   "bits": {0: "Maximum altitude", 1: "Circle",
                            2: "Polygon", 3: "Minimum altitude"}},
    "FENCE_ACTION": {
        "desc": "What the aircraft does when it reaches the fence.",
        "values": {0: "Report only", 1: "RTL or land", 2: "Always land",
                   3: "SmartRTL, else RTL, else land",
                   4: "Brake, else land", 5: "SmartRTL, else land"}},
    "FENCE_ALT_MAX": {"desc": "Ceiling, above home.", "unit": "m",
                      "range": (1.0, 1000.0)},
    "FENCE_ALT_MIN": {"desc": "Floor, above home.", "unit": "m"},
    "FENCE_RADIUS": {"desc": "Radius of the circular fence, around home.",
                     "unit": "m", "range": (1.0, 10000.0)},
    "FENCE_MARGIN": {"desc": "How far from the fence the aircraft starts to "
                             "be held back.", "unit": "m"},
    "FS_THR_ENABLE": {
        "desc": "What happens when the radio link is lost. The radio is the "
                "primary safety device on this aircraft, so this matters "
                "more than any software setting.",
        "values": {0: "Disabled", 1: "Always RTL", 2: "Continue mission in "
                   "AUTO, else RTL", 3: "Always land", 4: "SmartRTL, else "
                   "RTL", 5: "SmartRTL, else land", 6: "Brake, else land"}},
    "FS_THR_VALUE": {"desc": "Throttle PWM below which the radio counts as "
                             "lost.", "unit": "PWM"},
    "FS_GCS_ENABLE": {
        "desc": "What happens when the ground station stops talking. The "
                "dashboard sends a heartbeat once a second, so this decides "
                "what happens if the laptop or the WiFi link dies.",
        "values": {0: "Disabled", 1: "RTL", 2: "Continue mission in AUTO",
                   5: "Land", 6: "Brake, else land"}},
    "FS_EKF_ACTION": {
        "desc": "What happens when the estimator's variances go bad.",
        "values": {1: "Land", 2: "Land even in Stabilize", 3: "Switch to "
                   "AltHold"}},
    "FS_EKF_THRESH": {
        "desc": "How bad the estimator's variances must be to count as a "
                "failure. Higher tolerates a worse estimate before acting.",
        "values": {0.6: "Strict", 0.8: "Default", 1.0: "Relaxed"},
        "range": (0.6, 1.0)},
    "FS_OPTIONS": {"desc": "Extra failsafe behaviour.",
                   "bits": {0: "Continue if in auto on RC failsafe",
                            1: "Continue if in auto on GCS failsafe",
                            2: "Continue if in guided on RC failsafe",
                            3: "Continue landing on any failsafe",
                            4: "Release gripper"}},
    "FS_CRASH_CHECK": {"desc": "Disarm if the aircraft appears to have "
                               "crashed.", "values": _OFF_ON},
    "FS_VIBE_ENABLE": {"desc": "Change the estimator's behaviour when "
                               "vibration is high.", "values": _OFF_ON},
    "ARMING_CHECK": {
        "desc": "Pre-arm checks the flight controller runs. 1 runs all of "
                "them; clearing bits lets the aircraft arm with a known "
                "problem, which is how most indoor crashes start.",
        "bits": {0: "All", 1: "Barometer", 2: "Compass", 3: "GPS lock",
                 4: "INS", 5: "Parameters", 6: "RC channels",
                 7: "Board voltage", 8: "Battery level", 10: "Logging",
                 11: "Safety switch", 12: "GPS configuration",
                 13: "System", 14: "Mission", 15: "Rangefinder",
                 16: "Camera", 17: "AuxAuth", 18: "VisualOdometry",
                 19: "FFT"}},
    "ARMING_RUDDER": {"desc": "Whether the rudder stick can arm or disarm.",
                      "values": {0: "Disabled", 1: "Arming only",
                                 2: "Arming and disarming"}},
    "DISARM_DELAY": {"desc": "Seconds on the ground before the aircraft "
                             "disarms itself, 0 to never.", "unit": "s"},
    "BRD_SAFETY_DEFLT": {"desc": "Whether the safety switch starts on.",
                         "values": _OFF_ON, "reboot": True},
    "BRD_SAFETYOPTION": {"desc": "What the safety switch is allowed to do.",
                         "bits": {0: "Disarmed, active in all modes",
                                  1: "Armed, active in all modes",
                                  2: "Safety off forces arming"}},

    # ── motors and battery
    "MOT_SPIN_ARM": {"desc": "Throttle the motors turn at when armed.",
                     "range": (0.0, 0.2)},
    "MOT_SPIN_MIN": {"desc": "Lowest throttle the controller uses in flight.",
                     "range": (0.0, 0.3)},
    "MOT_SPIN_MAX": {"desc": "Highest throttle the controller uses.",
                     "range": (0.9, 1.0)},
    "MOT_THST_HOVER": {
        "desc": "Throttle needed to hover. The controller learns it in "
                "flight; it changes with weight and battery.",
        "range": (0.08, 0.8)},
    "MOT_THST_EXPO": {"desc": "Thrust curve of the motor and propeller. "
                              "Smaller propellers want a lower value.",
                      "range": (0.0, 1.0)},
    "MOT_HOVER_LEARN": {"desc": "Whether the hover throttle is learned and "
                                "saved.",
                        "values": {0: "Disabled", 1: "Learn",
                                   2: "Learn and save"}},
    "MOT_PWM_TYPE": {"desc": "Output protocol to the ESCs.",
                     "values": {0: "Normal", 1: "OneShot", 2: "OneShot125",
                                3: "Brushed", 4: "DShot150", 5: "DShot300",
                                6: "DShot600", 7: "DShot1200"},
                     "reboot": True},
    "MOT_BAT_VOLT_MAX": {"desc": "Battery voltage at which thrust is scaled "
                                 "down, 0 to disable.", "unit": "V"},
    "MOT_BAT_VOLT_MIN": {"desc": "Battery voltage at which thrust is scaled "
                                 "up.", "unit": "V"},
    "BATT_MONITOR": {"desc": "How the battery is measured.", "reboot": True},
    "BATT_CAPACITY": {"desc": "Battery capacity.", "unit": "mAh"},
    "BATT_LOW_VOLT": {"desc": "Voltage that counts as low.", "unit": "V"},
    "BATT_CRT_VOLT": {"desc": "Voltage that counts as critical.", "unit": "V"},
    "BATT_LOW_MAH": {"desc": "Remaining capacity that counts as low, 0 to "
                             "disable.", "unit": "mAh"},
    "BATT_FS_LOW_ACT": {"desc": "What happens on a low battery.",
                        "values": {0: "None", 1: "Land", 2: "RTL",
                                   3: "SmartRTL, else RTL",
                                   4: "SmartRTL, else land", 5: "Terminate",
                                   6: "Auto DO_LAND_START, else RTL"}},
    "BATT_FS_CRT_ACT": {"desc": "What happens on a critical battery.",
                        "values": {0: "None", 1: "Land", 2: "RTL",
                                   3: "SmartRTL, else RTL",
                                   4: "SmartRTL, else land", 5: "Terminate",
                                   6: "Auto DO_LAND_START, else RTL"}},

    # ── compass, GPS, ports, logging
    "COMPASS_USE": {"desc": "Use the first compass for heading. The ground "
                            "magnetic anomaly indoors is why this is "
                            "sometimes turned off.", "values": _OFF_ON},
    "COMPASS_USE2": {"desc": "Use the second compass.", "values": _OFF_ON},
    "COMPASS_USE3": {"desc": "Use the third compass.", "values": _OFF_ON},
    "COMPASS_ENABLE": {"desc": "Run the compass drivers at all.",
                       "values": _OFF_ON, "reboot": True},
    "COMPASS_LEARN": {"desc": "In-flight compass offset learning.",
                      "values": {0: "Disabled", 1: "Internal learning",
                                 2: "EKF learning", 3: "In-flight learning"}},
    "COMPASS_ORIENT": {"desc": "How the first compass is mounted."},
    "GPS_TYPE": {"desc": "Which GPS is fitted on the first port. 0 means "
                         "none, which is the indoor configuration.",
                 "reboot": True},
    "GPS1_TYPE": {"desc": "Which GPS is fitted on the first port "
                          "(ArduPilot 4.5 and later).", "reboot": True},
    "SERIAL{n}_PROTOCOL": {"desc": "What is connected to serial port {n}.",
                           "reboot": True},
    "SERIAL{n}_BAUD": {"desc": "Baud rate of serial port {n}.",
                       "reboot": True},
    "SCHED_LOOP_RATE": {"desc": "Main loop rate.", "unit": "Hz",
                        "reboot": True},
    "LOG_BITMASK": {"desc": "What is written to the onboard log. The "
                            "vibration and estimator analysis needs IMU and "
                            "EKF logging on."},
    "LOG_DISARMED": {"desc": "Keep logging while disarmed. Useful for "
                             "bench work; it fills the card.",
                     "values": _OFF_ON},
    "LOG_FILE_DSRMROT": {"desc": "Start a new log file on each disarm.",
                         "values": _OFF_ON},
    "SR{n}_POSITION": {"desc": "Position message rate on link {n}.",
                       "unit": "Hz"},
    "SR{n}_EXTRA1": {"desc": "Attitude message rate on link {n}.",
                     "unit": "Hz"},
}


def _expand() -> Dict[str, Dict[str, Any]]:
    """`EK3_SRC{n}_POSXY` stands for the three source sets; `RNGFND{n}_TYPE`
    for the rangefinder instances. One entry, written once, describes them
    all."""
    out: Dict[str, Dict[str, Any]] = {}
    spans = {"EK3_SRC": range(1, 4), "RNGFND": range(1, 11),
             "SERIAL": range(0, 9), "SR": range(0, 4),
             "INS_ACC": range(1, 4)}
    for key, info in META.items():
        if "{n}" not in key:
            out[key] = info
            continue
        span = next((v for k, v in spans.items() if key.startswith(k)),
                    range(1, 4))
        for n in span:
            entry = dict(info)
            entry["desc"] = entry["desc"].replace("{n}", str(n))
            out[key.replace("{n}", str(n))] = entry
    return out


EXPANDED = _expand()


def group_of(name: str) -> str:
    """The section a parameter belongs to: longest matching prefix, else the
    part of the name before the first underscore."""
    best = ""
    label = ""
    for prefix, text in GROUPS:
        if name.startswith(prefix) and len(prefix) > len(best):
            best, label = prefix, text
    if label:
        return label
    head = name.split("_", 1)[0]
    return head or "Other"


def describe(name: str, pdef: Optional[Dict[str, Dict[str, Any]]] = None
             ) -> Dict[str, Any]:
    """Everything known about one parameter name. The firmware's own
    definitions come first where they exist, with the curated entries filling
    the gaps, because the file that shipped with the firmware is right about
    that firmware and this module is only right about what it has checked."""
    info: Dict[str, Any] = {"group": group_of(name)}
    for src in ((pdef or {}).get(name), EXPANDED.get(name)):
        for k, v in (src or {}).items():
            info.setdefault(k, v)
    return info


# ── ArduPilot's own definitions, if the operator has the file
def load_pdef(path: str) -> Tuple[Dict[str, Dict[str, Any]], str]:
    """Parse an `apm.pdef.xml` from disk.

    Every ArduPilot build publishes one; it holds the description, units,
    range, enumeration and reboot flag for every parameter in that firmware.
    Returns (table, note) and never raises: a missing or broken file leaves
    the curated descriptions in charge and the note says why.
    """
    p = Path(path).expanduser()
    if not path:
        return {}, ""
    if not p.is_file():
        return {}, f"{p} not found: using the built-in descriptions"
    try:
        root = ET.parse(p).getroot()
    except (ET.ParseError, OSError) as e:
        return {}, f"{p.name} could not be read ({e}): using the built-in " \
                   f"descriptions"
    out: Dict[str, Dict[str, Any]] = {}
    for param in root.iter("param"):
        raw = param.get("name") or ""
        name = raw.split(":")[-1].strip()          # "ArduCopter:ATC_RAT_RLL_P"
        if not name:
            continue
        info: Dict[str, Any] = {}
        doc = (param.get("humanName") or "").strip()
        text = (param.findtext("field[@name='Description']")
                or param.get("documentation") or "").strip()
        desc = " ".join(x for x in (doc, text) if x)
        if desc:
            info["desc"] = " ".join(desc.split())
        for field in param.iter("field"):
            fname, val = field.get("name"), (field.text or "").strip()
            if not val:
                continue
            if fname == "Units":
                info["unit"] = val
            elif fname == "Range":
                bits = val.replace(",", " ").split()
                if len(bits) >= 2:
                    try:
                        info["range"] = (float(bits[0]), float(bits[1]))
                    except ValueError:
                        pass
            elif fname == "RebootRequired":
                info["reboot"] = val.lower().startswith("t")
            elif fname == "Increment":
                try:
                    info["step"] = float(val)
                except ValueError:
                    pass
        values = {}
        for v in param.iter("value"):
            code, label = v.get("code"), (v.text or "").strip()
            if code is None:
                continue
            try:
                values[float(code) if "." in code else int(code)] = label
            except ValueError:
                continue
        if values:
            # ArduPilot writes bitmasks as <values> too; the <field
            # name="Bitmask"> form is the one that means bits
            info["values"] = values
        mask = param.findtext("field[@name='Bitmask']")
        if mask:
            bits = {}
            for part in mask.split(","):
                if ":" in part:
                    num, label = part.split(":", 1)
                    try:
                        bits[int(num.strip())] = label.strip()
                    except ValueError:
                        continue
            if bits:
                info["bits"] = bits
                info.pop("values", None)
        if info:
            out[name] = info
    note = (f"{p.name}: {len(out)} parameters described" if out else
            f"{p.name} held no parameter definitions")
    return out, note
