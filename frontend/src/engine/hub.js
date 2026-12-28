// The link to the drone: telemetry, arming, the emergency landing, the
// calibrations and the motor test.
//
// This is backend/app/mavlink_link.py for the version that has no backend.
// It is kept in the same order, with the same names, the same rules and the
// same English messages (the page translates those), so the two can be read
// side by side. A change to how the drone is spoken to belongs in both, and
// the suites in testtools/ run against either one. Left out here: missions,
// the simulator, and serial ports on another machine.
import { mono, sleep, wall } from './bus.js'
import { Parser, encode } from './mavlink.js'
import { CMD, COPTER_MODES, MESSAGES } from './messages.js'

const MODE_NUM = Object.fromEntries(Object.entries(COPTER_MODES).map(([n, name]) => [name, Number(n)]))
// modes that hold altitude by themselves: a low throttle stick does not drop
// the drone, so these are the only ones a landing in the air is cancelled into
const HOLD_MODES = ['ALT_HOLD', 'LOITER', 'POSHOLD', 'FLOWHOLD']
// modes that are fine to restore on the ground (ArduCopter will not arm in LAND)
const GROUND_MODES = ['STABILIZE', 'ACRO', ...HOLD_MODES]
// a heartbeat younger than this counts as knowing whether the drone is armed
const HB_FRESH_S = 2.0
// modes ArduCopter arms in from a ground station (LAND, RTL, BRAKE... do not)
const ARMABLE = ['STABILIZE', 'ACRO', 'ALT_HOLD', 'LOITER', 'POSHOLD', 'FLOWHOLD',
  'GUIDED', 'GUIDED_NOGPS', 'SPORT', 'DRIFT']
const GPS_FIX = { 0: 'no GPS', 1: 'no fix', 2: '2D fix', 3: '3D fix', 4: 'DGPS',
  5: 'RTK float', 6: 'RTK fixed', 7: 'static', 8: 'PPP' }

const MAV_TYPE_GCS = 6
const MAV_AUTOPILOT_ARDUPILOTMEGA = 3
const MAV_AUTOPILOT_INVALID = 8
const FLAG_CUSTOM_MODE = 1
const FLAG_ARMED = 128
const ACCEPTED = 0                       // MAV_RESULT_ACCEPTED
const FACING_DOWN = 25                   // MAV_SENSOR_ROTATION_PITCH_270

// MAV_SYS_STATUS_SENSOR bits, by the names the Status tab uses
const SYS_SENSORS = [['gyro', 0x01], ['accel', 0x02], ['mag', 0x04], ['baro', 0x08],
  ['gps', 0x20], ['flow', 0x40], ['vision', 0x80], ['rangefinder', 0x100],
  ['motors', 0x8000], ['rc', 0x10000], ['ahrs', 0x200000],
  ['logging', 0x1000000], ['battery', 0x2000000], ['proximity', 0x4000000],
  ['prearm', 0x10000000]]

const sensorFlags = (present, enabled, health) => Object.fromEntries(SYS_SENSORS.map(([k, b]) =>
  [k, { present: !!(present & b), enabled: !!(enabled & b), healthy: !!(health & b) }]))

const ID = (name) => MESSAGES[name].id

// what is asked for (Hz); kept low because the ELRS link is narrow
const STREAMS = [['ATTITUDE', 4], ['VFR_HUD', 4], ['GLOBAL_POSITION_INT', 2],
  ['LOCAL_POSITION_NED', 2], ['DISTANCE_SENSOR', 4], ['SYS_STATUS', 1],
  ['BATTERY_STATUS', 1], ['GPS_RAW_INT', 1], ['EKF_STATUS_REPORT', 1]]
// A wire is not narrow, so attitude comes fast enough over it for the Status
// tab's drone to move with the real one.
const WIRE_ATTITUDE_HZ = 50
const WIRE_FAST_BAUD = 115200            // below this a "wire" is usually a telemetry radio
// Bluetooth is in between, and some modules are slow. The backend has none.
const BLUETOOTH_ATTITUDE_HZ = 10

const SENSOR_MSGS = ['RAW_IMU', 'SCALED_IMU2', 'SCALED_IMU3']
const SENSOR_INSTANCE = { RAW_IMU: 0, SCALED_IMU2: 1, SCALED_IMU3: 2 }
const MAG_CAL_MSGS = ['MAG_CAL_PROGRESS', 'MAG_CAL_REPORT']

// the positions AP_AccelCal asks for, and its two ways of saying it is over
const ACCEL_POS = { 1: 'level', 2: 'left', 3: 'right', 4: 'nose_down', 5: 'nose_up', 6: 'back' }
const ACCEL_POS_SUCCESS = 16777215
const ACCEL_POS_FAILED = 16777216
const MAG_CAL_STATUS = { 0: 'not_started', 1: 'waiting', 2: 'step_one', 3: 'step_two',
  4: 'success', 5: 'failed', 6: 'bad_orientation', 7: 'bad_radius' }
const MAG_CAL_DONE = ['success', 'failed', 'bad_orientation', 'bad_radius']

// Why a flight controller can be silent: these option bits keep every status
// message off a link while telemetry and commands go on working. The whole
// story is in mavlink_link.py.
const STATUSTEXT_BITS = {
  MAV: { 1: 'don’t forward MAVLink — this marks the link private',
    4: 'unicast — no unrequested telemetry on this link' },
  SERIAL: { 10: 'don’t forward MAVLink — this marks the link private' },
}
const OPTION_PARAMS = [...[1, 2, 3, 4, 5].map((i) => `MAV${i}_OPTIONS`),
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `SERIAL${i}_OPTIONS`)]

/** The option parameters whose bits would stop status messages reaching this
    app, given a way to look a parameter's value up. */
export function statustextSuspects (valueOf) {
  const out = []
  for (const name of OPTION_PARAMS) {
    const v = valueOf(name)
    if (v === null || v === undefined) continue
    const bits = STATUSTEXT_BITS[name.startsWith('MAV') ? 'MAV' : 'SERIAL']
    const why = Object.entries(bits).filter(([bit]) => Math.trunc(v) & (1 << Number(bit))).map(([, text]) => text)
    if (why.length) out.push({ param: name, value: Math.trunc(v), why })
  }
  return out
}

const REBOOTING = 'the flight controller is rebooting'
const RESTARTED = 'the flight controller has restarted'

// when the parameters are read by themselves; see loadParams()
const MAV_STATE_STANDBY = 3              // below this the board is still starting
const BOOTING_S = 10.0                   // how long that is waited for
const NAME_S = 3.0                       // and how long for what the board is
const SILENT_S = 3.0                     // see checkClock()
const REBOOT_S = 4.0                     // over the radio, what comes this early was sent before the restart

const deg = (rad) => (rad * 180) / Math.PI
const r1 = (x) => Math.round(x * 10) / 10
const r2 = (x) => Math.round(x * 100) / 100

const blank = () => ({
  connected: false, source: 'mavlink',
  heartbeat_age_s: null, sysid: null, autopilot: null,
  armed: false, mode: null, system_status: null,
  battery: { voltage: null, current: null, remaining_pct: null },
  altitude: { relative_m: null, rangefinder_m: null, source: null },
  speed: { ground_mps: null, vertical_mps: null },
  gps: { fix_type: null, fix_label: null, satellites: null, lat: null, lon: null, hdop: null },
  // how far each measurement is from what the EKF expects: 0 is a perfect
  // match, and from 1 on it is not believed
  ekf: { flags: null, velocity: null, position: null, height: null, compass: null, terrain: null },
  heading_deg: null,
  attitude: { roll_deg: null, pitch_deg: null, yaw_deg: null },
  local: { x: null, y: null, z: null },
  link: { rssi: null, remrssi: null, rx_packets_s: 0, drone_addr: null, mission_attached: false,
    transport: null, device: null, baud: null },
  // what the flight controller says it is, from its boot banner
  fc: { board: null, vehicle: null, version: null, os: null, git: null },
  // RC input and servo output, streamed only while the RC page is open
  rc: { channels: [], rssi: null, t: null },
  servo: { outputs: [], t: null },
  // per-instance readings, only while a calibration page is watching
  imu: {},          // index -> {acc: [x,y,z] m/s², gyro: [..] rad/s, t}
  mag: {},          // index -> {field: [x,y,z] mGauss, t}
  calibration: noCalibration(),
  // A motor test arms the motors: ArduPilot does that itself for as long as
  // it lasts, and the page has to read "armed" in that light.
  motor_test: { until: null, seq: null, active: false },
  statustext: [],
  sensors: null,
  fc_quiet: { quiet: false, lines: 0, since_s: null, last_s: null, checked: false, suspects: [] },
})

const noCalibration = () => ({
  kind: null,             // null | 'accel' | 'level' | 'compass'
  state: null,            // 'running' | 'done' | 'failed' | 'cancelled'
  step: null,             // which position the board is asking for
  steps: [],              // the positions it has asked for so far
  progress: null,         // 0..1 for a compass run
  per_compass: {},        // index -> {pct, state, fitness}
  message: null,
  started: null,
})

/** Pick the board and the firmware out of ArduPilot's boot banner: the line
    after the ChibiOS one begins with the board's name, which no other message
    carries. `state` remembers that one line between calls. */
export function readBanner (raw, fc, state) {
  const line = raw.trim()
  if (!line) return
  let m = /^(Ardu[A-Za-z]+|APM:[A-Za-z]+)\s+[Vv]?(\d+\.\d+(?:\.\d+)?\S*)(?:\s+\(([0-9a-f]+)\))?/.exec(line)
  if (m) {
    fc.vehicle = m[1].replace('APM:', 'Ardu')
    fc.version = m[2]
    fc.git = m[3] || null
    state.after_os = false
    return
  }
  m = /^ChibiOS:\s*(\S+)/.exec(line)
  if (m) {
    fc.os = m[1]
    state.after_os = true             // the next line names the board
    return
  }
  if (state.after_os) {
    state.after_os = false
    const word = line.split(/\s+/)[0]
    if (/^[A-Za-z][A-Za-z0-9_-]{2,29}$/.test(word)) fc.board = word
  }
}

/**
 * One drone, over whichever link is in use.
 *
 * A link is anything with kind, send(bytes) -> bool, ready(), close() and
 * describe(). What arrives on it is handed to feed().
 */
export class Hub {
  constructor (bus, { quietAfterS = 25 } = {}) {
    this.bus = bus
    this.quietAfterS = quietAfterS
    this.params = null                // set by the engine: both need each other
    this.logs = null
    this.link = null
    this.parser = new Parser()
    this.seq = 0
    this.target = [1, 1]
    this.t = blank()
    this.lastHb = 0                   // 0: none yet
    this.rx = 0
    this.rxT0 = mono()
    this.lastStreamReq = 0
    this.ack = {}
    this.banner = { after_os: false, asked: 0, tries: 0 }
    this.st = { count: 0, last: null }
    this.linkUpAt = null
    this.clock = null                 // the board's own clock, and when it was heard
    this.loadFrom = 0                 // no parameters by themselves before this
    this.quiet = { asked: 0, tries: 0 }
    this.quietResult = { checked: false, suspects: [] }
    this.seen = {}                    // when each group last arrived
    this.eland = { active: false, prev_mode: null, t: 0, wall: null }
    this.broken = false               // said once that a message was unusable
    this.timer = null
  }

  // ───────────── lifecycle
  start () {
    this.housekeeping()
    this.timer = setInterval(() => this.housekeeping(), 1000)
  }

  stop () {
    clearInterval(this.timer)
    this.link?.close()
    this.link = null
  }

  /** Put a new link in place of the current one. */
  use (link, done) {
    const old = this.link
    this.link = link
    if (old && old !== link) old.close()
    this.parser.reset()
    // whatever was known came from the other link, and none of it is true of
    // this one until it says so itself
    this.forgetDrone()
    this.lastStreamReq = 0            // ask the new link for its streams at once
    if (done) this.bus.logline('link', done)
    return { ok: true, ...link.describe() }
  }

  /** No link at all, until somebody connects again. */
  disconnect () {
    const old = this.link
    this.link = null
    old?.close()
    this.forgetDrone()
    this.bus.logline('link', 'disconnected from the drone')
    return { ok: true, transport: null }
  }

  /** The wire is still ours but nothing is on the end of it: the board is
      rebooting or was unplugged. Forget the drone until it speaks again. */
  wireGone (rebooting) {
    this.parser.reset()
    this.forgetDrone(rebooting ? REBOOTING : undefined)
    this.lastStreamReq = 0
  }

  /** Drop everything learned about the aircraft: it belongs to whatever was
      on the other end of the old link. */
  forgetDrone (why = 'the link changed') {
    this.t = blank()
    this.seen = {}
    this.lastHb = 0
    this.linkUpAt = null
    this.clock = null
    // what comes next may be another aircraft: half of its log must not end
    // up in this one's
    if (why !== REBOOTING) this.logs.cancel()
    this.params.forget(why)
  }

  /** A drone is there that was not a moment ago, or that has restarted: start
      the counts again, and ask afresh for its telemetry and what it is. */
  linkUp (now) {
    this.linkUpAt = now
    this.st = { count: 0, last: null }
    this.quiet = { asked: 0, tries: 0 }
    this.quietResult = { checked: false, suspects: [] }
    this.banner = { after_os: false, asked: 0, tries: 0 }
    this.lastStreamReq = 0
  }

  // ───────────── receiving
  feed (link, bytes) {
    if (link !== this.link) return
    for (const m of this.parser.push(bytes)) {
      this.rx++
      try {
        this.handle(m)
      } catch (e) {                    // one message must not stop the others
        if (!this.broken) this.bus.logline('link', `could not use a ${m.name} message: ${e.message}`, 'error')
        this.broken = true
      }
    }
  }

  handle ({ name, sysid, compid, f }) {
    const now = mono()
    if (name === 'PARAM_VALUE') return this.params.onParamValue(f)
    if (name === 'LOG_DATA') return this.logs.onLogData(f)
    if (name === 'LOG_ENTRY') return this.logs.onLogEntry(f)
    const fresh = (k) => now - (this.seen[k] ?? -1e9) < 2.0
    const T = this.t
    if (name === 'HEARTBEAT') {
      if (compid !== 1 || f.type === MAV_TYPE_GCS) return undefined
      // a link coming up from nothing, or back after a gap long enough that
      // the board may have rebooted (checkClock tells whether it has)
      if (!this.lastHb || now - this.lastHb > 5.0) {
        this.linkUp(now)
        this.params.retry()
      }
      this.lastHb = now
      this.target = [sysid, compid]
      T.sysid = sysid
      T.armed = !!(f.base_mode & FLAG_ARMED)
      T.mode = COPTER_MODES[f.custom_mode] ?? `MODE ${f.custom_mode}`
      T.system_status = f.system_status
      T.autopilot = f.autopilot === MAV_AUTOPILOT_ARDUPILOTMEGA ? 'ArduPilot' : String(f.autopilot)
    } else if (name === 'SYS_STATUS') {
      this.seen.battery = now
      this.seen.sys = now
      T.sensors = sensorFlags(f.onboard_control_sensors_present, f.onboard_control_sensors_enabled,
        f.onboard_control_sensors_health)
      if (f.voltage_battery !== 0 && f.voltage_battery !== 65535) T.battery.voltage = f.voltage_battery / 1000
      if (f.current_battery !== -1) T.battery.current = f.current_battery / 100
      if (f.battery_remaining !== -1) T.battery.remaining_pct = f.battery_remaining
    } else if (name === 'BATTERY_STATUS') {
      this.seen.battery = now
      if (f.battery_remaining !== -1) T.battery.remaining_pct = f.battery_remaining
    } else if (name === 'VFR_HUD') {
      this.seen.hud = now
      T.speed.ground_mps = f.groundspeed
      T.speed.vertical_mps = f.climb
      if (!fresh('attitude')) T.heading_deg = f.heading
    } else if (name === 'ATTITUDE') {
      this.checkClock(f.time_boot_ms / 1000, now)
      this.seen.attitude = now
      T.attitude = { roll_deg: deg(f.roll), pitch_deg: deg(f.pitch), yaw_deg: deg(f.yaw) }
      T.heading_deg = ((deg(f.yaw) % 360) + 360) % 360
      // straight to the page, not at the next telemetry tick
      this.bus.publish('attitude', T.attitude)
    } else if (name === 'GLOBAL_POSITION_INT') {
      this.seen.global = now
      T.altitude.relative_m = f.relative_alt / 1000
      T.altitude.source = T.altitude.source || 'EKF'
      if (f.lat || f.lon) { T.gps.lat = f.lat / 1e7; T.gps.lon = f.lon / 1e7 }
    } else if (name === 'LOCAL_POSITION_NED') {
      this.seen.local = now
      T.local = { x: f.x, y: f.y, z: f.z }
      if (!fresh('global')) T.altitude.relative_m = -f.z
      if (!fresh('hud')) {
        T.speed.ground_mps = Math.hypot(f.vx, f.vy)
        T.speed.vertical_mps = -f.vz
      }
    } else if (name === 'DISTANCE_SENSOR') {
      if (f.orientation === FACING_DOWN) {
        this.seen.range = now
        T.altitude.rangefinder_m = f.current_distance / 100
        T.altitude.source = 'rangefinder'
      }
    } else if (name === 'RANGEFINDER') {
      T.altitude.rangefinder_m = f.distance
    } else if (name === 'GPS_RAW_INT') {
      this.seen.gps = now
      T.gps.fix_type = f.fix_type
      T.gps.fix_label = GPS_FIX[f.fix_type] ?? '?'
      T.gps.satellites = f.satellites_visible === 255 ? null : f.satellites_visible
      T.gps.hdop = f.eph === 65535 ? null : f.eph / 100
    } else if (name === 'EKF_STATUS_REPORT') {
      this.seen.ekf = now
      const off = (v) => (Number.isFinite(v) ? v : 1)      // an EKF that has come apart sends NaN: as bad as it gets
      T.ekf = { flags: f.flags, velocity: off(f.velocity_variance), position: off(f.pos_horiz_variance),
        height: off(f.pos_vert_variance), compass: off(f.compass_variance), terrain: off(f.terrain_alt_variance) }
    } else if (name === 'RADIO_STATUS') {
      if (T.link.rssi === null) this.lastStreamReq = 0     // a radio after all: see streams()
      T.link.rssi = f.rssi
      T.link.remrssi = f.remrssi
    } else if (name === 'COMMAND_ACK') {
      this.ack[f.command] = [f.result, now]
    } else if (name === 'COMMAND_LONG') {
      // the only command the board sends us: the next position it wants the
      // vehicle put in for the accelerometer calibration
      if (f.command === CMD.ACCELCAL_VEHICLE_POS) this.onAccelPos(Math.trunc(f.param1))
    } else if (name in SENSOR_INSTANCE) {
      const i = String(SENSOR_INSTANCE[name])
      const t = wall()
      const G = 9.80665
      // a zeroed triple means "this instance has no such sensor": a real
      // accelerometer at rest always reads one g on some axis
      if (f.xacc || f.yacc || f.zacc || f.xgyro || f.ygyro || f.zgyro) {
        T.imu[i] = { acc: [(f.xacc * G) / 1000, (f.yacc * G) / 1000, (f.zacc * G) / 1000],
          gyro: [f.xgyro / 1000, f.ygyro / 1000, f.zgyro / 1000], t }
      }
      if (f.xmag || f.ymag || f.zmag) T.mag[i] = { field: [f.xmag, f.ymag, f.zmag], t }
    } else if (name === 'MAG_CAL_PROGRESS') {
      this.onMagProgress(f)
    } else if (name === 'MAG_CAL_REPORT') {
      this.onMagReport(f)
    } else if (name === 'RC_CHANNELS') {
      T.rc = { channels: Array.from({ length: 16 }, (_, i) => f[`chan${i + 1}_raw`] ?? 0),
        count: f.chancount, rssi: f.rssi === 0 || f.rssi === 255 ? null : Math.round((f.rssi * 100) / 254),
        t: wall() }
    } else if (name === 'SERVO_OUTPUT_RAW') {
      // the ninth output onwards came with MAVLink 2 and is not read here
      T.servo = { outputs: Array.from({ length: 16 }, (_, i) => f[`servo${i + 1}_raw`] ?? 0), t: wall() }
    } else if (name === 'AUTOPILOT_VERSION') {
      // a fallback for the version when the banner was missed; it carries no
      // board name, which is why the banner is asked for
      const v = f.flight_sw_version
      if (v && !T.fc.version) T.fc.version = `${(v >>> 24) & 0xff}.${(v >>> 16) & 0xff}.${(v >>> 8) & 0xff}`
    } else if (name === 'STATUSTEXT') {
      readBanner(f.text, T.fc, this.banner)
      T.statustext = [...T.statustext, { t: wall(), severity: f.severity, text: f.text }].slice(-8)
      this.st.count++
      this.st.last = now
      this.bus.logline('fc', f.text, f.severity <= 4 ? 'warn' : 'info')
    }
    return undefined
  }

  /** How long the board has been running, as every ATTITUDE says. When that
      does not go on from where it was, the board has restarted or this is
      another one, although the link is still the same: a new battery, or a
      second drone on the same radio. Its parameters are read again. */
  checkClock (up, now) {
    const was = this.clock
    const goesOn = !was || (up > was.up - 2 && up - was.up < now - was.at + 10)
    // two of them at once: stay with the first until it has fallen silent
    if (!goesOn && now - was.at < SILENT_S) return
    this.clock = { up, at: now }
    if (goesOn) return
    this.linkUp(now)
    this.t.fc = blank().fc
    if (!this.params.wanted) this.params.forget(RESTARTED)      // or else that is known already
  }

  /** A motor test is about to be asked for, and it will arm the motors for
      about this long. */
  noteMotorTest (seq, secs) {
    this.t.motor_test = { until: wall() + secs + 1.0, seq, active: true }
  }

  clearMotorTest () {
    this.t.motor_test = { until: null, seq: null, active: false }
  }

  telemetry () {
    const now = mono()
    const T = {}
    for (const [k, v] of Object.entries(this.t)) T[k] = v && v.constructor === Object ? { ...v } : v
    const t = wall()
    // The board goes on sending for a moment after it is told to stop:
    // ageing the readings out is what actually makes them stop.
    for (const key of ['imu', 'mag']) {
      T[key] = Object.fromEntries(Object.entries(T[key]).filter(([, r]) => t - (r.t || 0) < 3.0))
    }
    T.motor_test.active = !!(T.motor_test.until && t < T.motor_test.until)
    const up = this.linkUpAt
    const st = this.st
    // One message from the board disproves the suspicion outright, so the
    // finding is reported only while nothing has been heard.
    const found = st.count ? { checked: false, suspects: [] } : this.quietResult
    T.fc_quiet = {
      quiet: !!(up && !st.count && now - up >= this.quietAfterS),
      lines: st.count,
      since_s: up ? r1(now - up) : null,
      last_s: st.last ? r1(now - st.last) : null,
      ...found,
    }
    const age = this.lastHb ? now - this.lastHb : null
    T.heartbeat_age_s = age === null ? null : r2(age)
    T.connected = age !== null && age < 3.0
    // armed or disarmed is known (fresh heartbeat): the arm and emergency
    // buttons go by this, and so do the rules below
    T.state_known = age !== null && age < HB_FRESH_S
    const dt = now - this.rxT0
    if (dt >= 1.0) {
      this.t.link.rx_packets_s = T.link.rx_packets_s = r1(this.rx / dt)
      this.rx = 0
      this.rxT0 = now
    }
    Object.assign(T.link, this.link ? this.link.describe() : { transport: null, drone_addr: null })
    // seconds since each group last arrived (null: never)
    T.ages = Object.fromEntries(['battery', 'gps', 'ekf', 'attitude', 'range', 'local', 'hud', 'sys'].map((k) =>
      [k, k in this.seen ? r1(now - this.seen[k]) : null]))
    const e = this.eland
    // the FC left LAND (radio mode switch, or a cancel): forget it. The grace
    // period covers the heartbeat that still shows the old mode.
    if (e.active && T.mode !== 'LAND' && now - e.t > 3.0) e.active = false
    T.eland = { active: !!(e.active && T.mode === 'LAND'), prev_mode: e.prev_mode, since: e.wall,
      cancel_target: this.cancelTargets(T.armed, e.prev_mode)[0] }
    return T
  }

  // ───────────── sending
  send (name, values) {
    if (!this.link) return false
    this.seq = (this.seq + 1) & 0xff
    return this.link.send(encode(name, values, { seq: this.seq }))
  }

  command (command, params = []) {
    const [sysid, compid] = this.target
    const v = { target_system: sysid, target_component: compid, command, confirmation: 0 }
    params.forEach((p, i) => { v[`param${i + 1}`] = p })
    return this.send('COMMAND_LONG', v)
  }

  setRate (name, hz) {                   // hz 0 stops the message
    return this.command(CMD.SET_MESSAGE_INTERVAL, [ID(name), hz ? Math.trunc(1e6 / hz) : -1])
  }

  /** Once a second: our heartbeat, and the streams every 15 s. */
  housekeeping () {
    this.send('HEARTBEAT', { type: MAV_TYPE_GCS, autopilot: MAV_AUTOPILOT_INVALID, mavlink_version: 3 })
    const now = mono()
    // not during a parameter read: the whole table has to come down the same
    // narrow link and telemetry would crowd it out
    if (!this.params.reading() && this.lastHb && now - this.lastStreamReq > 15) this.askStreams(now)
    this.askBanner(now)
    this.checkQuiet(now)
    this.loadParams(now)
  }

  askStreams (now) {
    this.lastStreamReq = now
    for (const [name, hz] of this.streams()) this.setRate(name, hz)
  }

  /** The parameters are read by themselves, once for every drone that comes.
      Its telemetry is asked for first, and once more here, because it is not
      asked for again until the table is there and the page should be alive
      meanwhile.

      Not while it is armed: then this waits for the landing. And not while the
      board is still starting, because its list grows until it is done. A board
      that has found a mistake in its configuration never gets that far, so
      the wait ends: its parameters are what is needed to mend it. */
  loadParams (now) {
    const { params } = this
    const { armed, fresh } = this.state()
    if (!params.wanted || !fresh || armed || params.busy() || this.logs.busy() || now < this.loadFrom) return
    const up = now - this.linkUpAt
    if (up < 1 || (this.t.system_status < MAV_STATE_STANDBY && up < BOOTING_S)
      || (!this.t.fc.version && up < NAME_S)) return
    this.askStreams(now)
    params.startRead()
  }

  /** The rates to ask for on the link in use: attitude comes much faster over
      a wire, and a little faster over Bluetooth. A radio plugged into USB looks like a wire but is as narrow as
      any radio; it gives itself away by its baud rate or by RADIO_STATUS. */
  streams () {
    const { kind = 'udp', baud } = this.link ?? {}
    const fast = kind === 'bluetooth' ? BLUETOOTH_ATTITUDE_HZ
      : kind === 'udp' || baud < WIRE_FAST_BAUD ? null : WIRE_ATTITUDE_HZ
    if (!fast || this.t.link.rssi !== null) return STREAMS
    return STREAMS.map(([name, hz]) => [name, name === 'ATTITUDE' ? fast : hz])
  }

  /** Work out why the flight controller is saying nothing: when the link has
      been up a while without one status message, read the dozen option
      parameters by name and grade them against STATUSTEXT_BITS. */
  checkQuiet (now) {
    if (!this.lastHb || this.params.busy()) return
    if (this.st.count) {
      if (this.quietResult.suspects.length || this.quietResult.checked) {
        this.quietResult = { checked: false, suspects: [] }
      }
      return
    }
    if (!this.linkUpAt || now - this.linkUpAt < this.quietAfterS) return
    const q = this.quiet
    if (q.tries < 3 && now - q.asked >= 6.0) {
      q.asked = now
      q.tries++
      for (const name of OPTION_PARAMS) this.paramRequestReadName(name)
      if (q.tries === 1) {
        this.bus.logline('safety', 'No messages from the flight controller since the link came up. '
          + 'Checking whether this link is allowed to carry them.', 'warn')
      }
    }
    const suspects = statustextSuspects((n) => this.params.get(n)?.value)
    // finding a culprit settles it; otherwise give the answers time to arrive
    // before saying the link has been cleared
    const checked = !!suspects.length || !!(q.tries && now - q.asked >= 2.0)
    const was = JSON.stringify(this.quietResult.suspects)
    this.quietResult = { checked, suspects }
    if (suspects.length && was !== JSON.stringify(suspects)) {
      this.bus.logline('safety', `${suspects.map((s) => s.param).join(', ')} stops the flight controller sending status `
        + 'messages to this link. Configure → Ports can clear it.', 'error')
    }
  }

  /** Ask the flight controller to say what it is. The banner has usually
      scrolled past before the link is up, so it is asked for again: a few
      times, then left alone, because some builds do not answer. */
  askBanner (now) {
    if (!this.lastHb) return
    const b = this.banner
    if ((this.t.fc.board && this.t.fc.version) || b.tries >= 5 || now - b.asked < 6.0) return
    b.asked = now
    b.tries++
    this.command(CMD.DO_SEND_BANNER)
    this.command(CMD.REQUEST_MESSAGE, [ID('AUTOPILOT_VERSION')])      // version, as a fallback
  }

  /** What the flight controller says it is. */
  identity () { return { ...this.t.fc } }

  // ───────────── emergency landing
  /** {armed, mode, fresh} as last reported by the flight controller. */
  state () {
    return { armed: this.t.armed, mode: this.t.mode, fresh: !!this.lastHb && mono() - this.lastHb < HB_FRESH_S }
  }

  /** Where a cancelled landing goes. In the air: a mode that holds altitude
      by itself (the previous one if it was such a mode, else LOITER, and
      ALT_HOLD if LOITER is refused for lack of a position estimate). On the
      ground: the previous mode, else STABILIZE. */
  cancelTargets (armed, prev) {
    if (armed) {
      const first = HOLD_MODES.includes(prev) ? prev : 'LOITER'
      return first === 'ALT_HOLD' ? [first] : [first, 'ALT_HOLD']
    }
    return [GROUND_MODES.includes(prev) ? prev : 'STABILIZE']
  }

  /** Send a mode change three times (COMMAND_LONG DO_SET_MODE and the older
      SET_MODE), then wait for the heartbeat to show the mode or for an
      ACCEPTED ack. A refusing ack ends the wait about a heartbeat later: acks
      do not say which mode they answer, and a late one may belong to an
      earlier request. */
  async setModeConfirmed (name, timeout) {
    const num = MODE_NUM[name]
    if (!this.linkReady()) {
      return { sent: false, confirmed: false, error: 'no MAVLink link to the drone: use the radio' }
    }
    const tReq = mono()
    for (let i = 0; i < 3; i++) {
      this.command(CMD.DO_SET_MODE, [FLAG_CUSTOM_MODE, num])
      this.send('SET_MODE', { target_system: this.target[0], base_mode: FLAG_CUSTOM_MODE, custom_mode: num })
      await sleep(0.1)
    }
    const deadline = mono() + timeout
    let refusedAt = null
    while (mono() < deadline) {
      const { mode } = this.t
      const ack = this.ack[CMD.DO_SET_MODE]
      const freshAck = ack !== undefined && ack[1] >= tReq
      if (mode === name || (freshAck && ack[0] === ACCEPTED)) return { sent: true, confirmed: true, mode: name }
      if (freshAck && ack[0] !== ACCEPTED) {
        refusedAt = refusedAt ?? mono()
        if (mono() - refusedAt > 1.2) {
          return { sent: true, confirmed: false, refused: true, mode, error: `the flight controller refused ${name}` }
        }
      }
      await sleep(0.05)
    }
    return { sent: true, confirmed: false, mode: this.t.mode, error: `${name} not confirmed within ${timeout} s` }
  }

  /** LAND mode, straight to the flight controller, three times.

      Not sent when the FC reports (fresh heartbeat) that it is disarmed: LAND
      does nothing on the ground, and ArduCopter will not arm in LAND, so it
      would only leave the pilot stuck until the mode switch is flipped. With
      a stale or missing heartbeat the state is unknown, so LAND is sent. */
  async emergencyLand () {
    const { armed, mode, fresh } = this.state()
    if (fresh && !armed) {
      this.bus.logline('safety', 'Emergency land pressed, but the drone is disarmed on the ground: nothing sent', 'info')
      return { sent: false, skipped: 'disarmed', confirmed: false, mode, armed: false }
    }
    this.bus.logline('safety', 'EMERGENCY LANDING requested by the operator', 'error')
    // already in LAND: keep what was before it
    const prev = mode && mode !== 'LAND' ? mode : this.eland.active ? this.eland.prev_mode : null
    const res = await this.setModeConfirmed('LAND', 2.5)
    if (res.sent) this.eland = { active: true, prev_mode: prev, t: mono(), wall: wall() }
    if (res.confirmed) {
      this.bus.logline('safety', `flight controller is in LAND${armed ? '' : ' (it reported disarmed)'}`, 'warn')
    } else if (res.sent) {
      this.bus.logline('safety', 'LAND sent, but not confirmed within 2.5 s: use the radio', 'error')
      res.error = 'not confirmed: take over with the radio'
    }
    res.armed = armed
    return res
  }

  /** Leave LAND after the emergency landing (see cancelTargets). */
  async cancelLand () {
    const { armed, mode } = this.state()
    if (mode !== 'LAND') {
      return { sent: false, confirmed: false, mode, armed, not_in_land: true,
        error: `the flight controller is not in LAND (it is in ${mode || 'an unknown mode'})` }
    }
    const targets = this.cancelTargets(armed, this.eland.prev_mode)
    this.bus.logline('operator', `cancel the emergency landing: switching to ${targets[0]}`
      + (armed ? ' (in the air)' : ' (on the ground)'), 'warn')
    let res = {}
    for (const name of targets) {
      res = await this.setModeConfirmed(name, 2.5)
      if (res.confirmed || !res.sent) break
      this.bus.logline('safety', `${name}: ${res.error}`, 'warn')
      await sleep(0.3)                // let late acks for this attempt arrive first
    }
    if (res.confirmed) {
      this.eland = { active: false, prev_mode: null, t: 0, wall: null }
      this.bus.logline('safety', `landing cancelled: flight controller in ${res.mode}`
        + (armed ? '. Fly it with the radio.' : '. It can be armed again.'), 'warn')
    } else {
      this.bus.logline('safety', `cancel failed (${res.error}): still in LAND`, 'error')
    }
    res.armed = armed
    return res
  }

  // ───────────── arm / disarm
  /** Arm without forcing: the FC's own pre-arm checks decide. A mode that
      cannot arm (LAND after a landing, RTL...) is first switched to the mode
      before the emergency landing, or STABILIZE. */
  async arm () {
    const { armed, mode: was, fresh } = this.state()
    let mode = was
    if (!fresh) return { ok: false, armed, mode, error: 'no fresh heartbeat from the flight controller' }
    if (armed) return { ok: true, armed: true, mode, note: 'already armed' }
    let switched = null
    if (!ARMABLE.includes(mode)) {
      const target = this.cancelTargets(false, this.eland.active ? this.eland.prev_mode : null)[0]
      const r = await this.setModeConfirmed(target, 2.5)
      if (!r.confirmed) {
        return { ok: false, armed: false, mode,
          error: `${mode} cannot arm, and switching to ${target} failed: ${r.error}` }
      }
      switched = `${mode} → ${target}`
      this.bus.logline('operator', `${mode} cannot arm: switched to ${target} first`, 'warn')
      this.eland.active = false
      mode = target
    }
    this.bus.logline('operator', `arm requested (${mode})`, 'warn')
    return { ...await this.armDisarm(true), mode, switched }
  }

  /** Disarm without forcing: ArduCopter refuses while it is flying. */
  async disarm () {
    const { armed, mode, fresh } = this.state()
    if (!fresh) return { ok: false, armed, mode, error: 'no fresh heartbeat from the flight controller' }
    if (!armed) return { ok: true, armed: false, mode, note: 'already disarmed' }
    this.bus.logline('operator', 'disarm requested', 'warn')
    return { ...await this.armDisarm(false), mode }
  }

  async armDisarm (arm) {
    const want = arm ? 'armed' : 'disarmed'
    if (!this.linkReady()) return { ok: false, armed: !arm, error: 'no MAVLink link to the drone' }
    const tReq = mono()
    const tWall = wall()
    let nextSend = tReq
    let refusedAt = null
    while (mono() < tReq + 3.5) {
      const now = mono()
      if (now >= nextSend && refusedAt === null) {
        this.command(CMD.COMPONENT_ARM_DISARM, [arm ? 1 : 0])
        nextSend = now + 1.2              // once more if nothing came back
      }
      const ack = this.ack[CMD.COMPONENT_ARM_DISARM]
      const freshAck = ack !== undefined && ack[1] >= tReq
      if ((this.t.armed === arm && this.lastHb >= tReq) || (freshAck && ack[0] === ACCEPTED)) {
        this.bus.logline('safety', `flight controller ${want}`, arm ? 'warn' : 'info')
        return { ok: true, armed: arm }
      }
      if (freshAck && ack[0] !== ACCEPTED) {
        refusedAt = refusedAt ?? now
        if (now - refusedAt > 0.6) break  // its reason (STATUSTEXT) follows the ack
      }
      await sleep(0.05)
    }
    const texts = this.t.statustext.filter((x) => x.t >= tWall - 0.05).map((x) => x.text)
    let why = texts.filter((x) => /^(prearm|arm|disarm)/i.test(x))
    if (!why.length) why = texts.slice(-2)
    const reason = why.slice(-3).join('; ')
      || (refusedAt !== null ? 'the flight controller refused' : 'no answer from the flight controller')
    this.bus.logline('safety', `${arm ? 'arming' : 'disarming'} failed: ${reason}`, 'error')
    return { ok: false, armed: !arm, error: reason }
  }

  // ───────────── parameters (driven by ParamStore)
  linkReady () { return !!this.link && this.link.ready() }

  _to () { return { target_system: this.target[0], target_component: this.target[1] } }

  paramRequestList () { return this.send('PARAM_REQUEST_LIST', this._to()) }

  /** One parameter by its place in the list: how a gap left by a lost message
      is filled. */
  paramRequestReadIndex (index) {
    return this.send('PARAM_REQUEST_READ', { ...this._to(), param_id: '', param_index: index })
  }

  /** One parameter by name. Index -1 is what says 'use the name'. */
  paramRequestReadName (name) {
    return this.send('PARAM_REQUEST_READ', { ...this._to(), param_id: name, param_index: -1 })
  }

  /** ArduPilot carries every parameter as a float on the wire, whatever its
      own type, and answers with what it stored. ParamStore waits for that. */
  paramSet (name, value, type) {
    return this.send('PARAM_SET', { ...this._to(), param_id: name, param_value: value, param_type: type })
  }

  // ───────────── the Configure tab
  /** RC_CHANNELS and SERVO_OUTPUT_RAW, only while someone is watching. */
  rcStream (on, hz = 5) {
    const ok = ['RC_CHANNELS', 'SERVO_OUTPUT_RAW'].map((m) => this.setRate(m, on ? hz : 0)).every(Boolean)
    if (!on) {
      this.t.rc = { channels: [], rssi: null, t: null }
      this.t.servo = { outputs: [], t: null }
    }
    return ok
  }

  /** The per-instance IMU and compass readings, same bargain. */
  sensorStream (on, hz = 10) {
    const ok = SENSOR_MSGS.map((m) => this.setRate(m, on ? hz : 0)).every(Boolean)
    if (!on) {
      this.t.imu = {}
      this.t.mag = {}
    }
    return ok
  }

  // ───────────── calibration
  setCal (patch) {
    this.t.calibration = { ...noCalibration(), started: wall(), ...patch }
  }

  onAccelPos (pos) {
    const cal = this.t.calibration
    if (cal.kind !== 'accel' && cal.kind !== 'level') return     // an echo, or a stale run
    if (pos === ACCEL_POS_SUCCESS) {
      Object.assign(cal, { state: 'done', step: null, message: 'Accelerometer calibration saved.' })
    } else if (pos === ACCEL_POS_FAILED) {
      Object.assign(cal, { state: 'failed', step: null, message: 'Accelerometer calibration failed.' })
    } else if (pos in ACCEL_POS) {
      const name = ACCEL_POS[pos]
      Object.assign(cal, { state: 'running', step: name })
      if (!cal.steps.includes(name)) cal.steps = [...cal.steps, name]
    }
  }

  onMagProgress (f) {
    const cal = this.t.calibration
    if (cal.kind !== 'compass') return
    cal.per_compass = { ...cal.per_compass, [String(f.compass_id)]: {
      pct: f.completion_pct, state: MAG_CAL_STATUS[f.cal_status] ?? '?', attempt: f.attempt, fitness: null } }
    cal.progress = Math.min(...Object.values(cal.per_compass).map((c) => c.pct)) / 100
    cal.state = 'running'
  }

  onMagReport (f) {
    const cal = this.t.calibration
    if (cal.kind !== 'compass') return
    const i = String(f.compass_id)
    const state = MAG_CAL_STATUS[f.cal_status] ?? '?'
    const was = cal.per_compass[i] || {}
    cal.per_compass = { ...cal.per_compass, [i]: { ...was, state,
      pct: state === 'success' ? 100 : was.pct ?? 0,
      fitness: r1(f.fitness),
      autosaved: !!f.autosaved,
      offsets: [r1(f.ofs_x), r1(f.ofs_y), r1(f.ofs_z)],
      orientation: null } }            // a MAVLink 2 field; see mavlink_link.py
    // the run as a whole is only over once every compass has reported
    const per = Object.values(cal.per_compass)
    if (!per.every((c) => MAG_CAL_DONE.includes(c.state))) return
    if (per.every((c) => c.state === 'success')) {
      cal.state = 'done'
      cal.progress = 1.0
      cal.message = per.every((c) => c.autosaved)
        ? 'Compass calibration saved. Reboot to use the new offsets.'
        : 'Compass calibration finished — accept it to save the offsets.'
    } else {
      cal.state = 'failed'
      const bad = {
        bad_orientation: 'a compass is mounted or rotated differently than its parameters say',
        bad_radius: 'the measured field strength is out of range — look for a magnet or a current near the compass',
      }
      const why = per.map((c) => bad[c.state]).find(Boolean)
      cal.message = `Compass calibration failed${why ? ` — ${why}.` : '.'}`
    }
  }

  calibration () { return { ...this.t.calibration } }

  /** Start the guided six-position accelerometer calibration. */
  calibrateAccel () {
    this.setCal({ kind: 'accel', state: 'running', message: 'Waiting for the flight controller…' })
    return this.command(CMD.PREFLIGHT_CALIBRATION, [0, 0, 0, 0, 1])      // param5 = 1: accelerometer
  }

  /** Level the board where it stands. One position, no conversation. */
  calibrateLevel () {
    this.setCal({ kind: 'level', state: 'running', message: 'Hold the drone still and level…' })
    return this.command(CMD.PREFLIGHT_CALIBRATION, [0, 0, 0, 0, 2])      // param5 = 2: level
  }

  /** Tell the board the vehicle is now in the position it asked for. */
  accelPosition (pos) { return this.command(CMD.ACCELCAL_VEHICLE_POS, [pos]) }

  /** Start a compass calibration and ask for its progress messages. */
  compassCalStart (mask, { retry, autosave, delay }) {
    this.setCal({ kind: 'compass', state: 'running', progress: 0,
      message: 'Rotate the drone slowly around every axis.' })
    const ok = MAG_CAL_MSGS.map((m) => this.setRate(m, 2)).every(Boolean)
    return this.command(CMD.DO_START_MAG_CAL, [mask, retry ? 1 : 0, autosave ? 1 : 0, delay, 0]) && ok
  }

  compassCalAccept (mask) {
    if (this.t.calibration.kind === 'compass') this.t.calibration.message = 'Offsets saved. Reboot to use them.'
    return this.command(CMD.DO_ACCEPT_MAG_CAL, [mask])
  }

  compassCalCancel (mask) {
    const ok = this.command(CMD.DO_CANCEL_MAG_CAL, [mask])
    for (const m of MAG_CAL_MSGS) this.setRate(m, 0)       // and give the bandwidth back
    if (this.t.calibration.kind === 'compass') {
      Object.assign(this.t.calibration, { state: 'cancelled', message: 'Compass calibration stopped.' })
    }
    return ok
  }

  /** Spin one motor, by its place in the frame's test order. ArduPilot arms
      the motors for the duration and turns off the throttle, GCS and EKF
      failsafes while it runs. The rules about when this may be sent are in
      api.js; this only sends. */
  motorTest (seq, throttlePct, timeoutS) {
    // param2 0: throttle in percent; param5 0: one motor, not a sequence
    return this.command(CMD.DO_MOTOR_TEST, [seq, 0, throttlePct, timeoutS, 0])
  }

  /** End the test now: a zero timeout stops it on the next output. */
  motorTestStop () { return this.command(CMD.DO_MOTOR_TEST, [1, 0, 0, 0, 0]) }

  /** Reboot the flight controller. It does not answer this: it is already
      gone by then, so the page watches for the heartbeat coming back. Refused
      while armed, which would drop a flying aircraft out of the sky. */
  async reboot () {
    if (this.t.armed) return { ok: false, error: 'the drone is armed: disarm before rebooting' }
    if (!this.linkReady()) return { ok: false, error: 'no MAVLink link to the drone' }
    this.bus.logline('operator', 'reboot requested: the link will drop for a few seconds', 'warn')
    this.link.expectReboot?.()
    for (let i = 0; i < 3; i++) {     // it may be gone before the second arrives
      this.command(CMD.PREFLIGHT_REBOOT_SHUTDOWN, [1])      // 1 = reboot the autopilot
      await sleep(0.08)
    }
    // the parameter table belongs to the firmware that is on its way out
    this.params.forget(REBOOTING)
    this.loadFrom = mono() + REBOOT_S
    this.lastHb = 0                   // so the heartbeat coming back reads as new
    this.clock = null
    return { ok: true, sent: true }
  }

  // ───────────── the flight controller's logs (driven by LogStore)
  logRequestList (start = 0, end = 0xffff) { return this.send('LOG_REQUEST_LIST', { ...this._to(), start, end }) }

  /** A byte range of one log, streamed back as LOG_DATA in 90-byte pieces. */
  logRequestData (id, ofs, count) { return this.send('LOG_REQUEST_DATA', { ...this._to(), id, ofs, count }) }

  logRequestEnd () { return this.send('LOG_REQUEST_END', this._to()) }

  logErase () { return this.send('LOG_ERASE', this._to()) }
}
