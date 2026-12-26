// What the page may ask for, and when it is refused.
//
// The rules of backend/app/main.py for the version that has no backend, with
// the same names as src/api/client.js and the same English reasons. The page
// disables its buttons on the same facts, but that is a courtesy; these are
// the checks that count, because the answer can change in between.
import { wall } from './bus.js'

/** A refusal, with the number the backend would have answered with. */
export class Refused extends Error {
  constructor (status, message) {
    super(message)
    this.status = status
  }
}

const refuse = (status, message) => { throw new Refused(status, message) }
// a result with an error in it, as the hub and the stores give it, or a throw
const orRefuse = (res, status, ok = 'ok') => (res[ok] ? res : refuse(status, res.error))

const MOTOR_TEST_MAX_PCT = 25
const MOTOR_TEST_MAX_S = 8
const MAX_CHANGES = 200
const MAX_FILE = 4_000_000
const NOT_SENT = 'nothing could be sent to the drone'

// a number the page sent, or what to use when it sent none
const number = (v, fallback, what) => {
  const n = v === undefined || v === null ? fallback : Number(v)
  return Number.isFinite(n) ? n : refuse(400, `${what} must be a number`)
}
const within = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function makeApi ({ hub, bus, params, logs, store, version }) {
  /** Changing how the drone is reached is a bench job: in the air it would
      drop telemetry at the one moment it matters. */
  const linkSwitchable = () => {
    if (hub.state().armed) {
      refuse(409, 'the drone is armed — disarm before changing how the dashboard reaches it')
    }
  }
  const sent = (ok) => ok || refuse(502, NOT_SENT)

  // a calibration or a motor test is only ever started on a disarmed drone
  // that is known to be there
  const benchReady = (whileArmed) => {
    const { armed, fresh } = hub.state()
    if (armed) refuse(409, whileArmed)
    if (!fresh) refuse(409, 'no fresh heartbeat from the flight controller')
    if (!hub.linkReady()) refuse(409, 'no MAVLink link to the drone')
  }
  const calReady = () => benchReady('the drone is armed. Disarm before calibrating.')
  const maskOf = (v) => {
    const mask = Math.trunc(number(v || 0, 0, 'mask'))
    return mask >= 0 && mask <= 255 ? mask : refuse(400, 'mask is out of range')
  }

  return {
    linkSwitchable,
    system: () => ({ version, sim: false, time: wall() }),
    telemetry: () => hub.telemetry(),
    log: (n = 300) => bus.recent(n),

    // ───────────── safety: straight to the flight controller
    async emergencyLand () {
      const res = await hub.emergencyLand()
      return res.skipped ? res : orRefuse(res, 503, 'sent')
    },
    async cancelLanding () {
      const res = await hub.cancelLand()
      return orRefuse(res, res.not_in_land ? 409 : 503, 'sent')
    },
    async arm () {
      const res = await hub.arm()
      return res.ok ? res : refuse(422, `Arming refused: ${res.error}`)
    },
    async disarm () {
      const res = await hub.disarm()
      return res.ok ? res : refuse(422, `Disarm refused: ${res.error}`)
    },
    reboot: async () => orRefuse(await hub.reboot(), 422),

    // ───────────── parameters
    params: () => params.snapshot(),
    readParams: () => ({ ...orRefuse(params.startRead(), 409, 'started'), progress: params.progress() }),
    cancelParamRead: () => orRefuse(params.cancelRead(), 409, 'cancelled'),
    /** `results` says what happened to each parameter, refused ones too; an
        error is kept for a refusal about the aircraft as a whole. */
    async writeParams (changes) {
      if (!Array.isArray(changes) || !changes.length) refuse(400, 'no changes were sent')
      if (changes.length > MAX_CHANGES) refuse(400, `too many parameters at once: ${MAX_CHANGES} at most`)
      const res = await params.write(changes)
      return res.blocked ? refuse(409, res.blocked) : res
    },
    /** The table as a `.param` file. */
    exportParams () {
      if (!params.p.size) refuse(404, 'no parameters have been read yet')
      return params.asParamFile()
    },
    /** What a `.param` file would change. Nothing is written. */
    compareParamFile (text) {
      if (!params.p.size) {
        refuse(409, 'read the parameters from the drone first: without them a file cannot be compared against anything')
      }
      if (text.length > MAX_FILE) refuse(413, 'that file is too large to be a parameter list')
      return params.compareFile(text)
    },
    async getParamDescriptions () {
      const res = await params.fetchDescriptions()
      return res.ok ? res : refuse(502, `${res.error}\n${res.url}: ${res.why}`)
    },
    paramBackups: async () => ({ files: await params.backups() }),
    /** What writing an automatic backup back would change: how a parameter
        change is undone. */
    async compareParamBackup (name) {
      const text = await store.getBackup(name)
      if (text === null) refuse(404, 'no such backup')
      if (!params.p.size) refuse(409, 'read the parameters from the drone first')
      return { ...params.compareFile(text), file: name }
    },

    // ───────────── motor test, and the readings a page asks for
    /** ArduPilot arms the motors for the length of a test and turns off the
        throttle, GCS and EKF failsafes. So: only disarmed, only with the
        propellers confirmed off, and short and slow whatever is asked for. */
    motorTest (body = {}) {
      if (!body.props_off) refuse(400, 'the request must confirm the propellers are off')
      benchReady('the drone is armed. Disarm before testing motors.')
      const seq = Math.trunc(number(body.seq, NaN, 'seq'))
      if (seq < 1 || seq > 32) refuse(400, 'seq is out of range')
      const pct = within(number(body.throttle_pct, 8, 'throttle_pct'), 1, MOTOR_TEST_MAX_PCT)
      const secs = within(number(body.timeout_s, 2, 'timeout_s'), 0.5, MOTOR_TEST_MAX_S)
      bus.logline('config', `motor test: spinning test-order motor ${seq} at ${pct.toFixed(0)}% for ${secs.toFixed(0)} s`, 'warn')
      // noted before it is sent, so that "armed" is read as a bench test and
      // not as an aircraft that armed itself
      hub.noteMotorTest(seq, secs)
      if (!hub.motorTest(seq, pct, secs)) {
        hub.clearMotorTest()
        refuse(502, NOT_SENT)
      }
      return { ok: true, seq, throttle_pct: pct, timeout_s: secs }
    },
    motorTestStop () {
      hub.motorTestStop()
      hub.clearMotorTest()
      bus.logline('config', 'motor test stopped', 'warn')
      return { ok: true }
    },
    rcStream (on) {
      hub.rcStream(!!on)
      return { ok: true, on: !!on }
    },
    sensorStream (on, hz) {
      const rate = within(number(hz, 10, 'hz'), 1, 20)
      hub.sensorStream(!!on, rate)
      return { ok: true, on: !!on, hz: rate }
    },

    // ───────────── calibration
    calibration: () => hub.calibration(),
    calibrateLevel () {
      calReady()
      bus.logline('config', 'calibrate level: starting', 'warn')
      sent(hub.calibrateLevel())
      return { ok: true, kind: 'level' }
    },
    calibrateAccel () {
      calReady()
      bus.logline('config', 'accelerometer calibration: starting', 'warn')
      sent(hub.calibrateAccel())
      return { ok: true, kind: 'accel' }
    },
    accelPosition (position) {
      const pos = Math.trunc(Number(position))
      if (!(pos >= 1 && pos <= 6)) refuse(400, 'position must be 1-6')
      sent(hub.accelPosition(pos))
      return { ok: true, position: pos }
    },
    calibrateCompass ({ mask, retry = true, autosave = true, delay } = {}) {
      calReady()
      const which = maskOf(mask)
      const wait = number(delay, 0, 'delay')
      bus.logline('config', 'compass calibration: starting', 'warn')
      sent(hub.compassCalStart(which, { retry, autosave, delay: wait }))
      return { ok: true, kind: 'compass', mask: which }
    },
    acceptCompassCal (mask) {
      sent(hub.compassCalAccept(maskOf(mask)))
      bus.logline('config', 'compass calibration: offsets accepted')
      return { ok: true }
    },
    cancelCompassCal (mask) {
      hub.compassCalCancel(maskOf(mask))
      bus.logline('config', 'compass calibration: stopped', 'warn')
      return { ok: true }
    },

    // ───────────── the flight controller's logs
    fcLogs: () => logs.snapshot(),
    refreshFcLogs: async () => orRefuse(await logs.refresh(), 409),
    downloadFcLog: (id) => orRefuse(logs.startDownload(Number(id)), 409),
    cancelFcLog: () => orRefuse(logs.cancel(), 409),
    eraseFcLogs: async () => orRefuse(await logs.erase(), 409),
    savedLogs: async () => ({ files: await logs.files() }),
    /** The bytes of a log that was fetched earlier. */
    savedLog: async (name) => await store.getLog(name) ?? refuse(404, 'no such log'),
    async deleteSavedLog (name) {
      await store.deleteLog(name)
      bus.logline('logs', `${name} deleted from this browser`)
      return { ok: true }
    },

    // ───────────── the link
    linkDisconnect () {
      linkSwitchable()
      return hub.disconnect()
    },
  }
}
