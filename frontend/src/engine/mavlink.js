// MAVLink frames, in and out.
//
// Everything is sent as MAVLink 1, like the Python backend does: every message
// used here has an id below 256, and ArduPilot answers a link in the version it
// is spoken to on. Both versions are understood coming in, because a radio may
// pass on MAVLink 2.
//
// The layouts come from messages.js, which is generated from pymavlink.
import { KNOWN, MESSAGES } from './messages.js'

const V1 = 0xfe
const V2 = 0xfd
const SIGNED = 0x01
const SIGNATURE = 13

const SIZE = { u8: 1, i8: 1, char: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, u64: 8, i64: 8, f64: 8 }
const GET = {
  u8: (d, o) => d.getUint8(o), i8: (d, o) => d.getInt8(o),
  u16: (d, o) => d.getUint16(o, true), i16: (d, o) => d.getInt16(o, true),
  u32: (d, o) => d.getUint32(o, true), i32: (d, o) => d.getInt32(o, true),
  f32: (d, o) => d.getFloat32(o, true), f64: (d, o) => d.getFloat64(o, true),
  u64: (d, o) => Number(d.getBigUint64(o, true)), i64: (d, o) => Number(d.getBigInt64(o, true)),
}
const SET = {
  u8: (d, o, v) => d.setUint8(o, v), i8: (d, o, v) => d.setInt8(o, v),
  u16: (d, o, v) => d.setUint16(o, v, true), i16: (d, o, v) => d.setInt16(o, v, true),
  u32: (d, o, v) => d.setUint32(o, v, true), i32: (d, o, v) => d.setInt32(o, v, true),
  f32: (d, o, v) => d.setFloat32(o, v, true), f64: (d, o, v) => d.setFloat64(o, v, true),
  u64: (d, o, v) => d.setBigUint64(o, BigInt(v), true), i64: (d, o, v) => d.setBigInt64(o, BigInt(v), true),
}

// 'param_id:char[16]@8' -> { name, type, count, at }
const parseField = (s) => {
  const [, name, type, count, at] = /^(\w+):(\w+)(?:\[(\d+)\])?@(\d+)$/.exec(s)
  return { name, type, count: count ? Number(count) : 0, at: Number(at) }
}

const BY_NAME = {}
const BY_ID = new Map()
for (const [name, m] of Object.entries(MESSAGES)) {
  const spec = { name, id: m.id, crc: m.crc, size: m.size, fields: m.fields.split(' ').map(parseField) }
  BY_NAME[name] = spec
  BY_ID.set(m.id, spec)
}
// id -> { crc, v1 } for every message in the dialect
const CHECK = new Map(KNOWN.trim().split(/\s+/).map((k) => {
  const [id, crc, v1] = k.split(':').map(Number)
  return [id, { crc, v1 }]
}))

const crcByte = (crc, b) => {
  let t = b ^ (crc & 0xff)
  t = (t ^ (t << 4)) & 0xff
  return ((crc >> 8) ^ (t << 8) ^ (t << 3) ^ (t >> 4)) & 0xffff
}
function checksum (buf, from, to, extra) {
  let crc = 0xffff
  for (let i = from; i < to; i++) crc = crcByte(crc, buf[i])
  return crcByte(crc, extra)
}

const text = new TextDecoder('utf-8')
const latin = new TextEncoder()

/** One message as a MAVLink 1 frame. Fields left out are zero. */
export function encode (name, values, { seq = 0, sysid = 253, compid = 190 } = {}) {
  const spec = BY_NAME[name]
  const buf = new Uint8Array(6 + spec.size + 2)
  buf.set([V1, spec.size, seq & 0xff, sysid, compid, spec.id])
  const d = new DataView(buf.buffer, 6, spec.size)
  for (const f of spec.fields) {
    const v = values[f.name]
    if (v === undefined || v === null) continue
    if (f.type === 'char') buf.set(latin.encode(v).subarray(0, f.count), 6 + f.at)
    else if (f.count) for (let i = 0; i < f.count; i++) SET[f.type](d, f.at + i * SIZE[f.type], v[i] ?? 0)
    else SET[f.type](d, f.at, v)
  }
  const crc = checksum(buf, 1, 6 + spec.size, spec.crc)
  buf[6 + spec.size] = crc & 0xff
  buf[7 + spec.size] = crc >> 8
  return buf
}

function decode (spec, buf, from, len) {
  // MAVLink 2 cuts zeros off the end of a payload: put them back
  const body = new Uint8Array(spec.size)
  body.set(buf.subarray(from, from + Math.min(len, spec.size)))
  const d = new DataView(body.buffer)
  const f = {}
  for (const x of spec.fields) {
    if (x.type === 'char') {
      const raw = body.subarray(x.at, x.at + x.count)
      const end = raw.indexOf(0)
      f[x.name] = text.decode(end < 0 ? raw : raw.subarray(0, end))
    } else if (x.type === 'u8' && x.count) {
      f[x.name] = body.subarray(x.at, x.at + x.count)
    } else if (x.count) {
      f[x.name] = Array.from({ length: x.count }, (_, i) => GET[x.type](d, x.at + i * SIZE[x.type]))
    } else {
      f[x.name] = GET[x.type](d, x.at)
    }
  }
  return f
}

/**
 * Bytes in, messages out, across any split of the stream.
 *
 * A frame counts only once its check number is right. When it is wrong the
 * search goes on from the next byte rather than after the supposed frame, so
 * a stray start byte in noise cannot swallow a good message behind it.
 */
export class Parser {
  constructor () { this.reset() }

  reset () {
    this.rest = new Uint8Array(0)
    this.skipped = 0            // bytes that belonged to no frame
  }

  /** Every complete message in what has arrived: {name, sysid, compid, f}. */
  push (chunk) {
    let buf = chunk
    if (this.rest.length) {
      buf = new Uint8Array(this.rest.length + chunk.length)
      buf.set(this.rest)
      buf.set(chunk, this.rest.length)
    }
    const out = []
    let i = 0
    while (i < buf.length) {
      if (buf[i] !== V1 && buf[i] !== V2) { i++; this.skipped++; continue }
      const n = this._frame(buf, i, out)
      if (n === 0) break                       // the rest of it is still on its way
      if (n < 0) { i++; this.skipped++ } else i += n
    }
    this.rest = buf.slice(i)
    return out
  }

  // The length of the frame at i, 0 when it is not all here yet, -1 when it
  // is not a frame. A message this app reads is added to out.
  _frame (buf, i, out) {
    const v2 = buf[i] === V2
    const head = v2 ? 10 : 6
    const left = buf.length - i
    // enough to rule out most false starts without waiting for the rest
    if (v2 && left >= 3 && (buf[i + 2] & ~SIGNED)) return -1
    if (left < head) return 0
    const len = buf[i + 1]
    const id = v2 ? buf[i + 7] | (buf[i + 8] << 8) | (buf[i + 9] << 16) : buf[i + 5]
    // a message newer than the table cannot be checked, so it is passed over
    // byte by byte: nothing inside it can pass for a good frame by accident
    const known = CHECK.get(id)
    if (!known || (!v2 && known.v1 !== len)) return -1
    const total = head + len + 2 + (v2 && (buf[i + 2] & SIGNED) ? SIGNATURE : 0)
    if (left < total) return 0
    const end = i + head + len
    if (checksum(buf, i + 1, end, known.crc) !== (buf[end] | (buf[end + 1] << 8))) return -1
    const spec = BY_ID.get(id)
    if (spec) {
      out.push({ name: spec.name, sysid: buf[i + (v2 ? 5 : 3)], compid: buf[i + (v2 ? 6 : 4)],
        f: decode(spec, buf, i + head, len) })
    }
    return total
  }
}
