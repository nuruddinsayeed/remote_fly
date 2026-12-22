import { useEffect, useMemo, useRef, useState } from 'react'
import Button from '../common/Button'
import Panel from '../common/Panel'
import { chainGain, toDb } from '../../lib/dsp'
import { centresAt, escAt, throttleAt } from '../../lib/notch'
import { axes, fit, heatmap, marker, rampCss } from './plot'
import styles from './Filter.module.css'
import { lang, tr } from '../../i18n'
import { trx } from '../../i18n/rich'

const SETS = [['pre', 'Pre-filter'], ['post', 'Post-filter'], ['est', 'Estimated post-filter']]
const AXES = [['x', 'X'], ['y', 'Y'], ['z', 'Z']]

// One colour per harmonic, chosen to read against the blue-grey-red heat map
// rather than to look pretty on its own: bright, saturated, and none of them
// the reds and blues the map itself uses at its extremes.
// The heat map runs deep blue → near-white → dark red, so a line in white,
// grey, orange or either extreme disappears into the data exactly where the
// data is loudest -- which is where the line matters most.
const HARMONIC_COLOUR = [
  '#ffd400', '#00e5ff', '#76ff03', '#ff4fd8', '#b388ff',
  '#1de9b6', '#ffa0f0', '#8cf5ff',
]
const harmonicColour = (h) => HARMONIC_COLOUR[(h - 1) % HARMONIC_COLOUR.length]

/**
 * Frequency against time, amplitude as colour.
 *
 * The spectrum panel above averages the whole window into one curve, which
 * hides the thing that matters most about a multirotor: the motor noise moves
 * with throttle. Here it is a band that slopes, and the notch tracking lines
 * drawn over it are either sitting on that band or they are not -- which is
 * the single clearest way to see whether a dynamic notch is actually working.
 */
export default function Spectrogram ({ worker, log, gyro, size, range, model }) {
  const canvas = useRef(null)
  const box = useRef(null)
  const [set, setSet] = useState('pre')
  const [axis, setAxis] = useState('x')
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [tracking, setTracking] = useState({ 1: true, 2: true, 3: true, 4: true })
  const [floor, setFloor] = useState(-100)
  const [autoFloor, setAutoFloor] = useState(true)
  const [zoom, setZoom] = useState(null)     // [fromHz, toHz] on the frequency axis
  const [drag, setDrag] = useState(null)
  const [hover, setHover] = useState(null)

  const g = log.gyros.find((x) => x.index === gyro)
  const hasPost = (g?.post || 0) > 0
  const source = set === 'est' ? 'pre' : set

  useEffect(() => {
    if (!worker.current) return undefined
    setBusy(true)
    const w = worker.current
    const prev = w.onmessage
    w.onmessage = (ev) => {
      if (ev.data.type === 'spectrogram') { setData(ev.data); setBusy(false) }
      prev?.(ev)
    }
    w.postMessage({
      cmd: 'spectrogram', gyro, set: source, axis, size,
      from: range[0], to: range[1],
    })
    return () => { w.onmessage = prev }
  }, [worker, gyro, source, axis, size, range])

  // a new log, or a new window, invalidates a zoom from the old one
  useEffect(() => { setZoom(null) }, [gyro, range, size])

  // the estimate applies the modelled filter to the pre-filter columns
  const cells = useMemo(() => {
    if (!data?.cols) return null
    if (set !== 'est' || !model) return data.data
    const out = new Float32Array(data.data.length)
    const gain = new Float64Array(data.bins)
    for (let b = 0; b < data.bins; b++) gain[b] = chainGain(model.chain, data.freq[b], model.fs)
    for (let c = 0; c < data.cols; c++) {
      for (let b = 0; b < data.bins; b++) {
        out[c * data.bins + b] = data.data[c * data.bins + b] * gain[b]
      }
    }
    return out
  }, [data, set, model])

  // The contrast that makes the structure visible depends on the flight: a
  // fixed floor puts a quiet log entirely in one colour and a loud one
  // entirely in another. Taking the range from the data itself -- a low
  // percentile for the floor, so a few very quiet bins do not stretch the
  // whole scale -- is what lets the notch bands stand out at all.
  const span = useMemo(() => {
    if (!cells?.length) return null
    const step = Math.max(1, Math.floor(cells.length / 20000))
    const s = []
    for (let i = 0; i < cells.length; i += step) s.push(toDb(cells[i]))
    s.sort((a, b) => a - b)
    const at = (q) => s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]
    return { lo: Math.floor(at(0.02) / 5) * 5, hi: Math.ceil(at(0.999) / 5) * 5 }
  }, [cells])

  useEffect(() => {
    if (autoFloor && span) setFloor(span.lo)
  }, [span, autoFloor])

  /**
   * Where every notch actually sat, column by column.
   *
   * A dynamic notch chases the motors from one loop to the next, so its
   * centre is a function of time, not a number. Drawing it at the window's
   * average puts a straight line through a sloping band, which looks exactly
   * like a notch that is missing the noise — the opposite of what it is
   * doing. Each motor is followed separately too, because with Multi-Source
   * the firmware really does run one notch per ESC.
   */
  const tracks = useMemo(() => {
    if (!data?.times?.length || !model?.notches?.length) return []
    const out = []
    for (const { cfg, filter } of model.notches) {
      if (!tracking[cfg.n]) continue
      // the shape at the first column tells us how many lines there are
      const first = filter.centres(centresAt(cfg, {
        escHz: escAt(model.esc, data.times[0]),
        throttle: throttleAt(model.flight, data.times[0]),
      }))
      if (!first.length) continue
      const lines = first.map((c) => ({
        n: cfg.n, harmonic: c.harmonic,
        hz: new Float64Array(data.times.length),
        bw: new Float64Array(data.times.length),
      }))
      for (let i = 0; i < data.times.length; i++) {
        const cs = filter.centres(centresAt(cfg, {
          escHz: escAt(model.esc, data.times[i]),
          throttle: throttleAt(model.flight, data.times[i]),
        }))
        for (let k = 0; k < lines.length; k++) {
          const c = cs[k] || cs[cs.length - 1]
          lines[k].hz[i] = c ? c.hz : NaN
          lines[k].bw[i] = c ? c.bw : 0
        }
      }
      out.push(...lines)
    }
    return out
  }, [data, model, tracking])

  useEffect(() => {
    const el = canvas.current
    if (!el || !data?.cols || !cells) return
    const { ctx, w, h } = fit(el)
    const fMaxAll = data.freq[data.freq.length - 1] || 1
    const [fLo, fHi] = zoom || [0, fMaxAll]
    const t0 = data.times[0]
    const t1 = data.times[data.times.length - 1] || 1

    const opts = {
      el, xMin: t0, xMax: t1, yMin: fLo, yMax: fHi,
      xLabel: tr('Time (s)'), yLabel: tr('Frequency (Hz)'),
    }
    const b = axes(ctx, w, h, opts)
    box.current = b

    // only the rows inside the zoom are drawn, stretched to the box
    const bLo = Math.max(0, Math.floor((fLo / fMaxAll) * data.bins))
    const bHi = Math.min(data.bins, Math.ceil((fHi / fMaxAll) * data.bins))
    heatmap(ctx, b, {
      data: cells, cols: data.cols, bins: data.bins,
      binFrom: bLo, binTo: bHi,
      dbMin: floor, dbMax: span ? span.hi : -10,
    })

    // Each notch, as it actually moved. The ribbon is its bandwidth, the
    // line its centre -- so a notch that followed the motors shows as a
    // wiggle sitting on the band, and one that did not shows as a wiggle
    // somewhere else.
    ctx.save()
    ctx.beginPath()
    ctx.rect(b.x0, b.y1, b.x1 - b.x0, b.y0 - b.y1)
    ctx.clip()
    // Lines only, no bandwidth ribbon. Four motors times three harmonics is
    // twelve translucent ribbons, and stacked they tint the whole plot --
    // hiding the noise band the line exists to be judged against. The width
    // is on the spectrum, where the axis is frequency and it means something,
    // and in this plot's tooltip.
    for (const line of tracks) {
      const colour = harmonicColour(line.harmonic)
      // a dark edge under the bright line, so it reads over pale heat too
      for (const [col, width] of [['rgba(0,0,0,0.7)', line.harmonic === 1 ? 3.4 : 2.8],
        [colour, line.harmonic === 1 ? 1.7 : 1.35]]) {
        ctx.strokeStyle = col
        ctx.lineWidth = width
        ctx.lineJoin = 'round'
        ctx.beginPath()
        let started = false
        for (let i = 0; i < line.hz.length; i++) {
          const hz = line.hz[i]
          if (!Number.isFinite(hz)) { started = false; continue }
          const x = b.sx(data.times[i])
          const y = b.sy(hz)
          if (!started) { ctx.moveTo(x, y); started = true } else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    }
    ctx.restore()
    // the axes again over the image, so the grid is not buried
    axes(ctx, w, h, opts)

    if (hover) marker(ctx, b, hover.t, 'rgba(255,255,255,0.5)', null)
    if (drag) {
      // A translucent fill is invisible over a heat map that is already
      // every colour. So the selection is marked the way a screenshot tool
      // marks one: everything outside it dimmed, and a hard black-on-white
      // edge around what is being kept.
      const y0 = b.sy(Math.max(drag.a, drag.b))
      const y1 = b.sy(Math.min(drag.a, drag.b))
      ctx.save()
      ctx.fillStyle = 'rgba(4, 7, 11, 0.62)'
      ctx.fillRect(b.x0, b.y1, b.x1 - b.x0, Math.max(0, y0 - b.y1))
      ctx.fillRect(b.x0, y1, b.x1 - b.x0, Math.max(0, b.y0 - y1))
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'
      ctx.strokeRect(b.x0 + 1.5, y0 + 1.5, b.x1 - b.x0 - 3, y1 - y0 - 3)
      ctx.lineWidth = 1.25
      ctx.strokeStyle = '#ffffff'
      ctx.strokeRect(b.x0 + 1.5, y0 + 1.5, b.x1 - b.x0 - 3, y1 - y0 - 3)
      // the range being chosen, in a chip that is always legible
      const label = `${Math.min(drag.a, drag.b).toFixed(0)} – ${Math.max(drag.a, drag.b).toFixed(0)} Hz`
      ctx.font = '12.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      const tw = ctx.measureText(label).width
      const lx = b.x0 + 10
      const ly = Math.max(b.y1 + 6, Math.min(y0 + 6, b.y0 - 28))
      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)'
      ctx.fillRect(lx, ly, tw + 16, 22)
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'
      ctx.lineWidth = 1
      ctx.strokeRect(lx + 0.5, ly + 0.5, tw + 15, 21)
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, lx + 8, ly + 11.5)
      ctx.restore()
    }
  }, [data, cells, model, tracks, tracking, floor, span, zoom, hover, drag, set, lang()])

  // ── drag vertically to zoom the frequency axis
  const freqAt = (e) => {
    const b = box.current
    if (!b || !data) return null
    const r = e.currentTarget.getBoundingClientRect()
    const py = e.clientY - r.top
    const fMaxAll = data.freq[data.freq.length - 1] || 1
    const [fLo, fHi] = zoom || [0, fMaxAll]
    const k = (b.y0 - py) / (b.y0 - b.y1)
    return { hz: fLo + k * (fHi - fLo), px: e.clientX - r.left, py }
  }
  const timeAt = (e) => {
    const b = box.current
    if (!b || !data) return null
    const r = e.currentTarget.getBoundingClientRect()
    const k = (e.clientX - r.left - b.x0) / Math.max(1, b.x1 - b.x0)
    return data.times[0] + Math.max(0, Math.min(1, k)) * (data.times[data.times.length - 1] - data.times[0])
  }

  const onDown = (e) => {
    const f = freqAt(e)
    if (!f) return
    setDrag({ a: f.hz, b: f.hz })
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onMove = (e) => {
    const f = freqAt(e)
    if (!f) return
    if (drag) { setDrag({ ...drag, b: f.hz }); return }
    const t = timeAt(e)
    if (t === null) return
    setHover({ ...f, t })
  }
  const onUp = () => {
    if (drag && Math.abs(drag.a - drag.b) > 5) {
      setZoom([Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)])
    }
    setDrag(null)
  }

  // what is under the cursor: the amplitude there, and any notch covering it
  const readout = useMemo(() => {
    if (!hover || !data || !cells) return null
    const fMaxAll = data.freq[data.freq.length - 1] || 1
    const bin = Math.round((hover.hz / fMaxAll) * (data.bins - 1))
    let col = 0
    let bestDt = Infinity
    for (let i = 0; i < data.times.length; i++) {
      const dt = Math.abs(data.times[i] - hover.t)
      if (dt < bestDt) { bestDt = dt; col = i }
    }
    if (bin < 0 || bin >= data.bins) return null
    // one line per notch and harmonic, read at the column under the cursor
    // rather than from the window's average, so it says where the notch
    // really was at that instant
    const groups = new Map()
    for (const line of tracks) {
      const hz = line.hz[col]
      const bw = line.bw[col]
      if (!Number.isFinite(hz)) continue
      const half = Math.max((bw || 0) / 2, 2)
      if (Math.abs(hz - hover.hz) > half) continue
      const key = `${line.n}h${line.harmonic}`
      const got = groups.get(key) || {
        key, n: line.n, h: line.harmonic, lo: hz, hi: hz, bw, count: 0,
        colour: harmonicColour(line.harmonic),
      }
      got.lo = Math.min(got.lo, hz)
      got.hi = Math.max(got.hi, hz)
      got.count++
      groups.set(key, got)
    }
    const near = [...groups.values()].map((x) => ({
      ...x,
      text: tr('Notch {n} · harmonic {h}{v}', { n: x.n, h: x.h, v: x.count > 1 ? tr(' · {count} sources', { count: x.count }) : '' }),
    }))
    return {
      hz: hover.hz, t: data.times[col],
      db: toDb(cells[col * data.bins + bin]), near,
    }
  }, [hover, data, cells, tracks, lang()])

  const fMaxAll = data?.freq?.[data.freq.length - 1] || 1

  return (
    <Panel title={tr('IMU spectrogram')} icon="log"
      actions={
        <div className={styles.actions}>
          {zoom && (
            <Button size="sm" variant="ghost" icon="search"
              onClick={() => setZoom(null)}>
              {tr('Reset zoom')}
            </Button>
          )}
          <span className={styles.muted}>
            {data ? tr('{cols} columns · {bins} bins', { cols: data.cols, bins: data.bins }) : ''}
          </span>
        </div>
      }>
      <p className={styles.hint}>
        {trx('The motor noise moves with throttle, so it is a sloping band rather than a peak — and a dynamic notch chases it, so each line here is one notch following one motor through the flight, coloured by harmonic. A line riding the band is a notch doing its job; a line drifting beside it is one that is missing. Hover for the exact frequency and width, and <b>drag up or down to zoom</b> the frequency axis.')}
      </p>

      <div className={styles.colourBar}>
        <span className={styles.muted}>{tr('quiet')}</span>
        <span className={styles.ramp} style={{ background: rampCss() }} />
        <span className={styles.muted}>{tr('loud')}</span>
        <label className={styles.inline}>
          <span>{tr('Floor')}</span>
          <input type="range" min={-140} max={-20} step={2} value={floor}
            onChange={(e) => { setAutoFloor(false); setFloor(Number(e.target.value)) }} />
          <span className="mono">{floor} dB</span>
        </label>
        {span && (
          <span className={`${styles.muted} ${styles.scaleTag}`}>
            <span>{trx('to <mono>{hi} dB</mono>', { hi: span.hi })}</span>
            {!autoFloor && (
              <button type="button" className={styles.linkBtn}
                onClick={() => setAutoFloor(true)}>{tr('auto')}</button>
            )}
          </span>
        )}
      </div>

      <div className={styles.chartWrap} style={{ height: 420 }}>
        <canvas ref={canvas} className={styles.canvasZoom}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
          onPointerCancel={onUp} onMouseLeave={() => setHover(null)} />
        {busy && <div className={styles.overlay}><span className={styles.spin} />{' '}{tr('transforming…')}</div>}
        {readout && hover && !drag && (
          <div className={styles.tip}
            style={{ left: hover.px > (canvas.current?.clientWidth || 800) - 240 ? hover.px - 230 : hover.px + 14,
              top: Math.max(6, Math.min(hover.py - 10, 300)) }}>
            <strong className="mono">
              {readout.hz.toFixed(1)} Hz
              <span className={styles.tipAlt}> · {readout.t.toFixed(2)} s</span>
            </strong>
            <span className={styles.tipRow}>
              {tr(SETS.find((s) => s[0] === set)[1])} {axis.toUpperCase()}
              <b className="mono">{readout.db.toFixed(1)} dB</b>
            </span>
            {readout.near.map((n) => (
              <span key={n.key} className={styles.tipRow}>
                <i style={{ background: n.colour }} />
                {n.text}
                <b className="mono">
                  {n.count > 1
                    ? `${n.lo.toFixed(0)}–${n.hi.toFixed(0)}`
                    : n.lo.toFixed(1)} Hz
                </b>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={styles.legend}>
        <span className={styles.segGroup}>
          {SETS.map(([value, label]) => {
            const off = (value === 'post' && !hasPost) || (value === 'est' && !model)
            return (
              <label key={value}
                className={`${styles.seg} ${set === value ? styles.segOn : ''} ${off ? styles.segOff : ''}`}>
                <input type="radio" name="sgset" checked={set === value} disabled={off}
                  onChange={() => setSet(value)} />
                {tr(label)}
              </label>
            )
          })}
        </span>
        <span className={styles.segGroup}>
          {AXES.map(([value, label]) => (
            <label key={value}
              className={`${styles.seg} ${axis === value ? styles.segOn : ''}`}>
              <input type="radio" name="sgaxis" checked={axis === value}
                onChange={() => setAxis(value)} />
              {label}
            </label>
          ))}
        </span>
        <span className={styles.trackGroup}>
          <span className={styles.muted}>{tr('Notch tracking')}</span>
          {[1, 2, 3, 4].map((n) => {
            const live = (model?.lines || []).some((l) => l.n === n)
            return (
              <label key={n} className={styles.inline}>
                <input type="checkbox" checked={!!tracking[n]} disabled={!live}
                  onChange={(e) => setTracking((t) => ({ ...t, [n]: e.target.checked }))} />
                {n}
              </label>
            )
          })}
        </span>
        {zoom && (
          <span className={styles.muted}>
            {trx('showing <mono>{v}–{v2} Hz</mono> of <mono>{v3}</mono>', { v: zoom[0].toFixed(0), v2: zoom[1].toFixed(0), v3: fMaxAll.toFixed(0) })}
          </span>
        )}
      </div>

      {/* which colour is which harmonic, for the lines above */}
      {!!tracks.length && (
        <div className={styles.harmKey}>
          {[...new Set(tracks.map((l) => l.harmonic))]
            .sort((a, b) => a - b).map((h) => (
              <span key={h} className={styles.harmTag}>
                <i style={{ background: harmonicColour(h) }} />
                {h === 1 ? tr('Fundamental') : tr('Harmonic {h}', { h })}
              </span>
            ))}
        </div>
      )}
    </Panel>
  )
}
