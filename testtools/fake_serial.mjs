// A pretend Web Serial, for tests: ports that can be opened, spoken to,
// damaged, unplugged and plugged in again, the way Chrome behaves.
//
//   const serial = new FakeSerial()
//   const port = serial.plug({ vendor: 0x1209, product: 0x5740 })
//   port.say(bytes); port.unplug(); port.damage()
//
// A board that is plugged in again is a new port object, as in Chrome.
import { checkOptions } from './serial_options.mjs'

class DOMError extends Error {
  constructor (name, message) { super(message); this.name = name }
}

export class FakePort {
  constructor (serial, { vendor, product, speaks = null, busy = 0 }) {
    Object.assign(this, { serial, vendor, product, speaks, busy })
    this.readable = this.writable = null
    this.plugged = true
    this.isOpen = false
    this.written = []
    this.opened = 0
  }

  getInfo () { return this.vendor === undefined ? {} : { usbVendorId: this.vendor, usbProductId: this.product } }

  async open (options) {
    checkOptions(options)
    const { baudRate, bufferSize } = options
    if (this.isOpen) throw new DOMError('InvalidStateError', 'The port is already open.')
    await new Promise((resolve) => { setTimeout(resolve, 5) })
    if (!this.plugged || this.busy-- > 0) throw new DOMError('NetworkError', 'Failed to open serial port.')
    Object.assign(this, { isOpen: true, baudRate, bufferSize })
    this.opened++
    this._streams()
    if (this.speaks) this.talk = setInterval(() => this.say(this.speaks), 50)
  }

  _streams () {
    this.readable = new ReadableStream({ start: (c) => { this.out = c } })
    this.writable ??= new WritableStream({ write: (chunk) => {
      if (!this.plugged) throw new DOMError('NetworkError', 'The device has been lost.')
      this.written.push(chunk)
      this.onwrite?.(chunk)
    } })
  }

  /** Bytes from the board. */
  say (bytes) { if (this.isOpen && this.plugged) try { this.out.enqueue(new Uint8Array(bytes)) } catch { /* being read by nobody */ } }

  /** A framing error or a full buffer: the stream ends, a new one takes its place. */
  damage () {
    const { out } = this
    this._streams()
    out.error(new DOMError('BufferOverrunError', 'Buffer overrun'))
  }

  unplug () {
    this.plugged = false
    clearInterval(this.talk)
    this.serial.ports = this.serial.ports.filter((p) => p !== this)
    if (!this.isOpen) return
    const { out } = this
    this.readable = this.writable = null
    out.error(new DOMError('NetworkError', 'The device has been lost.'))
  }

  async close () {
    if (!this.isOpen) throw new DOMError('InvalidStateError', 'The port is already closed.')
    if (this.readable?.locked || this.writable?.locked) throw new TypeError('Cannot cancel a locked stream')
    clearInterval(this.talk)
    this.isOpen = false
    this.readable = this.writable = null
  }
}

export class FakeSerial {
  ports = []

  plug (what) {
    const p = new FakePort(this, what)
    // the browser lists them in no particular order
    if (what.first) this.ports.unshift(p)
    else this.ports.push(p)
    return p
  }

  async getPorts () { return [...this.ports] }
}
