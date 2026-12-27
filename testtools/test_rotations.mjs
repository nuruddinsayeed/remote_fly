// lib/rotations.js, checked against matrices derived from ArduPilot's own
// Vector3::rotate() (rot_expected.json, made by gen_rotations.py), and the
// orientation detection checked by simulating a board in every one of the 44
// orientations and seeing whether the right one comes back. Then which way the
// two pictures of the Status tab turn: the drone and the horizon.
//
// Run: node test_rotations.mjs
import { readFileSync } from 'node:fs'

// Same convention as the other suites: the dashboard's root, relative to this
// file, or whatever is passed as the first argument.
const ROOT = process.argv[2] || '../drone-dashboard'
const SRC = new URL(`${ROOT}/frontend/src/lib/rotations.js`, import.meta.url).href

const {
  ROTATIONS, BY_VALUE, POSES, ATTITUDES, ATTITUDE_ORDER, fromEuler, mul,
  transpose, norm, detectOrientation, angleBetween, TIE_DEG, bodyAxes,
} = await import(SRC)
const { horizonLine, heading, number } = await import(
  new URL(`${ROOT}/frontend/src/components/status/horizon.js`, import.meta.url).href)

const expected = JSON.parse(readFileSync(
  new URL('rot_expected.json', import.meta.url), 'utf8'))

let ok = 0; let fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { ok++; console.log(`  ok   ${name}`) } else {
    fail++; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// ───────── the table itself
console.log('the rotation table')
check('all 44 rotations are present', ROTATIONS.length === 44,
  String(ROTATIONS.length))
check('values are 0..43 with no gaps',
  ROTATIONS.every((r, i) => r.value === i), 'values are not contiguous')

let worst = 0; let worstName = ''
for (const r of ROTATIONS) {
  const e = expected[r.name]
  if (!e) { check(`${r.name} is in the firmware-derived fixture`, false); continue }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const d = Math.abs(r.m[i][j] - e[i][j])
      if (d > worst) { worst = d; worstName = r.name }
    }
  }
}
check('every matrix matches ArduPilot\'s own rotate(), to 1e-9',
  worst < 1e-9, `worst was ${worst.toExponential(2)} on ${worstName}`)

// a rotation matrix: orthonormal, determinant +1
const det = (m) =>
  m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
  m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
  m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
check('every matrix is a proper rotation (det = +1)',
  ROTATIONS.every((r) => Math.abs(det(r.m) - 1) < 1e-9),
  ROTATIONS.filter((r) => Math.abs(det(r.m) - 1) > 1e-9).map((r) => r.name).join(', '))
check('transpose undoes a rotation',
  ROTATIONS.every((r) => {
    const v = [0.3, -0.7, 0.64]
    const back = mul(transpose(r.m), mul(r.m, v))
    return v.every((c, i) => Math.abs(c - back[i]) < 1e-9)
  }))

// the few a person can check by hand
console.log('\nspot checks a person can verify')
const spot = (value, v, want) => {
  const got = mul(BY_VALUE.get(value).m, v)
  check(`${BY_VALUE.get(value).name}: [${v}] -> [${want}]`,
    got.every((c, i) => Math.abs(c - want[i]) < 1e-9),
    `got [${got.map((c) => c.toFixed(3))}]`)
}
spot(0, [1, 2, 3], [1, 2, 3])                     // NONE changes nothing
spot(2, [1, 0, 0], [0, 1, 0])                     // YAW_90: forward -> right
spot(6, [1, 0, 0], [0, -1, 0])                    // YAW_270: forward -> left
spot(4, [1, 2, 3], [-1, -2, 3])                   // YAW_180
spot(8, [1, 2, 3], [1, -2, -3])                   // ROLL_180
spot(24, [0, 0, 1], [1, 0, 0])                    // PITCH_90: down -> forward

// ───────── detection
//
// Simulate a board in orientation R: ArduPilot would report
// R · (sensor reading), and the sensor reading for a pose is R⁻¹ applied to
// what a correctly-oriented board would read. So a board whose parameter
// says `current` but which is physically in `actual` reports
// current · actual⁻¹ · (-g · down).
console.log('\norientation detection')
const G = 9.80665
function readings (actual, current, poses = POSES, noise = 0, seed = 1) {
  let s = seed
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 - 0.5 }
  const A = BY_VALUE.get(actual).m
  const C = BY_VALUE.get(current).m
  return poses.map((p) => {
    const ideal = [-G * p.down[0], -G * p.down[1], -G * p.down[2]]
    // what the real sensor reads, in sensor frame, when the board is in
    // `actual`: actual⁻¹ would have been applied, so the sensor sees
    // actual⁻¹ · ideal... expressed the other way round, the board in
    // `actual` reports `ideal`, and its raw sensor frame is actual⁻¹ · ideal
    const sensor = mul(transpose(A), ideal)
    const acc = mul(C, sensor)                     // what `current` reports
    return { pose: p.id, acc: acc.map((c) => c + rnd() * noise) }
  })
}

// Two rotations that ArduPilot gives different names but are the same
// rotation -- or differ by less than a pair of hands can hold -- are the same
// answer. rotations.h says so itself for two of the pairs.
const sameAnswer = (a, b) =>
  angleBetween(BY_VALUE.get(a).m, BY_VALUE.get(b).m) <= TIE_DEG

console.log('  (aliases and near-pairs in the table, which count as one answer:)')
for (let i = 0; i < ROTATIONS.length; i++) {
  for (let j = i + 1; j < ROTATIONS.length; j++) {
    const d = angleBetween(ROTATIONS[i].m, ROTATIONS[j].m)
    if (d <= TIE_DEG) {
      console.log(`     ${d.toFixed(0).padStart(3)}°  ${ROTATIONS[i].name} = ${ROTATIONS[j].name}`)
    }
  }
}

// every orientation, found from three attitudes, with the parameter still
// saying NONE
let found = 0; const missed = []
for (const r of ROTATIONS) {
  const res = detectOrientation(readings(r.value, 0), 0)
  if (res.ok && sameAnswer(res.best.value, r.value)) found++
  else missed.push(`${r.name}${res.ok ? ` -> ${res.best.name}` : ' (no fit)'}`)
}
check('all 44 orientations are found from three attitudes',
  found === 44, `${found}/44 found; missed ${missed.join(', ')}`)

// and when the parameter already says something else
const already = ROTATIONS.filter((r) => {
  const res = detectOrientation(readings(r.value, 10), 10)
  return res.ok && sameAnswer(res.best.value, r.value)
}).length
check('found just as well when AHRS_ORIENTATION already says ROLL_180_YAW_90',
  already === 44, `${already}/44`)

// a board already set correctly should come back as itself, unchanged
const same = detectOrientation(readings(18, 18), 18)
check('a correctly set board is reported as already correct',
  same.ok && same.best.value === 18 && same.unchanged, same.best?.name)

// the common case: a board that is simply not rotated, and whose parameter
// already says so. PITCH_7 is only 7° away, so it must not win.
const none = detectOrientation(readings(0, 0), 0)
check('a plain, unrotated board comes back as NONE, not PITCH_7',
  none.ok && none.best.value === 0, none.best?.name)
check('and the 7° camera tilt is offered as the alternative it is',
  (none.also || []).some((r) => r.name === 'PITCH_7'),
  (none.also || []).map((r) => r.name).join(', '))

// a board that really is on a 7° tilt, and whose parameter says so, keeps it
const tilt = detectOrientation(readings(41, 41), 41)
check('a board already set to PITCH_7 is not talked out of it',
  tilt.ok && tilt.best.value === 41 && tilt.unchanged, tilt.best?.name)

// noise: a hand-held drone is not a jig
const noisy = ROTATIONS.filter((r, i) => {
  const res = detectOrientation(readings(r.value, 0, POSES, 1.5, i + 1), 0)
  return res.ok && sameAnswer(res.best.value, r.value)
}).length
check('survives ±0.75 m/s² of hand-held noise', noisy === 44, `${noisy}/44`)

// two attitudes, level and nose up, are already enough: they are not
// parallel, so they pin the rotation down
const two = POSES.slice(0, 2)
const twoFound = ROTATIONS.filter((r) => {
  const res = detectOrientation(readings(r.value, 0, two), 0)
  return res.ok && sameAnswer(res.best.value, r.value)
}).length
check('two non-parallel attitudes are enough', twoFound === 44, `${twoFound}/44`)

// one attitude is never enough
const one = detectOrientation(readings(0, 0, POSES.slice(0, 1)), 0)
check('one attitude is refused', !one.ok && /two attitudes/.test(one.why),
  one.why)

// a drone that was moving, or readings that are not gravity at all
const junk = detectOrientation([
  { pose: 'level', acc: [0.1, 0.1, 0.1] },
  { pose: 'nose_up', acc: [0, 0, 0] },
], 0)
check('readings that are not one g are thrown out', !junk.ok, junk.why)

const wrong = detectOrientation([
  { pose: 'level', acc: [0, 0, -9.8] },
  { pose: 'nose_up', acc: [0, 0, -9.8] },     // never moved
], 0)
check('a drone that was not actually moved is not a fit', !wrong.ok, wrong.why)

// ───────── the six attitudes
//
// Each is written down twice: `down`, which the detector scores against, and
// `rot`, which the drawing turns the quad by. The pair has to agree, and
// nothing else in the app would notice if it did not — the detector never
// reads `rot`, so a wrong one is a wrong *picture*, asking the operator to
// hold the drone the opposite way to the one the flight controller is waiting
// for. That is exactly what happened to nose up and nose down.
console.log('\nthe six attitudes: rotation against down vector')
const ORDER_OK = ATTITUDE_ORDER.every((id, i) => ATTITUDES[id].pos === i + 1)
check('the order matches ACCELCAL_VEHICLE_POS 1..6', ORDER_OK,
  ATTITUDE_ORDER.map((id) => `${ATTITUDES[id].pos}:${id}`).join(' '))

for (const id of ATTITUDE_ORDER) {
  const a = ATTITUDES[id]
  // turn the drone by the pose, and its own `down` must end up world-down
  const got = mul(fromEuler(...a.rot), a.down).map((v) => Math.round(v * 1e9) / 1e9)
  check(`${id}: turning by [${a.rot}] puts its down vector straight down`,
    got[0] === 0 && got[1] === 0 && got[2] === 1, `got [${got}]`)
}

// and, read the other way: where does the nose end up?
const noseZ = (id) => mul(fromEuler(...ATTITUDES[id].rot), [1, 0, 0])[2]
check('nose up really points the nose up', noseZ('nose_up') < -0.99,
  `z = ${noseZ('nose_up').toFixed(3)} (z is down, so up is negative)`)
check('nose down really points the nose down', noseZ('nose_down') > 0.99,
  `z = ${noseZ('nose_down').toFixed(3)}`)
check('and they are not the same attitude',
  Math.abs(noseZ('nose_up') - noseZ('nose_down')) > 1.9)
// the two side poses, the same way: positive roll is right side down
const sideY = (id) => mul(fromEuler(...ATTITUDES[id].rot), [0, 1, 0])[2]
check('right side down puts the right arms on the ground', sideY('right') > 0.99,
  `z = ${sideY('right').toFixed(3)}`)
check('left side down puts the left arms on the ground', sideY('left') < -0.99,
  `z = ${sideY('left').toFixed(3)}`)
check('upside down turns the drone over',
  mul(fromEuler(...ATTITUDES.back.rot), [0, 0, 1])[2] < -0.99)
check('level leaves it alone',
  ATTITUDES.level.rot.every((v) => v === 0))

// every attitude is a different one
check('all six attitudes are distinct', (() => {
  const seen = ATTITUDE_ORDER.map((id) => fromEuler(...ATTITUDES[id].rot))
  for (let i = 0; i < seen.length; i++) {
    for (let j = i + 1; j < seen.length; j++) {
      if (angleBetween(seen[i], seen[j]) < 1) return false
    }
  }
  return true
})())

// ───────── poses
console.log('\nthe attitudes the wizard asks for')
check('every pose has a unit down vector',
  POSES.every((p) => Math.abs(Math.hypot(...p.down) - 1) < 1e-9))
check('the poses are not parallel to each other', (() => {
  for (let i = 0; i < POSES.length; i++) {
    for (let j = i + 1; j < POSES.length; j++) {
      const d = Math.abs(POSES[i].down.reduce((s, c, k) => s + c * POSES[j].down[k], 0))
      if (d > 0.99) return false
    }
  }
  return true
})())
check('level reads -1 g on z, as ArduPilot logs it', (() => {
  const level = POSES.find((p) => p.id === 'level')
  const r = norm([-level.down[0], -level.down[1], -level.down[2]])
  return r[2] === -1
})())
check('fromEuler(0,0,0) is the identity',
  fromEuler(0, 0, 0).every((row, i) => row.every((c, j) => Math.abs(c - (i === j ? 1 : 0)) < 1e-12)))

// ───────── the Status tab
// The picture has x to the right, y up and z towards the viewer. Seen from
// behind, a level drone has its right side on the right and its tail in front.
console.log('\nthe pictures of the Status tab')
const near = (v, want) => v.every((x, i) => Math.abs(x - want[i]) < 1e-9)
const [right, top, tail] = bodyAxes(0, 0, 0)
check('level and facing north, the nose points away from the viewer',
  near(right, [1, 0, 0]) && near(top, [0, 1, 0]) && near(tail, [0, 0, 1]))
check('roll right drops its right side', bodyAxes(30, 0, 0)[0][1] < -0.49 && Math.abs(bodyAxes(30, 0, 0)[2][1]) < 1e-9)
check('pitch up lifts the nose and drops the tail', bodyAxes(0, 30, 0)[2][1] < -0.49 && Math.abs(bodyAxes(0, 30, 0)[0][1]) < 1e-9)
check('facing east, the nose points to the right', near(bodyAxes(0, 0, 90)[2], [-1, 0, 0]))
check('it is never mirrored: right x top is the tail', (() => {
  for (let r = -180; r < 180; r += 45) {
    for (let p = -90; p <= 90; p += 30) {
      for (let y = 0; y < 360; y += 60) {
        const [a, b, c] = bodyAxes(r, p, y)
        const x = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
        if (!near(x, c)) return false
      }
    }
  }
  return true
})())

// a display of 320 x 400 with its middle at 184, and 6 pixels to a degree
const line = (roll, pitch) => horizonLine(roll, pitch, 6, 160, 184, 216)
const ends = ({ angle, edge }) => [-160, 160].map((x) => (edge + x * Math.sin(angle)) / Math.cos(angle))     // its height at both sides, down
check('nose up, the horizon sinks; nose down, it climbs', line(0, 10).edge === 60 && line(0, -10).edge === -60)
check('roll right, its right end is the higher one', ends(line(20, 0))[1] < -50 && ends(line(20, 0))[0] > 50)
check('there is always some of the sky and some of the ground', (() => {
  for (let r = -180; r <= 180; r += 5) {
    for (let p = -90; p <= 90; p += 5) {
      // sky and ground at the corners, by which side of the line they are on
      const { angle, edge } = line(r, p)
      const below = [[-160, -184], [160, -184], [-160, 216], [160, 216]].map(([x, y]) => -x * Math.sin(angle) + y * Math.cos(angle) > edge)
      if (below.every(Boolean) || !below.some(Boolean)) return false
    }
  }
  return true
})())
check('numbers: a real minus, no "−0", a dash for what is not known',
  number(-3.26, 1) === '−3.3' && number(-0.04, 1) === '0.0' && number(12, 0) === '12' && number(null, 1) === '—')
check('a heading is always 0 to 359', heading(-0.4) === 0 && heading(359.7) === 0 && heading(-90) === 270 && heading(725) === 5)

console.log(`\n${ok} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
