// The app around this page (mobile/), on a phone or a tablet. It shows the
// same pages as the website and does for them what a page cannot do in there:
// use the USB cable, Bluetooth and the radio, save a file. In a browser there
// is no such app, and `shell` is null.
//
// The app's half is mobile/android/app/src/main/java/com/remotefly/
// missioncontrol/DronePlugin.java, reached through Capacitor, which puts itself
// into the page before anything else runs.
import { SERVICES } from '../engine/bluetoothPort.js'

const cap = globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor : null

const app = (name, args = {}) => cap.nativePromise('Drone', name, args)
const on = (event, listener) => {
  const it = cap.addListener('Drone', event, listener)
  return () => it.remove()
}

// Between the two, bytes travel as Base64.
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const toText = (bytes) => btoa(String.fromCharCode(...bytes))

// ───────────── connections to the drone
const wires = new Map()          // the open ones: number -> { onBytes, onRadio, onEnd }
let last = 0

function heard ({ id, data, radio, end }) {
  const wire = wires.get(id)
  if (data) wire?.onBytes(toBytes(data))
  else if (radio) wire?.onRadio(radio)
  else if (end) { wires.delete(id); wire?.onEnd() }
}

/** Opens one. `opened` is a promise with what the app has to say about it, and
    `close` also stops an attempt that is still going on. */
function open (what, args, listener) {
  const id = ++last
  wires.set(id, listener)
  return {
    opened: app(what, { id, ...args }).catch((e) => { wires.delete(id); throw e }),
    write: (bytes) => app('write', { id, data: toText(bytes) }),
    close: () => { wires.delete(id); return app('close', { id }) },
  }
}

/** A serial port, with as much of the browser's SerialPort as engine/usbPort.js
    needs. `at` says which one it is: { device, port, vendor, product, name, allowed }. */
class Port {
  constructor (at) {
    this.at = at
    this.wire = this.readable = this.writable = null
  }

  getInfo () { return { usbVendorId: this.at.vendor, usbProductId: this.at.product } }

  /** What arrives is gathered for a moment by the app, unless it has to be `prompt`. */
  async open ({ baudRate, prompt = false }) {
    await this._open('openUsb', { device: this.at.device, port: this.at.port, baud: baudRate, prompt })
  }

  async _open (what, args) {
    let into                     // what arrives goes in here, until somebody closes it
    const readable = new ReadableStream({ start: (c) => { into = c }, cancel: () => { into = null } })
    const wire = this.wire = open(what, args, {
      onBytes: (bytes) => into?.enqueue(bytes),
      onEnd: () => { this.readable = null; into?.close() },
    })
    const said = await wire.opened
    this.readable = readable
    this.writable = new WritableStream({ write: wire.write })
    return said
  }

  async close () {
    const { wire } = this
    this.wire = this.readable = this.writable = null
    await wire?.close()
  }
}

/** A Bluetooth module: `at` is { address, name, paired, likely, classic, low },
    where the last two say which kinds of Bluetooth it was seen with. */
class Module extends Port {
  getInfo () { return {} }

  /** With one kind, or with either. What has worked once is used from then on. */
  async open () {
    const { address, classic, low } = this.at
    const { low: used } = await this._open('openBluetooth', { address, classic, low, services: SERVICES })
    Object.assign(this.at, { classic: !used, low: used })
  }
}

/** The chip of a board in DFU mode, with as much of the browser's USBDevice as
    flash/dfu.js needs. `at` is like a port's, without a `port`. */
class Chip {
  constructor (at) {
    this.at = at
    this.vendorId = at.vendor
    this.productId = at.product
    this.configuration = {}      // there is only one, and Android has chosen it
  }

  open () { return this._app('openChip', { device: this.at.device }) }
  close () { return this._app('closeChip') }
  async claimInterface () { /* with its alternate setting */ }
  selectAlternateInterface (number, alternate) { return this._app('useInterface', { number, alternate }) }

  async controlTransferIn (setup, length) {
    const { stall, data } = await this._control(0x80, setup, { length })
    return stall ? { status: 'stall' } : { status: 'ok', data: new DataView(toBytes(data).buffer) }
  }

  async controlTransferOut (setup, data = new Uint8Array(0)) {
    const { stall } = await this._control(0, setup, { data: toText(data) })
    return { status: stall ? 'stall' : 'ok' }
  }

  _control (way, { requestType, recipient, request, value, index }, more) {
    const type = way | { standard: 0, class: 0x20, vendor: 0x40 }[requestType] | { device: 0, interface: 1 }[recipient]
    return this._app('control', { type, request, value, index, ...more })
  }

  /** It fails as in the browser, where that means that the board has gone. */
  _app (name, args) {
    return app(name, args).catch((e) => { throw new DOMException(e.message, 'NetworkError') })
  }
}

let found = null                 // is told about the Bluetooth devices

let known = new Map()            // the same port is the same object, for as long as it stays plugged in
async function ports () {
  const { ports: all } = await app('usbPorts')
  known = new Map(all.map((at) => {
    const key = `${at.device} ${at.port}`
    const port = known.get(key) ?? new Port(at)
    port.at = at
    return [key, port]
  }))
  return [...known.values()]
}

// ───────────── files
const PIECE = 600_000

const asText = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

async function saveFile (name, content) {
  if (!(await app('createFile', { name })).created) return       // thought better of it
  const blob = new Blob([content])
  for (let at = 0; at < blob.size; at += PIECE) {
    await app('writeFile', { data: await asText(blob.slice(at, at + PIECE)) })
  }
  await app('closeFile')
}

export const shell = cap && {
  /** The serial ports that are plugged in, allowed or not. */
  ports,
  /** What stands in for navigator.serial: the ports the operator has allowed. */
  serial: { getPorts: async () => (await ports()).filter((p) => p.at.allowed) },
  /** All USB devices that are plugged in, for a board in DFU mode. */
  usbDevices: async () => (await app('usbDevices')).devices.map((at) => new Chip(at)),
  /** Let Android ask the operator, if it has to. Resolves to whether the port or chip may be used. */
  allow: async (port) => (await app('allowUsb', { device: port.at.device })).allowed,
  /** Called with a port that was plugged in just now, when Android has opened
      the app for it. Returns a function that ends this, and so does onBack. */
  onPlugged: (listener) => on('plugged', async ({ device }) => {
    const port = (await ports()).find((p) => p.at.device === device)
    if (port) listener(port)
  }),

  /** Look for Bluetooth devices, and tell the listener about each one, again
      if there is more to say about it. Resolves once the search has begun, to
      { nearby }: false if only the paired ones can be shown. An error has a
      `code`: 'NONE' in this phone, 'OFF', or 'DENIED' by the operator. */
  searchBluetooth: (listener) => {
    found = listener
    return app('searchBluetooth', { services: SERVICES })
  },
  stopSearch: () => { found = null; return app('stopSearch') },
  bluetoothPort: (at) => new Module({ ...at }),

  /** The radio: listen on this UDP port. Gives { write, close }. An error has a
      `code`: 'TAKEN' by another app, or 'DENIED' by the operator. */
  openRadio: async (port, listener) => {
    const wire = open('openRadio', { port }, listener)
    await wire.opened
    return wire
  },
  wifiSettings: () => app('wifiSettings'),

  saveFile,
  keepAwake: (yes) => app('keepAwake', { on: yes }),
  /** Android's own bars: 'dark', 'light', or null to follow the phone. */
  look: (theme) => app('look', { theme: theme ?? '' }),
  /** Android's back button or gesture. */
  onBack: (listener) => on('back', listener),
  leave: () => app('leave'),
}

if (shell) {
  app('start')
  on('wire', heard)
  on('bluetooth', (device) => found?.(device))
}
