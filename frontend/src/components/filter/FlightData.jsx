import { useEffect, useRef, useState } from 'react'
import Button from '../common/Button'
import Panel from '../common/Panel'
import { PAD, axes, band, css, fit, series } from './plot'
import styles from './Filter.module.css'
import { lang, tr } from '../../i18n'

/**
 * What the aircraft was doing, with the slice being analysed marked on it.
 *
 * The point of this plot is choosing that slice. A spectrum averaged over a
 * takeoff, a hover and a landing is three different aircraft smeared
 * together; the useful one is a steady hover, and this is how you find it and
 * drag the window onto it.
 */
export default function FlightData ({ log, range, onRange, full, onAuto }) {
  const canvas = useRef(null)
  const wrap = useRef(null)
  const [drag, setDrag] = useState(null)
  const f = log.flight
  const t0 = f.t[0] ?? 0
  const t1 = f.t[f.t.length - 1] ?? 1

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const { ctx, w, h } = fit(el)
    const accent = css(el, '--accent', '#51a1db')
    const live = css(el, '--live', '#2dd4bf')
    const ok = css(el, '--ok', '#36d399')
    const warn = css(el, '--warn', '#f59e0b')

    const lo = Math.min(...f.roll, ...f.pitch, -5)
    const hi = Math.max(...f.roll, ...f.pitch, 5)
    const box = axes(ctx, w, h, {
      el, xMin: t0, xMax: t1, yMin: lo, yMax: hi,
      xLabel: tr('Time (s)'), yLabel: tr('Attitude (°)'),
    })
    band(ctx, box, range[0], range[1], 'rgba(81,161,219,0.14)')
    series(ctx, box, f.t, f.roll, live, 1.3)
    series(ctx, box, f.t, f.pitch, accent, 1.3)

    // throttle and altitude ride on their own scales, drawn into the same box
    if (f.ct?.length) {
      const tb = { ...box, sy: (v) => box.y0 - (v / 1) * (box.y0 - box.y1) }
      series(ctx, tb, f.ct, f.thr, ok, 1.2)
      const amax = Math.max(1, ...f.alt.filter(Number.isFinite))
      const ab = { ...box, sy: (v) => box.y0 - (v / amax) * (box.y0 - box.y1) }
      series(ctx, ab, f.ct, f.alt, warn, 1.2, [4, 3])
    }

    // the edges of the window, so they can be grabbed
    ctx.save()
    ctx.strokeStyle = accent
    ctx.lineWidth = 1.5
    for (const x of range) {
      const px = Math.round(box.sx(x)) + 0.5
      ctx.beginPath(); ctx.moveTo(px, box.y1); ctx.lineTo(px, box.y0); ctx.stroke()
    }
    ctx.restore()
  }, [log, range, t0, t1, f, lang()])

  // ── dragging the window
  const at = (e) => {
    const r = canvas.current.getBoundingClientRect()
    const x = e.clientX - r.left
    const frac = (x - PAD.left) / Math.max(1, r.width - PAD.left - PAD.right)
    return t0 + Math.max(0, Math.min(1, frac)) * (t1 - t0)
  }
  const down = (e) => {
    const t = at(e)
    const near = Math.abs(t - range[0]) < Math.abs(t - range[1]) ? 0 : 1
    const span = Math.abs(range[1] - range[0])
    // a click well outside the window starts a new one instead of dragging
    const outside = t < range[0] - span * 0.1 || t > range[1] + span * 0.1
    setDrag(outside ? { mode: 'new', from: t } : { mode: 'edge', edge: near })
    if (outside) onRange([t, t])
    else onRange(near === 0 ? [t, range[1]] : [range[0], t])
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = (e) => {
    if (!drag) return
    const t = at(e)
    if (drag.mode === 'new') onRange([Math.min(drag.from, t), Math.max(drag.from, t)])
    else {
      const next = drag.edge === 0 ? [t, range[1]] : [range[0], t]
      onRange([Math.min(next[0], next[1]), Math.max(next[0], next[1])])
    }
  }
  const up = () => setDrag(null)

  const span = range[1] - range[0]

  return (
    <Panel title={tr('Flight data')} icon="flight"
      actions={
        <span className={styles.rangeTag}>
          <span className="mono">{range[0].toFixed(1)}</span>
          {' – '}
          <span className="mono">{range[1].toFixed(1)}</span>
          {' s · '}
          <span className="mono">{span.toFixed(1)}</span>
          {tr(' s analysed')}
        </span>
      }>
      <p className={styles.hint}>
        {tr('The steadiest stretch has been chosen for you — the window where the aircraft held still and the motors held their speed, which is the only part that gives a clean spectrum. Drag across the plot to move it: a takeoff, a hover and a landing averaged together are three different aircraft at once.')}
      </p>
      <div ref={wrap} className={styles.chartWrap} style={{ height: 260 }}>
        <canvas ref={canvas} className={styles.canvas}
          onPointerDown={down} onPointerMove={move} onPointerUp={up}
          onPointerCancel={up} />
      </div>
      <div className={styles.legend}>
        <span className={styles.keyLive}>{tr('Roll')}</span>
        <span className={styles.keyAccent}>{tr('Pitch')}</span>
        {f.ct?.length ? <span className={styles.keyOk}>{tr('Throttle')}</span> : null}
        {f.ct?.length ? <span className={styles.keyWarn}>{tr('Altitude')}</span> : null}
        <span className={styles.spacer} />
        {onAuto && (
          <Button size="sm" variant="secondary" icon="search" onClick={onAuto}>
            {tr('Steadiest hover')}
          </Button>
        )}
        <Button size="sm" variant="ghost"
          onClick={() => onRange(full || [t0, t1])}>{tr('Whole flight')}</Button>
      </div>
    </Panel>
  )
}
