// A pretend Bluetooth Low Energy module, for tests: what Chrome gives a page
// when the operator has chosen one.
//
//   const it = new FakeModule({ name: 'HMSoft', kind: 'hm10', heard: (bytes) => … })
//   it.device                    as from navigator.bluetooth.requestDevice()
//   it.say(bytes)                the board speaks
//   it.leave(); it.comeBack()    out of reach, and in reach again
//
// web_server.mjs puts this file into the page as well, without its exports.

class DOMError extends Error {
  constructor (name, message) { super(message); this.name = name }
}
const id = (n) => (n.length > 4 ? n : `0000${n}-0000-1000-8000-00805f9b34fb`)

/** Modules people have: service, then what each characteristic can do. The
    board is behind those with a > (to it) and a < (from it). */
export const KINDS = {
  nordic: ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', {
    '6e400002-b5a3-f393-e0a9-e50e24dcca9e': '> write writeWithoutResponse', '6e400003-b5a3-f393-e0a9-e50e24dcca9e': '< notify' }],
  hm10: ['ffe0', { ffe1: '<> read writeWithoutResponse notify' }],
  hm19: ['ffe0', { ffe1: '< read notify', ffe2: '> write' }],                      // no way to write without an answer
  micoair: ['fff0', { fff1: 'read write writeWithoutResponse notify', fff2: '< notify', fff3: '> writeWithoutResponse' }],
  espressif: ['abf0', { abf1: '> read writeWithoutResponse', abf2: '< read notify', abf3: 'read writeWithoutResponse', abf4: 'read notify' }],
  table: ['00ff', { ff01: '> read write notify', ff02: '< read notify' }],
  microchip: ['49535343-fe7d-4ae5-8fa9-9fafd205e455', {
    '49535343-1e4d-4bd9-ba61-23c647249616': '< write writeWithoutResponse notify',
    '49535343-8841-43f4-a8d4-ecbe34729bb3': '> write writeWithoutResponse',
    '49535343-4c8a-39b3-2f49-511cff073b7e': 'write notify' }],
  loudspeaker: ['ab00', { ab01: 'read', ab02: 'write' }],
}

class Characteristic extends EventTarget {
  constructor (it, uuid, can) {
    super()
    Object.assign(this, { it, uuid: id(uuid), can, value: null, listening: false })
    this.properties = Object.fromEntries(['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].map((p) => [p, can.split(' ').includes(p)]))
  }

  async startNotifications () {
    await this.it.takes(2)
    if (!this.properties.notify) throw new DOMError('NotSupportedError', 'GATT Error: Not supported.')
    this.listening = true
    return this
  }

  writeValueWithoutResponse (bytes) { return this._write(bytes, 'writeWithoutResponse') }
  writeValueWithResponse (bytes) { return this._write(bytes, 'write') }

  async _write (bytes, how) {
    const { it } = this
    if (!this.properties[how]) throw new DOMError('NotSupportedError', 'GATT operation not permitted.')
    if (it.writing) throw new DOMError('NetworkError', 'GATT operation already in progress.')
    if (bytes.length > 20) throw new DOMError('InvalidModificationError', 'GATT Error: invalid attribute length.')
    it.writing = true
    const copy = Uint8Array.from(bytes)
    try { await it.takes(it.writeMs) } finally { it.writing = false }
    it.pieces.push(copy.length)
    if (this.can.includes('>')) it.heard(copy)
  }
}

export class FakeModule {
  /** `cancels`: disconnect() also ends an attempt to connect, as only newer
      Chromes do. `refuses`: how many attempts fail before one works. */
  constructor ({ name = 'HMSoft', kind = 'hm10', heard = () => {}, near = true, writeMs = 1, cancels = false, refuses = 0 }) {
    Object.assign(this, { kind, heard, near, writeMs, cancels, refuses, writing: false, connects: 0, pieces: [], all: [], waiting: [] })
    const it = this
    this.device = Object.assign(new EventTarget(), { id: 'x', name })
    this.device.gatt = {
      connected: false,
      async connect () {
        if (!it.near) await new Promise((resolve, reject) => { it.waiting.push({ resolve, reject }) })
        await new Promise((resolve) => { setTimeout(resolve, 5) })
        if (it.refuses-- > 0) throw new DOMError('NetworkError', 'Connection Error: Connection attempt failed.')
        it.connects++
        this.connected = true
        return this
      },
      disconnect () {
        if (it.cancels) it.waiting.splice(0).forEach((w) => w.reject(new DOMError('AbortError', 'Connection attempt was cancelled.')))
        it._lost()
      },
      async getPrimaryServices () {
        await it.takes(2)
        const [uuid, characteristics] = KINDS[it.kind]
        if (it.kind === 'loudspeaker') throw new DOMError('NotFoundError', 'No Services found in device.')
        return [{ uuid: id(uuid), async getCharacteristics () {
          await it.takes(2)
          return (it.all = Object.entries(characteristics).map(([c, can]) => new Characteristic(it, c, can)))
        } }]
      },
    }
  }

  /** An operation: over after this long, and refused without a connection. */
  async takes (ms) {
    const now = this.connects
    await new Promise((resolve) => { setTimeout(resolve, ms) })
    if (!this.device.gatt.connected || now !== this.connects) throw new DOMError('NetworkError', 'GATT Server is disconnected.')
  }

  say (bytes) {
    const from = this.all.find((c) => c.can.includes('<'))
    if (!this.device.gatt.connected || !from?.listening) return
    for (let i = 0; i < bytes.length; i += 20) {
      const piece = Uint8Array.from(bytes.slice(i, i + 20))
      from.value = new DataView(piece.buffer)
      from.dispatchEvent(new Event('characteristicvaluechanged'))
    }
  }

  _lost () {
    if (!this.device.gatt.connected) return
    this.device.gatt.connected = false
    this.all = []
    this.device.dispatchEvent(new Event('gattserverdisconnected'))
  }

  leave () { this.near = false; this._lost() }
  comeBack () { this.near = true; this.waiting.splice(0).forEach((w) => w.resolve()) }
}
