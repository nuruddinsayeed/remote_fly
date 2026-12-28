// A flight controller on a USB cable, through the browser's Web Serial.
//
// It is used by whoever may open the port: the worker the drone code runs in,
// or the page in a browser that has no Web Serial in workers.
//
// A board comes and goes. A reboot takes its port away for a second or for
// ten, with its bootloader showing up in between as another device. So a port
// that went away by itself is waited for and opened again. Two things to know:
//
//  * Every ArduPilot board has the same USB numbers. A port that was already
//    there beside this one may belong to another drone and is left alone: only
//    one that turned up afterwards can be the board coming back.
//  * Many boards have two ports, one for MAVLink and one for CAN, and they
//    come back in any order. The one that speaks is the right one.
import { mono, sleep } from './bus.js'

const BUFFER = 1 << 18        // bytes kept by the browser while this is busy
const OPEN_S = 8              // how long opening a port may take
const CLOSE_S = 2
const BESIDE_S = 2            // how often the other ports are noted
const LOOK_S = 0.3            // how often a board that went away is looked for
const SILENT_S = 4            // MAVLink says something every second

const hex = (n) => n.toString(16).padStart(4, '0')

/** The USB numbers of a port as '1209:5740', or null when it is not USB. */
export function usbIds (port) {
  const { usbVendorId: vendor, usbProductId: product } = port.getInfo?.() ?? {}
  return vendor === undefined ? null : `${hex(vendor)}:${hex(product ?? 0)}`
}

export const within = (promise, seconds, why = 'no answer from the port') => Promise.race([
  promise, sleep(seconds).then(() => { throw new Error(why) })])

export class UsbPort {
  /** onBytes(bytes) for whatever arrives; onState('gone') when the board went
      away by itself, onState('back') once it speaks again. */
  constructor ({ serial, baud, onBytes, onState = () => {}, openS = OPEN_S, lookS = LOOK_S, options = {} }) {
    Object.assign(this, { serial, baud, onBytes, onState, openS, lookS, options })
    this.opening = null          // the port that is being opened
    this.port = null
    this.writer = null
    this.reader = null
    this.reading = null          // ends when the port does
    this.heard = false           // something has arrived since it was opened
    this.closed = false
  }

  get isOpen () { return !!this.writer }

  /** Open the port the operator chose, and keep it. Throws if that fails. */
  async open (port) {
    await this._open(port)
    if (!this.closed) this._keep(port)
  }

  write (bytes) {
    if (!this.writer) return false
    this.writer.write(bytes).catch(() => {})      // a lost port is noticed by the reader
    return true
  }

  /** Let go of the port for good. */
  close () {
    this.closed = true
    this.opening?.close().catch(() => {})         // stops the attempt, where that is possible
    return this._shut()
  }

  async _open (port) {
    const opening = port.open({ baudRate: this.baud, bufferSize: BUFFER, ...this.options })
    this.opening = port
    try {
      await within(opening, this.openS)
    } catch (e) {
      port.close().catch(() => {})
      opening.then(() => port.close()).catch(() => {})      // should it open after all
      throw e
    } finally {
      this.opening = null
    }
    if (this.closed) {                            // closed while it was opening
      await within(port.close(), CLOSE_S).catch(() => {})
      return
    }
    this.port = port
    this.writer = port.writable.getWriter()
    this.heard = false
    this.reading = this._read(port)
  }

  /** Until the port ends. Never throws. */
  async _read (port) {
    let errors = 0
    // A damaged byte or a full buffer ends the stream, and the port offers a
    // new one; a port that was unplugged has none any more.
    while (port.readable && this.port === port && errors < 100) {
      const reader = this.reader = port.readable.getReader()
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) return
          errors = 0
          this.heard = true
          this.onBytes(value)
        }
      } catch {
        errors++
      } finally {
        reader.releaseLock()
      }
    }
  }

  async _shut () {
    const { port, reader, writer, reading } = this
    this.port = this.reader = this.writer = null
    if (!port) return
    await within(reader?.cancel(), CLOSE_S).catch(() => {})      // it may have gone already
    await within(reading, CLOSE_S).catch(() => {})
    try { writer.releaseLock() } catch { /* the same */ }
    await within(port.close(), CLOSE_S).catch(() => {})
  }

  /** Open it again, for as long as nobody closes it, whenever it goes away. */
  async _keep (port) {
    let at = port
    while (at) {
      const beside = await this._beside(at)
      if (this.closed) return
      await this._shut()
      this.onState('gone')
      at = await this._again(at, beside)
      if (at) this.onState('back')
    }
  }

  /** The ports the operator has allowed that have the same USB numbers. */
  async _alike (port) {
    const ids = usbIds(port)
    const all = await this.serial.getPorts().catch(() => [])
    return all.filter((p) => p === port || (ids && usbIds(p) === ids))
  }

  /** Wait until the port ends. Returns the ones like it that were there while
      it was. */
  async _beside (port) {
    let over = false
    const end = this.reading.then(() => { over = true })
    let beside = []
    while (!over) {
      const now = await this._alike(port)
      if (!over) beside = now
      await Promise.race([end, sleep(BESIDE_S)])
    }
    return new Set(beside.filter((p) => p !== port))
  }

  /** Wait until the board is back and speaks. The port, or null if this was
      closed meanwhile. */
  async _again (last, beside) {
    const silent = new Map([[last, 0.5]])         // how often each was listened to in vain
    const tries = (p) => silent.get(p) ?? 0
    const candidates = async () => (await this._alike(last)).filter((p) => !beside.has(p))
      .sort((a, b) => tries(a) - tries(b))        // a new one before the old one
    while (!this.closed) {
      for (const p of await candidates()) {
        try {
          await this._open(p)
        } catch {
          continue                                // not ready yet, or in use
        }
        if (await this._speaks(p, candidates)) return p
        silent.set(p, tries(p) + 1)
        await this._shut()
        break                                     // look again: there may be more by now
      }
      await sleep(this.lookS)
    }
    return null
  }

  /** Whether anything arrives on a port that was just opened. As long as there
      is no other to try, it is given the time it wants. */
  async _speaks (port, candidates) {
    const since = mono()
    let over = false
    this.reading.then(() => { over = true })
    while (!this.closed && !over) {
      if (this.heard) return true
      if (mono() - since > SILENT_S && (await candidates()).some((p) => p !== port)) return false
      await sleep(0.1)
    }
    return false
  }
}
