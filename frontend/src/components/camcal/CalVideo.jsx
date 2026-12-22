import { api } from '../../api/client'
import Icon from '../common/Icon'
import s from './CameraCal.module.css'
import { tr } from '../../i18n'

// The live picture with what the calibration sees drawn over it: the board's
// corners joined row by row (the first corner ringed, so the board's
// orientation shows), the views already taken, and a 3 × 3 grid whose
// cells fill in as they are covered. Drawn in the frame's own pixels, over a
// box with the frame's own shape, so nothing is stretched.
//
// In the Tilt step (`tilt` = {v0, cx, jv, onPick}) it draws the camera's
// horizon (the row the lens looks level along, under the fitted lens), the
// centre column, and where the wall meets the floor; a click sets that last one.

export default function CalVideo({ size, board, live, views, checks, grid, tilt, cameraOk }) {
  const [w, h] = size && size[0] ? size : [4, 3]
  const known = !!(size && size[0])
  const cols = board?.cols || 9
  const corners = live?.found ? live.corners : null
  const r = Math.max(w, h) / 90

  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (const v of views || checks || []) cov[Math.min(2, Math.floor(v.v * 3))][Math.min(2, Math.floor(v.u * 3))] += 1

  const rows = []
  if (corners) for (let i = 0; i < corners.length; i += cols) rows.push(corners.slice(i, i + cols))

  const pick = tilt?.onPick ? (e) => {
    const b = e.currentTarget.getBoundingClientRect()
    const v = (e.clientY - b.top) / b.height
    if (v > 0 && v < 1) tilt.onPick(v)
  } : undefined

  return (
    <div className={s.video} style={{ aspectRatio: `${w} / ${h}`, '--ar': w / h }}>
      {cameraOk ? (
        <img className={s.feed} src={`${api.streamUrl}?cal=1`} alt={tr("The drone's camera")} />
      ) : (
        <div className={s.noFeed}><Icon name="camera" size={28} />{' '}{tr('No camera open')}</div>
      )}
      {known && (
        <svg className={`${s.overlay} ${pick ? s.overlayPick : ''}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"
          aria-hidden onClick={pick}>
          {tilt && (
            <g>
              <line className={s.ovCentre} x1={tilt.cx * w} y1={0} x2={tilt.cx * w} y2={h} />
              <line className={s.ovHorizon} x1={0} y1={tilt.v0 * h} x2={w} y2={tilt.v0 * h} />
              <circle className={s.ovHorizonDot} cx={tilt.cx * w} cy={tilt.v0 * h} r={r * 0.8} />
              {tilt.jv != null && (
                <>
                  <line className={s.ovJunction} x1={tilt.cx * w - w * 0.09} y1={tilt.jv * h} x2={tilt.cx * w + w * 0.09} y2={tilt.jv * h} />
                  <circle className={s.ovJunctionDot} cx={tilt.cx * w} cy={tilt.jv * h} r={r * 0.55} />
                </>
              )}
            </g>
          )}
          {grid && cov.map((row, ri) => row.map((n, ci) => (
            <rect key={`c${ri}${ci}`} x={(ci * w) / 3} y={(ri * h) / 3} width={w / 3} height={h / 3}
              className={n >= 2 ? s.ovFull : n === 1 ? s.ovSome : s.ovEmpty} />
          )))}
          {grid && [1, 2].map((k) => (
            <g key={`g${k}`} className={s.ovGrid}>
              <line x1={(k * w) / 3} y1={0} x2={(k * w) / 3} y2={h} />
              <line x1={0} y1={(k * h) / 3} x2={w} y2={(k * h) / 3} />
            </g>
          ))}
          {(views || []).map((v, i) => (
            <g key={`v${i}`} className={s.ovView}>
              <circle cx={v.u * w} cy={v.v * h} r={r * 1.5} />
              <text x={v.u * w} y={v.v * h} dy="0.35em" fontSize={r * 1.7}>{i + 1}</text>
            </g>
          ))}
          {(checks || []).map((v, i) => (
            <g key={`k${i}`} className={s.ovCheck}>
              <circle cx={v.u * w} cy={v.v * h} r={r * 1.5} />
              <text x={v.u * w} y={v.v * h} dy="0.35em" fontSize={r * 1.7}>{i + 1}</text>
            </g>
          ))}
          {rows.map((row, i) => (
            <polyline key={`r${i}`} className={s.ovRow}
              points={row.map(([u, v]) => `${u * w},${v * h}`).join(' ')} strokeWidth={r / 3.2} />
          ))}
          {corners && corners.map(([u, v], i) => (
            <circle key={`p${i}`} className={i === 0 ? s.ovFirst : s.ovPt} cx={u * w} cy={v * h}
              r={i === 0 ? r * 0.9 : r * 0.42} />
          ))}
        </svg>
      )}
      {cameraOk && live && !live.found && (
        <span className={s.badge}><Icon name="search" size={13} />{' '}{tr('No board in view')}</span>
      )}
      {corners && <span className={`${s.badge} ${s.badgeOk}`}><Icon name="check" size={13} strokeWidth={2.6} />{' '}{tr('Board found')}</span>}
      {/* labels in the page's own pixels, so they stay readable on a phone */}
      {tilt && known && (
        <span className={s.tiltLabel} style={{ top: `${tilt.v0 * 100}%` }}>{tr('camera horizon: the mark goes here')}</span>
      )}
      {tilt && known && tilt.jv != null && (
        <span className={`${s.tiltLabel} ${s.tiltLabelJ}`} style={{ top: `${tilt.jv * 100}%`, left: `${(tilt.cx + 0.1) * 100}%` }}>{tr('wall meets floor')}</span>
      )}
      {tilt && cameraOk && tilt.jv == null && (
        <span className={s.badge}><Icon name="arrow" size={13} />{' '}{tr('Click where the wall meets the floor')}</span>
      )}
    </div>
  )
}
