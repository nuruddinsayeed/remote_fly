/**
 * The filter review's arithmetic, off the main thread.
 *
 * A flight log is tens of megabytes and the spectrogram is a few hundred
 * FFTs; doing that on the UI thread freezes the page for several seconds,
 * which on a page whose whole purpose is dragging sliders and watching the
 * curves move is the difference between a tool and a slideshow. So the parse
 * and every transform happen here, and the main thread only draws.
 */
import { batchMode, groupBatches, gyroCount, readLog } from './binlog'
import { averageSpectrum, hann, spectrum } from './dsp'

let log = null
let gyros = []
let mode = null

const post = (type, data, transfer) => self.postMessage({ type, ...data }, transfer || [])

self.onmessage = (ev) => {
  const m = ev.data
  try {
    if (m.cmd === 'load') return load(m)
    if (m.cmd === 'spectra') return spectra(m)
    if (m.cmd === 'spectrogram') return spectrogram(m)
  } catch (e) {
    post('error', { error: String(e && e.message ? e.message : e) })
  }
}

function load ({ buffer }) {
  log = readLog(buffer, (pct) => post('progress', { pct }))
  // the gyro count and the logging mode both come out of the log: between
  // them they decide which batches are the raw gyro and which are filtered
  const count = gyroCount(log)
  mode = batchMode(log.params)
  gyros = groupBatches(log.batches, count, mode)

  // the flight-data trace, thinned to something a chart can draw
  const flight = thin(log.flight)
  post('loaded', {
    gyros: gyros.map((g) => ({
      index: g.index,
      rate: g.rate,
      pre: g.pre.length,
      post: g.post.length,
      samples: g.pre.reduce((n, b) => n + b.x.length, 0),
      span: g.pre.length
        ? [g.pre[0].t, g.pre[g.pre.length - 1].t + g.pre[0].x.length / (g.rate || 1)]
        : null,
    })),
    params: Object.fromEntries(log.params),
    flight,
    esc: [...log.esc.entries()].map(([k, v]) => ({ instance: k, t: v.t, hz: v.hz })),
    info: { messages: log.info.messages, skipped: log.info.skipped },
    batches: log.batches.length,
    imus: log.imus,
    gyroCount: count,
    mode,
  })
}

/** Average spectra for one gyro, over a time window, pre and post. */
function spectra ({ gyro, size, from, to }) {
  const g = gyros.find((x) => x.index === gyro)
  if (!g) return post('spectra', { gyro, empty: true })
  const out = { gyro, rate: g.rate, size }
  for (const set of ['pre', 'post']) {
    const runs = { x: [], y: [], z: [] }
    for (const b of g[set]) {
      const end = b.t + b.x.length / (g.rate || 1)
      if (end < from || b.t > to) continue
      for (const axis of ['x', 'y', 'z']) runs[axis].push(b[axis])
    }
    out[set] = {}
    for (const axis of ['x', 'y', 'z']) {
      const r = averageSpectrum(runs[axis], size, g.rate || 1)
      out[set][axis] = { amp: r.amp, windows: r.windows }
      out.freq = r.freq
      out.resolution = r.resolution
    }
  }
  post('spectra', out)
}

/**
 * One FFT per step through the window, as a column of the spectrogram, plus
 * the time of each column so the notch tracking can be drawn over it.
 */
function spectrogram ({ gyro, set, axis, size, from, to, maxCols = 420 }) {
  const g = gyros.find((x) => x.index === gyro)
  if (!g) return post('spectrogram', { gyro, empty: true })
  const batches = g[set].filter((b) => {
    const end = b.t + b.x.length / (g.rate || 1)
    return end >= from && b.t <= to
  })
  const win = hann(size)
  const cols = []
  const times = []
  const rate = g.rate || 1
  // every window in every batch, then thinned to maxCols so a long flight
  // does not try to draw ten thousand columns into eight hundred pixels
  const all = []
  for (const b of batches) {
    for (let at = 0; at + size <= b[axis].length; at += size / 2) {
      all.push([b.t + at / rate, b[axis].subarray(at, at + size)])
    }
  }
  const step = Math.max(1, Math.ceil(all.length / maxCols))
  for (let i = 0; i < all.length; i += step) {
    const [t, samples] = all[i]
    cols.push(spectrum(samples, { window: win }))
    times.push(t)
  }
  const half = size / 2
  const flat = new Float32Array(cols.length * half)
  for (let c = 0; c < cols.length; c++) flat.set(cols[c], c * half)
  const freq = new Float64Array(half)
  for (let i = 0; i < half; i++) freq[i] = (i * rate) / size
  post('spectrogram', {
    gyro, set, axis, cols: cols.length, bins: half, times, freq, data: flat, rate,
  }, [flat.buffer])
}

/** Thin a trace to about 2000 points, keeping the extremes of each bucket. */
function thin (flight, target = 2000) {
  const n = flight.t.length
  if (!n) return { t: [], roll: [], pitch: [], thr: [], alt: [] }
  const step = Math.max(1, Math.ceil(n / target))
  const out = { t: [], roll: [], pitch: [], thr: [], alt: [] }
  for (let i = 0; i < n; i += step) {
    out.t.push(flight.t[i])
    out.roll.push(flight.roll[i])
    out.pitch.push(flight.pitch[i])
  }
  // throttle and altitude come from CTUN, on their own clock
  const c = flight.thr
  if (c && c.length) {
    const s = Math.max(1, Math.ceil(c.length / target))
    out.thr = []
    out.alt = []
    out.ct = []
    for (let i = 0; i < c.length; i += s) {
      out.ct.push(c[i][0])
      out.thr.push(c[i][1])
      out.alt.push(c[i][2])
    }
  }
  return out
}
