// A flight controller on a USB cable, spoken to directly and not through the
// drone code: to find out what it is, and to bring it into its bootloader.
import { mono } from '../engine/bus.js'
import { readBanner } from '../engine/hub.js'
import { encode, Parser } from '../engine/mavlink.js'
import { UsbPort } from '../engine/usbPort.js'
import { Bootloader } from './bootloader.js'

export const GONE = 'The connection to the board was lost. Is the cable plugged in?'
export const SILENT = 'The board does not answer.'
export const REFUSED = 'The board refused to restart. Is it armed?'

const LISTEN_S = 4               // how long a board has to say something that is understood
const NAME_S = 1.5               // and then, to say its name as well
const RESTART_S = 3

/** A port that is read piece by piece: a question, then its answer. */
export class Line extends UsbPort {
  constructor () {
    super({ serial: null, baud: 115200, onBytes: (bytes) => this._came(bytes), options: { prompt: true } })      // see lib/shell.web.js
    this.ended = false
    this.clear()
  }

  async open (port) {
    await this._open(port)
    this.reading?.then(() => { this.ended = true; this.wake?.() })
  }

  write (bytes) { return super.write(Uint8Array.from(bytes)) }

  /** Forget what has come so far. */
  clear () { this.come = new Uint8Array(0) }

  get waiting () { return this.come.length }

  _came (bytes) {
    const all = new Uint8Array(this.waiting + bytes.length)
    all.set(this.come)
    all.set(bytes, this.waiting)
    this.come = all
    this.wake?.()
  }

  /** The next `n` bytes. Throws when they do not come within `ms`. */
  async read (n, ms) {
    const end = mono() + ms / 1000
    while (this.waiting < n) {
      if (this.ended) throw new Error(GONE)
      if (mono() >= end) throw new Error(SILENT)
      await this._more(ms)
    }
    const bytes = this.come.subarray(0, n)
    this.come = this.come.subarray(n)
    return bytes
  }

  /** Whatever there is, or comes within `ms`. Maybe nothing. */
  async some (ms) {
    if (!this.waiting && !this.ended) await this._more(ms)
    return this.read(this.waiting, 0)
  }

  _more (ms) {
    return new Promise((resolve) => {
      const id = setTimeout(resolve, ms)
      this.wake = () => { clearTimeout(id); resolve() }
    })
  }
}

// ───────────── ArduPilot
const GCS = 6                    // of a HEARTBEAT: from a ground station,
const NO_AUTOPILOT = 8           // or from a camera or the like
const ARMED = 128
const RESTART = 246              // commands
const SAY = 512
const SAY_BANNER = 42428
const AUTOPILOT_VERSION = 148

// what a HEARTBEAT calls the vehicle, by the names of list.js
const VEHICLES = { 1: 'Plane', 2: 'Copter', 3: 'Copter', 4: 'Helicopter', 5: 'Antenna Tracker', 7: 'Blimp', 10: 'Rover', 11: 'Rover', 12: 'Sub',
  13: 'Copter', 14: 'Copter', 15: 'Copter', 19: 'Plane', 20: 'Plane', 21: 'Plane', 22: 'Plane', 23: 'Plane', 24: 'Plane', 25: 'Plane',
  29: 'Copter', 35: 'Copter' }

const command = ([target_system, target_component], id, param1 = 0) =>
  encode('COMMAND_LONG', { target_system, target_component, command: id, param1 })

// ───────────── Betaflight and iNav
//
// They speak MSP: '$M<', a length, what is asked for, and a checksum. Until a
// board has shown that it speaks MAVLink, it is sent nothing but that: a single
// letter outside of a question can make these two restart.
const ask = (what) => [0x24, 0x4d, 0x3c, 0, what, what]
const VARIANT = 2
const BOARD_INFO = 4

/** The answer to a question in what has come, or null. */
function answer (bytes, what) {
  for (let i = 0; i + 5 < bytes.length; i++) {
    if (bytes[i] !== 0x24 || bytes[i + 1] !== 0x4d || bytes[i + 2] !== 0x3e || bytes[i + 4] !== what) continue
    const end = i + 5 + bytes[i + 3]
    if (end < bytes.length && bytes.subarray(i + 3, end).reduce((a, b) => a ^ b) === bytes[end]) return bytes.subarray(i + 5, end)
  }
  return null
}

/** The board's name in the answer to BOARD_INFO. After 8 bytes come texts, each
    behind its length: in iNav the board, in Betaflight the processor and then
    the board. */
function boardName (info) {
  const text = (at) => new TextDecoder().decode(info.subarray(at + 1, at + 1 + (info[at] ?? 0)))
  const first = text(8)
  return text(9 + first.length) || first || null
}

/**
 * What is at the other end of a line:
 *
 *   { in: 'bootloader', id }     ArduPilot's bootloader
 *   { in: 'flight', id, name,    firmware that speaks MAVLink
 *     vehicle, armed, target }
 *   { in: 'other', name }        Betaflight or iNav
 *
 * or null when nothing of that answers. `id`, `name` and `vehicle` can be null.
 */
export async function identify (line) {
  const loader = new Bootloader(line)
  if (await loader.isThere()) return { in: 'bootloader', id: await loader.board() }
  const parser = new Parser()
  const fc = {}
  const banner = {}
  let board = null
  let msp = new Uint8Array(0)
  let end = mono() + LISTEN_S
  let asked = 0
  while (mono() < end && !line.ended) {
    if (mono() - asked > 1) {
      asked = mono()
      if (!board) [VARIANT, BOARD_INFO].forEach((what) => line.write(ask(what)))
      else [[SAY, AUTOPILOT_VERSION], [SAY_BANNER]].forEach((what) => line.write(command(board.target, ...what)))
    }
    const bytes = await line.some(200)
    for (const { name, sysid, compid, f } of parser.push(bytes)) {
      if (name === 'HEARTBEAT' && f.type !== GCS && f.autopilot !== NO_AUTOPILOT) {
        if (!board) asked = 0
        board = { in: 'flight', id: board?.id ?? null, vehicle: VEHICLES[f.type] ?? null, armed: !!(f.base_mode & ARMED), target: [sysid, compid] }
      } else if (name === 'AUTOPILOT_VERSION' && board && !board.id) {
        board.id = f.board_version >>> 16 || null
        end = Math.min(end, mono() + NAME_S)
      } else if (name === 'STATUSTEXT') {
        readBanner(f.text, fc, banner)
      }
    }
    if (board?.id && fc.board) break
    if (!board) {
      msp = Uint8Array.from([...msp, ...bytes]).slice(-1000)
      const info = answer(msp, VARIANT) && answer(msp, BOARD_INFO)
      if (info) return { in: 'other', name: boardName(info) }
    }
  }
  return board && { ...board, name: fc.board ?? null }
}

/** Have ArduPilot restart into its bootloader and stay there. It does not do
    that while it is armed. The board leaves the USB cable for a moment. */
export async function restart (line, target) {
  const parser = new Parser()
  line.write(command(target, RESTART, 3))
  for (const end = mono() + RESTART_S; mono() < end && !line.ended;) {
    for (const { name, f } of parser.push(await line.some(200))) {
      if (name === 'COMMAND_ACK' && f.command === RESTART && f.result !== 0) throw new Error(REFUSED)
    }
  }
}
