import { useEffect, useMemo, useRef, useState } from 'react'
import { fromEuler, mul } from '../../lib/rotations'
import { MODEL } from '../config/QuadPose'
import q from '../config/QuadPose.module.css'
import s from './LiveQuad.module.css'

// The drone as the flight controller says it is right now: the same model
// the accelerometer calibration draws, turned by the reported roll, pitch and
// yaw, over a compass rose on the floor.
//
// The view is from behind and above, so with the front reset the nose points
// away from you, as when you fly it. The drawing's axes are checked to be
// right-handed (RIGHT × UP points back at the viewer): a projection that
// mirrors the picture swaps left and right while still looking like a drone,
// so roll right has to be seen to drop the right-hand arms.
//
// Telemetry arrives five times a second over a narrow radio link; the
// drawing eases toward each new attitude so it moves rather than jumps.

const D = Math.PI / 180
const EL = 22 * D              // how far the viewer looks down on it
const CAM = 5.2                // viewer distance in model units (an arm is 0.46): mild perspective
const FLOOR_Z = 0.62           // the floor, below the drone's centre (z is down)
const FLOOR_R = 1.3
const W = 480
const H = 320
const SCALE = 166
const CX = W / 2
const CY = H * 0.42
const TAU = 0.12               // seconds: how quickly it catches up with a new attitude

// Behind and above, looking forward and down. NED: x forward, y right, z down.
const RIGHT = [0, 1, 0]
const UP = [Math.sin(EL), 0, -Math.cos(EL)]
const FWD = [Math.cos(EL), 0, Math.sin(EL)]          // into the screen
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function toScreen (p) {
  const z = dot(FWD, p)
  const k = CAM / (CAM + z)
  return [CX + SCALE * k * dot(RIGHT, p), CY - SCALE * k * dot(UP, p), z, k]
}

const path = (pts, close = true) =>
  `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}${close ? 'Z' : ''}`

const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180

/** Eases each angle toward its target, the short way round. */
function useEased (target) {
  const ref = useRef(target)
  ref.current = target
  const [cur, setCur] = useState(target)
  useEffect(() => {
    let raf
    let last = performance.now()
    const tick = (now) => {
      const dt = Math.min(0.2, (now - last) / 1000)
      last = now
      const a = 1 - Math.exp(-dt / TAU)
      setCur((c) => {
        const t = ref.current
        let moved = false
        const n = {}
        for (const k of Object.keys(t)) {
          const d = k === 'pitch' ? t[k] - c[k] : wrap(t[k] - c[k])
          if (Math.abs(d) > 0.02) moved = true
          n[k] = c[k] + d * a
        }
        return moved ? n : c
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return cur
}

function ring (r, steps = 72) {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    return [Math.cos(a) * r, Math.sin(a) * r, FLOOR_Z]
  })
}

// the floor does not move with the drone: drawn once
const FLOOR = {
  disc: path(ring(FLOOR_R).map(toScreen)),
  rings: [FLOOR_R * 0.36, FLOOR_R * 0.7].map((r) => path(ring(r).map(toScreen))),
}

function scene (roll, pitch, yaw, view) {
  // world directions as seen from the viewer, who faces heading `view`
  const at = (headingDeg, r, z = FLOOR_Z) => {
    const a = (headingDeg - view) * D
    return [Math.cos(a) * r, Math.sin(a) * r, z]
  }
  const spokes = Array.from({ length: 12 }, (_, i) => {
    const h = i * 30
    return { h, d: path([at(h, FLOOR_R * 0.36), at(h, FLOOR_R)].map(toScreen), false) }
  })
  const labels = [['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([t, h]) => {
    const [x, y, , k] = toScreen(at(h, FLOOR_R + 0.16))
    return { t, x, y, k }
  })

  const R = fromEuler(roll, pitch, yaw - view)
  const turned = MODEL.map((part) => ({ ...part, w: part.pts.map((p) => mul(R, p)) }))

  // the shadow: props and body dropped straight down onto the floor
  const shadow = turned
    .filter((p) => p.cls === 'prop' || p.cls === 'body')
    .map((p) => path(p.w.map((v) => toScreen([v[0], v[1], FLOOR_Z]))))

  const pieces = turned
    .map((p) => {
      const sp = p.w.map(toScreen)
      return { ...p, sp, depth: sp.reduce((m, v) => m + v[2], 0) / sp.length,
        k: sp.reduce((m, v) => m + v[3], 0) / sp.length }
    })
    .sort((a, b) => b.depth - a.depth)              // far first, near last
  return { spokes, labels, shadow, pieces }
}

/**
 * attitude: telemetry's {roll_deg, pitch_deg, yaw_deg}, or null.
 * view: the heading the viewer faces (the "front" offset), in degrees.
 */
export default function LiveQuad ({ attitude, view = 0, armed = false, dim = false }) {
  const cur = useEased({
    roll: attitude?.roll_deg ?? 0,
    pitch: attitude?.pitch_deg ?? 0,
    yaw: attitude?.yaw_deg ?? view,
    view,
  })
  const sc = useMemo(() => scene(cur.roll, cur.pitch, cur.yaw, cur.view), [cur])

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`${s.svg} ${dim ? s.dim : ''}`} role="img"
      aria-label={attitude
        ? `Drone attitude: roll ${attitude.roll_deg?.toFixed(0)}°, pitch ${attitude.pitch_deg?.toFixed(0)}°, heading ${Math.round(((attitude.yaw_deg % 360) + 360) % 360)}°`
        : 'No attitude from the drone yet'}>
      <path className={s.floor} d={FLOOR.disc} />
      {FLOOR.rings.map((d, i) => <path key={i} className={s.ring} d={d} />)}
      {sc.spokes.map((x) => <path key={x.h} className={x.h % 90 ? s.spoke : s.spokeMain} d={x.d} />)}
      {sc.labels.map((l) => (
        <text key={l.t} x={l.x} y={l.y} dy="0.35em" fontSize={15 * l.k}
          className={l.t === 'N' ? s.north : s.label}>{l.t}</text>
      ))}
      {sc.shadow.map((d, i) => <path key={i} className={s.shadow} d={d} />)}
      {sc.pieces.map((p, i) => (p.kind === 'arm'
        ? <line key={i} className={q[p.cls]} style={{ strokeWidth: 11 * p.k }}
            x1={p.sp[0][0]} y1={p.sp[0][1]} x2={p.sp[1][0]} y2={p.sp[1][1]} />
        : <path key={i} className={`${q[p.cls]} ${armed && p.cls === 'prop' ? s.spin : ''}`} d={path(p.sp)} />
      ))}
    </svg>
  )
}
