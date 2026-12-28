// ArduPilot's two kinds of firmware file.
//
//   .apj            the firmware alone, for the bootloader that is on the board
//   _with_bl.hex    the same with that bootloader, for an empty chip
export const FLASH_AT = 0x08000000        // where an STM32 has its flash, and starts
const ROOM = 4 << 20                      // no chip has more of it

const DAMAGED = 'This file is damaged.'

/** Filled up to a multiple of `to` bytes with what empty flash reads as. */
export function padded (bytes, to) {
  if (bytes.length % to === 0) return bytes
  const all = new Uint8Array(Math.ceil(bytes.length / to) * to).fill(0xff)
  all.set(bytes)
  return all
}

async function unpack (text, size) {
  if (!text) return new Uint8Array(0)
  let bytes
  try {
    const packed = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
    bytes = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
  } catch {
    throw new Error(DAMAGED)
  }
  if (size !== undefined && bytes.length !== size) throw new Error(DAMAGED)
  return padded(bytes, 4)
}

/** An .apj is JSON with the firmware as packed Base64. Gives { kind, id, name,
    image, extra }: `id` is the board it is for, and `extra` the part for a
    memory chip beside the processor, which few boards have. */
export async function readApj (bytes) {
  let j
  try { j = JSON.parse(new TextDecoder().decode(bytes)) } catch { throw new Error(DAMAGED) }
  if (j?.magic !== 'APJFWv1' || !Number.isInteger(j.board_id)) throw new Error('This is not a firmware file for ArduPilot.')
  const [image, extra] = [await unpack(j.image, j.image_size), await unpack(j.extf_image, j.extf_image_size)]
  if (!image.length && !extra.length) throw new Error(DAMAGED)
  return { kind: 'apj', id: j.board_id, name: j.summary || null, image, extra }
}

const digit = (c) => (c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : NaN)

/** A .hex is lines of ':', how many bytes, where, what kind, the bytes, and a
    number that makes the sum of them all 0. Gives { kind, image }: nothing in it
    says which board it is for. */
export function readHex (text) {
  const image = new Uint8Array(ROOM).fill(0xff)
  let end = 0
  let base = 0
  let first = Infinity
  let over = false
  const line = new Uint8Array(260)
  for (let i = 0; i < text.length && !over;) {
    if (text[i] !== 58) {                                    // ':'
      if (text[i] > 32) throw new Error(DAMAGED)
      i++
      continue
    }
    let n = 0
    let sum = 0
    for (i++; text[i] > 32; i += 2) {
      const byte = digit(text[i]) * 16 + digit(text[i + 1])
      if (!(byte >= 0) || n >= line.length) throw new Error(DAMAGED)
      line[n++] = byte
      sum += byte
    }
    if (n < 5 || n !== line[0] + 5 || (sum & 0xff)) throw new Error(DAMAGED)
    const word = (line[4] << 8) | line[5]
    switch (line[3]) {
      case 0: {
        const at = base + ((line[1] << 8) | line[2]) - FLASH_AT
        if (at < 0 || at + line[0] > ROOM) throw new Error('This file is not for the flash of an STM32 chip.')
        image.set(line.subarray(4, 4 + line[0]), at)
        first = Math.min(first, at)
        end = Math.max(end, at + line[0])
        break
      }
      case 1: over = true; break
      case 2: base = word * 16; break
      case 4: base = word * 65536; break
      default:                                               // where it starts: the chip knows
    }
  }
  if (!over || !end) throw new Error(DAMAGED)
  if (first !== 0) throw new Error('There is no bootloader in this file. Use one that ends in _with_bl.hex.')
  return { kind: 'hex', image: image.slice(0, end) }
}
