import { useEffect, useMemo, useRef, useState } from 'react'
import { attitudeGap, liveAttitude } from '../../lib/liveAttitude'
import { fromEuler, mul } from '../../lib/rotations'
import { MODEL } from '../config/QuadPose'
import q from '../config/QuadPose.module.css'
import s from './LiveQuad.module.css'
import { tr } from '../../i18n'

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
// Each frame it goes for the newest attitude that has arrived, easing toward
// it over about half the time between two of them: at USB's 50 a second that
// is next to nothing and the picture keeps up with the hand holding the
// drone; at the radio's 4 it moves rather than jumps.

const D = Math.PI / 180
const EL = 28 * D              // how far the viewer looks down on it
const CAM = 6.5                // viewer distance in model units (an arm is 0.46): mild perspective
const FLOOR_Z = 0.6            // the floor, below the drone's centre (z is down)
const FLOOR_R = 1.0
const W = 480
const H = 320
const SCALE = 142
const CX = W / 2
const TAU = 0.12               // seconds: how slowly it may catch up with a new attitude
const TAU_MIN = 0.01           // and how quickly: enough to take the edge off the jitter

// Behind and above, looking forward and down. NED: x forward, y right, z down.
const RIGHT = [0, 1, 0]
const UP = [Math.sin(EL), 0, -Math.cos(EL)]
const FWD = [Math.cos(EL), 0, Math.sin(EL)]          // into the screen
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function project (p) {
  const z = dot(FWD, p)
  const k = CAM / (CAM + z)
  return [SCALE * k * dot(RIGHT, p), -SCALE * k * dot(UP, p), z, k]
}

const path = (pts, close = true) =>
  `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}${close ? 'Z' : ''}`

const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180

/** Eases each angle toward its target, the short way round. The drone's own
    angles come from the live stream while there is one. */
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
      const slow = 1 - Math.exp(-dt / TAU)
      const live = ref.current.real && liveAttitude()
      const fast = live ? 1 - Math.exp(-dt / Math.min(TAU, Math.max(TAU_MIN, attitudeGap() / 2))) : slow
      const { real, ...angles } = ref.current
      const t = live ? { ...angles, roll: live.roll_deg, pitch: live.pitch_deg, yaw: live.yaw_deg } : angles
      setCur((c) => {
        let moved = false
        const n = {}
        for (const k of Object.keys(t)) {
          const d = k === 'pitch' ? t[k] - c[k] : wrap(t[k] - c[k])
          if (Math.abs(d) > 0.02) moved = true
          n[k] = c[k] + d * (k === 'view' ? slow : fast)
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

// the drone's centre placed so the near edge of the floor just fits
const CY = H - 6 - Math.max(...ring(FLOOR_R).map((p) => project(p)[1]))
const toScreen = (p) => {
  const [x, y, z, k] = project(p)
  return [CX + x, CY + y, z, k]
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
  return { spokes, shadow, pieces }
}

/**
 * attitude: telemetry's {roll_deg, pitch_deg, yaw_deg}, or null.
 * view: the heading the viewer faces (the "front" offset), in degrees.
 */
export default function LiveQuad ({ attitude, view = 0, armed = false, dim = false }) {
  const cur = useEased({
    real: !!attitude,
    roll: attitude?.roll_deg ?? 0,
    pitch: attitude?.pitch_deg ?? 0,
    yaw: attitude?.yaw_deg ?? view,
    view,
  })
  const sc = useMemo(() => scene(cur.roll, cur.pitch, cur.yaw, cur.view), [cur])

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`${s.svg} ${dim ? s.dim : ''}`} role="img"
      aria-label={attitude
        ? tr('Drone attitude: roll {r}°, pitch {p}°, heading {h}°', { r: attitude.roll_deg?.toFixed(0), p: attitude.pitch_deg?.toFixed(0), h: Math.round(((attitude.yaw_deg % 360) + 360) % 360) })
        : tr('No attitude from the drone yet')}>
      <path className={s.floor} d={FLOOR.disc} />
      {FLOOR.rings.map((d, i) => <path key={i} className={s.ring} d={d} />)}
      {sc.spokes.map((x) => <path key={x.h} className={x.h % 90 ? s.spoke : s.spokeMain} d={x.d} />)}
      {sc.shadow.map((d, i) => <path key={i} className={s.shadow} d={d} />)}
      {sc.pieces.map((p, i) => (p.kind === 'arm'
        ? <line key={i} className={q[p.cls]} style={{ strokeWidth: 11 * p.k }}
            x1={p.sp[0][0]} y1={p.sp[0][1]} x2={p.sp[1][0]} y2={p.sp[1][1]} />
        : <path key={i} className={`${q[p.cls]} ${armed && p.cls === 'prop' ? s.spin : ''}`} d={path(p.sp)} />
      ))}
    </svg>
  )
}
