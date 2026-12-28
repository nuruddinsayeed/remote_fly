// Pretend flight controllers that take firmware, for tests: ArduPilot's
// bootloader, and an STM32 chip in DFU mode. Both keep to the rules at least as
// strictly as the real ones, and hold what was written to them in `flash`.
//
// web_server.mjs puts this file into the page as well, so it imports nothing.

const LOADER_SYNC = 0x12
const LOADER_OK = 0x10
const LOADER_FAILED = 0x11
const LOADER_INVALID = 0x13

/** The checksum as ArduPilot's crc_crc32() computes it, bit by bit. */
export function slowChecksum (bytes) {
  let c = 0
  for (const b of bytes) {
    c ^= b
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return c >>> 0
}

/**
 * ArduPilot's bootloader (bl_protocol.cpp).
 *
 *   id, size, extra   what it says about its board; `extra` is the size of a
 *                     memory chip beside the processor
 *   say(bytes)        is told what it answers
 *   onStart()         it starts the firmware: the board leaves the cable
 *   fail              'erase' | 'write' | 'keep' (a bit falls over) | 'extra'
 *   old               it does not know about memory chips
 */
export class FakeLoader {
  constructor ({ id = 1179, size = 1 << 20, extra = 0, say, onStart = () => {}, fail = null, old = false, eraseMs = 30 }) {
    Object.assign(this, { id, extraSize: extra, say, onStart, fail, old, eraseMs })
    this.flash = new Uint8Array(size).fill(0x5a)         // the firmware before
    this.extra = new Uint8Array(extra).fill(0x5a)
    this.first = null                                    // the 32 bytes it holds back
    this.at = this.extraAt = 0
    this.known = new Set()
    this.erased = 0
    this.commands = 0
    this.rest = []
    this.busy = Promise.resolve()
  }

  hear (bytes) { this.busy = this.busy.then(() => this._hear([...bytes])) }

  async _hear (bytes) {
    const began = this.rest.length === 0
    this.rest.push(...bytes)
    for (;;) {
      const [command, arg] = this.rest
      const length = { 0x21: 2, 0x22: 3, 0x23: 2, 0x29: 2, 0x30: 2, 0x34: 6, 0x37: 6, 0x27: arg + 3, 0x35: arg + 3 }[command]
      if (command === undefined) return
      if (length === undefined) { this.rest.shift(); continue }                     // noise
      if (!(this.rest.length >= length)) {
        // it waits 2 ms for the end of a command, and longer only for data
        if (!began || command === 0x27 || command === 0x35) return
        this.rest = []
        this._answer(LOADER_INVALID)
        return
      }
      const all = this.rest.splice(0, length)
      this.commands++
      if (all.pop() !== 0x20) this._answer(LOADER_INVALID)
      else await this._do(all[0], all.slice(1))
    }
  }

  _answer (how, data = []) { this.say(Uint8Array.from([...data, LOADER_SYNC, how])) }

  async _do (command, data) {
    const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24]
    const number = () => (data[0] | (data[1] << 8) | (data[2] << 16) | (data[3] << 24)) >>> 0
    const asked = this.synced && [1, 2, 4].every((x) => this.known.has(x))
    if (command === 0x21) { this.synced = true; this._answer(LOADER_OK); return }
    if (command === 0x22) {
      const value = { 1: 5, 2: this.id, 3: 0, 4: this.flash.length, 6: this.old ? undefined : this.extraSize }[data[0]]
      if (value === undefined) { this._answer(LOADER_INVALID); return }
      this.known.add(data[0])
      this._answer(LOADER_OK, u32(value))
      return
    }
    if (command === 0x30) {
      if (this.first) this.flash.set(this.first)
      this.first = null
      this._answer(LOADER_OK)
      this.onStart()
      return
    }
    if (!asked) { this._answer(LOADER_INVALID); return }
    if (command === 0x23) {
      await new Promise((resolve) => { setTimeout(resolve, this.eraseMs) })
      if (this.fail === 'erase') { this._answer(LOADER_FAILED); return }
      this.flash.fill(0xff)
      this.at = 0
      this.erased++
      this._answer(LOADER_OK)
    } else if (command === 0x27) {
      const bytes = data.slice(1)
      if (bytes.length % 4 || bytes.length > 256 || this.at + bytes.length > this.flash.length) { this._answer(LOADER_INVALID); return }
      if (this.at === 0) { this.first = bytes.slice(0, 32); bytes.fill(0xff, 0, 32) }
      if (this.fail === 'write' && this.at > 5000) { this._answer(LOADER_FAILED); return }
      if (this.fail === 'keep' && this.at > 5000) { bytes[0] ^= 1; this.fail = null }
      if (bytes.some((b, i) => (this.flash[this.at + i] & b) !== b)) { this._answer(LOADER_FAILED); return }    // not erased
      this.flash.set(bytes, this.at)
      this.at += bytes.length
      this._answer(LOADER_OK)
    } else if (command === 0x29) {
      const all = this.flash.slice()
      if (this.first) all.set(this.first)
      this._answer(LOADER_OK, u32(slowChecksum(all)))
    } else if (!this.extraSize) {
      this._answer(LOADER_INVALID)
    } else if (command === 0x34) {
      this._answer(LOADER_OK)
      for (let percent = 0; percent < 100; percent += 7) {
        this.say(Uint8Array.of(percent, percent))
        await new Promise((resolve) => { setTimeout(resolve, 2) })
        if (this.fail === 'extra' && percent > 40) { this._answer(LOADER_FAILED); return }
      }
      this.extra.fill(0xff, 0, Math.ceil(number() / 4096) * 4096)
      this.extraAt = 0
      this.say(Uint8Array.of(100))
      this._answer(LOADER_OK)
    } else if (command === 0x35) {
      this.extra.set(data.slice(1), this.extraAt)
      this.extraAt += data.length - 1
      this._answer(LOADER_OK)
    } else if (command === 0x37) {
      this._answer(LOADER_OK, u32(slowChecksum(this.extra.subarray(0, number()))))
    }
  }
}

const STM_ERROR = 10
const STM_LOCKED = 0x0b

/**
 * An STM32 in DFU mode (ST's AN3156), as a USBDevice of the browser.
 *
 *   map      how it describes its flash
 *   piece    how much it takes at once: 1024 (H7) or 2048 (F4, F7)
 *   once     every 32 bytes can be written only once, as in an H7
 *   hangs    from this address on, it goes on being busy after erasing a sector
 *   locked   it is protected against being read
 *   fail     'erase' (a sector is not empty afterwards) | 'keep' (a bit falls
 *            over) | 'open'
 *   slow     how long it takes for everything, 1 being as fast as it gets
 *   onStart  it starts what is in its flash
 */
export class FakeChip {
  constructor ({ map = '@Internal Flash   /0x08000000/16*128Kg', size = 2 << 20, piece = 1024, once = false, hangs = Infinity,
    locked = false, fail = null, slow = 1, onStart = () => {} } = {}) {
    Object.assign(this, { map, piece, once, hangs, locked, fail, slow, onStart })
    this.vendorId = 0x0483
    this.productId = 0xdf11
    this.opened = false
    this.configuration = null
    this.flash = new Uint8Array(size).fill(0x5a)
    this.written = new Set()
    this.plugged = true
    this.pointer = 0x08000000
    this.state = 2
    this.error = 0
    this.pending = null
    this.erased = []
    this.complaints = []
    this.names = ['', map, '@Option Bytes  /0x5200201C/01*128 e', '@OTP Memory /0x08FFF000/01*1024 e']
  }

  unplug () { this.plugged = this.opened = false }

  _here () { if (!this.plugged) throw new DOMException('The device was disconnected.', 'NotFoundError') }

  async open () {
    this._here()
    if (this.fail === 'open') throw new DOMException('Access denied.', 'SecurityError')
    this.opened = true
  }

  async close () { this.opened = false }

  async selectConfiguration (n) { this._here(); this.configuration = { configurationValue: n } }

  async claimInterface (n) { this._here(); if (!this.configuration) throw new Error('no configuration'); this.claimed = n }

  async selectAlternateInterface (n, alternate) { if (this.claimed !== n) throw new Error('not claimed'); this.alternate = alternate }

  _descriptor (value) {
    const [type, index] = [value >> 8, value & 255]
    if (type === 3) return [2 + 2 * this.names[index].length, 3, ...[...this.names[index]].flatMap((c) => [c.charCodeAt(0), 0])]
    const each = (alternate) => [9, 4, 0, alternate, 0, 0xfe, 1, 2, alternate + 1]
    const all = [...each(0), ...each(1), ...each(2), 9, 0x21, 0x0b, 0xff, 0, this.piece & 255, this.piece >> 8, 0x1a, 1]
    return [9, 2, all.length + 9, 0, 1, 1, 0, 0xc0, 50, ...all]
  }

  _bad (what) {
    this.complaints.push(what)
    this.state = STM_ERROR
    this.error = 0x0e
    return { status: 'stall', bytesWritten: 0 }
  }

  async controlTransferIn ({ requestType, recipient, request, value, index }, length) {
    this._here()
    if (requestType === 'standard') {
      if (recipient !== 'device' || request !== 6) return { status: 'stall' }
      if (value >> 8 === 3 && index !== 0x0409) return { status: 'stall' }
      return this._data(this._descriptor(value).slice(0, length))
    }
    if (requestType !== 'class' || recipient !== 'interface' || index !== this.claimed) return this._bad('a request to nobody')
    if (request === 3) return this._status()
    if (request !== 2) return this._bad(`request ${request}`)
    if (![2, 9].includes(this.state) || value < 2) return this._bad(`UPLOAD in state ${this.state}`)
    if (this.locked) { this.state = STM_ERROR; this.error = STM_LOCKED; return { status: 'stall' } }
    this.state = 9
    const at = this.pointer - 0x08000000 + (value - 2) * this.piece
    return this._data(this.flash.slice(at, at + length))
  }

  _data (bytes) { return { status: 'ok', data: new DataView(Uint8Array.from(bytes).buffer) } }

  _status () {
    let ms = 0
    if (this.state === 3) {
      ms = this.pending()
      this.due = performance.now() + ms - 1.5
      this.state = 4
    } else if (this.state === 4 && !this.stuck) {
      if (performance.now() < this.due) this.complaints.push('asked before it was done')
      this.state = this.failed ? STM_ERROR : 5
      this.error = this.failed ?? 0
    } else if (this.state === 6) {
      this.onStart()
      this.unplug()
    }
    return this._data([this.error, ms & 255, (ms >> 8) & 255, 0, this.state, 0])
  }

  async controlTransferOut ({ requestType, recipient, request, value, index }, data) {
    this._here()
    if (requestType !== 'class' || recipient !== 'interface' || index !== this.claimed) return this._bad('a request to nobody')
    if (request === 4) {
      // the first one of two is what gets it out of being busy
      if (this.stuck) { this.stuck = false; this.state = STM_ERROR; this.error = 0x0e; return { status: 'ok' } }
      if (this.state !== STM_ERROR) return this._bad(`CLRSTATUS in state ${this.state}`)
      this.state = 2
      this.error = 0
      return { status: 'ok' }
    }
    if (request === 6) {
      if (![2, 3, 5, 9].includes(this.state)) return this._bad(`ABORT in state ${this.state}`)
      this.state = 2
      return { status: 'ok' }
    }
    if (request !== 1 || ![2, 5].includes(this.state)) return this._bad(`request ${request} in state ${this.state}`)
    const bytes = new Uint8Array(data ?? 0)
    if (!bytes.length) { this.state = 6; return { status: 'ok' } }
    this.failed = null
    this.state = 3
    this.pending = value === 0 ? () => this._command(bytes) : () => this._write(value, bytes)
    return { status: 'ok', bytesWritten: bytes.length }
  }

  _command (bytes) {
    const address = (bytes[1] | (bytes[2] << 8) | (bytes[3] << 16) | (bytes[4] << 24)) >>> 0
    if (bytes[0] === 0x92) {
      this.locked = false
      this.flash.fill(0xff)
      setTimeout(() => this.unplug(), 5)
      return 10
    }
    if (this.locked) { this.failed = STM_LOCKED; return 1 }
    if (bytes[0] === 0x21 && bytes.length === 5) { this.pointer = address; return 1 }
    if (bytes[0] !== 0x41 || bytes.length !== 5) { this.failed = 1; return 1 }
    const sector = this._sectors().find((s) => s.at === address)
    if (!sector) { this.failed = 8; return 1 }
    if (this.fail !== 'erase' || address < 0x08040000) this.flash.fill(0xff, address - 0x08000000, address - 0x08000000 + sector.bytes)
    for (const at of this.written) if (at >= address && at < address + sector.bytes) this.written.delete(at)
    this.erased.push(address)
    this.stuck = address >= this.hangs
    return 5 * this.slow
  }

  _sectors () {
    const all = []
    let at = 0x08000000
    for (const [, count, size] of this.map.split('/')[2].matchAll(/(\d+)\*(\d+)K/g)) {
      for (let i = 0; i < Number(count); i++, at += size * 1024) all.push({ at, bytes: size * 1024 })
    }
    return all
  }

  _write (block, bytes) {
    const at = this.pointer - 0x08000000 + (block - 2) * this.piece
    if (this.locked) { this.failed = STM_LOCKED; return 1 }
    if (bytes.length > this.piece || at < 0 || at + bytes.length > this.flash.length || (this.once && bytes.length % 32)) { this.failed = 8; return 1 }
    for (let i = 0; this.once && i < bytes.length; i += 32) {
      if (this.written.has(at + i)) { this.failed = 6; return 1 }
      this.written.add(at + i)
    }
    const kept = this.fail === 'keep' && at > 5000 ? bytes.map((b, i) => (i ? b : b ^ 1)) : bytes
    if (kept !== bytes) this.fail = null
    if (kept.some((b, i) => (this.flash[at + i] & b) !== b)) { this.failed = 6; return 1 }        // not erased
    this.flash.set(kept, at)
    return this.slow
  }
}
