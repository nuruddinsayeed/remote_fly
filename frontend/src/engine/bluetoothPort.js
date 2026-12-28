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

const CONNECT_S = 15          // a module that is there answers in one or two
const TRIES = 3               // the first attempt often fails, above all after one that was given up
const PAUSE_S = 0.5
const PIECE = 20              // bytes that every module takes at once
const STALE_S = 3             // what has waited this long is not sent any more

export const NO_ANSWER = 'it does not answer'
export const NO_PORT = 'it has no serial port that RemoteFly knows'

/** Keeps a module like usbPort.js keeps a board, with more patience:
    connecting takes seconds, and the operator may be asked to pair first. */
export class BluetoothPort extends UsbPort {
  constructor (about) { super({ ...about, openS: 60, lookS: 2 }) }

  /** It never comes back as another port. */
  async _alike (port) { return [port] }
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
