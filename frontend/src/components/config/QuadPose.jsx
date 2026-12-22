import { useMemo } from 'react'
import { ATTITUDES, fromEuler, mul } from '../../lib/rotations'
import styles from './QuadPose.module.css'
import { tr } from '../../i18n'

// A 3.5" FPV quad, drawn here, in each of the attitudes an accelerometer
// calibration asks for.
//
// All six come from one model of one drone, turned by the rotation the pose
// actually is and projected the same way every time. Six hand-drawn pictures
// would drift from each other and from the maths; this cannot, because the
// pose *is* the rotation — the same fromEuler the orientation detector uses.
//
// The model is in ArduPilot's body frame: x forward, y right, z down. The
// drone is rotated, then dropped onto the ground so whatever ends up lowest
// is what it rests on, which is what makes "on its left side" look like a
// drone lying on its left side rather than a drone drawn at an angle.
//
// Three cues carry the meaning: the camera standing proud at the front, the
// two front arms in a warm colour against the two rear ones, and the ground.

// ───────── the drone, in body frame (x forward, y right, z down)
const ARM = 0.46          // centre to motor
const HUB = 0.13          // where an arm leaves the body
const PROP_R = 0.34
const MOTOR_H = 0.10
const PLATE = 0.055       // half the thickness of the body stack

const MOTORS = [
  { id: 'fr', x: ARM, y: ARM, front: true },
  { id: 'fl', x: ARM, y: -ARM, front: true },
  { id: 'rr', x: -ARM, y: ARM, front: false },
  { id: 'rl', x: -ARM, y: -ARM, front: false },
]

// ───────── small vector helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// ───────── the view
//
// Azimuth turns the drone on the page, elevation looks down on it. Both are
// fixed, so every pose is seen from the same seat.
const AZ = (-28 * Math.PI) / 180
const EL = (24 * Math.PI) / 180

// Body frame to the viewer's frame: east is body y, up is -z, north is x.
// right and up are the screen axes; forward is what sorts near from far.
const RIGHT = [-Math.sin(AZ), Math.cos(AZ), 0]                 // ·(x, y, z)
const UP = [
  -Math.cos(AZ) * Math.sin(EL),
  -Math.sin(AZ) * Math.sin(EL),
  -Math.cos(EL),
]
const FWD = cross(RIGHT, UP)

const project = (p) => [dot(RIGHT, p), -dot(UP, p)]   // SVG y grows downward
const depth = (p) => dot(FWD, p)

/** A circle of radius r centred at c, lying in the plane with normal n. */
function ring (c, n, r, steps = 36) {
  // any vector not parallel to n gives a first axis
  const seed = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  let u = cross(n, seed)
  const ul = Math.hypot(...u) || 1
  u = [u[0] / ul, u[1] / ul, u[2] / ul]
  const v = cross(n, u)
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    const cs = Math.cos(a) * r; const sn = Math.sin(a) * r
    return [c[0] + u[0] * cs + v[0] * sn,
      c[1] + u[1] * cs + v[1] * sn,
      c[2] + u[2] * cs + v[2] * sn]
  })
}

const box = (cx, cy, cz, hx, hy, hz) => [
  [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
  [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
  [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
  [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
]
const FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6],
  [1, 2, 6, 5], [3, 0, 4, 7]]

/** The whole drone as a list of drawable pieces, before any rotation. */
function build () {
  const parts = []
  const push = (kind, pts, cls, extra) =>
    parts.push({ kind, pts, cls, ...extra })

  // body: two plates with a stack between them
  for (const z of [-PLATE, PLATE]) {
    push('poly', [
      [0.26, 0, z], [0.17, 0.2, z], [-0.17, 0.2, z],
      [-0.26, 0, z], [-0.17, -0.2, z], [0.17, -0.2, z],
    ], z < 0 ? 'bodyTop' : 'body')
  }
  push('poly', [[0.17, 0.2, -PLATE], [-0.17, 0.2, -PLATE],
    [-0.17, 0.2, PLATE], [0.17, 0.2, PLATE]], 'bodySide')
  push('poly', [[0.17, -0.2, -PLATE], [-0.17, -0.2, -PLATE],
    [-0.17, -0.2, PLATE], [0.17, -0.2, PLATE]], 'bodySide')

  // the flight controller, a small lit board inside the stack
  push('poly', [[0.1, 0.12, -PLATE - 0.005], [-0.1, 0.12, -PLATE - 0.005],
    [-0.1, -0.12, -PLATE - 0.005], [0.1, -0.12, -PLATE - 0.005]], 'fcBoard')

  for (const m of MOTORS) {
    const sx = Math.sign(m.x) * HUB; const sy = Math.sign(m.y) * HUB
    push('arm', [[sx, sy, 0], [m.x, m.y, 0]],
      m.front ? 'armFront' : 'armRear')
    // the motor can: a short tube standing up off the arm
    push('poly', [[m.x - 0.09, m.y, 0], [m.x + 0.09, m.y, 0],
      [m.x + 0.09, m.y, -MOTOR_H], [m.x - 0.09, m.y, -MOTOR_H]],
    m.front ? 'motorFront' : 'motorRear')
    push('ring', ring([m.x, m.y, -MOTOR_H - 0.01], [0, 0, 1], PROP_R), 'prop')
    push('ring', ring([m.x, m.y, -MOTOR_H - 0.02], [0, 0, 1], 0.075),
      m.front ? 'hubFront' : 'hubRear')
  }

  // the camera: a block standing at the front, lens facing forward and a
  // little up, the way an FPV camera is mounted
  const cb = box(0.30, 0, -0.1, 0.075, 0.095, 0.085)
  for (const f of FACES) push('poly', f.map((i) => cb[i]), 'cam')
  push('ring', ring([0.378, 0, -0.1], [1, 0, 0], 0.062), 'lens')
  push('ring', ring([0.381, 0.012, -0.118], [1, 0, 0], 0.018), 'glint')
  return parts
}

// shared with the Status tab's live drone, which turns the same model by the
// attitude the flight controller reports
export const MODEL = build()

// ───────── poses, as the rotation each one is
//
// Taken from ATTITUDES in lib/rotations.js rather than kept here, so the
// drawing and the detector read the same table. The first build of this page
// kept its own copy, got the sign of the pitch backwards, and drew nose up
// for nose down and the other way round — which told the operator to hold the
// drone the opposite way to the one the flight controller was waiting for.
// test_rotations.mjs now checks each pose's rotation against its own `down`
// vector, so the two cannot disagree again.
const POSE_ROT = Object.fromEntries(
  Object.entries(ATTITUDES).map(([id, a]) => [id, a.rot]))
POSE_ROT.inverted = ATTITUDES.back.rot          // an older name for the same

export const POSE_TITLE = {
  level: 'Level, right way up',
  left: 'On its left side',
  right: 'On its right side',
  nose_down: 'Nose down',
  nose_up: 'Nose up',
  back: 'Upside down, on its back',
  inverted: 'Upside down, on its back',
}

export const POSE_HOW = {
  level: 'Flat on the bench, camera facing away from you, props clear of the edge.',
  left: 'Lay it on its left-hand arms, nose still pointing the same way.',
  right: 'Lay it on its right-hand arms, nose still pointing the same way.',
  nose_down: 'Stand it on the camera end, tail straight up.',
  nose_up: 'Stand it on the tail end, camera straight up.',
  back: 'Turn it fully over so it rests on the tops of its motors.',
  inverted: 'Turn it fully over so it rests on the tops of its motors.',
}

const VB = 220
const MARGIN = 14
const FLOOR = 1.0           // half-width of the patch of ground drawn

function turnAndDrop (pose) {
  const [r, p, y] = POSE_ROT[pose] || POSE_ROT.level
  const R = fromEuler(r, p, y)
  const turned = MODEL.map((part) => ({
    ...part, pts: part.pts.map((q) => mul(R, q)),
  }))
  // drop it onto the ground: z is down, so the largest z is the lowest point
  let low = -Infinity
  for (const part of turned) for (const q of part.pts) low = Math.max(low, q[2])
  return turned.map((part) => ({
    ...part, pts: part.pts.map((q) => [q[0], q[1], q[2] - low]),
  }))
}

// One scale for every pose, so the drone does not change size as the wizard
// steps through the six positions. Taken from whichever pose is widest.
const SCALE = (() => {
  let span = 0
  for (const pose of Object.keys(POSE_ROT)) {
    const pts = turnAndDrop(pose).flatMap((part) => part.pts)
      .concat([[-FLOOR, -FLOOR, 0], [FLOOR, -FLOOR, 0],
        [FLOOR, FLOOR, 0], [-FLOOR, FLOOR, 0]])
      .map(project)
    const xs = pts.map((q) => q[0]); const ys = pts.map((q) => q[1])
    span = Math.max(span, Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys))
  }
  return (VB - MARGIN * 2) / span
})()

function layout (pose) {
  const flat = turnAndDrop(pose)

  // where it touches down, so the shadow sits under the parts that rest on
  // the ground rather than under the whole outline
  const contact = flat.flatMap((part) => part.pts).filter((q) => q[2] > -0.12)
  const cx = contact.reduce((m, q) => m + q[0], 0) / (contact.length || 1)
  const cy = contact.reduce((m, q) => m + q[1], 0) / (contact.length || 1)
  // an ellipse that hugs what is actually touching down, rather than a disc
  // the size of the whole drone
  const rx = Math.max(0.22, contact.reduce(
    (m, q) => Math.max(m, Math.abs(q[0] - cx)), 0) * 1.12)
  const ry = Math.max(0.22, contact.reduce(
    (m, q) => Math.max(m, Math.abs(q[1] - cy)), 0) * 1.12)
  const shadow = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0]
  })

  // a patch of ground under the drone: an outline with a grid
  const floor = [[cx - FLOOR, cy - FLOOR, 0], [cx + FLOOR, cy - FLOOR, 0],
    [cx + FLOOR, cy + FLOOR, 0], [cx - FLOOR, cy + FLOOR, 0]]
  const grid = []
  for (let i = -3; i <= 3; i++) {
    const t = (i / 3) * FLOOR
    grid.push([[cx - FLOOR, cy + t, 0], [cx + FLOOR, cy + t, 0]])
    grid.push([[cx + t, cy - FLOOR, 0], [cx + t, cy + FLOOR, 0]])
  }

  const body = flat.flatMap((part) => part.pts).concat(floor).map(project)
  const xs = body.map((q) => q[0]); const ys = body.map((q) => q[1])
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2
  const to = (q) => {
    const [a, b] = project(q)
    return [(a - midX) * SCALE + VB / 2, (b - midY) * SCALE + VB / 2]
  }

  const pieces = flat
    .map((part) => ({
      ...part,
      d: part.pts.reduce((m, q) => m + depth(q), 0) / part.pts.length,
      screen: part.pts.map(to),
    }))
    .sort((a, b) => b.d - a.d)          // far first, near last

  return {
    pieces,
    floor: floor.map(to),
    grid: grid.map((g) => g.map(to)),
    shadow: shadow.map(to),
  }
}

/**
 * The drone in one attitude.
 *
 * `pose` is the position's name as ArduPilot asks for it: level, left, right,
 * nose_down, nose_up, back.
 */
export default function QuadPose ({ pose, size = 180, dim = false,
  label = false }) {
  const { pieces, floor, grid, shadow } = useMemo(() => layout(pose), [pose])
  const path = (pts) => `M${pts.map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join('L')}Z`

  return (
    <figure className={`${styles.wrap} ${dim ? styles.dim : ''}`}
      style={{ '--qp-size': `${size}px` }}>
      <svg viewBox={`0 0 ${VB} ${VB}`} className={styles.svg}
        role="img" aria-label={tr(POSE_TITLE[pose]) || pose}>
        <defs>
          <clipPath id={`qp-floor-${pose}`}><path d={path(floor)} /></clipPath>
        </defs>
        <path className={styles.floor} d={path(floor)} />
        <g className={styles.grid} clipPath={`url(#qp-floor-${pose})`}>
          {grid.map((g, i) => (
            <line key={i} x1={g[0][0]} y1={g[0][1]} x2={g[1][0]} y2={g[1][1]} />
          ))}
        </g>
        <path className={styles.shadow} d={path(shadow)} />
        {pieces.map((part, i) => (
          part.kind === 'arm'
            ? <line key={i} className={styles[part.cls]}
                x1={part.screen[0][0]} y1={part.screen[0][1]}
                x2={part.screen[1][0]} y2={part.screen[1][1]} />
            : <path key={i} className={styles[part.cls]} d={path(part.screen)} />
        ))}
      </svg>
      {label && <figcaption>{tr(POSE_TITLE[pose]) || pose}</figcaption>}
    </figure>
  )
}
