import { useMemo } from 'react'
import { fromEuler, mul } from '../../lib/rotations'
import s from './PlainDrone.module.css'

// The drone where there is no graphics card for the 3D one (stage.js): a model
// of a few flat pieces, turned and drawn as SVG. Like the 3D one it hovers over
// a compass rose, or lies on the ground for a calibration.
//
// The model is in ArduPilot's body frame: x forward, y right, z down. The view
// is from behind and above. The drawing's axes are checked to be right-handed
// (RIGHT × UP points back at the viewer): a projection that mirrors the picture
// swaps left and right while still looking like a drone, so roll right has to
// be seen to drop the right-hand arms.

// ───────── the drone, in units of about two arms
const ARM = 0.46               // centre to motor
const HUB = 0.13               // where an arm leaves the body
const PROP_R = 0.34
const MOTOR_H = 0.10
const PLATE = 0.055            // half the thickness of the body stack

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** A circle of radius r centred at c, lying in the plane with normal n. */
function ring (c, n, r, steps = 36) {
  // any vector not parallel to n gives a first axis
  const u = cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])
  const l = Math.hypot(...u)
  const v = cross(n, u)
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    return c.map((x, k) => x + (r / l) * (Math.cos(a) * u[k] + Math.sin(a) * v[k]))
  })
}

const box = (cx, cy, cz, hx, hy, hz) => [
  [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
  [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
]
const FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]]

/** The whole drone as a list of pieces, before any rotation. */
const MODEL = (() => {
  const parts = []
  const push = (cls, pts) => parts.push({ cls, pts })

  // body: two plates with a stack between them, and the flight controller, a small lit board
  for (const z of [-PLATE, PLATE]) {
    push(z < 0 ? 'bodyTop' : 'body', [[0.26, 0, z], [0.17, 0.2, z], [-0.17, 0.2, z], [-0.26, 0, z], [-0.17, -0.2, z], [0.17, -0.2, z]])
  }
  for (const y of [0.2, -0.2]) push('bodySide', [[0.17, y, -PLATE], [-0.17, y, -PLATE], [-0.17, y, PLATE], [0.17, y, PLATE]])
  push('fcBoard', [[0.1, 0.12, -PLATE - 0.005], [-0.1, 0.12, -PLATE - 0.005], [-0.1, -0.12, -PLATE - 0.005], [0.1, -0.12, -PLATE - 0.005]])

  for (const [end, dx] of [['Front', 1], ['Rear', -1]]) {
    for (const dy of [1, -1]) {
      const [x, y] = [dx * ARM, dy * ARM]
      push(`arm${end}`, [[dx * HUB, dy * HUB, 0], [x, y, 0]])
      // the motor can: a short tube standing up off the arm
      push(`motor${end}`, [[x - 0.09, y, 0], [x + 0.09, y, 0], [x + 0.09, y, -MOTOR_H], [x - 0.09, y, -MOTOR_H]])
      push('prop', ring([x, y, -MOTOR_H - 0.01], [0, 0, 1], PROP_R))
      push(`hub${end}`, ring([x, y, -MOTOR_H - 0.02], [0, 0, 1], 0.075))
    }
  }

  // the camera: a block standing at the front, lens facing forward
  const corners = box(0.30, 0, -0.1, 0.075, 0.095, 0.085)
  for (const f of FACES) push('cam', f.map((i) => corners[i]))
  push('lens', ring([0.378, 0, -0.1], [1, 0, 0], 0.062))
  push('glint', ring([0.381, 0.012, -0.118], [1, 0, 0], 0.018))
  return parts
})()

// ───────── the view: behind and above, looking forward and down
const D = Math.PI / 180
const EL = 28 * D              // how far the viewer looks down on it
const CAM = 6.5                // viewer distance in model units: mild perspective
const FLOOR_Z = 0.6            // the floor, below the drone's centre, while it hovers
const FLOOR_R = 1.0
const W = 480
const H = 320
const SCALE = 142

const RIGHT = [0, 1, 0]
const UP = [Math.sin(EL), 0, -Math.cos(EL)]
const FWD = [Math.cos(EL), 0, Math.sin(EL)]          // into the screen

function project (p) {
  const z = dot(FWD, p)
  const k = CAM / (CAM + z)
  return [SCALE * k * dot(RIGHT, p), -SCALE * k * dot(UP, p), z, k]
}

const path = (pts, close = true) =>
  `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}${close ? 'Z' : ''}`

function scene (roll, pitch, yaw, view, lying) {
  const R = fromEuler(roll, pitch, yaw - view)
  const turned = MODEL.map((part) => ({ ...part, pts: part.pts.map((p) => mul(R, p)) }))
  // z is down: the largest is the lowest point, and that is what it lies on
  const ground = lying ? Math.max(...turned.flatMap((p) => p.pts.map((q) => q[2]))) : FLOOR_Z
  const circle = (r) => ring([0, 0, ground], [0, 0, 1], r, 72)

  // the near edge of the floor just fits; lying, drone and floor are in the middle
  const heights = (pts) => pts.map((p) => project(p)[1])
  const bottom = Math.max(...heights(circle(FLOOR_R)))
  const cy = lying ? (H - bottom - Math.min(...heights([...circle(FLOOR_R), ...turned.flatMap((p) => p.pts)]))) / 2 : H - 6 - bottom
  const draw = (pts, close) => path(pts.map((p) => { const [x, y] = project(p); return [W / 2 + x, cy + y] }), close)

  // north, east … as seen by the viewer, who faces the heading `view`
  const at = (heading, r) => [Math.cos((heading - view) * D) * r, Math.sin((heading - view) * D) * r, ground]
  const mean = (list) => list.reduce((m, v) => m + v, 0) / list.length
  return {
    floor: draw(circle(FLOOR_R)),
    rings: [0.36, 0.7].map((r) => draw(circle(r * FLOOR_R))),
    spokes: Array.from({ length: 12 }, (_, i) => ({ main: i % 3 === 0, d: draw([at(i * 30, FLOOR_R * 0.36), at(i * 30, FLOOR_R)], false) })),
    // props and body dropped straight down onto the floor
    shadow: turned.filter((p) => p.cls === 'prop' || p.cls === 'body').map((p) => draw(p.pts.map((v) => [v[0], v[1], ground]))),
    pieces: turned.map((p) => {
      const seen = p.pts.map(project)
      return { cls: p.cls, d: draw(p.pts, p.pts.length > 2), depth: mean(seen.map((v) => v[2])), near: mean(seen.map((v) => v[3])) }
    }).sort((a, b) => b.depth - a.depth),            // far first, near last
  }
}

/** Angles in degrees; `view` is the heading the viewer faces. */
export default function PlainDrone ({ roll, pitch, yaw = 0, view, lying = false, armed = false }) {
  const it = useMemo(() => scene(roll, pitch, yaw, view, lying), [roll, pitch, yaw, view, lying])
  return (
    <svg viewBox={lying ? `${W / 2 - 165} -5 330 330` : `0 0 ${W} ${H}`} className={s.svg} aria-hidden>
      <path className={s.floor} d={it.floor} />
      {it.rings.map((d, i) => <path key={i} className={s.ring} d={d} />)}
      {it.spokes.map((x, i) => <path key={i} className={x.main ? s.spokeMain : s.spoke} d={x.d} />)}
      {it.shadow.map((d, i) => <path key={i} className={s.shadow} d={d} />)}
      {it.pieces.map((p, i) => (
        <path key={i} d={p.d} className={`${s[p.cls]} ${armed && p.cls === 'prop' ? s.spin : ''}`}
          style={p.cls.startsWith('arm') ? { strokeWidth: 11 * p.near } : undefined} />
      ))}
    </svg>
  )
}
