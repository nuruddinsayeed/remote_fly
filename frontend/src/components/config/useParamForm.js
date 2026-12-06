import { useMemo } from 'react'
import { fmtValue, parseEdit, sameValue } from '../params/paramlib'
import { makeResolver, spellingsOf } from './paramNames'

// Binding between a form control and one flight-controller parameter.
//
// Every section of Configure is a view onto the same parameter table the
// Params tab reads, staged into the same edits and written by the same
// verified path. Nothing here writes to the drone: a control sets a staged
// value, and the staged-changes bar is the only thing that sends.
//
// Every name goes through `resolve` first, so a page written against one
// firmware's spelling of a setting works on another's — ArduPilot renames
// parameters between releases, and the page should follow the aircraft rather
// than the other way round.
export function useParamForm(params, edits, onEdit) {
  return useMemo(() => {
    const by = new Map((params || []).map((p) => [p.name, p]))
    const resolve = makeResolver((n) => by.has(n))

    const has = (name) => by.has(resolve(name))
    const param = (name) => by.get(resolve(name)) || null

    // The value a control should show: what has been typed if anything, else
    // what the drone reports.
    const raw = (name) => {
      const n = resolve(name)
      const p = by.get(n)
      if (!p) return ''
      return edits[n] !== undefined ? edits[n] : fmtValue(p.value, p.type)
    }
    const value = (name, fallback = null) => {
      if (!by.has(resolve(name))) return fallback
      const v = Number(raw(name))
      return Number.isFinite(v) ? v : fallback
    }
    const onDrone = (name, fallback = null) => {
      const p = by.get(resolve(name))
      return p ? p.value : fallback
    }
    const changed = (name) => {
      const n = resolve(name)
      const p = by.get(n)
      if (!p || edits[n] === undefined) return false
      const r = parseEdit(edits[n], p)
      return r.value != null && r.changed
    }
    const bad = (name) => {
      const n = resolve(name)
      const p = by.get(n)
      if (!p || edits[n] === undefined) return null
      return parseEdit(edits[n], p).error || null
    }
    const set = (name, v) => {
      const n = resolve(name)
      const p = by.get(n)
      if (!p) return
      onEdit(n, typeof v === 'number' ? fmtValue(v, p.type) : String(v))
    }
    // Several parameters at once, for a control that stands for a group --
    // picking a frame, or a calculated tune.
    const setMany = (pairs) => {
      for (const [name, v] of Object.entries(pairs || {})) set(name, v)
    }
    const bit = (name, n) => !!(Math.max(0, Math.round(value(name, 0))) & (2 ** n))
    const setBit = (name, n, on) => {
      const cur = Math.max(0, Math.round(value(name, 0)))
      set(name, on ? cur | (2 ** n) : cur & ~(2 ** n))
    }
    const missing = (names) => names.filter((n) => !has(n))

    return { has, param, raw, value, onDrone, changed, bad, set, setMany,
      bit, setBit, missing, resolve, spellingsOf, sameValue, count: by.size }
  }, [params, edits, onEdit])
}
