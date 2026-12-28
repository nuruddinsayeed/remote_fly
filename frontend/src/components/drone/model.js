// The drone of the Status tab and of the calibrations, modelled here in code:
// a carbon frame, a canopy with one camera eye, four motors with three-bladed
// props.
//
// Millimetres, in the viewer's axes: x right, y up, the nose towards −z. Flat
// parts are drawn as seen from above with the nose up and then given a
// thickness; round ones are turned on a lathe; the canopy is one curved
// surface, and the panels on it are patches of the same surface.
//
// Which end is the front has to be seen at a glance, from every side: blue
// props and lights are in front, with the visor and the eye; red ones behind,
// with the light bar and two thick antennas.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Path, RepeatWrapping,
  RingGeometry, SRGBColorSpace, Shape, TorusGeometry, Vector2,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const MOTOR = 84                 // from the centre to a motor, along x and along z
const PROP_R = 60
const PROP_Y = 22                // the height of the props
const DECK = 5                   // the top of the frame, where the canopy sits
const NOSE = -88
const TAIL = 74

// ───────────── shapes
const clamp = (x) => Math.min(1, Math.max(0, x))

/** A smooth curve through [x, y] points that does not swing past them. */
function curve (pts) {
  const rise = pts.slice(1).map(([x, y], i) => (y - pts[i][1]) / (x - pts[i][0]))
  const slope = pts.map((_, i) => {
    const [a, b] = [rise[i - 1] ?? rise[0], rise[i] ?? rise[rise.length - 1]]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (x) => {
    let i = 0
    while (i < pts.length - 2 && x > pts[i + 1][0]) i++
    const [[x0, y0], [x1, y1]] = [pts[i], pts[i + 1]]
    const h = x1 - x0
    const t = clamp((x - x0) / h)
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t)
      + h * (slope[i] * t * (1 - t) ** 2 - slope[i + 1] * t * t * (1 - t))
  }
}

/** The outline through these corners, each rounded off. */
function outline (corners, radius, Kind = Shape) {
  const path = new Kind()
  corners.forEach((c, i) => {
    const before = corners.at(i - 1)
    const after = corners[(i + 1) % corners.length]
    const toward = (p) => {
      const d = Math.hypot(p[0] - c[0], p[1] - c[1])
      const k = Math.min(radius, d / 2) / d
      return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]
    }
    const [a, b] = [toward(before), toward(after)]
    if (i) path.lineTo(...a)
    else path.moveTo(...a)
    path.quadraticCurveTo(...c, ...b)
  })
  path.closePath()
  return path
}

const mirrored = (half) => [...half, ...half.map(([x, y]) => [-x, y]).reverse()]

/** A flat part with its edges broken, from height y0 to y1. */
function plate (shape, y0, y1, edge = 0.6) {
  const g = new ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * edge, bevelSize: edge, bevelThickness: edge, bevelOffset: -edge,
    bevelSegments: 2, curveSegments: 20 })
  g.rotateX(-Math.PI / 2)
  g.translate(0, y0 + edge, 0)
  return g
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (v) => {
  const l = Math.hypot(...v) || 1
  return v.map((x) => x / l)
}

const lathe = (profile, steps = 40) => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), steps)

/** A curved surface at(u, v), both 0 to 1, as `nu` by `nv` patches. Raised by
    `lift` it gets an edge all round, like a panel that is set on. */
function skin (at, nu, nv, lift = 0) {
  const pos = []; const nor = []; const uv = []; const idx = []
  const E = 1e-3
  const row = nv + 1
  const point = (u, v) => {
    const i = Math.min(1 - 2 * E, Math.max(2 * E, u))          // where it closes to a point there is no slope
    const [a, b] = [at(i + E, v), at(i - E, v)]
    const [c, d] = [at(i, Math.min(1, v + E)), at(i, Math.max(0, v - E))]
    const [p, q] = [a.map((x, i) => x - b[i]), c.map((x, i) => x - d[i])]
    return [at(u, v), unit(cross(q, p))]
  }
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const [p, n] = point(i / nu, j / nv)
      pos.push(...p.map((x, k) => x + n[k] * lift)); nor.push(...n); uv.push(1 - j / nv, 1 - i / nu)
      if (i && j) {
        const k = i * row + j
        idx.push(k - row - 1, k, k - 1, k - row - 1, k - row, k)
      }
    }
  }
  if (lift > 0) {
    const rim = [...Array.from({ length: nv }, (_, j) => j), ...Array.from({ length: nu }, (_, i) => i * row + nv),
      ...Array.from({ length: nv }, (_, j) => nu * row + nv - j), ...Array.from({ length: nu }, (_, i) => (nu - i) * row)]
    const first = pos.length / 3
    const read = (list, k) => list.slice(k * 3, k * 3 + 3)
    rim.forEach((k, i) => {
      const [p, n] = [read(pos, k), read(nor, k)]
      const [before, after] = [rim.at(i - 1), rim[(i + 1) % rim.length]].map((x) => read(pos, x))
      const side = unit(cross(after.map((x, a) => x - before[a]), n))
      for (const down of [0, lift * 1.6]) {
        pos.push(...p.map((x, a) => x - n[a] * down)); nor.push(...side); uv.push(uv[k * 2], uv[k * 2 + 1])
      }
      const [a, b] = [first + i * 2, first + ((i + 1) % rim.length) * 2]
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    })
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

// ───────────── the canopy, from nose (s 0) to tail (1) and right (t 0) over the top to left (1)
const halfWidth = curve([[0, 17], [0.12, 21.5], [0.3, 27.5], [0.48, 30], [0.72, 26.5], [0.9, 20], [1, 16]])
const height = curve([[0, 19], [0.12, 24], [0.3, 30], [0.45, 32], [0.7, 27], [0.9, 18.5], [1, 14]])
const boxy = curve([[0, 2.3], [0.3, 2.9], [0.7, 3], [1, 2.5]])
const rounded = (x) => (1 - (1 - clamp(x)) ** 2.6) ** (1 / 2.6)
function canopy (s, t) {
  const end = Math.min(rounded(s / 0.13), rounded((1 - s) / 0.1))
  const a = Math.PI * t
  const [c, k] = [Math.cos(a), Math.sin(a)]
  const p = 2 / boxy(s)
  return [halfWidth(s) * (0.35 + 0.65 * end) * end ** 0.4 * Math.sign(c) * Math.abs(c) ** p,
    DECK + height(s) * end * Math.abs(k) ** p, NOSE + (TAIL - NOSE) * s]
}
/** The t that is this far to the right: 1 at the right edge, −1 at the left. */
const across = (s, x) => Math.acos(Math.sign(x) * Math.abs(x) ** (boxy(s) / 2)) / Math.PI
/** A patch of it: where(u, v) gives [s, t]. */
const panel = (where, nu, nv, lift) => skin((u, v) => canopy(...where(u, v)), nu, nv, lift)
/** Between two s and two t, with round corners. */
const between = (s0, s1, t0, t1, round = 6) => (u, v) => {
  const x = -Math.cos(Math.PI * u)                 // closer steps at the ends, where it turns
  const narrow = (1 - Math.abs(x) ** round * 0.9995) ** (1 / round)
  return [(s0 + s1) / 2 + ((s1 - s0) / 2) * x, (t0 + t1) / 2 + (t1 - t0) * (v - 0.5) * narrow]
}

// ───────────── a propeller blade, along +x, for a prop that turns to the left (seen from above)
function blade () {
  const chord = curve([[0, 8], [0.12, 10.4], [0.26, 13.4], [0.42, 15.2], [0.58, 14.8], [0.74, 13], [0.88, 10], [0.96, 6.6], [1, 1.6]])
  const back = curve([[0, 0], [0.3, -0.5], [0.55, -0.1], [0.78, 1.6], [0.92, 4], [1, 6.4]])
  const thick = curve([[0, 2.6], [0.3, 1.8], [1, 0.7]])
  const N = 12                   // points along the chord, above and again below
  return skin((u, v) => {
    const r = 5 + (PROP_R - 5) * u
    const pitch = Math.min(0.62, Math.atan(100 / (2 * Math.PI * r)))
    const top = v < 0.5
    const x = top ? 1 - v * 2 : v * 2 - 1                      // from the leading edge (1) to the trailing edge and back
    const bulge = Math.sqrt(Math.max(0, 4 * x * (1 - x)))
    const y = 0.055 * chord(u) * 4 * x * (1 - x) + (top ? 0.5 : -0.5) * thick(u) * bulge
    const along = (x - 0.62) * chord(u) - back(u)
    return [r, along * Math.sin(pitch) + y * Math.cos(pitch), -(along * Math.cos(pitch) - y * Math.sin(pitch))]
  }, 34, N * 2)
}

// ───────────── pictures on surfaces
function picture (w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Carbon fibre: threads over two and under two. */
function weave () {
  const t = picture(64, 64, (g) => {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const over = (i + j) % 4 < 2
        const [x, y] = [i * 16, j * 16]
        const shade = over ? g.createLinearGradient(x, y, x + 16, y) : g.createLinearGradient(x, y, x, y + 16)
        const [edge, middle] = over ? ['#5d646d', '#8b939d'] : ['#3b4148', '#575e67']
        shade.addColorStop(0, edge); shade.addColorStop(0.5, middle); shade.addColorStop(1, edge)
        g.fillStyle = shade
        g.fillRect(x, y, 16, 16)
      }
    }
  })
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(1 / 9, 1 / 9)     // four threads in 9 mm
  return t
}

/** The three blades of a turning prop, smeared. */
const smear = () => picture(256, 256, (g) => {
  const turn = g.createConicGradient(0, 128, 128)
  for (let i = 0; i < 3; i++) {
    turn.addColorStop(i / 3, 'rgba(255,255,255,0.75)')
    turn.addColorStop((i + 0.55) / 3, 'rgba(255,255,255,0.2)')
    turn.addColorStop((i + 0.999) / 3, 'rgba(255,255,255,0.1)')
  }
  g.fillStyle = turn
  g.beginPath(); g.arc(128, 128, 127, 0, 7); g.fill()
  const out = g.createRadialGradient(128, 128, 20, 128, 128, 128)
  out.addColorStop(0, 'rgba(0,0,0,0.75)'); out.addColorStop(0.35, 'rgba(0,0,0,0.1)')
  out.addColorStop(0.9, 'rgba(0,0,0,0)'); out.addColorStop(1, 'rgba(0,0,0,0.5)')
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = out
  g.fillRect(0, 0, 256, 256)
})

const wordmark = () => picture(512, 128, (g) => {
  g.fillStyle = '#ffffff'
  g.font = '700 86px Inter, system-ui, "Segoe UI", sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText('RemoteFly', 256, 68, 490)
})

/** What is seen in the eye: rings of glass, and the blue of its coating. */
const iris = () => picture(256, 256, (g) => {
  g.fillStyle = '#04070b'
  g.fillRect(0, 0, 256, 256)
  const rings = [[126, '#0b131c'], [104, '#101c29'], [86, '#0a121b'], [70, '#17324c'], [52, '#0a1a2b'], [30, '#02050a']]
  for (const [r, c] of rings) { g.fillStyle = c; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill() }
  const coat = g.createRadialGradient(100, 92, 4, 118, 112, 96)
  coat.addColorStop(0, 'rgba(140,200,255,0.9)'); coat.addColorStop(0.25, 'rgba(70,120,235,0.45)')
  coat.addColorStop(0.7, 'rgba(110,60,200,0.18)'); coat.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = coat
  g.fillRect(0, 0, 256, 256)
})

// ───────────── what it is made of
const LOOKS = {
  dark: { shell: '#bcc7d3', hatch: '#2a323c', carbon: '#98a3b0', metal: '#4a545f', bell: '#66717d', front: '#3590da', rear: '#c93a36', cap: '#f1f4f7' },
  light: { shell: '#33404f', hatch: '#1d252e', carbon: '#6c7681', metal: '#3a434d', bell: '#4b5662', front: '#2f8fd8', rear: '#c42b29', cap: '#14181d' },
}
const BLUE = '#2d89cc'           // the logo's

function materials () {
  const carbon = weave()
  const plain = (o) => new MeshStandardMaterial(o)
  return {
    shell: new MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.08, clearcoat: 0.7, clearcoatRoughness: 0.22 }),
    hatch: new MeshPhysicalMaterial({ roughness: 0.46, metalness: 0.1, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
    carbon: new MeshPhysicalMaterial({ map: carbon, roughness: 0.5, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
    visor: new MeshPhysicalMaterial({ color: '#05080c', roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }),
    rubber: plain({ color: '#14181d', roughness: 0.85 }),
    cap: new MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    metal: plain({ roughness: 0.42, metalness: 0.85 }),
    bell: plain({ roughness: 0.34, metalness: 0.9 }),
    steel: plain({ color: '#c9d2dc', roughness: 0.28, metalness: 1 }),
    copper: plain({ color: '#c0713a', roughness: 0.4, metalness: 0.85 }),
    blue: plain({ color: BLUE, roughness: 0.32, metalness: 0.55 }),
    name: plain({ map: wordmark(), color: '#e6eef6', roughness: 0.5, transparent: true, depthWrite: false }),
    glass: new MeshPhysicalMaterial({ map: iris(), roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 }),
    lightFront: plain({ color: '#06121c', emissive: '#58b8ff', emissiveIntensity: 1.15 }),
    lightRear: plain({ color: '#1c0304', emissive: '#ff1414', emissiveIntensity: 0.95 }),
    propFront: new MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15, transparent: true, side: DoubleSide }),
    propRear: new MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15, transparent: true, side: DoubleSide }),
    smearFront: new MeshBasicMaterial({ map: smear(), transparent: true, depthWrite: false, side: DoubleSide }),
    smearRear: new MeshBasicMaterial({ map: smear(), transparent: true, depthWrite: false, side: DoubleSide }),
  }
}

// ───────────── the parts
// left: seen from above it turns to the left, as ArduPilot's X frame has it.
// rest: how the prop stands. Each has a blade that reaches out to another side
// (front, back, left, right), and that is what the drone lies on.
const CORNERS = [
  { x: 1, z: -1, front: true, left: true, rest: 1.674 }, { x: -1, z: 1, front: false, left: true, rest: 0.627 },
  { x: -1, z: -1, front: true, left: false, rest: 1.991 }, { x: 1, z: 1, front: false, left: false, rest: 0.944 },
]
const ring = (n, make) => Array.from({ length: n }, (_, i) => make().rotateY((i / n) * Math.PI * 2))

function frame (m) {
  const reach = MOTOR * Math.SQRT2
  // an arm, along +x, with a slot for its light and a round end for the motor
  const arm = new Shape()
  arm.moveTo(12, -9.5)
  arm.bezierCurveTo(50, -8, 80, -6.6, 97, -6.8)
  arm.bezierCurveTo(102, -7, 103.5, -10, 107, -11.8)
  arm.absarc(reach, 0, 16, -2.4, 2.4)
  arm.bezierCurveTo(103.5, 10, 102, 7, 97, 6.8)
  arm.bezierCurveTo(80, 6.6, 50, 8, 12, 9.5)
  arm.closePath()
  const slot = [[69, -1.9], [94, -1.9], [94, 1.9], [69, 1.9]]
  arm.holes.push(outline(slot, 1.8, Path))
  const one = plate(arm, -3, 2.6, 0.8)
  const strip = plate(outline(slot, 1.8), -2.4, 1.9, 0.2)
  const at = (g, c) => g.clone().rotateY(Math.atan2(-c.z, c.x))

  const deck = outline(mirrored([[13, 86], [21, 74], [29, 46], [39, 38], [47, 27], [39, 13], [36, 0], [39, -13], [47, -27], [39, -38],
    [28, -46], [20, -66], [12, -76]]), 7)
  const belly = outline(mirrored([[11, 70], [20, 58], [36, 32], [40, 22], [33, 8], [33, -8], [40, -22], [36, -32], [20, -56], [11, -64]]), 7)
  const bolts = [[36, 27], [-36, 27], [36, -27], [-36, -27], [31, 40], [-31, 40], [30.5, -41], [-30.5, -41]]
  return [
    [mergeGeometries([...CORNERS.map((c) => at(one, c)), plate(deck, 2.6, DECK), plate(belly, -5.4, -3)]), m.carbon],
    [mergeGeometries(CORNERS.filter((c) => c.front).map((c) => at(strip, c))), m.lightFront],
    [mergeGeometries(CORNERS.filter((c) => !c.front).map((c) => at(strip, c))), m.lightRear],
    [mergeGeometries(bolts.map(([x, z]) => lathe([[2.6, 0], [2.4, 1.1], [1.7, 1.6], [1.1, 1.5], [1, 0.4], [0, 0.4]], 18).translate(x, DECK, z))), m.steel],
    [mergeGeometries(CORNERS.map((c) => lathe([[0, -21], [2.6, -21], [3.4, -20], [3.6, -17], [4.6, -4], [6.5, -2.6]], 20)
      .translate(c.x * MOTOR, 0, c.z * MOTOR))), m.rubber],
    // what looks down: the flow sensor and the rangefinder
    [mergeGeometries([new BoxGeometry(22, 4, 15).translate(0, -7.4, -8), ...[-5.5, 5.5].map((x) =>
      new CylinderGeometry(3, 3, 1.4, 24).translate(x, -10, -8))]), m.visor],
  ]
}

function body (m) {
  const chevron = (s) => (u, v) => [s + u * 0.034 + Math.abs(v - 0.5) * 0.11, 0.5 + (v - 0.5) * 0.19]
  const vent = (s, left) => (u, v) => {
    const up = left ? 1 - v : v
    const t = 0.075 + up * 0.12
    return [s + u * 0.016 + up * 0.03, left ? 1 - t : t]
  }
  const facing = (g) => g.rotateX(-Math.PI / 2).rotateX(-0.1).translate(0, 18, NOSE + 5)
  return [
    [skin(canopy, 72, 56), m.shell],
    [panel(between(0.012, 0.215, 0.12, 0.88, 5), 30, 48, 0.35), m.visor],
    [panel(between(0.44, 0.845, 0.24, 0.76, 9), 34, 30, 0.7), m.hatch],
    [panel((u, v) => [0.645 + u * 0.075, across(0.68, 0.57 * (1 - 2 * v))], 6, 24, 0.85), m.name],
    [mergeGeometries([0.262, 0.322].map((s) => panel(chevron(s), 6, 24, 0.3))), m.blue],
    [mergeGeometries([0, 1].flatMap((side) => [0.5, 0.545, 0.59, 0.635].map((s) => panel(vent(s, side), 3, 8, 0.12)))), m.visor],
    [panel(between(0.885, 0.975, 0.17, 0.83, 5), 14, 40, 0.3), m.visor],
    [panel(between(0.921, 0.937, 0.225, 0.775, 5), 8, 40, 0.6), m.lightRear],
    [facing(lathe([[0, -9], [9, -9], [13, -5.5], [14, -3], [14, 4.4], [13.4, 5.6], [12.8, 5.8], [12.2, 5.4], [12.2, 1]], 56)), m.bell],
    [facing(new TorusGeometry(11.6, 0.65, 10, 64).rotateX(Math.PI / 2).translate(0, 4.2, 0)), m.lightFront],
    [facing(skin((u, v) => {     // the eye's glass, with its picture seen from the front
      const [r, a] = [11 * (1 - u) + 0.01, -v * Math.PI * 2]
      return [r * Math.cos(a), 1.6 + Math.sqrt(16 ** 2 - r * r) - Math.sqrt(16 ** 2 - 11 ** 2), r * Math.sin(a)]
    }, 10, 48)), m.glass],
  ]
}

/** The two antennas of the tail, with the thick caps that video antennas have.
    Turned about its x axis, the group folds them back. */
function antennas (m) {
  const both = (profile) => mergeGeometries([1, -1].map((x) => lathe(profile, 48).rotateZ(x * -0.46).rotateX(0.42).translate(x * 9, 0, 0)))
  const g = new Group()
  g.position.set(0, 13, 64)
  g.add(mesh([both([[1.6, 0], [1.6, 24], [2.1, 24.3], [2.1, 30], [0, 30]]), m.rubber]),
    mesh([both([[0, 29], [3, 29], [3.1, 29.4], [3.1, 33.4], [3.6, 34.2], [9.8, 36.4], [11.2, 37.4], [11.7, 38.8], [11.6, 40.2], [11.3, 40.4], [11.4, 40.8],
      [10, 47.2], [9.6, 48.2], [8.6, 48.8], [5, 49.3], [0, 49.4]]), m.cap]))
  return g
}

/** A motor and its prop. What turns is a group of its own. */
function motor (m, front, left, bladeGeometry) {
  const still = [
    [lathe([[0, 0], [14, 0], [14.4, 0.5], [14.4, 1.8], [13.4, 2.8], [0, 2.8]]), m.metal],
    [mergeGeometries(ring(12, () => new BoxGeometry(4.6, 5.6, 3.7).translate(9.6, 5.6, 0))), m.copper],
    [lathe([[7.6, 2.8], [7.6, 9]]), m.metal],
  ]
  const top = new Shape().absarc(0, 0, 14.4, 0, Math.PI * 2)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const hole = new Path()
    hole.absarc(0, 0, 11.7, a + 0.13, a + 0.88)
    hole.absarc(0, 0, 6.6, a + 0.74, a + 0.27, true)
    hole.closePath()
    top.holes.push(hole)
  }
  const turning = [
    [lathe([[13, 14], [13, 4.6], [13.6, 4.2], [14.6, 4.2], [15, 4.7], [15, 6], [14.7, 6.3], [14.7, 7], [15, 7.3], [15, 13.4], [14.2, 14.6], [13, 14.6]], 56), m.bell],
    [plate(top, 13, 14.8, 0.3), m.bell],
    [lathe([[5.4, 14.6], [5.4, 16.6], [0, 16.6]], 24), m.steel],
    [lathe([[0, 23], [4.4, 23], [4.4, 25.6], [3.6, 27.2], [2.4, 27.2], [2.4, 28.4], [1.8, 29], [0, 29]], 6), front ? m.blue : m.steel],
  ]
  const prop = mergeGeometries([lathe([[0, 16.6], [6.6, 16.6], [7, 17.2], [7, 22.4], [6.3, 23], [0, 23]], 32).toNonIndexed(),
    ...ring(3, () => bladeGeometry.clone().translate(0, PROP_Y - 2.6, 0)).map((g) => g.toNonIndexed())])
  if (!left) {                   // its mirror image, and the faces the right way round again
    prop.scale(-1, 1, 1)
    for (const a of Object.values(prop.attributes)) {
      const v = a.array
      for (let i = 0; i < v.length; i += a.itemSize * 3) {
        for (let k = 0; k < a.itemSize; k++) [v[i + k], v[i + a.itemSize + k]] = [v[i + a.itemSize + k], v[i + k]]
      }
    }
  }
  const blades = mesh([prop, front ? m.propFront : m.propRear])
  const g = new Group()
  const spin = new Group()
  g.add(...still.map(mesh), spin)
  spin.add(...turning.map(mesh), blades)
  const disc = new Mesh(new RingGeometry(7, PROP_R, 64, 1).rotateX(-Math.PI / 2).translate(0, PROP_Y - 2.6, 0), front ? m.smearFront : m.smearRear)
  if (!left) disc.scale.x = -1
  disc.visible = false
  spin.add(disc)
  return { group: g, spin, disc, prop: blades, way: left ? 1 : -1 }
}

function mesh ([geometry, material]) {
  const o = new Mesh(geometry, material)
  o.castShadow = o.receiveShadow = true
  return o
}

/** What it can touch the floor with: the feet, the props, the top of the canopy
    and the caps of the antennas, which reach `edge` further when they stand on
    edge. The antennas give way (`soft`). */
export const TOUCHES = [
  ...CORNERS.map(({ x, z }) => ({ at: [x * MOTOR, -21, z * MOTOR], edge: 2.6 })),
  ...CORNERS.map(({ x, z }) => ({ at: [x * MOTOR, PROP_Y, z * MOTOR], edge: PROP_R })),
  { at: [0, 37.6, -15], edge: 0 },
  ...[-30, 30].map((x) => ({ at: [x, 57, 82], edge: 12, soft: true })),
]

/** The whole drone: `body` is turned by its attitude, `motors` spin. */
export function buildDrone () {
  const m = materials()
  const bodyGroup = new Group()
  const tail = antennas(m)
  bodyGroup.add(...[...frame(m), ...body(m)].map(mesh), tail)
  const wing = blade()
  const motors = CORNERS.map((c) => {
    const one = motor(m, c.front, c.left, wing)
    one.group.position.set(c.x * MOTOR, 2.6, c.z * MOTOR)
    bodyGroup.add(one.group)
    return one
  })
  /** As it is put away: the props at rest, and the antennas folded back (0 to 1). */
  const park = (fold = 0) => {
    motors.forEach((one, i) => { one.spin.rotation.y = CORNERS[i].rest })
    tail.rotation.x = fold * 0.98
  }
  const dress = (theme) => {
    const look = LOOKS[theme] || LOOKS.dark
    m.shell.color.set(look.shell); m.hatch.color.set(look.hatch); m.carbon.color.set(look.carbon)
    m.metal.color.set(look.metal); m.bell.color.set(look.bell); m.cap.color.set(look.cap)
    for (const [prop, haze, color] of [[m.propFront, m.smearFront, look.front], [m.propRear, m.smearRear, look.rear]]) {
      prop.color.set(color); haze.color.set(color)
    }
  }
  /** How fast the props turn, 0 to 1: from blades to discs. */
  const blur = (x) => {
    m.propFront.opacity = m.propRear.opacity = 0.74 - 0.62 * x
    m.smearFront.opacity = m.smearRear.opacity = 0.62 * x
    motors.forEach((one) => { one.disc.visible = x > 0.02; one.prop.castShadow = one.prop.receiveShadow = x < 0.5 })
  }
  dress('dark'); blur(0); park()
  return { body: bodyGroup, motors, dress, blur, park }
}
