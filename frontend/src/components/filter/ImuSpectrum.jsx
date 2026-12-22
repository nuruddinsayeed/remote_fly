import { useEffect, useMemo, useRef, useState } from 'react'
import Panel from '../common/Panel'
import { chainGain, toDb } from '../../lib/dsp'
import { axes, band, css, fit, marker, series } from './plot'
import styles from './Filter.module.css'
import { lang, tr } from '../../i18n'
import { trx } from '../../i18n/rich'

const AXES = ['x', 'y', 'z']
// The three traces are data, so they take the chart's own series tokens
// rather than the interface's semantic ones. Borrowing --accent for the
// post-filter line is what made a change of brand colour land in the middle
// of this plot.
const SETS = [
  ['pre', 'Pre-filter', '--series-1'],
  ['post', 'Post-filter', '--series-2'],
  ['est', 'Estimated post-filter', '--series-3'],
]
const LABEL = { pre: 'Pre-filter', post: 'Post-filter', est: 'Estimated' }

/**
 * The gyro's spectrum: what the sensor saw, what the filters left, and what a
 * different set of filters would leave.
 *
 * The third of those is the one worth having. It is the pre-filter samples
 * multiplied by the frequency response of the filter chain in the
 * configuration panel below, so moving a notch and pressing Recalculate shows
 * the result on this flight's real vibration -- no test flight per guess.
 * When the log carries post-filter samples too, the two can be laid over each
 * other, and the estimate's job becomes checking itself against what the
 * aircraft actually did.
 */
export default function ImuSpectrum ({ log, gyro, spectra, model, centres }) {
  const canvas = useRef(null)
  const [show, setShow] = useState({
    pre: { x: true, y: true, z: true },
    post: { x: true, y: true, z: true },
    est: { x: false, y: false, z: false },
  })
  const [db, setDb] = useState(true)
  const [logX, setLogX] = useState(false)
  const [rpm, setRpm] = useState(false)
  const [bands, setBands] = useState(true)
  const [hover, setHover] = useState(null)      // {x, px, py}
  const box = useRef(null)

  const g = log.gyros.find((x) => x.index === gyro)
  const hasPost = (g?.post || 0) > 0

  // the filter's own response across the frequency axis, for the estimate
  const response = useMemo(() => {
    if (!model || !spectra?.freq) return null
    const out = new Float64Array(spectra.freq.length)
    for (let i = 0; i < spectra.freq.length; i++) {
      out[i] = chainGain(model.chain, spectra.freq[i], model.fs)
    }
    return out
  }, [model, spectra])

  const traces = useMemo(() => {
    if (!spectra?.freq) return []
    const out = []
    for (const [set] of SETS) {
      for (const ax of AXES) {
        if (!show[set][ax]) continue
        if (set === 'post' && !hasPost) continue
        let amp = null
        if (set === 'est') {
          const base = spectra.pre?.[ax]?.amp
          if (!base || !response) continue
          amp = new Float64Array(base.length)
          for (let i = 0; i < base.length; i++) amp[i] = base[i] * response[i]
        } else {
          amp = spectra[set]?.[ax]?.amp
        }
        if (amp) out.push({ set, ax, amp })
      }
    }
    return out
  }, [spectra, show, response, hasPost])

  useEffect(() => {
    const el = canvas.current
    if (!el || !spectra?.freq) return
    const { ctx, w, h } = fit(el)
    const freq = spectra.freq
    const xs = rpm ? Array.from(freq, (f) => f * 60) : freq
    const xMax = xs[xs.length - 1] || 1
    const xMin = logX ? Math.max(xs[1] || 1, 1) : 0

    let lo = Infinity
    let hi = -Infinity
    for (const t of traces) {
      for (let i = 1; i < t.amp.length; i++) {
        const v = db ? toDb(t.amp[i]) : t.amp[i]
        if (!Number.isFinite(v)) continue
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
    }
    if (!Number.isFinite(lo)) { lo = db ? -100 : 0; hi = db ? 0 : 1 }
    if (db) { lo = Math.max(lo, hi - 110); lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10 }
    else { lo = 0; hi *= 1.05 }

    const b = axes(ctx, w, h, {
      el, xMin, xMax, yMin: lo, yMax: hi, xLog: logX,
      xLabel: rpm ? tr('Frequency (RPM)') : tr('Frequency (Hz)'),
      yLabel: db ? tr('Amplitude (dB)') : tr('Amplitude'),
    })
    box.current = b

    // Each notch as a shaded band of its own bandwidth, with a line at the
    // centre: the band is what the notch actually covers, and a peak sitting
    // just outside it is the thing this page exists to show.
    // One band per notch, drawn separately and allowed to overlap. Merging
    // them into a single flat region loses the thing worth seeing: where
    // four notches chasing four motors sit relative to each other, which
    // shows up as the brighter core where they agree and the paler fringes
    // where they do not.
    if (bands) {
      for (const line of model?.lines || []) {
        for (const c of line.centres) {
          const half = (c.bw || 0) / 2
          if (half <= 0) continue
          band(ctx, b, rpm ? (c.hz - half) * 60 : c.hz - half,
            rpm ? (c.hz + half) * 60 : c.hz + half,
            css(el, '--notch-band', 'rgba(255,255,255,0.045)'))
        }
      }
    }
    for (const line of model?.lines || []) {
      for (const c of line.centres) {
        marker(ctx, b, rpm ? c.hz * 60 : c.hz,
          css(el, '--notch-line', 'rgba(255,255,255,0.34)'),
          c.harmonic === 1 ? `N${line.n}` : null)
      }
    }

    for (const t of traces) {
      const ys = new Float64Array(t.amp.length)
      for (let i = 0; i < t.amp.length; i++) ys[i] = db ? toDb(t.amp[i]) : t.amp[i]
      const base = css(el, SETS.find((s) => s[0] === t.set)[2], '#fff')
      series(ctx, b, xs, ys, shade(base, t.ax), t.set === 'est' ? 1.8 : 1.5,
        t.set === 'est' ? [5, 3] : null)
    }

    if (hover) {
      const px = b.sx(hover.x)
      if (px >= b.x0 && px <= b.x1) {
        ctx.save()
        ctx.strokeStyle = css(el, '--accent', '#51a1db')
        ctx.lineWidth = 1
        ctx.setLineDash([2, 3])
        ctx.beginPath(); ctx.moveTo(px, b.y1); ctx.lineTo(px, b.y0); ctx.stroke()
        ctx.restore()
      }
    }
  }, [spectra, traces, db, logX, rpm, model, hover, bands, lang()])

  // what sits under the cursor, in the units on screen
  const readout = useMemo(() => {
    if (!hover || !spectra?.freq) return null
    const hz = rpm ? hover.x / 60 : hover.x
    const i = Math.round(hz / (spectra.resolution || 1))
    if (i < 1 || i >= spectra.freq.length) return null
    const rows = traces.map((t) => ({
      key: `${t.set}${t.ax}`,
      set: t.set,
      ax: t.ax.toUpperCase(),
      db: toDb(t.amp[i]),
      colour: shade(SETS.find((s) => s[0] === t.set)[2], t.ax, true),
    })).sort((a, b) => b.db - a.db)
    // which notch, if any, covers this frequency
    // A notch tracking four motors is four notches a few Hz apart; the
    // operator wants to know it is covered, not to read the same line four
    // times, so they are grouped and shown as the range they span.
    const groups = new Map()
    for (const line of model?.lines || []) {
      for (const c of line.centres) {
        const half = (c.bw || 0) / 2
        if (Math.abs(c.hz - spectra.freq[i]) > Math.max(half, 2)) continue
        const key = `${line.n}h${c.harmonic}`
        const got = groups.get(key) || { n: line.n, h: c.harmonic, lo: c.hz, hi: c.hz, count: 0 }
        got.lo = Math.min(got.lo, c.hz)
        got.hi = Math.max(got.hi, c.hz)
        got.count++
        groups.set(key, got)
      }
    }
    const near = [...groups.values()].map((x) => (
      x.count > 1
        ? tr('Notch {n} harmonic {h} — {count} sources, {v}–{v2} Hz', { n: x.n, h: x.h, count: x.count, v: x.lo.toFixed(0), v2: x.hi.toFixed(0) })
        : tr('Notch {n} harmonic {h} @ {v} Hz', { n: x.n, h: x.h, v: x.lo.toFixed(1) })))
    return { hz: spectra.freq[i], rpm: spectra.freq[i] * 60, rows, near }
  }, [hover, spectra, traces, rpm, model, lang()])

  const toggle = (set, ax) =>
    setShow((s) => ({ ...s, [set]: { ...s[set], [ax]: !s[set][ax] } }))
  const setAll = (set, on) =>
    setShow((s) => ({ ...s, [set]: { x: on, y: on, z: on } }))

  const onMove = (e) => {
    const b = box.current
    const r = e.currentTarget.getBoundingClientRect()
    if (!b) return
    const px = e.clientX - r.left
    if (px < b.x0 || px > b.x1) { setHover(null); return }
    // invert the x scale by searching, which works for log as well as linear
    const lo = rpm ? 0 : 0
    const hiX = (rpm ? spectra.freq[spectra.freq.length - 1] * 60
      : spectra.freq[spectra.freq.length - 1]) || 1
    let a = logX ? Math.max(1, lo) : lo
    let c = hiX
    for (let k = 0; k < 40; k++) {
      const mid = (a + c) / 2
      if (b.sx(mid) < px) a = mid
      else c = mid
    }
    setHover({ x: (a + c) / 2, px, py: e.clientY - r.top })
  }

  return (
    <Panel title={tr('IMU spectrum')} icon="bolt"
      actions={<span className={styles.muted}>
        {tr('{v} windows averaged{v2}', { v: spectra?.pre?.x?.windows || 0, v2: spectra?.resolution ? tr(' · {v} Hz per bin', { v: spectra.resolution.toFixed(2) }) : '' })}
      </span>}>
      <div className={styles.setGrid}>
        {SETS.map(([set, label, colour]) => {
          const off = set === 'post' && !hasPost
          const estOff = set === 'est' && !model
          const on = AXES.filter((a) => show[set][a]).length
          return (
            <div key={set} className={`${styles.setBox} ${off || estOff ? styles.setOff : ''}`}>
              <button type="button" className={styles.setName}
                style={{ color: `var(${colour})` }} disabled={off || estOff}
                onClick={() => setAll(set, on === 0)}>{tr(label)}</button>
              <div className={styles.axRow}>
                {AXES.map((ax) => (
                  <label key={ax} className={styles.axBox}>
                    <input type="checkbox" checked={!!show[set][ax]} disabled={off || estOff}
                      onChange={() => toggle(set, ax)} />
                    {ax.toUpperCase()}
                  </label>
                ))}
              </div>
              {off && <small className={styles.muted}>
                {tr('not in this log — set INS_LOG_BAT_OPT to 4 to record it')}
              </small>}
              {estOff && <small className={styles.muted}>{tr('needs a filter configuration')}</small>}
            </div>
          )
        })}
      </div>

      <div className={styles.chartWrap} style={{ height: 380 }}>
        <canvas ref={canvas} className={styles.canvas}
          onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
        {readout && hover && (
          <div className={styles.tip} style={tipAt(hover, canvas.current)}>
            <strong className="mono">
              {readout.hz.toFixed(1)} Hz
              <span className={styles.tipAlt}>{' '}{tr('· {v} RPM', { v: Math.round(readout.rpm) })}</span>
            </strong>
            {readout.rows.map((r) => (
              <span key={r.key} className={styles.tipRow}>
                <i style={{ background: r.colour }} />
                {tr(LABEL[r.set])} {r.ax}
                <b className="mono">{r.db.toFixed(1)} dB</b>
              </span>
            ))}
            {readout.near.map((n) => (
              <span key={n} className={styles.tipNotch}>{n}</span>
            ))}
          </div>
        )}
      </div>

      <div className={styles.legend}>
        <label className={styles.inline}>
          <input type="checkbox" checked={db} onChange={(e) => setDb(e.target.checked)} /> dB
        </label>
        <label className={styles.inline}>
          <input type="checkbox" checked={logX} onChange={(e) => setLogX(e.target.checked)} />{' '}{tr('log frequency')}
        </label>
        <label className={styles.inline}>
          <input type="checkbox" checked={rpm} onChange={(e) => setRpm(e.target.checked)} />{' '}{tr('show RPM')}
        </label>
        <label className={styles.inline}>
          <input type="checkbox" checked={bands} onChange={(e) => setBands(e.target.checked)} />{' '}{tr('notch bands')}
        </label>
      </div>
      {!hasPost && (
        <p className={styles.note}>
          {trx('This log has no post-filter data, so only the pre-filter trace and the estimate are available. <mono>INS_LOG_BAT_OPT</mono> = 4 records both on the next flight.')}
        </p>
      )}
    </Panel>
  )
}

// keep the tooltip inside the chart, and off the cursor
function tipAt (hover, el) {
  const w = el?.clientWidth || 800
  const left = hover.px > w - 230 ? hover.px - 220 : hover.px + 14
  return { left, top: Math.max(6, Math.min(hover.py - 10, (el?.clientHeight || 300) - 130)) }
}

// one hue per set, the three axes separated by lightness
function shade (base, ax, isVar = false) {
  const k = { x: 1, y: 0.78, z: 0.58 }[ax.toLowerCase()] ?? 1
  const hex = isVar ? VAR_HEX[base] || '#ffffff' : base
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex).trim())
  if (!m) return hex
  const [r, g, b] = [1, 2, 3].map((i) => Math.round(parseInt(m[i], 16) * k))
  return `rgb(${r},${g},${b})`
}
// the tooltip is HTML, not canvas, so it cannot read the custom properties
// off the element the way the plot does
const VAR_HEX = {
  '--series-1': '#2dd4bf', '--series-2': '#f2a93b', '--series-3': '#a78bfa',
}
