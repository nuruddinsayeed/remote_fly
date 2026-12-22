// Reading and checking a parameter value in the browser, with the same
// arithmetic the backend uses: a number shown here and a number written to
// the flight controller must agree about what "unchanged" means.
import { tr } from '../../i18n'
import { trValue } from '../../i18n/params'

export const INT_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8])

export const isInt = (p) => INT_TYPES.has(p.type)

// MAVLink carries a parameter as a 32-bit float, so 0.105 arrives as
// 0.10499999672174454. Rounding the comparison through a Float32Array is what
// stops the table claiming every float has been edited.
const f32buf = new Float32Array(1)
const f32 = (x) => { f32buf[0] = x; return f32buf[0] }

export function sameValue(got, want, type) {
  if (got == null || want == null || Number.isNaN(want)) return false
  if (INT_TYPES.has(type)) return Math.round(got) === Math.round(want)
  return Math.abs(f32(got) - f32(want)) <= Math.max(1e-6, Math.abs(want) * 1e-6)
}

export function fmtValue(v, type = 9) {
  if (v == null || Number.isNaN(v)) return '—'
  if (INT_TYPES.has(type) || Number.isInteger(v)) return String(Math.round(v))
  return String(parseFloat(v.toPrecision(7)))      // 0.10499999672 -> 0.105
}

// What the text in a box means. A half-typed number ("-", "0.") is neither an
// error nor a change: it is someone still typing.
export function parseEdit(text, p) {
  const t = String(text ?? '').trim()
  if (t === '' || t === '-' || t === '.' || t === '-.' || t === '+') return { empty: true }
  const v = Number(t)
  if (!Number.isFinite(v)) return { error: tr('not a number') }
  if (isInt(p) && !Number.isInteger(v)) return { error: tr('{v} takes whole numbers', { v: p.type_name || tr('this parameter') }) }
  const r = p.range
  const out = { value: v, changed: !sameValue(p.value, v, p.type) }
  if (r && r.length === 2 && (v < r[0] || v > r[1])) {
    // the firmware's own documented range. It is advice, not a limit: the
    // flight controller enforces its own and says so when it clamps.
    out.warn = tr('outside the documented {v} to {v2}', { v: fmtValue(r[0]), v2: fmtValue(r[1]) })
  }
  return out
}

// Every staged edit that is a real, valid change, as the backend wants them.
export function stagedChanges(params, edits) {
  const byName = new Map(params.map((p) => [p.name, p]))
  const out = []
  for (const [name, text] of Object.entries(edits || {})) {
    const p = byName.get(name)
    if (!p) continue
    const r = parseEdit(text, p)
    if (r.value != null && r.changed) out.push({ name, value: r.value, from: p.value, p, warn: r.warn })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

// How many boxes hold something that is not a value for that parameter. A
// write is blocked while any of them does, rather than quietly leaving them
// out: a typo somewhere else in the table should not be written around.
export function badEdits(params, edits) {
  const byName = new Map(params.map((p) => [p.name, p]))
  return Object.entries(edits || {}).filter(([name, text]) => {
    const p = byName.get(name)
    return p && !!parseEdit(text, p).error
  }).map(([name]) => name)
}

// The options behind a number, for a <select>. The stored value is always in
// the list even when the firmware's own definition does not mention it, so
// opening a row can never silently change what is on the aircraft.
export function optionsFor(p, text) {
  if (!p.values) return null
  const entries = Object.entries(p.values).map(([k, label]) => ({ value: String(Number(k)), label: `${fmtValue(Number(k), p.type)} — ${trValue(p.name, label)}` }))
  for (const v of [p.value, Number(text)]) {
    if (v == null || Number.isNaN(v)) continue
    if (!entries.some((o) => sameValue(Number(o.value), v, p.type))) {
      entries.push({ value: String(v), label: tr('{v} — not in the list', { v: fmtValue(v, p.type) }) })
    }
  }
  return entries.sort((a, b) => Number(a.value) - Number(b.value))
}

export function bitsOf(value, bits) {
  const n = Math.max(0, Math.round(value || 0))
  return Object.keys(bits || {}).map(Number).sort((a, b) => a - b)
    .map((bit) => ({ bit, label: bits[bit], on: !!(n & (2 ** bit)) }))
}

export function flipBit(value, bit) {
  const n = Math.max(0, Math.round(value || 0))
  return (n & (2 ** bit)) ? n - 2 ** bit : n + 2 ** bit
}
