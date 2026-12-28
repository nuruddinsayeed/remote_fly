// The bootloader that ST builds into every STM32 chip. It takes over when the
// BOOT button is held (DFU mode), and erases and writes the whole flash,
// whatever is on it.
//
// It speaks USB's own protocol for firmware (DFU) with ST's additions: DNLOAD
// of block 0 is a command, blocks from 2 on are written behind the address that
// was set by one. What was sent is only done when GETSTATUS asks how it went,
// and that says how long it takes.
import { FAILED, NOT_THE_SAME, TOO_LARGE } from './bootloader.js'
import { FLASH_AT, padded } from './files.js'

export const STM32 = { vendorId: 0x0483, productId: 0xdf11 }

const DNLOAD = 1
const UPLOAD = 2
const GETSTATUS = 3
const CLRSTATUS = 4
const ABORT = 6

const IDLE = 2                   // states
const SYNC = 3
const BUSY = 4
const DONE = 5
const ERROR = 10
const LOCKED = 0x0b              // the error of a chip that is protected against being read

const SET_ADDRESS = 0x21
const ERASE = 0x41
const UNLOCK = 0x92

const HANG_MS = 3000             // see _download
const GIVE_UP_MS = 40_000

export const UNLOCKED = 'The chip was locked. It is unlocked now. Put it into DFU mode again and repeat it.'
const UNKNOWN = 'RemoteFly does not know this chip.'

const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]
const timer = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

/**
 * The parts of a memory that can be erased one by one, from how the chip
 * describes it: '@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg' is
 * four of 16 KB, one of 64 and seven of 128. The letter says what they allow.
 */
export function sectors (text) {
  const all = []
  const [, ...parts] = text.split('/')
  for (let i = 0; i + 1 < parts.length; i += 2) {
    let at = parseInt(parts[i], 16)
    for (const [, count, size, unit, can] of parts[i + 1].matchAll(/(\d+)\s*\*\s*(\d+)\s*([BKM ]?)([a-g])/g)) {
      const bytes = size * ({ K: 1024, M: 1 << 20 }[unit] ?? 1)
      for (let n = 0; n < count; n++, at += bytes) {
        if ((can.charCodeAt(0) & 6) === 6) all.push({ at, bytes })       // to be erased and written
      }
    }
  }
  return all
}

export class Dfu {
  /** `device` is a USBDevice of the browser. `wait(ms)` is a timer that also
      runs on time while nobody looks at the page. */
  constructor (device, wait = timer) {
    this.device = device
    this.wait = wait
    this.hangs = false
  }

  async open () {
    const { device } = this
    await device.open()
    if (!device.configuration) await device.selectConfiguration(1)
    await this._findFlash()
    await device.claimInterface(this.number)
    await device.selectAlternateInterface(this.number, this.alternate)
    await this._idle()
  }

  async close () { await this.device.close().catch(() => {}) }

  /** Erase all there is. `on(step, part)` is told how far it is. */
  async erase (on) {
    on('erase', 0)
    let done = 0
    for (const { at, bytes } of this.sectors) {
      await this._command(ERASE, at)
      done += bytes
      on('erase', done / this.size)
    }
    for (const { at } of this.sectors) {
      await this._readFrom(at)
      if (!(await this._read(2)).every((b) => b === 0xff)) throw new Error(FAILED)
    }
    await this._idle()
  }

  /** Write the firmware of a .hex to the empty chip, and read it back. */
  async write (firmware, on) {
    if (firmware.length > this.size) throw new Error(TOO_LARGE)
    const image = padded(firmware, this.piece)
    const pieces = image.length / this.piece
    const piece = (i) => image.subarray(i * this.piece, (i + 1) * this.piece)
    let from = null
    for (let i = 0; i < pieces; i++) {
      // Empty parts are left alone: ArduPilot keeps its settings in one of
      // them, and some chips let every place be written only once.
      if (piece(i).every((b) => b === 0xff)) { from = null; continue }
      if (from === null) {
        await this._command(SET_ADDRESS, FLASH_AT + i * this.piece)
        from = i
      }
      await this._download(2 + i - from, piece(i))
      on('write', (i + 1) / pieces)
    }
    await this._readFrom(FLASH_AT)
    for (let i = 0; i < pieces; i++) {
      const [is, should] = [await this._read(2 + i), piece(i)]
      if (is.length !== should.length || is.some((b, k) => b !== should[k])) throw new Error(NOT_THE_SAME)
      on('verify', (i + 1) / pieces)
    }
    await this._idle()
  }

  /** Start what is in the flash. The chip leaves the USB cable for that. */
  async start () {
    await this._command(SET_ADDRESS, FLASH_AT)
    await this._out(DNLOAD, 2, new Uint8Array(0))
    await this._status()
  }

  // ───────────── what the chip says about itself
  async _findFlash () {
    const length = (await this._descriptor(2, 0, 9)).getUint16(2, true)
    const config = await this._descriptor(2, 0, length)
    const names = []                       // one for each memory: alternate settings of one interface
    for (let i = 0; i + 1 < config.byteLength && config.getUint8(i); i += config.getUint8(i)) {
      const byte = (n) => config.getUint8(i + n)
      const isDfu = byte(1) === 4 && byte(5) === 0xfe && byte(6) === 1
      if (isDfu) names.push({ number: byte(2), alternate: byte(3), text: byte(8) })
      if (byte(1) === 0x21) this.piece = config.getUint16(i + 5, true)
    }
    for (const { number, alternate, text } of names) {
      const name = new TextDecoder('utf-16le').decode(await this._descriptor(3, text, 255, 0x0409)).slice(1)
      if (!/internal\s*flash/i.test(name)) continue
      Object.assign(this, { number, alternate, sectors: sectors(name) })
      break
    }
    if (!this.piece || this.sectors?.[0]?.at !== FLASH_AT) throw new Error(UNKNOWN)
    this.size = this.sectors.reduce((sum, { bytes }) => sum + bytes, 0)
  }

  async _descriptor (type, index, length, language = 0) {
    const { status, data } = await this.device.controlTransferIn(
      { requestType: 'standard', recipient: 'device', request: 6, value: (type << 8) | index, index: language }, length)
    if (status !== 'ok') throw new Error(UNKNOWN)
    return data
  }

  // ───────────── the protocol
  _setup (request, value) { return { requestType: 'class', recipient: 'interface', request, value, index: this.number } }

  async _out (request, value = 0, bytes = undefined) {
    const { status } = await this.device.controlTransferOut(this._setup(request, value), bytes)
    if (status !== 'ok') throw new Error(FAILED)
  }

  /** How it is going: { state, error, ms }, or null when the chip cannot say. */
  async _status () {
    const { status, data } = await this.device.controlTransferIn(this._setup(GETSTATUS, 0), 6)
    if (status !== 'ok' || data.byteLength < 6) return null
    return { error: data.getUint8(0), ms: data.getUint32(0, true) >>> 8, state: data.getUint8(4) }
  }

  _command (command, address) { return this._download(0, Uint8Array.from([command, ...u32(address)])) }

  /** Send a block and wait until it is done. */
  async _download (block, bytes) {
    await this._out(DNLOAD, block, bytes)
    const began = performance.now()
    let due = 0                            // when it should have been done, by what the chip says
    let ms = 0
    for (;;) {
      const s = await this._status()       // a chip that is too busy to answer is asked again
      if (s?.state === DONE || s?.state === IDLE) return
      if (s?.state === ERROR) await this._refused(s.error)
      const late = performance.now() - due
      if (due && (this.hangs || late > HANG_MS) && s?.state === BUSY) return this._unhang()
      if (performance.now() - began > GIVE_UP_MS) throw new Error(FAILED)
      ms = s?.ms ?? ms
      due ||= performance.now() + ms
      await this.wait(Math.max(ms, 1))
    }
  }

  /** Some H743 erase a sector and then go on saying that they are busy. They
      need to be told twice that this is over. Whether the sector really is
      empty is looked at afterwards. */
  async _unhang () {
    this.hangs = true
    await this._out(CLRSTATUS)
    await this._status()
    await this._out(CLRSTATUS)
    await this._idle()
  }

  async _refused (error) {
    await this._out(CLRSTATUS)
    if (error !== LOCKED) throw new Error(FAILED)
    // Nobody can read or change a locked chip. Unlocking erases it, and it restarts.
    await this._out(DNLOAD, 0, Uint8Array.of(UNLOCK))
    const s = await this._status().catch(() => null)
    await this.wait(s?.ms ?? 0)
    throw new Error(UNLOCKED)
  }

  async _idle () {
    for (let i = 0; i < 50; i++) {
      const s = await this._status()
      if (s?.state === IDLE) return
      if (!s || s.state === BUSY || s.state === SYNC) await this.wait(Math.max(s?.ms ?? 0, 20))
      else await this._out(s.state === ERROR ? CLRSTATUS : ABORT)
    }
    throw new Error(FAILED)
  }

  /** Reading and writing are two ways of being busy, with this in between. */
  async _readFrom (address) {
    await this._idle()
    await this._command(SET_ADDRESS, address)
    await this._idle()
  }

  async _read (block) {
    const { status, data } = await this.device.controlTransferIn(this._setup(UPLOAD, block), this.piece)
    if (status !== 'ok') throw new Error(FAILED)
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  }
}
