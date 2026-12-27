// Flight-controller parameters: read the whole table, write changes back with
// a read-back check, and move them to and from `.param` files.
//
// This is backend/app/params.py for the version that has no backend; the
// reasons behind each step are written down there. The three that matter:
//
//  * a table with holes is worse than none, so what a lossy link drops is
//    asked for again by its index until the table is whole;
//  * a write counts only when the flight controller's own echo says so;
//  * before every write the whole table is saved, so it can be undone.
//
// Nothing is written while the drone is armed.
import { mono, sleep, wall } from './bus.js'
import { describe, docsUrl, fetchDefinitions } from './paramsMeta.js'

// MAV_PARAM_TYPE: the integer kinds, and the float everything else uses
const INT_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8])
const TYPE_NAMES = { 1: 'uint8', 2: 'int8', 3: 'uint16', 4: 'int16', 5: 'uint32',
  6: 'int32', 7: 'uint64', 8: 'int64', 9: 'float', 10: 'double' }

const READ_TIMEOUT_S = 240.0      // the whole read, generous for a slow link
const QUIET_S = 2.0               // no PARAM_VALUE for this long: fill the holes
const FILL_BATCH = 16             // indices asked for at a time
const FILL_ROUNDS = 25            // how many times holes are chased
const LIST_TRIES = 4              // PARAM_REQUEST_LIST attempts before giving up
const SET_TRIES = 3
const SET_ECHO_S = 1.2            // how long one PARAM_SET waits for its echo
const BACKUPS_KEPT = 40

const two = (n) => String(n).padStart(2, '0')
/** Local time as 2026-12-26_134501, the way the files are named. */
export function stamp (t = wall()) {
  const d = new Date(t * 1000)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
}

/** A value as a person should read it: integers without a decimal point,
    floats without a tail of noise. */
export function fmt (value, type = 9) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  if (INT_TYPES.has(type) || (Number.isInteger(value) && Math.abs(value) < 1e7)) return String(Math.round(value))
  return String(Number(value.toFixed(6)))
}

/** Did the flight controller store what was asked for? Integers must match
    exactly; floats only to what a 32-bit float can carry, because that is all
    the wire has room for. */
export function sameValue (got, want, type) {
  if (got === null || got === undefined) return false
  if (INT_TYPES.has(type)) return Math.round(got) === Math.round(want)
  const a = Math.fround(got)
  const b = Math.fround(want)
  return Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6)
}

// Parameters that make ArduPilot grow or shed a whole subtree when they
// change, recognised by name: ENABLE, TYPE, PROTOCOL and the like.
const GROWS = /^(.*_ENABLE|.*_TYPE|.*_PROTOCOL|.*_MONITOR|.*_DRIVER|FRAME_CLASS|AHRS_EKF_TYPE|SCR_ENABLE|SIM_.*)$/
/** Would writing this parameter change which parameters exist? */
export const growsTheTable = (name) => GROWS.test((name || '').trim().toUpperCase())

// a number as Python's float() reads one, or NaN
const number = (v) => (typeof v === 'number' ? v
  : typeof v === 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(v) ? Number(v) : NaN)

/** `NAME,VALUE` as Mission Planner writes it, `NAME VALUE` as MAVProxy does,
    tabs, and `#` or `//` comments. Returns the pairs and the lines it could
    not read, because a silently skipped line is a parameter that does not get
    restored. */
export function parseParamFile (text) {
  const pairs = new Map()                // a later line wins, as in a patch
  const bad = []
  for (const raw of (text || '').split(/\r\n|\r|\n/)) {
    const line = raw.split('#')[0].split('//')[0].trim()
    if (!line) continue
    const [name, value] = line.split(/[\s,]+/).filter(Boolean)
    const v = value === undefined ? NaN : number(value)
    if (Number.isFinite(v)) pairs.set(name.toUpperCase(), v)
    else bad.push(raw.trim().slice(0, 80))
  }
  return { pairs: [...pairs], bad }
}

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)

/**
 * The parameter table as last heard from the aircraft, and the three
 * operations on it: read, write, and move to or from a file.
 *
 * `hub` is used only to send: it hands every PARAM_VALUE to onParamValue().
 * `store` keeps the backups and ArduPilot's descriptions between visits.
 */
export class ParamStore {
  constructor (hub, bus, store) {
    this.hub = hub
    this.bus = bus
    this.store = store
    this.p = new Map()                   // name -> {name, value, type, index, t}
    this.byIndex = new Map()
    this.count = 0
    this.prog = { status: 'idle', phase: '', received: 0, count: 0, started: 0, finished: 0 }
    this.tLast = 0
    this.wanted = true                   // the table of the drone that is there has not been read yet
    this.cancelled = false
    this.writing = false
    this.pdef = {}
    this.pdefNote = ''
    this.pdefAuto = false                // the descriptions are fetched by themselves once
    this.pdefReady = this._loadDefinitions()
  }

  // ───────────── state the rest of the engine asks about
  reading () { return this.prog.status === 'reading' }

  busy () { return this.reading() || this.writing }

  /** How far the read has come. `due`: one will start by itself. */
  progress () {
    const g = this.prog
    const pct = g.count ? (100 * g.received) / g.count : 0
    return { status: g.status, phase: g.phase, received: g.received, count: g.count,
      pct: Math.round(Math.min(100, pct) * 10) / 10, started: g.started || null, finished: g.finished || null,
      due: this.wanted }
  }

  get (name) { return this.p.get(name) || null }

  _publish () { this.bus.publish('params', this.progress()) }

  // ───────────── receiving
  /** One PARAM_VALUE from the aircraft: every one of them, during a read and
      after a write. */
  onParamValue (f) {
    const name = f.param_id.trim()
    if (!name) return
    if (f.param_count) this.count = f.param_count
    let p = this.p.get(name)
    if (!p) {
      p = { name, value: 0, type: 9, index: -1, t: 0 }
      this.p.set(name, p)
    }
    p.value = f.param_value
    p.type = f.param_type || p.type
    p.t = mono()
    // 65535 marks a reply to a request by name: it is a value, not a place in
    // the list, and counting it as one would hide a hole
    if (f.param_index < 65535) {
      p.index = f.param_index
      this.byIndex.set(f.param_index, name)
    }
    this.tLast = p.t
  }

  // ───────────── reading the table
  startRead () {
    if (this.reading()) return { started: false, error: 'a read is already running' }
    if (this.writing) return { started: false, error: 'a write is in progress: try again in a moment' }
    this.wanted = false
    this.cancelled = false
    this.p.clear()
    this.byIndex.clear()
    this.count = 0
    this.tLast = mono()
    this.prog = { status: 'reading', phase: 'asking the flight controller for its parameter list',
      received: 0, count: 0, started: wall(), finished: 0 }
    this.bus.logline('params', 'reading the parameter list from the flight controller')
    this._publish()
    this._readLoop()
    return { started: true }
  }

  cancelRead () {
    if (!this.reading()) return { cancelled: false, error: 'no read is running' }
    this.cancelled = true
    return { cancelled: true }
  }

  /** The table in hand no longer describes the aircraft. Keep the values (they
      are still the best guess) but say plainly that they are stale. */
  invalidate (why, then = 'Read the table again.') {
    if (['idle', 'reading'].includes(this.prog.status)) return
    if (this.prog.status === 'stale' && this.prog.phase === why) return
    this.prog.status = 'stale'
    this.prog.phase = why
    this.bus.logline('params', `${why}. ${then}`, 'warn')
    this._publish()
  }

  /** The drone went away or restarted, and the next one to answer may be
      another. A read that is still running ends here, so that two tables are
      never mixed; the next one starts by itself (loadParams in hub.js). */
  forget (why) {
    this.cancelRead()
    this.wanted = true
    this.invalidate(why, 'It is read again as soon as a drone is there.')
  }

  /** The same drone is back after a gap. A read that lost it on the way starts
      again; one that was stopped by hand does not. */
  retry () {
    if (!['failed', 'partial'].includes(this.prog.status) || this.cancelled) return
    this.wanted = true
    this._publish()
  }

  /** Ask the aircraft how many parameters it has, and say whether that is
      still the number in hand: every PARAM_VALUE carries the count, so one
      parameter read by name is enough to find out. */
  async recount (wait = 2.0) {
    const before = this.count
    const have = this.p.size
    const t0 = this.tLast
    if (!have || !this.hub.linkReady()) return { checked: false, changed: false, before, after: before, have }
    const probe = [...this.p.keys()].sort()[0]
    const deadline = mono() + wait
    let sent = 0
    let answered = false
    while (mono() < deadline) {
      if (mono() - sent > 0.6) {
        this.hub.paramRequestReadName(probe)
        sent = mono()
      }
      if (this.tLast > t0) { answered = true; break }
      await sleep(0.05)
    }
    const after = this.count
    const changed = !!(answered && before && after && after !== before)
    if (changed) {
      this.invalidate(`the flight controller now reports ${after} parameters, not ${before}: `
        + (after > before ? 'new ones appeared' : 'some went away'))
    }
    return { checked: answered, changed, before, after, have }
  }

  _finish (status, phase, level = 'info') {
    Object.assign(this.prog, { status, phase, received: this.p.size, count: this.count || this.p.size, finished: wall() })
    this.bus.logline('params', phase, level)
    this._publish()
    if (status === 'ready' || status === 'partial') this._descriptionsOnce()
  }

  _setPhase (phase) {
    this.prog.phase = phase
    this._publish()
  }

  _missing () {
    const out = []
    for (let i = 0; i < this.count; i++) if (!this.byIndex.has(i)) out.push(i)
    return out
  }

  async _readLoop () {
    const { hub } = this
    if (!hub.linkReady()) {
      this._finish('failed', 'no MAVLink link to the drone: nothing to read parameters from', 'error')
      return
    }
    hub.paramRequestList()
    const deadline = mono() + READ_TIMEOUT_S
    let listTries = 1
    let fills = 0
    let lastPub = 0
    while (!this.cancelled && mono() < deadline) {
      await sleep(0.15)
      const now = mono()
      const { count } = this
      const have = this.byIndex.size
      this.prog.received = this.p.size
      this.prog.count = count
      if (now - lastPub > 0.5) {
        lastPub = now
        this._publish()
      }
      if (count && have >= count) {
        this._finish('ready', `${have} parameters read from the flight controller`)
        return
      }
      if (now - this.tLast < QUIET_S) continue
      if (!count) {
        // nothing at all has come back: ask again
        if (listTries >= LIST_TRIES) {
          this._finish('failed', 'the flight controller did not answer the parameter request. Is it connected?', 'error')
          return
        }
        listTries++
        this._setPhase(`no answer yet: asking again (${listTries}/${LIST_TRIES})`)
        hub.paramRequestList()
        this.tLast = mono()
        continue
      }
      fills++
      if (fills > FILL_ROUNDS) break
      const holes = this._missing()
      this._setPhase(`${have} of ${count}; asking again for ${Math.min(holes.length, FILL_BATCH)} of ${holes.length} that did not arrive`)
      for (const i of holes.slice(0, FILL_BATCH)) {
        if (this.cancelled) break
        hub.paramRequestReadIndex(i)
        await sleep(0.04)
      }
      this.tLast = mono()
    }

    if (this.cancelled) {
      this._finish(this.p.size ? 'partial' : 'cancelled',
        `read cancelled with ${this.p.size} of ${this.count || '?'} parameters`, 'warn')
      return
    }
    const have = this.byIndex.size
    if (have && this.count && have >= this.count) this._finish('ready', `${have} parameters read`)
    else if (have) {
      this._finish('partial', `${this.count - have} of ${this.count} parameters never arrived: `
        + 'the rest are shown, and another read will fill them in', 'warn')
    } else this._finish('failed', 'no parameters arrived', 'error')
  }

  // ───────────── ArduPilot's descriptions
  async _loadDefinitions () {
    const kept = await this.store.getMeta('pdef').catch(() => null)
    if (!kept?.table) return
    this.pdef = kept.table
    this.pdefNote = kept.note || ''
  }

  /** Once per visit, by themselves, as soon as there is a table to attach
      them to: until they arrive every row is just a name and a number. */
  async _descriptionsOnce () {
    await this.pdefReady
    if (Object.keys(this.pdef).length || this.pdefAuto) return
    this.pdefAuto = true
    try {
      await this.fetchDescriptions()
    } catch (e) {                                    // never fatal
      this.bus.logline('params', `descriptions not downloaded: ${e.message}`, 'warn')
    }
    this._publish()
  }

  /** Download ArduPilot's definitions and use them from here on. */
  async fetchDescriptions () {
    const fc = this.hub.identity()
    this.bus.logline('params', 'downloading ArduPilot\'s parameter descriptions'
      + (fc.board ? ` for ${fc.vehicle} ${fc.version} on ${fc.board}` : ''))
    const res = await fetchDefinitions(fc.vehicle)
    if (!res.ok) {
      this.bus.logline('params', res.error, 'error')
      return res
    }
    this.pdef = res.table
    this.pdefNote = res.note
    await this.store.putMeta('pdef', { table: res.table, note: res.note, url: res.url, t: wall() })
      .catch(() => {})                               // kept for this visit only
    this.bus.logline('params', `${res.note} (from ${res.url})`)
    return { ok: true, url: res.url, count: res.count, note: res.note }
  }

  // ───────────── the table, for the page
  async snapshot () {
    await this.pdefReady
    const { vehicle } = this.hub.identity()
    const groups = {}
    let described = 0
    const params = [...this.p.values()].sort(byName).map((p) => {
      const { human, ...info } = describe(p.name, this.pdef)
      groups[info.group] = (groups[info.group] || 0) + 1
      if (info.desc) described++
      const row = { name: p.name, value: p.value, type: p.type,
        type_name: TYPE_NAMES[p.type] ?? String(p.type), index: p.index, ...info }
      if (human) row.human = human
      row.docs = docsUrl(p.name, human, vehicle)
      return row
    })
    const defs = Object.keys(this.pdef).length
    return { progress: this.progress(), params,
      groups: Object.keys(groups).sort().map((name) => ({ name, count: groups[name] })),
      meta: { source: this.pdefNote || 'built-in descriptions for the parameters this aircraft is tuned on; '
        + 'others show their group and value',
      pdef_count: defs, described, downloaded: defs > 0, vehicle },
      writable: this.writable() }
  }

  // ───────────── writing
  /** Whether a write would be accepted, and why not when it would not. The
      page disables Save on this, and the write path checks it again: the
      answer can change between the two. */
  writable () {
    const { armed, mode, fresh } = this.hub.state()
    if (this.reading()) return { ok: false, why: 'a parameter read is running' }
    if (!this.hub.linkReady()) return { ok: false, why: 'no MAVLink link to the drone' }
    if (armed) {
      return { ok: false, armed: true,
        why: 'the drone is armed. Parameters are written on the ground: disarm first.' }
    }
    if (!fresh) {
      return { ok: false,
        why: 'no fresh heartbeat from the flight controller, so whether it is armed is unknown' }
    }
    if (!this.p.size) return { ok: false, why: 'no parameters have been read yet' }
    return { ok: true, mode }
  }

  /** Write named parameters, one at a time, each confirmed by the flight
      controller's own echo. Every one is checked before anything is sent: a
      name the aircraft never reported has an unknown type, and a fraction for
      an integer parameter is refused rather than rounded silently. */
  async write (changes) {
    const want = []
    const rejected = []
    for (const ch of changes || []) {
      const name = String(ch.name ?? '').trim().toUpperCase()
      const no = (error) => rejected.push({ name, ok: false, error })
      const p = this.p.get(name)
      if (!p) { no('not a parameter this flight controller reported'); continue }
      const value = number(ch.value)
      if (Number.isNaN(value)) {
        no(Number.isNaN(ch.value) ? 'not a finite number' : `'${ch.value}' is not a number`)
        continue
      }
      if (!Number.isFinite(value)) { no('not a finite number'); continue }
      const whole = INT_TYPES.has(p.type)
      if (whole && Math.abs(value - Math.round(value)) > 1e-9) {
        no(`${fmt(value)} is not a whole number, and ${name} is ${TYPE_NAMES[p.type]}`)
        continue
      }
      want.push({ name, type: p.type, value: whole ? Math.round(value) : value })
    }

    // Nothing valid to send, but the reasons belong to individual parameters
    // and the page shows them per row: a result, not a failure.
    if (!want.length) return { ok: false, results: rejected, written: 0, asked: rejected.length, refused: rejected.length }

    // `blocked` is the other kind of no: it is about the aircraft rather than
    // about any parameter, so the request itself is refused.
    const gate = this.writable()
    if (!gate.ok) return { ok: false, blocked: gate.why, results: rejected }
    if (this.writing) return { ok: false, blocked: 'another write is in progress', results: rejected }
    this.writing = true
    try {
      const backup = await this._backup(want.map((w) => w.name))
      // saving takes a moment, and arming takes less
      const still = this.writable()
      if (!still.ok) return { ok: false, blocked: still.why, results: rejected }
      this.bus.logline('params', `writing ${want.length} parameter(s) to the flight controller: `
        + want.map((w) => `${w.name}=${fmt(w.value, w.type)}`).join(', '), 'warn')
      const results = [...rejected]
      for (const w of want) {
        const res = { ...await this._writeOne(w), name: w.name }
        results.push(res)
        this.bus.logline('params', res.ok
          ? `${w.name}: ${fmt(res.before, w.type)} → ${fmt(w.value, w.type)}`
          : `${w.name} not written: ${res.error}`, res.ok ? 'info' : 'error')
      }
      const done = results.filter((r) => r.ok)
      const reboot = done.some((r) => r.reboot)
      if (reboot) {
        this.bus.logline('params', 'some of those take effect only after the flight controller reboots', 'warn')
      }
      // asked counts everything the page sent, including what was refused
      // before anything went out
      const asked = want.length + rejected.length
      // An enable-style parameter changes which parameters exist. The name
      // decides: ArduPilot rebuilds its count lazily, so asking a second later
      // often still gets the old one.
      let table = { checked: false, changed: false }
      const gates = done.map((r) => r.name).filter(growsTheTable)
      if (gates.length) {
        table = { ...await this.recount(), changed: true, because: gates }
        this.invalidate(`${gates.slice(0, 3).join(', ')} changed which parameters exist`
          + (gates.length > 3 ? ` (+${gates.length - 3} more)` : ''))
      }
      return { ok: done.length === asked, results, written: done.length, asked, refused: asked - done.length,
        backup, reboot, table }
    } finally {
      this.writing = false
    }
  }

  async _writeOne ({ name, type, value }) {
    const reboot = !!describe(name, this.pdef).reboot
    const p = this.p.get(name)
    const before = p.value
    let lastSeen = null
    for (let attempt = 1; attempt <= SET_TRIES; attempt++) {
      const tReq = mono()
      if (!this.hub.paramSet(name, value, type)) {
        return { ok: false, before, error: 'nothing could be sent to the drone' }
      }
      while (mono() < tReq + SET_ECHO_S) {
        await sleep(0.02)
        if (p.t < tReq) continue
        lastSeen = p.value
        if (sameValue(p.value, value, type)) return { ok: true, before, value: p.value, attempts: attempt, reboot }
        // ArduPilot answers with what it stored, so a different value here is
        // the flight controller's own refusal, not a lost message
        return { ok: false, before, value: p.value,
          error: `the flight controller stored ${fmt(p.value, type)}, not ${fmt(value, type)}. `
            + 'That is usually its own limit on this parameter.' }
      }
      // No echo at all: the request or the answer was lost, so send the same
      // PARAM_SET again. Reading the parameter by name here instead would be
      // answered with the current value and mistaken for an echo.
      await sleep(0.15)
    }
    return { ok: false, before, value: lastSeen,
      error: `no confirmation from the flight controller after ${SET_TRIES} attempts` }
  }

  // ───────────── files
  /** The table in the `.param` format Mission Planner and MAVProxy read. */
  asParamFile (note = '') {
    const rows = [...this.p.values()].sort(byName)
    const { count } = this
    const { status } = this.prog
    const when = stamp()
    const head = [
      '# RemoteFly Mission Control: flight-controller parameters',
      `# ${when.slice(0, 10)} ${when.slice(11, 13)}:${when.slice(13, 15)}:${when.slice(15)}`,
      `# ${rows.length} parameters`
        + (count && rows.length !== count ? ` of ${count} reported by the flight controller` : '')
        + (status !== 'ready' ? ` (${status})` : ''),
    ]
    if (status !== 'ready') head.push('# INCOMPLETE: this is not a full backup.')
    if (note) head.push(`# ${note}`)
    return [...head, ...rows.map((p) => `${p.name},${fmt(p.value, p.type)}`)].join('\n') + '\n'
  }

  /** A full copy of what is on the aircraft, saved before the change. If it
      cannot be saved nothing is written: this throws. */
  async _backup (about) {
    if (this.p.size < 10) return null
    const names = about.slice(0, 4).join(', ') + (about.length > 4 ? '…' : '')
    try {
      // two writes inside one second must not share a name
      const have = new Set((await this.store.listBackups()).map((b) => b.name))
      const when = stamp()
      let name
      for (let n = 1; n < 100; n++) {
        name = `before_${when}_${two(n)}.param`
        if (!have.has(name)) break
      }
      await this.store.putBackup({ name, t: wall(), text: this.asParamFile(`saved before changing ${names}`) })
      const all = (await this.store.listBackups()).sort((a, b) => b.t - a.t)
      for (const old of all.slice(BACKUPS_KEPT)) await this.store.deleteBackup(old.name)
      this.bus.logline('params', `the parameters as they were are saved as ${name}`)
      return name
    } catch (e) {
      this.bus.logline('params', `could not save a backup first (${e.message}); nothing was written`, 'error')
      throw new Error(`nothing was written: the backup could not be saved first (${e.message})`)
    }
  }

  /** Newest first. */
  async backups () {
    const all = await this.store.listBackups()
    return all.sort((a, b) => b.t - a.t).map(({ name, size, t }) => ({ name, size, t })).slice(0, 60)
  }

  /** Read a `.param` file and say what it would change. Nothing is written:
      the page stages the differences and the operator chooses. */
  compareFile (text) {
    const { pairs, bad } = parseParamFile(text)
    const changes = []
    const unknown = []
    let unchanged = 0
    for (const [name, value] of pairs) {
      const p = this.p.get(name)
      if (!p) unknown.push(name)
      else if (sameValue(p.value, value, p.type)) unchanged++
      else changes.push({ name, current: p.value, value, type: p.type, type_name: TYPE_NAMES[p.type] ?? '?' })
    }
    return { changes: changes.sort(byName), unchanged, unknown: unknown.sort(), unreadable: bad.slice(0, 20),
      read: pairs.length }
  }
}
