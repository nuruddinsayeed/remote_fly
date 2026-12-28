// The bootloader that ArduPilot keeps on a board: it takes new firmware over
// the USB cable. A command is a byte, what belongs to it and END; the answer is
// what was asked for, SYNC and how it went. One command at a time.
//
// It writes the first 32 bytes of the firmware last, when it is told to start
// it. A board that was interrupted before that has no firmware that could run,
// and stays in here: nothing is broken, it only has to be done again.
const SYNC = 0x12
const OK = 0x10
const INVALID = 0x13
const END = 0x20

const GET_SYNC = 0x21
const GET_DEVICE = 0x22
const ERASE = 0x23
const WRITE = 0x27
const CHECKSUM = 0x29
const START = 0x30
// the same for a memory chip beside the processor
const ERASE_EXTRA = 0x34
const WRITE_EXTRA = 0x35
const CHECKSUM_EXTRA = 0x37

const PROTOCOL = 1               // what GET_DEVICE can tell
const BOARD = 2
const SIZE = 4
const SIZE_EXTRA = 6

const PIECE = 252                // bytes to write at once
const ANSWER_MS = 2000
const ERASE_MS = 60_000          // it says nothing until all is erased, mostly within 10 s
const CHECKSUM_MS = 15_000

export const WRONG_BOARD = 'This firmware is for another board.'
export const TOO_LARGE = 'This firmware is too large for the board.'
export const NOT_THE_SAME = 'What is on the board is not what was written. Flash it again.'
export const FAILED = 'The board reported an error. Plug it in again and repeat it.'

const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]
const toU32 = (b) => (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})
/** The bootloader's checksum of `bytes`, followed by empty flash up to `size`. */
export function checksum (bytes, size = bytes.length) {
  let c = 0
  for (const b of bytes) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  for (let i = bytes.length; i < size; i++) c = TABLE[(c ^ 0xff) & 0xff] ^ (c >>> 8)
  return c >>> 0
}

/** Whether a board with this id takes firmware for that one. One has two of them. */
export const fits = (board, firmware) => board === firmware || (board === 33 && firmware === 9)

export class Bootloader {
  /** `line` is a Line of board.js. */
  constructor (line) {
    this.line = line
  }

  /** Whether there is a bootloader at the other end. */
  async isThere (ms = 300) {
    this.line.clear()
    this.line.write([GET_SYNC, END])
    const answer = await this.line.read(2, ms).catch(() => null)
    // flight firmware goes on talking, whatever it is told
    return !!answer && answer[0] === SYNC && answer[1] === OK && this.line.waiting === 0
  }

  /** The id of the board. Everything that is asked for here has to be, or the
      bootloader does not erase anything. */
  async board () {
    const protocol = await this._get(PROTOCOL)
    if (protocol < 3 || protocol > 5) throw new Error('This board has a bootloader that RemoteFly does not know.')
    this.id = await this._get(BOARD)
    this.size = await this._get(SIZE)
    return this.id
  }

  /** Put the firmware of an .apj on the board. `on(step, part)` is told how far
      it is: 'erase' (with part null while nobody knows), 'write' or 'verify'. */
  async flash ({ id, image, extra }, on) {
    if (!fits(this.id, id)) throw new Error(WRONG_BOARD)
    if (image.length > this.size) throw new Error(TOO_LARGE)
    if (extra.length) await this._flashExtra(extra, on)
    if (!image.length) return
    on('erase', null)
    await this._do([ERASE, END], ERASE_MS)
    await this._write(WRITE, image, on)
    on('verify', null)
    if (toU32(await this._ask([CHECKSUM, END], 4, CHECKSUM_MS)) !== checksum(image, this.size)) throw new Error(NOT_THE_SAME)
  }

  /** Start the firmware. The board leaves the USB cable for that, and may do so
      before its answer has come through. */
  async start () {
    await this._do([START, END]).catch((e) => { if (!this.line.ended) throw e })
  }

  async _flashExtra (extra, on) {
    if (extra.length > await this._sizeExtra()) throw new Error(TOO_LARGE)
    on('erase', 0)
    await this._do([ERASE_EXTRA, ...u32(extra.length), END])
    // it counts to 100 now; if it fails the usual answer comes instead, which
    // would be a step back
    for (let percent = 0; percent < 100;) {
      const [now] = await this.line.read(1, ERASE_MS)
      if (now < percent || now > 100) throw new Error(FAILED)
      percent = now
      on('erase', percent / 100)
    }
    await this._answer(ANSWER_MS)
    await this._write(WRITE_EXTRA, extra, on)
    on('verify', null)
    const sum = toU32(await this._ask([CHECKSUM_EXTRA, ...u32(extra.length), END], 4, CHECKSUM_MS))
    if (sum !== checksum(extra)) throw new Error(NOT_THE_SAME)
  }

  /** An old bootloader does not know the question. */
  async _sizeExtra () {
    this.line.write([GET_DEVICE, SIZE_EXTRA, END])
    const start = await this.line.read(2, ANSWER_MS)
    if (start[0] === SYNC && start[1] === INVALID) return 0
    const size = toU32([...start, ...await this.line.read(2, ANSWER_MS)])
    await this._answer(ANSWER_MS)
    return size
  }

  async _write (command, bytes, on) {
    for (let at = 0; at < bytes.length; at += PIECE) {
      const piece = bytes.subarray(at, at + PIECE)
      const all = new Uint8Array(piece.length + 3)
      all.set([command, piece.length])
      all.set(piece, 2)
      all[piece.length + 2] = END
      await this._do(all)
      on('write', Math.min(1, (at + PIECE) / bytes.length))
    }
  }

  async _get (what) { return toU32(await this._ask([GET_DEVICE, what, END], 4)) }

  async _do (bytes, ms = ANSWER_MS) { await this._ask(bytes, 0, ms) }

  /** Send a command. Returns the `n` bytes it is answered with. */
  async _ask (bytes, n, ms = ANSWER_MS) {
    this.line.write(bytes)
    const answer = n ? await this.line.read(n, ms) : null
    await this._answer(ms)
    return answer
  }

  async _answer (ms) {
    const [sync, how] = await this.line.read(2, ms)
    if (sync !== SYNC || how !== OK) throw new Error(FAILED)
  }
}
