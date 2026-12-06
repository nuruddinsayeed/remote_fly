/**
 * Canvas drawing for the filter review.
 *
 * The spectra are 512 points each and the spectrogram is a few hundred
 * columns of those, redrawn every time a slider moves. SVG would mean tens of
 * thousands of nodes and a redraw the browser cannot keep up with, so these
 * draw straight onto a canvas. The colours come from the page's own custom
 * properties, so the plots are themed by the same stylesheet as everything
 * else rather than carrying a palette of their own.
 */

// roomy enough for the larger axis type this page uses
export const PAD = { left: 68, right: 16, top: 14, bottom: 38 }

export function css (el, name, fallback) {
  const v = getComputedStyle(el).getPropertyValue(name).trim()
  return v || fallback
}

/** Size the backing store to the element and the display's pixel ratio. */
export function fit (canvas) {
  const r = canvas.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(1, Math.round(r.width))
  const h = Math.max(1, Math.round(r.height))
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr
    canvas.height = h * dpr
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

/** A scale from data to pixels. `log` is base-10 and clamps at the minimum. */
export function scale (min, max, from, to, log = false) {
  if (log) {
    const lo = Math.log10(Math.max(min, 1e-12))
    const hi = Math.log10(Math.max(max, min * 10 || 1))
    return (v) => from + ((Math.log10(Math.max(v, 1e-12)) - lo) / (hi - lo)) * (to - from)
  }
  const span = max - min || 1
  return (v) => from + ((v - min) / span) * (to - from)
}

/** Ticks at 1, 2 or 5 times a power of ten, about `want` of them. */
export function ticks (min, max, want = 6) {
  const span = max - min
  if (!(span > 0)) return [min]
  const raw = span / want
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm > 5 ? 10 : norm > 2 ? 5 : norm > 1 ? 2 : 1) * mag
  const out = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  }
  return out
}

export function logTicks (min, max) {
  const out = []
  for (let e = Math.floor(Math.log10(Math.max(min, 1e-12)));
    e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e
      if (v >= min && v <= max) out.push(v)
    }
  }
  return out
}

const fmt = (v) => {
  const a = Math.abs(v)
  if (a === 0) return '0'
  if (a >= 1e4 || a < 1e-3) return v.toExponential(0)
  if (a >= 100) return v.toFixed(0)
  if (a >= 10) return v.toFixed(a % 1 ? 1 : 0)
  if (a >= 1) return v.toFixed(a % 1 ? 1 : 0)
  return v.toFixed(2)
}

/**
 * Axes, grid and labels. Returns the plot rectangle and the two scales, so a
 * caller draws in data units and never touches pixels.
 */
export function axes (ctx, w, h, opts) {
  const { xMin, xMax, yMin, yMax, xLabel, yLabel, xLog, yLog, el, pad = PAD } = opts
  const line = css(el, '--line', '#1e2a36')
  const text3 = css(el, '--text-3', '#6b7a8c')
  const x0 = pad.left
  const x1 = w - pad.right
  const y0 = h - pad.bottom
  const y1 = pad.top
  const sx = scale(xMin, xMax, x0, x1, xLog)
  const sy = scale(yMin, yMax, y0, y1, yLog)

  ctx.save()
  ctx.font = '12.5px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.strokeStyle = line
  ctx.fillStyle = text3
  ctx.lineWidth = 1

  const xt = xLog ? logTicks(xMin, xMax) : ticks(xMin, xMax, Math.max(3, Math.round((x1 - x0) / 90)))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (const v of xt) {
    const px = Math.round(sx(v)) + 0.5
    if (px < x0 - 1 || px > x1 + 1) continue
    ctx.globalAlpha = 0.5
    ctx.beginPath(); ctx.moveTo(px, y1); ctx.lineTo(px, y0); ctx.stroke()
    ctx.globalAlpha = 1
    ctx.fillText(fmt(v), px, y0 + 7)
  }

  const yt = yLog ? logTicks(yMin, yMax) : ticks(yMin, yMax, Math.max(3, Math.round((y0 - y1) / 44)))
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const v of yt) {
    const py = Math.round(sy(v)) + 0.5
    if (py < y1 - 1 || py > y0 + 1) continue
    ctx.globalAlpha = 0.5
    ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x1, py); ctx.stroke()
    ctx.globalAlpha = 1
    ctx.fillText(fmt(v), x0 - 8, py)
  }

  ctx.globalAlpha = 1
  ctx.strokeStyle = css(el, '--line-2', '#2a3a4a')
  ctx.strokeRect(x0 + 0.5, y1 + 0.5, x1 - x0, y0 - y1)

  ctx.font = '13px var(--font-ui, system-ui), system-ui'
  if (xLabel) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(xLabel, (x0 + x1) / 2, h - 1)
  }
  if (yLabel) {
    ctx.save()
    ctx.translate(14, (y0 + y1) / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(yLabel, 0, 0)
    ctx.restore()
  }
  ctx.restore()
  return { sx, sy, x0, x1, y0, y1 }
}

/** One polyline, clipped to the plot rectangle. */
export function series (ctx, box, xs, ys, color, width = 1.4, dash = null) {
  const { sx, sy, x0, x1, y0, y1 } = box
  ctx.save()
  ctx.beginPath()
  ctx.rect(x0, y1, x1 - x0, y0 - y1)
  ctx.clip()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  if (dash) ctx.setLineDash(dash)
  ctx.beginPath()
  let started = false
  for (let i = 0; i < xs.length; i++) {
    const y = ys[i]
    if (y === null || y === undefined || !Number.isFinite(y)) { started = false; continue }
    const px = sx(xs[i])
    const py = sy(y)
    if (!started) { ctx.moveTo(px, py); started = true } else ctx.lineTo(px, py)
  }
  ctx.stroke()
  ctx.restore()
}

/**
 * Merge overlapping [from, to] intervals.
 *
 * A notch tracking four motors places four copies of itself a few Hz apart,
 * and each harmonic does it again. Drawing each one's bandwidth separately
 * stacks the same translucent fill four times over, which comes out opaque
 * and hides the very data the band is meant to annotate. Merging first means
 * one fill per region however many notches contributed to it.
 */
export function mergeBands (spans) {
  const xs = spans.filter((s) => s && s[1] > s[0]).sort((a, b) => a[0] - b[0])
  const out = []
  for (const [from, to] of xs) {
    const last = out[out.length - 1]
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  }
  return out
}

/** A shaded vertical band, for the part of the flight being analysed. */
export function band (ctx, box, from, to, color) {
  const { sx, y0, y1 } = box
  ctx.save()
  ctx.fillStyle = color
  ctx.fillRect(sx(from), y1, Math.max(1, sx(to) - sx(from)), y0 - y1)
  ctx.restore()
}

/** A vertical line with a label at the top, for a notch centre. */
export function marker (ctx, box, x, color, label) {
  const { sx, y0, y1, x0, x1 } = box
  const px = sx(x)
  if (px < x0 || px > x1) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  ctx.beginPath(); ctx.moveTo(px, y1); ctx.lineTo(px, y0); ctx.stroke()
  if (label) {
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.font = '11.5px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(label, px + 3, y1 + 2)
  }
  ctx.restore()
}

/**
 * The spectrogram: amplitude in dB as colour, time across, frequency up.
 *
 * Drawn into an offscreen bitmap at one pixel per cell and then stretched,
 * which is both faster than filling rectangles and gives the smooth look the
 * data deserves -- a spectrogram of a motor is a continuous thing.
 */
export function heatmap (ctx, box, { data, cols, bins, dbMin, dbMax,
  binFrom = 0, binTo = null }) {
  const { x0, x1, y0, y1 } = box
  // only the rows inside the zoom are turned into pixels, and they are
  // stretched to fill the box: zooming in on 80-200 Hz of a 1000 Hz axis
  // should show those rows larger, not the same picture cropped
  const lo = Math.max(0, Math.min(bins - 1, binFrom))
  const hi = Math.max(lo + 1, Math.min(bins, binTo ?? bins))
  const rows = hi - lo
  const img = ctx.createImageData(cols, rows)
  const px = img.data
  const span = dbMax - dbMin || 1
  for (let c = 0; c < cols; c++) {
    for (let b = lo; b < hi; b++) {
      const v = data[c * bins + b]
      const db = 20 * Math.log10(Math.max(v, 1e-30))
      const t = Math.max(0, Math.min(1, (db - dbMin) / span))
      const [r, g, bl] = ramp(t)
      // image rows run top-down, frequency runs bottom-up
      const o = ((hi - 1 - b) * cols + c) * 4
      px[o] = r; px[o + 1] = g; px[o + 2] = bl; px[o + 3] = 255
    }
  }
  // OffscreenCanvas where it exists, a detached <canvas> where it does not
  // (Safari before 16.4): either way the cells are drawn once at one pixel
  // each and then stretched, which is faster than filling rectangles and
  // gives the smooth look continuous data deserves
  const tmp = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(cols, rows)
    : Object.assign(document.createElement('canvas'), { width: cols, height: rows })
  tmp.getContext('2d').putImageData(img, 0, 0)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(tmp, x0, y1, x1 - x0, y0 - y1)
  ctx.restore()
}

/**
 * Blue (quiet) through grey to red (loud).
 *
 * Diverging rather than a rainbow: the eye reads "is this louder than the
 * background" off a diverging ramp without a legend, and a rainbow invents
 * boundaries in continuous data that are not there.
 */
export function ramp (t) {
  const stops = [
    [0.00, [30, 48, 110]],
    [0.25, [60, 110, 190]],
    [0.45, [150, 175, 200]],
    [0.55, [200, 195, 180]],
    [0.75, [215, 130, 70]],
    [1.00, [150, 25, 20]],
  ]
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0] || i === stops.length - 1) {
      const [a, ca] = stops[i - 1]
      const [b, cb] = stops[i]
      const k = b === a ? 0 : (Math.min(t, b) - a) / (b - a)
      return [0, 1, 2].map((j) => Math.round(ca[j] + (cb[j] - ca[j]) * k))
    }
  }
  return [0, 0, 0]
}

/** A CSS gradient matching `ramp`, for the colour bar. */
export function rampCss (steps = 24) {
  const out = []
  for (let i = 0; i <= steps; i++) {
    const [r, g, b] = ramp(i / steps)
    out.push(`rgb(${r},${g},${b}) ${((i / steps) * 100).toFixed(1)}%`)
  }
  return `linear-gradient(to right, ${out.join(', ')})`
}
