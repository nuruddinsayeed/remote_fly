// A flight controller's Bluetooth module, as a serial port.
//
// There are two kinds of Bluetooth, and a module has one of them or both:
//
//  * The older one, "classic", knows serial ports. A browser lists a module
//    that is paired with the computer among those of Web Serial, and it is
//    used like a cable.
//  * Bluetooth Low Energy does not. Whoever makes a module builds a serial port
//    from two "characteristics", one for each direction, in a "service" with a
//    number of their choice. GattPort turns that into a port again, with as
//    much of the browser's SerialPort as usbPort.js needs.
//
// On a phone or a tablet the app around the page does both (lib/shell.web.js).
import { mono, sleep } from './bus.js'
import { UsbPort, within } from './usbPort.js'

/** What classic Bluetooth calls a serial port. */
export const SERIAL_PORT = 0x1101

const numbered = (n) => `0000${n}-0000-1000-8000-00805f9b34fb`
/** The services modules have their serial port in. A browser lets a page see
    only those it has named. */
export const SERVICES = [
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',      // Nordic, and many who do as they do
  'fca10001-7ace-46b3-8e5d-32f6b4c8a1e9',      // MicoAir
  numbered('ffe0'),                            // HM-10 and its many relatives
  numbered('fff0'),
  numbered('abf0'), numbered('00ff'),          // Espressif's examples, SpeedyBee
  numbered('1000'),                            // SpeedyBee
  numbered('db32'),                            // DroneBridge
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',      // Microchip
]

const BAUD = 115200           // Web Serial opens no port without one; over Bluetooth it means nothing
const CALLS = 3               // a paired module misses some, above all with a radio beside it
const LATE_S = 1.5            // once it is connected, its port is open by then
const CONNECT_S = 15          // a module that is there answers in one or two
const TRIES = 3               // the first attempt often fails, above all after one that was given up
const PAUSE_S = 0.5
const PIECE = 20              // bytes that every module takes at once
const STALE_S = 3             // what has waited this long is not sent any more

export const NO_ANSWER = 'it does not answer'
export const NO_PORT = 'it has no serial port that RemoteFly knows'
export const ONLY_ONCE = 'On a Mac, the browser cannot open a Bluetooth port a second time. Quit it with ⌘Q, then open it and connect again.'

/** Keeps a module like usbPort.js keeps a board, with more patience:
    connecting takes seconds, and the operator may be asked to pair first. */
export class BluetoothPort extends UsbPort {
  constructor (about) { super({ ...about, baud: BAUD, openS: 60, lookS: 2 }) }

  /** It never comes back as another port. */
  async _alike (port) { return [port] }
}

/** A module that is paired with the computer: a port of Web Serial.

    On a Mac the first attempt does connect the module, but macOS does not tell
    Chrome what it found there, and after ten seconds Chrome gives up. Asked
    again while the module is connected, it opens the port at once. A port takes
    one attempt at a time, so the second one is made on its twin: the same port
    as another object.

    A port that Chrome has closed cannot be opened again on a Mac until Chrome
    is restarted: macOS opens it, and Chrome never hears of that. */
export class PairedPort {
  /** twin(port) finds it. Leave it out where the first attempt is enough. */
  constructor (port, twin = null) {
    Object.assign(this, { port, twin, used: null, wanted: null })
  }

  getInfo () { return this.port.getInfo() }
  get readable () { return this.used?.readable ?? null }
  get writable () { return this.used?.writable ?? null }

  async open (options) {
    const mine = this.wanted = {}
    for (let left = CALLS - 1; ; left--) {
      try {
        this.used = await this._open(options)
        return
      } catch (e) {
        if (e.name !== 'NetworkError') throw e
        if (!left || this.wanted !== mine) throw new Error(NO_ANSWER)
      }
    }
  }

  /** The one of the two that opens. */
  async _open (options) {
    const ask = (port) => port.open(options).then(() => port)
    const asked = [ask(this.port)]
    if (this.twin && await this._stuck(asked[0])) {
      const twin = await this.twin(this.port).catch(() => null)
      if (twin) asked.push(ask(twin))
    }
    const used = await Promise.any(asked).catch(({ errors }) => {
      const e = errors.at(-1)
      throw e.name === 'NetworkError' && asked.length > 1 && this.port.connected ? new Error(ONLY_ONCE) : e
    })
    // should the other one open after all
    asked.forEach((a) => a.then((port) => port !== used && port.close()).catch(() => {}))
    return used
  }

  /** Wait for the first attempt. True if it goes on although the module is
      connected, or could not begin because the last one still goes on. */
  async _stuck (attempt) {
    let end = null
    let since = null
    attempt.then(() => { end = 'open' }, (e) => { end = e.name })
    while (!end) {
      if (!this.port.connected) since = null
      else if (mono() - (since ??= mono()) > LATE_S) return true
      await sleep(0.1)
    }
    return end === 'InvalidStateError'
  }

  async close () {
    const { used } = this
    this.used = this.wanted = null
    await used?.close()
  }
}

const none = (e) => { if (e.name === 'NotFoundError') return []; throw e }
const speaks = ({ properties: p }) => p.notify || p.indicate
const listens = ({ properties: p }) => p.writeWithoutResponse || p.write
/** The first of them that can do this and nothing else, or else the first that can. */
const pick = (all, can, other) => all.find((c) => can(c) && !other(c)) ?? all.find(can)

/** The two ends of the serial port, which are one and the same in some modules. */
async function ends (server) {
  const services = await server.getPrimaryServices().catch(none)
  const rank = ({ uuid }) => SERVICES.indexOf(uuid)
  for (const service of services.sort((a, b) => rank(a) - rank(b))) {
    const all = await service.getCharacteristics().catch(none)
    const from = pick(all, speaks, listens)
    const to = pick(all, listens, speaks)
    if (from && to) return { from, to }
  }
  throw new Error(NO_PORT)
}

/** Sends one message after the other, in pieces. No command may reach the drone
    when nobody expects it any more: one that has waited for too long is left out. */
function inTurn (to) {
  const send = (piece) => (to.properties.writeWithoutResponse
    ? to.writeValueWithoutResponse(piece) : to.writeValueWithResponse(piece))
  let last = Promise.resolve()
  return (bytes) => {
    const asked = mono()
    last = last.then(async () => {
      if (mono() - asked > STALE_S) return
      for (let i = 0; i < bytes.length; i += PIECE) await send(bytes.slice(i, i + PIECE))
    }).catch(() => {})                         // a lost module is noticed by the reader
    return last
  }
}

/** The attempt to connect that counts, for each device: some browsers go on with
    one that was given up, and the operator may have chosen the device again. */
const attempts = new WeakMap()

/** A Bluetooth Low Energy module the operator has chosen. */
export class GattPort {
  constructor (device) {
    this.device = device
    this.attempt = null
    this.readable = this.writable = null
  }

  getInfo () { return {} }

  async open () {
    const mine = this.attempt = {}
    attempts.set(this.device, mine)
    try {
      await within(this._open(mine), CONNECT_S, NO_ANSWER)
    } catch (e) {
      if (this.attempt === mine) await this.close()
      throw e
    }
  }

  async _open (mine) {
    const goOn = () => {
      const now = attempts.get(this.device)
      if (now === mine) return
      if (!now) this.device.gatt.disconnect()      // nobody wants it any more
      throw new Error(NO_ANSWER)
    }
    let server = null
    for (let left = TRIES - 1; !server; left--) {
      try {
        server = await this.device.gatt.connect()
      } catch (e) {
        if (!left) throw e
        await sleep(PAUSE_S)
      }
      goOn()
    }
    const { from, to } = await ends(server)
    let into                     // what arrives goes in here, until somebody closes it
    const readable = new ReadableStream({ start: (c) => { into = c }, cancel: () => { into = null } })
    from.addEventListener('characteristicvaluechanged', () => {
      const { buffer, byteOffset, byteLength } = from.value
      into?.enqueue(new Uint8Array(buffer, byteOffset, byteLength).slice())
    })
    await from.startNotifications()
    goOn()
    this.device.addEventListener('gattserverdisconnected', () => {
      this.readable = null
      into?.close()
      into = null
    }, { once: true })
    this.readable = readable
    this.writable = { getWriter: () => ({ write: inTurn(to), releaseLock () {} }) }
  }

  async close () {
    const mine = this.attempt
    this.attempt = this.readable = this.writable = null
    if (attempts.get(this.device) !== mine) return      // it has been chosen again
    attempts.delete(this.device)
    this.device.gatt.disconnect()
  }
}
