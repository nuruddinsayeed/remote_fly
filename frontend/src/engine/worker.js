// The drone code in the browser, in a thread of its own.
//
// In the page itself it would stop whenever the page does: a tab in the
// background gets its timers slowed down, and a question like "Leave this
// page?" stops everything until it is answered. Here the heartbeat to the
// drone goes on.
//
// The page's half is src/api/client.web.js. It sends
//
//   { id, call, args }    a function of api.js or one of LINKS below; answered
//                         with { id, result } or { id, error }
//   { hello }             answered with { hello }, what a new page needs
//   { bytes, key }        what arrived on a port the page had to open itself
//   { state, key }        that a USB port, or a Bluetooth module, went away
//                         ('gone') or came 'back'
//   { radio, key }        the address the radio's messages come from
//
// and is sent every event as { event }. Events and hello are JSON text, as
// they would be from the backend's WebSocket. For a port of its own the page
// also gets { write, key } and { close: key }.
import { mono } from './bus.js'
import { createEngine } from './engine.js'
import { RadioPort } from './radioPort.js'
import { BrowserStore } from './store.js'
import { UsbPort, usbIds } from './usbPort.js'

const REBOOT_S = 15           // a port that goes away this soon after a reboot was meant to

const engine = createEngine({ store: new BrowserStore(), version: __APP_VERSION__ })
const { api, bus, hub } = engine

/** A port opened by the page, because this worker may not. The key tells it
    from the one before, whose last messages may still be on their way. For the
    radio, `port` and `radio` are those of a RadioPort. */
class PagePort {
  constructor (key, port = null) {
    Object.assign(this, { key, port, radio: null, isOpen: true })
  }

  write (bytes) {
    if (this.isOpen) postMessage({ write: bytes, key: this.key })
    return this.isOpen
  }

  async close () {
    this.isOpen = false
    postMessage({ close: this.key })
  }
}

let wire = null               // the port in use: a UsbPort, a PagePort or a RadioPort
let link = null               // the hub's side of it

/** The hub's side of a USB cable ('browser') or of 'bluetooth'. `port` is set
    once it is known. */
function boardLink (kind, label, baud = null) {
  let rebootAt = -Infinity
  return {
    kind,
    baud,
    port: null,
    away: null,               // why the board is not there: 'reboot' | 'unplugged'
    send (bytes) { return !!this.port?.write(bytes) },
    ready () { return !!this.port?.isOpen },
    close () { this.port?.close() },
    describe () { return { transport: kind, device: label, baud, drone_addr: null, away: this.away } },
    expectReboot () { rebootAt = mono() },
    onState (state) {
      if (this !== link) return
      if (state === 'back') {
        this.away = null
        rebootAt = -Infinity
        bus.logline('link', `the board is back: ${label}`)
        return
      }
      const reboot = mono() - rebootAt < REBOOT_S
      this.away = reboot ? 'reboot' : 'unplugged'
      bus.logline('link', reboot ? `the board is restarting: waiting for it on ${label}`
        : `the board on ${label} went away: waiting for it to come back`, reboot ? 'info' : 'warn')
      hub.wireGone(reboot)
    },
  }
}

/** The hub's side of the radio. It stays the same whatever the helper finds at
    the other end, like the UDP port of the backend. */
function radioLink () {
  let device = null
  return {
    kind: 'udp',
    port: null,
    away: null,               // 'helper' while that is not running
    send (bytes) { return !!this.port?.write(bytes) },
    ready () { return !!this.port?.radio },
    close () { this.port?.close() },
    describe () {
      return { transport: 'udp', device: null, baud: null, listen: `UDP ${this.port.port}`, drone_addr: this.port.radio, away: this.away }
    },
    onRadio (address) {
      if (this !== link) return
      const now = address.replace(/:\d+$/, '')
      if (device && now !== device) hub.wireGone()        // and maybe another drone
      device = now
      bus.logline('link', `the radio is there: ${address}`)
    },
    onState (state) {
      if (this !== link) return
      this.away = state === 'gone' ? 'helper' : null
      if (state === 'gone') bus.logline('link', 'the radio helper has stopped: waiting for it', 'warn')
      else bus.logline('link', 'the radio helper is back')
    },
  }
}

function use (next, port, said) {
  next.port = port
  link = next
  wire = port
  const answer = hub.use(next, said)
  // before the answer, or the page takes the drone it last heard of for one on this link
  bus.publish('telemetry', hub.telemetry())
  return { here: true, ...answer }
}

const LINKS = {
  /** Open the port the page has just been given permission for. It is named by
      its place in the list both of us see. { here: false } when that does not
      work out in this browser: then the page tries to open it. */
  async openUsb ({ index, ids, baud, label }) {
    api.linkSwitchable()
    const port = (await navigator.serial?.getPorts())?.[index]
    if (!port || usbIds(port) !== ids) return { here: false }
    const onUsb = hub.link?.kind === 'browser'
    if (onUsb) await wire.close()       // it may be the same port
    const next = boardLink('browser', label, baud)
    const usb = new UsbPort({ serial: navigator.serial, baud,
      onBytes: (bytes) => hub.feed(next, bytes), onState: (state) => next.onState(state) })
    try {
      await usb.open(port)
    } catch {
      if (onUsb) hub.disconnect()
      return { here: false }
    }
    return use(next, usb, `connected over USB: ${label}`)
  },
  /** The page has opened a port and passes on what it says. */
  relayUsb ({ key, baud, label }) {
    api.linkSwitchable()
    return use(boardLink('browser', label, baud), new PagePort(key), `connected over USB: ${label}`)
  },
  /** The same for a Bluetooth module, which only a page can open. */
  relayBluetooth ({ key, label }) {
    api.linkSwitchable()
    return use(boardLink('bluetooth', label), new PagePort(key), `connected over ${label}`)
  },
  /** The radio, through the helper on this computer. The link in use so far is
      only given up once the helper has said yes. */
  async openRadio () {
    if (hub.link?.kind === 'udp') return { here: true, ...hub.link.describe() }
    api.linkSwitchable()
    const next = radioLink()
    const radio = new RadioPort({ onBytes: (bytes) => hub.feed(next, bytes),
      onRadio: (address) => next.onRadio(address), onState: (state) => next.onState(state) })
    await radio.open()
    return use(next, radio, `listening for MAVLink on UDP port ${radio.port}`)
  },
  /** The same where the page receives the radio, in the app (lib/shell.web.js). */
  relayRadio ({ key, port }) {
    api.linkSwitchable()
    return use(radioLink(), new PagePort(key, port), `listening for MAVLink on UDP port ${port}`)
  },
}

const reply = (id, answer, move = []) => postMessage({ id, ...answer }, move)

async function run ({ id, call, args = [] }) {
  try {
    const result = await (LINKS[call] ? LINKS[call](...args) : api[call](...args))
    reply(id, { result }, result instanceof Uint8Array ? [result.buffer] : [])
  } catch (e) {
    if (!e.status && !LINKS[call]) console.error(e)     // not a refusal: a mistake in here
    reply(id, { error: e.message })
  }
}

bus.on((type, data) => postMessage({ event: JSON.stringify({ type, data }) }))

self.onmessage = ({ data }) => {
  if (data.call) run(data)
  else if (data.hello) postMessage({ hello: JSON.stringify({ type: 'hello', data: engine.hello() }) })
  else if (data.key === undefined || data.key !== wire?.key) return      // from a port that is no longer used
  else if (data.bytes) hub.feed(link, data.bytes)
  else if (data.state) {
    wire.isOpen = data.state === 'back'
    link.onState(data.state)
  } else if (data.radio) {
    wire.radio = data.radio
    link.onRadio(data.radio)
  }
}
