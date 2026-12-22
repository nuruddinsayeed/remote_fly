import { useEffect, useMemo, useRef } from 'react'
import styles from './Sensors.module.css'
import { lang, tr } from '../../i18n'

// A scrolling three-axis trace: accelerometer, gyroscope or magnetometer.
//
// Drawn on a canvas rather than as SVG because it redraws on every telemetry
// tick and there is one of these per axis group per sensor. The history is
// kept by the caller, so switching between IMU tabs does not throw the trace
// away and the two graphs on a page stay in step.
//
// The scale is the interesting part. A fixed scale makes the gyro look dead
// on a bench and clip the moment the drone is picked up; a free-running
// autoscale makes noise look like signal. So: a floor under the range (a
// bench is quiet, and should *look* quiet), growth as soon as the data needs
// it, and a slow decay back down, so a one-off knock does not permanently
// flatten everything after it.

const AXES = ['x', 'y', 'z']
// read off the stylesheet rather than written in, so the traces follow the
// theme; the fallbacks are only for a canvas that has not been laid out yet
const AXIS_FALLBACK = ['#ff6b6b', '#2dd4bf', '#9df56a']

export default function SensorTrace ({ history, kind, unit, floor,
  centre = 0, height = 132, label }) {
  const ref = useRef(null)
  const scaleRef = useRef(floor)

  const latest = history.length ? history[history.length - 1] : null

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const w = cv.clientWidth; const h = cv.clientHeight
    if (!w || !h) return
    if (cv.width !== w * dpr || cv.height !== h * dpr) {
      cv.width = w * dpr; cv.height = h * dpr
    }
    const g = cv.getContext('2d')
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)

    const css = getComputedStyle(cv)
    const line = css.getPropertyValue('--line').trim() || '#1c2836'
    const dim = css.getPropertyValue('--text-3').trim() || '#6d7f92'
    const colours = AXES.map((ax, i) =>
      css.getPropertyValue(`--axis-${ax}`).trim() || AXIS_FALLBACK[i])

    // ── scale
    let need = floor
    for (const s of history) {
      for (const v of s) need = Math.max(need, Math.abs(v - centre))
    }
    need *= 1.15
    const cur = scaleRef.current
    scaleRef.current = need > cur ? need : cur + (need - cur) * 0.04
    const span = Math.max(floor, scaleRef.current)

    const padL = 46; const padR = 8; const padY = 8
    const plotW = Math.max(1, w - padL - padR)
    const plotH = Math.max(1, h - padY * 2)
    const yOf = (v) => padY + plotH / 2 - ((v - centre) / span) * (plotH / 2)

    // ── grid and labels
    g.strokeStyle = line; g.lineWidth = 1
    g.fillStyle = dim
    g.font = '11px ui-monospace, Menlo, monospace'
    g.textAlign = 'right'; g.textBaseline = 'middle'
    for (const frac of [-1, -0.5, 0, 0.5, 1]) {
      const y = Math.round(yOf(centre + span * frac)) + 0.5
      g.globalAlpha = frac === 0 ? 1 : 0.5
      g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke()
      const v = centre + span * frac
      g.fillText(fmtTick(v, span), padL - 6, y)
    }
    g.globalAlpha = 1

    // ── the three axes
    if (history.length > 1) {
      const step = plotW / Math.max(1, history.length - 1)
      for (let a = 0; a < 3; a++) {
        g.beginPath()
        for (let i = 0; i < history.length; i++) {
          const x = padL + i * step
          const y = yOf(history[i][a])
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y)
        }
        g.strokeStyle = colours[a]; g.lineWidth = 1.5
        g.lineJoin = 'round'
        g.stroke()
      }
    } else {
      g.fillStyle = dim
      g.textAlign = 'center'
      g.fillText(tr('waiting for readings…'), padL + plotW / 2, padY + plotH / 2)
    }
  }, [history, floor, centre, lang()])

  const digits = useMemo(() => (kind === 'gyro' ? 3 : 2), [kind])

  return (
    <div className={styles.trace}>
      <div className={styles.traceHead}>
        <span className={styles.traceLabel}>{label}</span>
        <span className={styles.traceVals}>
          {AXES.map((ax, i) => (
            <span key={ax} className={styles.axVal}
              style={{ '--ax': `var(--axis-${ax}, ${AXIS_FALLBACK[i]})` }}>
              <i />{ax}
              <b>{latest ? latest[i].toFixed(digits) : '—'}</b>
            </span>
          ))}
          <span className={styles.traceUnit}>{unit}</span>
        </span>
      </div>
      <canvas ref={ref} style={{ height }} className={styles.traceCanvas}
        aria-label={tr('{label} trace', { label })} role="img" />
    </div>
  )
}

function fmtTick (v, span) {
  if (Math.abs(v) < span * 1e-6) return '0'
  if (span >= 100) return v.toFixed(0)
  if (span >= 10) return v.toFixed(1)
  return v.toFixed(2)
}
