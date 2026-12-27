// The app around this page (mobile/), on a phone or a tablet. It shows the
// same pages as the website and does for them what a page cannot do in there:
// use the USB cable and the radio, save a file. In a browser there is no such
// app, and `shell` is null.
//
// The app's half is mobile/android/app/src/main/java/com/remotefly/
// missioncontrol/DronePlugin.java, reached through Capacitor, which puts itself
// into the page before anything else runs.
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

async function open (what, args, listener) {
  const id = ++last
  wires.set(id, listener)
  try {
    await app(what, { id, ...args })
  } catch (e) {
    wires.delete(id)
    throw e
  }
  return {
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

  async open ({ baudRate }) {
    let into                     // what arrives goes in here, until somebody closes it
    const readable = new ReadableStream({ start: (c) => { into = c }, cancel: () => { into = null } })
    this.wire = await open('openUsb', { device: this.at.device, port: this.at.port, baud: baudRate }, {
      onBytes: (bytes) => into?.enqueue(bytes),
      onEnd: () => { this.readable = null; into?.close() },
    })
    this.readable = readable
    this.writable = new WritableStream({ write: this.wire.write })
  }

  async close () {
    const { wire } = this
    this.wire = this.readable = this.writable = null
    await wire?.close()
  }
}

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
  /** Let Android ask the operator, if it has to. Resolves to whether the port may be used. */
  allow: async (port) => (await app('allowUsb', { device: port.at.device })).allowed,
  /** Called with a port that was plugged in just now, when Android has opened
      the app for it. Returns a function that ends this, and so does onBack. */
  onPlugged: (listener) => on('plugged', async ({ device }) => {
    const port = (await ports()).find((p) => p.at.device === device)
    if (port) listener(port)
  }),

  /** The radio: listen on this UDP port. Gives { write, close }. An error has a
      `code`: 'TAKEN' by another app, or 'DENIED' by the operator. */
  openRadio: (port, listener) => open('openRadio', { port }, listener),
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
}
