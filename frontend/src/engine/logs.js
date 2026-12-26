// The flight controller's own `.bin` logs: list them, fetch one, erase them.
//
// This is backend/app/logs.py for the version that has no backend; the
// reasons are written down there. Each LOG_DATA says which offset it carries,
// so what a lossy link dropped is known exactly and asked for again, and a
// log is only called complete when every byte is there. Nothing is fetched or
// erased while the drone is armed: this uses the link it is flying on.
import { mono, sleep, wall } from './bus.js'
import { stamp } from './params.js'

const LIST_TIMEOUT_S = 20.0
const LIST_TRIES = 4
const QUIET_S = 2.5            // no LOG_DATA for this long: ask for the holes
const CHUNK = 90               // bytes per LOG_DATA, fixed by the message
const STALL_S = 90.0           // nothing at all for this long: give up
const MAX_ROUNDS = 80          // passes over the holes before giving up

export function humanSize (n) {
  if (n === null || n === undefined) return '—'
  for (const [unit, step] of [['MB', 1 << 20], ['kB', 1 << 10]]) {
    if (n >= step) return `${(n / step).toFixed(1)} ${unit}`
  }
  return `${n} B`
}

/** One log being fetched, and how far it has got. What arrived is one flag
    per 90-byte piece, so keeping count costs the same however lossy the link. */
class Transfer {
  constructor (init = {}) {
    Object.assign(this, { logId: -1, size: 0, file: null, buf: new Uint8Array(0), got: new Uint8Array(0),
      nBytes: 0, started: 0, bytesAtStart: 0, lastData: 0, status: 'idle', message: '' }, init)
    if (this.buf.length !== this.size) {
      this.buf = new Uint8Array(this.size)
      this.got = new Uint8Array(Math.ceil(this.size / CHUNK))
      this.nBytes = 0
    }
  }

  add (ofs, data) {
    const end = Math.min(ofs + data.length, this.size)
    if (end <= ofs || !this.got.length) return
    this.buf.set(data.subarray(0, end - ofs), ofs)
    // only pieces this message covers completely are marked, so a flag always
    // means "these bytes are the drone's"
    for (let c = Math.ceil(ofs / CHUNK); c < Math.floor(end / CHUNK); c++) {
      if (!this.got[c]) { this.got[c] = 1; this.nBytes += CHUNK }
    }
    if (end === this.size) {                    // the short piece at the end
      const c = Math.floor((this.size - 1) / CHUNK)
      if (!this.got[c] && ofs <= c * CHUNK) { this.got[c] = 1; this.nBytes += this.size - c * CHUNK }
    }
  }

  /** What is still missing, as byte ranges. */
  holes () {
    const out = []
    let at = -1
    for (let c = 0; c < this.got.length; c++) {
      if (!this.got[c]) { if (at < 0) at = c } else if (at >= 0) { out.push([at * CHUNK, c * CHUNK]); at = -1 }
    }
    if (at >= 0) out.push([at * CHUNK, this.size])
    return out
  }

  rate () {
    const dt = mono() - this.started
    const got = this.nBytes - this.bytesAtStart
    return dt > 1.0 && got > 0 ? got / dt : 0
  }

  toJson () {
    const rate = this.rate()
    const left = Math.max(0, this.size - this.nBytes)
    return { log_id: this.logId, status: this.status, size: this.size, received: this.nBytes,
      pct: this.size ? Math.round((1000 * this.nBytes) / this.size) / 10 : 0,
      rate_bps: Math.round(rate), rate_text: rate ? `${humanSize(Math.trunc(rate))}/s` : '—',
      eta_s: rate > 0 ? Math.round(left / rate) : null,
      size_text: humanSize(this.size), received_text: humanSize(this.nBytes),
      message: this.message, file: this.file }
  }
}

export class LogStore {
  constructor (hub, bus, store) {
    this.hub = hub
    this.bus = bus
    this.store = store
    this.entries = new Map()          // id -> {id, size, time_utc}
    this.numLogs = 0
    this.listing = false
    this.listDone = 0
    this.t = new Transfer()
    this.cancelled = false
  }

  // ───────────── state
  running () { return this.t.status === 'running' }

  busy () { return this.listing || this.running() }

  /** The logs already fetched, newest first. */
  async files () {
    const all = await this.store.listLogs()
    return all.sort((a, b) => b.t - a.t).map((f) => ({ name: f.name, size: f.size, size_text: humanSize(f.size), t: f.t }))
  }

  async snapshot () {
    return { logs: [...this.entries.values()].sort((a, b) => b.id - a.id).map((e) => ({
      id: e.id, size: e.size, size_text: humanSize(e.size), time_utc: e.time_utc || null })),
    listing: this.listing, listed_at: this.listDone || null, transfer: this.t.toJson(),
    files: await this.files(), available: this.available() }
  }

  available () {
    const { armed, mode, fresh } = this.hub.state()
    if (!this.hub.linkReady()) return { ok: false, why: 'no MAVLink link to the drone' }
    if (armed) {
      return { ok: false, armed: true,
        why: 'the drone is armed. Logs are fetched on the ground: this uses the link it is flying on.' }
    }
    if (!fresh) return { ok: false, why: 'no fresh heartbeat from the flight controller' }
    return { ok: true, mode }
  }

  _publish () {
    this.bus.publish('logs', { transfer: this.t.toJson(), listing: this.listing, count: this.entries.size })
  }

  // ───────────── receiving
  onLogEntry (f) {
    this.numLogs = f.num_logs
    if (f.num_logs !== 0) this.entries.set(f.id, { id: f.id, size: f.size, time_utc: f.time_utc })
    if (this.entries.size >= this.numLogs) {
      this.listing = false
      this.listDone = wall()
    }
  }

  onLogData (f) {
    const { t } = this
    if (!this.running() || f.id !== t.logId) return
    t.lastData = mono()
    if (f.count > 0) t.add(f.ofs, f.data.subarray(0, f.count))
  }

  // ───────────── listing
  async refresh () {
    const gate = this.available()
    if (!gate.ok) return { ok: false, error: gate.why }
    if (this.busy()) return { ok: false, error: 'a log transfer is already running' }
    this.entries.clear()
    this.listing = true
    this.bus.logline('logs', 'asking the flight controller for its log list')
    this._publish()
    const deadline = mono() + LIST_TIMEOUT_S
    let tries = 0
    let lastAsk = 0
    while (this.listing && mono() < deadline) {
      if (mono() - lastAsk > 4.0) {
        if (tries >= LIST_TRIES) break
        tries++
        lastAsk = mono()
        this.hub.logRequestList()
      }
      await sleep(0.2)
    }
    this.listing = false
    this.listDone = wall()
    const n = this.entries.size
    const want = this.numLogs
    this.hub.logRequestEnd()
    this._publish()
    if (!n) {
      this.bus.logline('logs', 'the flight controller listed no logs', 'warn')
      return { ok: true, count: 0, note: 'the flight controller listed no logs' }
    }
    this.bus.logline('logs', `${n} log(s) on the flight controller${want && want !== n ? ` (it said ${want})` : ''}`)
    return { ok: true, count: n, expected: want }
  }

  // ───────────── fetching one log
  startDownload (logId) {
    const gate = this.available()
    if (!gate.ok) return { ok: false, error: gate.why }
    if (this.busy()) return { ok: false, error: 'a log transfer is already running' }
    const entry = this.entries.get(logId)
    if (!entry) return { ok: false, error: `log ${logId} is not in the list. Refresh the list first.` }
    if (entry.size <= 0) return { ok: false, error: `the flight controller reports log ${logId} as empty` }
    // carry on from what a stopped or failed attempt already has
    const old = this.t
    const same = old.logId === logId && old.buf.length === entry.size && old.got.length > 0
    this.cancelled = false
    this.t = new Transfer({ logId, size: entry.size, started: mono(), lastData: mono(), status: 'running',
      message: 'asking for the log',
      ...(same ? { buf: old.buf, got: old.got, nBytes: old.nBytes, bytesAtStart: old.nBytes } : {}) })
    const resumed = this.t.nBytes
    this._downloadLoop(logId, entry)
    this.bus.logline('logs', `fetching log ${logId} (${humanSize(entry.size)})`
      + (resumed ? `, carrying on from ${humanSize(resumed)}` : ''), 'warn')
    this._publish()
    return { ok: true, log_id: logId, size: entry.size, resumed }
  }

  cancel () {
    if (!this.running()) return { ok: false, error: 'nothing is being fetched' }
    this.cancelled = true
    return { ok: true }
  }

  async _downloadLoop (logId, entry) {
    const { hub, t } = this
    const first = t.holes()[0]
    hub.logRequestData(logId, first ? first[0] : 0, 0xffffffff)
    let lastPub = 0
    let lastFill = mono()
    let rounds = 0
    let note = ''
    while (!this.cancelled) {
      await sleep(0.2)
      const now = mono()
      const got = t.nBytes
      const quiet = now - t.lastData
      t.message = `${humanSize(got)} of ${humanSize(t.size)}${note}`
      if (now - lastPub > 0.6) {
        lastPub = now
        this._publish()
      }
      if (got >= entry.size) break
      if (quiet > STALL_S) {
        this._finish('failed', `the flight controller stopped sending after ${humanSize(got)}. `
          + 'Try again: what has arrived is kept.', 'error')
        return
      }
      if (quiet < QUIET_S || now - lastFill < QUIET_S) continue
      lastFill = now
      const holes = t.holes()
      if (!holes.length) break
      rounds++
      if (rounds > MAX_ROUNDS) {
        this._finish('failed', `gave up with ${humanSize(got)} of ${humanSize(entry.size)} after ${MAX_ROUNDS} `
          + 'attempts at the gaps. What arrived is kept.', 'error')
        return
      }
      const missing = holes.reduce((sum, [a, b]) => sum + b - a, 0)
      note = ` · ${humanSize(missing)} still missing in ${holes.length} piece(s), asking again (pass ${rounds})`
      // ArduPilot keeps one pending transfer at a time: a second request
      // replaces the first. So one range from the first gap onwards is asked
      // for, and each pass recovers most of what the one before it lost.
      hub.logRequestData(logId, holes[0][0], entry.size - holes[0][0])
      t.lastData = mono()
    }

    if (this.cancelled) {
      this._finish('cancelled', 'stopped. What arrived is kept: asking for this log again carries on from here.', 'warn')
      hub.logRequestEnd()
      return
    }
    await this._save(logId, entry)
    hub.logRequestEnd()
  }

  async _save (logId, entry) {
    const board = this.hub.identity().board || 'log'
    const name = `${board}_${String(logId).padStart(4, '0')}_${stamp(entry.time_utc || wall())}.bin`
    try {
      await this.store.putLog({ name, t: wall(), size: entry.size, bytes: this.t.buf })
      this.t.file = name
      this._finish('done', `saved as ${name} (${humanSize(entry.size)})`)
    } catch (e) {
      this._finish('failed', `the log arrived but could not be saved: ${e.message}`, 'error')
    }
  }

  _finish (status, message, level = 'info') {
    this.t.status = status
    this.t.message = message
    this.bus.logline('logs', message, level)
    this._publish()
  }

  // ───────────── erasing
  async erase () {
    const gate = this.available()
    if (!gate.ok) return { ok: false, error: gate.why }
    if (this.busy()) return { ok: false, error: 'a log transfer is running' }
    this.bus.logline('logs', 'ERASING every log on the flight controller', 'warn')
    for (let i = 0; i < 3; i++) {           // a radio loses messages: say it more than once
      this.hub.logErase()
      await sleep(0.2)
    }
    this.entries.clear()
    this.numLogs = 0
    this._publish()
    // ArduPilot erases in the background and says nothing when it is done, so
    // the list is simply read again a moment later
    await sleep(1.5)
    const res = await this.refresh()
    const left = res.count || 0
    this.bus.logline('logs', `erase sent; the flight controller now lists ${left} log(s)`, left ? 'warn' : 'info')
    return { ok: true, remaining: left }
  }
}
