/**
 * ArduPilot dataflash (.bin) logs, read in the browser.
 *
 * The format describes itself. Every message is
 *
 *     A3 95 <type:u8> <body>
 *
 * and the FMT messages (type 128) say what every other type looks like: its
 * length, its four-character name, a format string with one character per
 * field, and the field labels. So the parser learns the schema from the file
 * it is reading rather than carrying a copy of ArduPilot's message table,
 * which means a log from a firmware this code has never heard of still
 * decodes -- and a message that gained a field between releases decodes with
 * the field.
 *
 * Nothing leaves the browser. A flight log is large and is the pilot's own.
 */

export const HEAD1 = 0xa3
export const HEAD2 = 0x95
export const FMT_TYPE = 0x80

// One character per field, as LogStructure.h defines them. [size, reader].
// The scaled ones (c C e E) are the integer divided by 100; L is 1e-7 degrees.
const FIELD = {
  b: [1, (d, o) => d.getInt8(o)],
  B: [1, (d, o) => d.getUint8(o)],
  h: [2, (d, o) => d.getInt16(o, true)],
  H: [2, (d, o) => d.getUint16(o, true)],
  i: [4, (d, o) => d.getInt32(o, true)],
  I: [4, (d, o) => d.getUint32(o, true)],
  f: [4, (d, o) => d.getFloat32(o, true)],
  d: [8, (d, o) => d.getFloat64(o, true)],
  q: [8, (d, o) => Number(d.getBigInt64(o, true))],
  Q: [8, (d, o) => Number(d.getBigUint64(o, true))],
  c: [2, (d, o) => d.getInt16(o, true) / 100],
  C: [2, (d, o) => d.getUint16(o, true) / 100],
  e: [4, (d, o) => d.getInt32(o, true) / 100],
  E: [4, (d, o) => d.getUint32(o, true) / 100],
  L: [4, (d, o) => d.getInt32(o, true) / 1e7],
  M: [1, (d, o) => d.getUint8(o)],
  n: [4, str(4)],
  N: [16, str(16)],
  Z: [64, str(64)],
  a: [64, int16Array(32)],      // int16_t[32] -- the batch IMU samples
}

function str (n) {
  return (d, o) => {
    let s = ''
    for (let i = 0; i < n; i++) {
      const c = d.getUint8(o + i)
      if (!c) break
      s += String.fromCharCode(c)
    }
    return s
  }
}

function int16Array (n) {
  return (d, o) => {
    const out = new Int16Array(n)
    for (let i = 0; i < n; i++) out[i] = d.getInt16(o + i * 2, true)
    return out
  }
}

/** Byte length of a format string, or null if it contains an unknown field. */
export function formatSize (fmt) {
  let n = 0
  for (const ch of fmt) {
    const f = FIELD[ch]
    if (!f) return null
    n += f[0]
  }
  return n
}

/**
 * Walk a .bin and hand every message to `onMessage(name, values, fmt)`.
 *
 * `wanted` is a Set of message names to decode; everything else is skipped by
 * length alone, which is most of the file and most of the time. The walk is
 * resilient: dataflash logs routinely have torn blocks where the SD card was
 * pulled, so a bad header is stepped over one byte at a time until the next
 * good one rather than ending the parse.
 */
export function walk (buffer, wanted, onMessage, onProgress) {
  const d = new DataView(buffer)
  const u8 = new Uint8Array(buffer)
  const n = u8.length
  const fmts = new Map()          // type -> {name, fmt, labels, size, fields}
  let i = 0
  let bad = 0
  let seen = 0
  let nextTick = 1 << 22

  const define = (type, name, fmt, labels) => {
    const size = formatSize(fmt)
    if (size === null) return            // a field character we cannot read
    fmts.set(type, { name, fmt, labels: labels.split(',').filter(Boolean), size })
  }
  // FMT describes itself, and is the only message whose shape has to be known
  define(FMT_TYPE, 'FMT', 'BBnNZ', 'Type,Length,Name,Format,Columns')

  while (i + 3 <= n) {
    if (u8[i] !== HEAD1 || u8[i + 1] !== HEAD2) { i++; bad++; continue }
    const type = u8[i + 2]
    const f = fmts.get(type)
    if (!f) { i++; bad++; continue }     // a type we have no FMT for yet
    const end = i + 3 + f.size
    if (end > n) break
    if (type === FMT_TYPE) {
      const v = decode(d, i + 3, f)
      define(v[0], v[2], v[3], v[4])
    } else if (wanted.has(f.name)) {
      onMessage(f.name, decode(d, i + 3, f), f)
    }
    seen++
    i = end
    if (onProgress && i > nextTick) { nextTick = i + (1 << 22); onProgress(i / n) }
  }
  if (onProgress) onProgress(1)
  return { messages: seen, skipped: bad, types: fmts }
}

function decode (d, at, f) {
  const out = []
  let o = at
  for (const ch of f.fmt) {
    const [size, read] = FIELD[ch]
    out.push(read(d, o))
    o += size
  }
  return out
}

/** Column index by label, so a message is read by name rather than position. */
export function columns (f) {
  const ix = {}
  f.labels.forEach((l, k) => { ix[l] = k })
  return ix
}

/**
 * Pull everything the filter review needs out of a log in one pass.
 *
 * Returns the batch IMU sample sets (ISBH/ISBD), the attitude and throttle
 * traces for the flight-data plot, the parameters the aircraft was flying on
 * (PARM), and the ESC/RPM telemetry the notch may have been tracking.
 */
export function readLog (buffer, onProgress) {
  const batches = new Map()       // seqno -> header + sample arrays
  const flight = { t: [], roll: [], pitch: [], thr: [], alt: [] }
  const params = new Map()
  const rpm = []                  // {t, hz[]} from ESC telemetry
  const esc = new Map()           // instance -> {t: [], hz: []}
  const imus = new Set()          // which IMU instances this board actually has
  let msgs = null

  const want = new Set(['ISBH', 'ISBD', 'ATT', 'CTUN', 'PARM', 'ESC', 'RPM',
    'RATE', 'MSG', 'BARO', 'IMU'])

  const info = walk(buffer, want, (name, v, f) => {
    const c = columns(f)
    if (name === 'ISBH') {
      batches.set(v[c.N], {
        n: v[c.N],
        t: v[c.TimeUS] / 1e6,
        type: v[c.type],                 // 0 accel, 1 gyro
        instance: v[c.instance],
        mul: v[c.mul] || 1,
        count: v[c.smp_cnt],
        sampleUs: v[c.SampleUS],
        rate: v[c.smp_rate],
        x: [], y: [], z: [],
      })
    } else if (name === 'ISBD') {
      const b = batches.get(v[c.N])
      if (!b) return                     // data before its header: torn log
      b.x.push([v[c.seqno], v[c.x]])
      b.y.push([v[c.seqno], v[c.y]])
      b.z.push([v[c.seqno], v[c.z]])
    } else if (name === 'ATT') {
      flight.t.push(v[c.TimeUS] / 1e6)
      flight.roll.push(v[c.Roll])
      flight.pitch.push(v[c.Pitch])
    } else if (name === 'CTUN') {
      flight.thr.push([v[c.TimeUS] / 1e6, v.at(c.ThO ?? -1) ?? null,
        v.at(c.Alt ?? -1) ?? null])
    } else if (name === 'PARM') {
      params.set(v[c.Name], v[c.Value])
    } else if (name === 'ESC') {
      const k = v[c.Instance] ?? 0
      if (!esc.has(k)) esc.set(k, { t: [], hz: [] })
      const e = esc.get(k)
      e.t.push(v[c.TimeUS] / 1e6)
      e.hz.push((v[c.RPM] || 0) / 60)
    } else if (name === 'IMU') {
      // how many inertial sensors the board really has. The batch sampler
      // offsets its post-filter instances by exactly this, so getting it from
      // the log rather than assuming is what tells pre from post.
      imus.add(v[c.I])
    } else if (name === 'MSG') {
      if (!msgs) msgs = []
      if (msgs.length < 40) msgs.push(v[c.Message])
    }
  }, onProgress)

  // stitch each batch's 32-sample chunks back into one series, in order
  for (const b of batches.values()) {
    for (const axis of ['x', 'y', 'z']) {
      const parts = b[axis].sort((p, q) => p[0] - q[0])
      const out = new Float32Array(parts.length * 32)
      let at = 0
      for (const [, arr] of parts) { out.set(arr, at); at += arr.length }
      b[axis] = b.count && b.count < out.length ? out.subarray(0, b.count) : out
      // the samples are stored as integers scaled by the header's multiplier
      if (b.mul && b.mul !== 1) for (let i = 0; i < b[axis].length; i++) b[axis][i] /= b.mul
    }
  }
  // CTUN arrives as triples on its own clock; split it out here so every
  // consumer sees one shape rather than each un-packing it again
  const ct = []
  const th = []
  const al = []
  for (const [t, thr, alt] of flight.thr) { ct.push(t); th.push(thr); al.push(alt) }
  flight.ct = ct
  flight.thr = th
  flight.alt = al

  return { batches: [...batches.values()], flight, params, esc, rpm, msgs, info,
    imus: [...imus].sort((a, b) => a - b) }
}

// INS_LOG_BAT_OPT, from AP_InertialSensor::BatchSampler::batch_opt_t
export const BATCH_OPT = { SENSOR_RATE: 1 << 0, POST_FILTER: 1 << 1, PRE_POST: 1 << 2 }

/**
 * How the batch sampler was configured, and therefore what the instance
 * numbers in this log mean.
 *
 * ArduPilot offsets a post-filter batch's instance by the gyro count, but
 * only in the two cases Write_ISBH tests for:
 *
 *     post_filter && (pre_post_filter || (post_filter_opt && sensor_rate))
 *
 * With post-filter logging alone there is no offset and *everything* in the
 * log is post-filter -- so reading those batches as pre-filter, which is what
 * assuming the offset would do, mislabels the one trace the log contains.
 */
export function batchMode (params) {
  const opt = Math.round(Number(params.get?.('INS_LOG_BAT_OPT')
    ?? params.INS_LOG_BAT_OPT ?? 0)) || 0
  const prePost = !!(opt & BATCH_OPT.PRE_POST)
  const post = !!(opt & BATCH_OPT.POST_FILTER)
  const sensorRate = !!(opt & BATCH_OPT.SENSOR_RATE)
  if (prePost || (post && sensorRate)) return { opt, kind: 'both', offset: true }
  if (post) return { opt, kind: 'post', offset: false }
  return { opt, kind: 'pre', offset: false }
}

/**
 * How many inertial sensors this board has.
 *
 * This is the number the batch sampler offsets its post-filter instances by,
 * so an assumption here is the difference between seeing the post-filter
 * trace and declaring the log doesn't have one. Boards differ -- a MicoAir743
 * has two, a Cube has three -- so it is read from the log: ArduPilot writes
 * an IMU record per instance, and the count of distinct instances is it.
 */
export function gyroCount (log, fallback = 3) {
  if (log?.imus?.length) return log.imus.length
  // No IMU records (a very short or heavily trimmed log). The instance
  // numbers themselves still carry it when both sets were recorded: they come
  // in pairs n and n + count, so the smallest gap between the low group and
  // the high group is the count.
  const inst = [...new Set((log?.batches || [])
    .filter((b) => b.type === 1).map((b) => b.instance))].sort((a, b) => a - b)
  if (inst.length === 2 && inst[0] === 0) return inst[1]
  return fallback
}

/**
 * Group the batches the way the aircraft produced them.
 *
 * With INS_LOG_BAT_OPT asking for both, ArduPilot writes the post-filter
 * batches under an instance offset by the number of gyros (Write_ISBH), so on
 * a two-IMU board instances 0 and 1 are the raw gyros and 2 and 3 are the
 * same gyros after filtering. That offset is the only thing distinguishing
 * them, which is why both the count and the logging mode have to be right.
 */
export function groupBatches (batches, count = 3, mode = { kind: 'both', offset: true }) {
  const gyros = new Map()         // gyro index -> {pre: [], post: [], rate}
  for (const b of batches) {
    if (b.type !== 1) continue    // gyro only; accel batches are not used here
    let post
    let idx
    if (!mode.offset) {
      // no offset: every batch is the one kind the sampler was asked for
      post = mode.kind === 'post'
      idx = b.instance
    } else {
      post = b.instance >= count
      idx = post ? b.instance - count : b.instance
    }
    if (!gyros.has(idx)) gyros.set(idx, { index: idx, pre: [], post: [], rate: 0 })
    const g = gyros.get(idx)
    g[post ? 'post' : 'pre'].push(b)
    if (b.rate > 0) g.rate = b.rate
  }
  for (const g of gyros.values()) {
    g.pre.sort((a, b) => a.t - b.t)
    g.post.sort((a, b) => a.t - b.t)
  }
  return [...gyros.values()].sort((a, b) => a.index - b.index)
}
