// What a parameter means: its group, unit, range and the options behind a
// number. The words come from two places: ArduPilot's own definitions, once
// they are downloaded, and this project's notes (paramTables.js, generated
// from backend/app/params_meta.py). Where both speak, ArduPilot's win and the
// note is kept beside them.
import { CURATED, GROUPS } from './paramTables.js'

/** The section a parameter belongs to: longest matching prefix, else the part
    of the name before the first underscore. */
export function groupOf (name) {
  let best = ''
  let label = ''
  for (const [prefix, text] of GROUPS) {
    if (prefix.length > best.length && name.startsWith(prefix)) { best = prefix; label = text }
  }
  return label || name.split('_')[0] || 'Other'
}

/** Everything known about one parameter name. */
export function describe (name, pdef = {}) {
  const downloaded = pdef[name]
  const curated = CURATED[name]
  const info = { ...curated, ...downloaded, group: groupOf(name) }
  if (downloaded && curated?.desc && curated.desc !== info.desc) info.note = curated.desc
  return info
}

// The options of a parameter, given as a mapping or as "0:None,3:GPS". A few
// have fractions for keys (MOT_SPIN_ARM is 0.0, 0.1, 0.2), so these stay
// numbers and are not cut to whole ones.
function options (raw) {
  const items = raw && typeof raw === 'object' ? Object.entries(raw)
    : typeof raw === 'string' ? raw.split(',').filter((x) => x.includes(':')).map((x) => [x.split(':')[0], x.slice(x.indexOf(':') + 1)])
      : []
  const out = {}
  for (const [k, v] of items) {
    const key = String(k).trim()
    if (key !== '' && Number.isFinite(Number(key))) out[String(Number(key))] = String(v).trim()
  }
  return Object.keys(out).length ? out : null
}

const isTrue = (v) => /^t/i.test(String(v ?? ''))

function oneParam (info) {
  const got = {}
  const desc = String(info.Description ?? '').split(/\s+/).filter(Boolean).join(' ')
  const human = String(info.DisplayName ?? '').trim()
  if (desc) got.desc = desc
  if (human) got.human = human            // shown beside the name, not inside the text
  if (info.Units) got.unit = String(info.Units)
  const range = typeof info.Range === 'string' ? info.Range.split(/[\s,]+/).filter(Boolean)
    : info.Range ? [info.Range.low, info.Range.high] : []
  if (range.length >= 2) {
    const [lo, hi] = range.map(Number)
    if (Number.isFinite(lo) && Number.isFinite(hi)) got.range = [lo, hi]
  }
  const bits = options(info.Bitmask)
  const values = options(info.Values)
  if (bits) got.bits = bits
  else if (values) got.values = values
  if (isTrue(info.RebootRequired)) got.reboot = true
  if (isTrue(info.ReadOnly)) got.readonly = true
  if (info.Increment && Number.isFinite(Number(info.Increment))) got.step = Number(info.Increment)
  return got
}

/** ArduPilot's `apm.pdef.json` as name -> description. Its top level holds one
    entry per vehicle and per parameter group; anything in there that looks
    like a parameter is taken, so a new group does not silently go missing. */
export function readDefinitions (data) {
  const out = {}
  for (const [section, params] of Object.entries(data || {})) {
    if (section === 'json' || !params || typeof params !== 'object') continue
    for (const [name, info] of Object.entries(params)) {
      if (!info || typeof info !== 'object' || !/^[A-Z][A-Z0-9_]{1,15}$/.test(name) || name in out) continue
      const got = oneParam(info)
      if (Object.keys(got).length) out[name] = got
    }
  }
  return out
}

// Where ArduPilot publishes them. These are for the latest firmware of each
// vehicle; the ones for an exact build are not open to web pages.
const DIR = { ArduCopter: 'ArduCopter', ArduPlane: 'ArduPlane', ArduRover: 'Rover', Rover: 'Rover',
  ArduSub: 'ArduSub', AntennaTracker: 'AntennaTracker' }

/** Download ArduPilot's definitions. Never throws: says what went wrong. */
export async function fetchDefinitions (vehicle) {
  const url = `https://autotest.ardupilot.org/Parameters/${DIR[vehicle] || 'ArduCopter'}/apm.pdef.json`
  const failed = (why) => ({ ok: false, url, why,
    error: 'could not download the parameter definitions. This computer needs to reach ardupilot.org.' })
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(45000) })
    if (!res.ok) return failed(`HTTP ${res.status}`)
    const table = readDefinitions(await res.json())
    const count = Object.keys(table).length
    if (!count) return failed('nothing in it')
    return { ok: true, url, table, count, note: `apm.pdef.json: ${count} parameters described` }
  } catch (e) {
    return failed(e.message)
  }
}

/** A deep link into ArduPilot's parameter list. Its anchors are made from the
    heading `NAME: Human name`; without a human name the link goes to the top
    of the page rather than to a guess. */
export function docsUrl (name, human, vehicle) {
  const page = { ArduPlane: 'plane', ArduRover: 'rover', Rover: 'rover', ArduSub: 'sub' }[vehicle] || 'copter'
  const base = `https://ardupilot.org/${page}/docs/parameters.html`
  if (!human) return base
  return `${base}#${`${name}: ${human}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
}
