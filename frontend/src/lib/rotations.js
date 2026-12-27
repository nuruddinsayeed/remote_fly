// ArduPilot's board orientations, and working out which one a drone is on.
//
// AHRS_ORIENTATION says how the flight controller is mounted relative to the
// airframe. It is the one parameter that makes everything downstream wrong
// when it is wrong -- the attitude, the accelerometer calibration, the
// compass, the EKF -- and there is no way to read it off the board, so it is
// usually set by someone squinting at a diagram.
//
// It can be measured instead. The accelerometer readings the board sends are
// already in body frame: ArduPilot applies the orientation inside
// AP_InertialSensor before anything sees them. So if the orientation is
// right, a drone held level reads one g straight down its body z, and if it
// is wrong the gravity lands on the wrong axis by exactly the rotation that
// is missing. Hold the drone in two or three known attitudes, and the
// rotation that explains every reading at once is the one the board is in.
//
// ───────── where the matrices come from
//
// Every named rotation's matrix is Matrix3::from_euler(roll, pitch, yaw) with
// the angles in its own name. That is not an assumption: ArduPilot writes
// each one out by hand in Vector3::rotate() (AP_Math/vector3.cpp), and all
// 41 of the hand-written cases that can be evaluated reproduce from_euler of
// their name exactly, to 1e-9. ROLL_90_PITCH_68_YAW_293 is the one whose name
// rounds -- the comment in rotations.h gives the real angles, and they are
// used here. test_rotations.mjs re-checks the whole table against matrices
// derived from that C++ source.
//
// The one thing to keep straight: ArduPilot's body frame is x forward,
// y right, z down.

const D = Math.PI / 180

// value, name, roll, pitch, yaw -- from AP_Math/rotations.h, Copter-4.7.1
const TABLE = [
  [0, 'NONE', 0, 0, 0],
  [1, 'YAW_45', 0, 0, 45],
  [2, 'YAW_90', 0, 0, 90],
  [3, 'YAW_135', 0, 0, 135],
  [4, 'YAW_180', 0, 0, 180],
  [5, 'YAW_225', 0, 0, 225],
  [6, 'YAW_270', 0, 0, 270],
  [7, 'YAW_315', 0, 0, 315],
  [8, 'ROLL_180', 180, 0, 0],
  [9, 'ROLL_180_YAW_45', 180, 0, 45],
  [10, 'ROLL_180_YAW_90', 180, 0, 90],
  [11, 'ROLL_180_YAW_135', 180, 0, 135],
  [12, 'PITCH_180', 0, 180, 0],
  [13, 'ROLL_180_YAW_225', 180, 0, 225],
  [14, 'ROLL_180_YAW_270', 180, 0, 270],
  [15, 'ROLL_180_YAW_315', 180, 0, 315],
  [16, 'ROLL_90', 90, 0, 0],
  [17, 'ROLL_90_YAW_45', 90, 0, 45],
  [18, 'ROLL_90_YAW_90', 90, 0, 90],
  [19, 'ROLL_90_YAW_135', 90, 0, 135],
  [20, 'ROLL_270', 270, 0, 0],
  [21, 'ROLL_270_YAW_45', 270, 0, 45],
  [22, 'ROLL_270_YAW_90', 270, 0, 90],
  [23, 'ROLL_270_YAW_135', 270, 0, 135],
  [24, 'PITCH_90', 0, 90, 0],
  [25, 'PITCH_270', 0, 270, 0],
  [26, 'PITCH_180_YAW_90', 0, 180, 90],
  [27, 'PITCH_180_YAW_270', 0, 180, 270],
  [28, 'ROLL_90_PITCH_90', 90, 90, 0],
  [29, 'ROLL_180_PITCH_90', 180, 90, 0],
  [30, 'ROLL_270_PITCH_90', 270, 90, 0],
  [31, 'ROLL_90_PITCH_180', 90, 180, 0],
  [32, 'ROLL_270_PITCH_180', 270, 180, 0],
  [33, 'ROLL_90_PITCH_270', 90, 270, 0],
  [34, 'ROLL_180_PITCH_270', 180, 270, 0],
  [35, 'ROLL_270_PITCH_270', 270, 270, 0],
  [36, 'ROLL_90_PITCH_180_YAW_90', 90, 180, 90],
  [37, 'ROLL_90_YAW_270', 90, 0, 270],
  [38, 'ROLL_90_PITCH_68_YAW_293', 90, 68.8, 293.3],
  [39, 'PITCH_315', 0, 315, 0],
  [40, 'ROLL_90_PITCH_315', 90, 315, 0],
  [41, 'PITCH_7', 0, 7, 0],
  [42, 'ROLL_45', 45, 0, 0],
  [43, 'ROLL_315', 315, 0, 0],
]

/** Matrix3::from_euler, as ArduPilot builds it (AP_Math/matrix3.cpp). */
export function fromEuler (rollDeg, pitchDeg, yawDeg) {
  const cr = Math.cos(rollDeg * D); const sr = Math.sin(rollDeg * D)
  const cp = Math.cos(pitchDeg * D); const sp = Math.sin(pitchDeg * D)
  const cy = Math.cos(yawDeg * D); const sy = Math.sin(yawDeg * D)
  return [
    [cp * cy, (sr * sp * cy) - (cr * sy), (cr * sp * cy) + (sr * sy)],
    [cp * sy, (sr * sp * sy) + (cr * cy), (cr * sp * sy) - (sr * cy)],
    [-sp, sr * cp, cr * cp],
  ]
}

export const ROTATIONS = TABLE.map(([value, name, roll, pitch, yaw]) => ({
  value,
  name,
  roll,
  pitch,
  yaw,
  label: prettyName(name),
  m: fromEuler(roll, pitch, yaw),
}))

export const BY_VALUE = new Map(ROTATIONS.map((r) => [r.value, r]))

function prettyName (name) {
  if (name === 'NONE') return 'None'
  return name
    .split('_')
    .reduce((out, part) => {
      if (/^\d+$/.test(part) || /^\d+\.\d+$/.test(part)) {
        return out.slice(0, -1).concat(`${out[out.length - 1]} ${part}°`)
      }
      return out.concat(part.charAt(0) + part.slice(1).toLowerCase())
    }, [])
    .join(', ')
}

export const mul = (m, v) => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
]

/** Where a drone in this attitude points its right side, its top and its tail,
    in a picture with x to the right, y up and z towards the viewer, who looks
    north. */
export function bodyAxes (rollDeg, pitchDeg, yawDeg) {
  const R = fromEuler(rollDeg, pitchDeg, yawDeg)
  return [[0, 1, 0], [0, 0, -1], [-1, 0, 0]].map((v) => {
    const [n, e, d] = mul(R, v)
    return [e, -d, -n]
  })
}

/** Transpose, which for a rotation is the inverse. */
export const transpose = (m) => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
]

// ───────── the six attitudes, as ArduPilot names them
//
// These are ACCELCAL_VEHICLE_POS 1 to 6. Each one is written down twice, and
// the two have to agree:
//
//   `down` is the world's down direction in body axes. An accelerometer at
//   rest reads -g times it, so level (body z already points down) reads
//   0, 0, -9.81 -- which is what ArduPilot logs for a copter on the bench.
//   This is what the orientation detector scores against.
//
//   `rot` is the attitude itself, as roll/pitch/yaw taken from level, which
//   is what the drawing turns the quad by. Note ArduPilot's sign convention:
//   positive pitch is nose UP, positive roll is right side DOWN.
//
// Getting one of them backwards does not break the arithmetic -- the detector
// only reads `down` -- it breaks the picture, which then asks the operator to
// hold the drone the opposite way to the one the flight controller is waiting
// for. That is how nose up and nose down came to be swapped in the first
// build of this page. So test_rotations.mjs checks the pair against each
// other: turning a pose by `rot` must put its `down` straight down.
export const ATTITUDES = {
  level: { pos: 1, label: 'Level', hint: 'on a flat surface, right way up',
    down: [0, 0, 1], rot: [0, 0, 0] },
  left: { pos: 2, label: 'Left side down', hint: 'resting on its left arms',
    down: [0, -1, 0], rot: [-90, 0, 0] },
  right: { pos: 3, label: 'Right side down', hint: 'resting on its right arms',
    down: [0, 1, 0], rot: [90, 0, 0] },
  nose_down: { pos: 4, label: 'Nose down', hint: 'standing on its nose, tail straight up',
    down: [1, 0, 0], rot: [0, -90, 0] },
  nose_up: { pos: 5, label: 'Nose up', hint: 'standing on its tail, nose straight up',
    down: [-1, 0, 0], rot: [0, 90, 0] },
  back: { pos: 6, label: 'Upside down', hint: 'turned fully over, on its back',
    down: [0, 0, -1], rot: [180, 0, 0] },
}

// the order ArduPilot asks for them in, so a list index is its position number
export const ATTITUDE_ORDER = ['level', 'left', 'right', 'nose_down',
  'nose_up', 'back']

// What the orientation wizard asks for: three attitudes, one more than is
// needed to pin a rotation down, which leaves a check over.
export const POSES = ['level', 'nose_up', 'left'].map(
  (id) => ({ id, ...ATTITUDES[id] }))

export const norm = (v) => {
  const n = Math.hypot(v[0], v[1], v[2])
  return n > 1e-6 ? [v[0] / n, v[1] / n, v[2] / n] : [0, 0, 0]
}

// How far apart two orientations are, in degrees. Used to decide when two
// candidates are too close to tell apart.
export function angleBetween (a, b) {
  let trace = 0
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) trace += a[i][k] * b[i][k]   // trace(A · Bᵀ)
  }
  return Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) / D
}

// Measuring gravity can only ever place the board to within the accuracy of a
// pair of hands. 15° is comfortably more than that, and the table is built
// such that nothing is lost by it: ArduPilot has exactly two pairs of
// orientations that are the same rotation under different names
// (ROLL_180_YAW_90 / PITCH_180_YAW_270, and ROLL_180_YAW_270 /
// PITCH_180_YAW_90 -- rotations.h says so in a comment), one pair 7° apart
// (NONE and PITCH_7, a camera tilt), and no other pair closer than 31°. So
// anything inside 15° of the best fit is a different name for the same
// answer, or a tilt no hand-held measurement can see.
export const TIE_DEG = 15
// Beyond this the readings are not gravity in the attitudes we asked for.
export const FIT_DEG = 15

/**
 * Which orientation explains every sample?
 *
 * A sample is {pose, acc} -- the pose the drone was held in, and the raw
 * body-frame acceleration the board reported while it was there. The board
 * reported those under its *current* orientation, so the sensor-frame reading
 * is current⁻¹ · acc, and a candidate orientation would have reported
 * candidate · current⁻¹ · acc. Score each candidate on how closely that
 * matches what the pose should read.
 *
 * The score is the worst angle, in degrees, between a predicted reading and
 * its expected one. Worst rather than average: an orientation that explains
 * two attitudes and not the third has not been found.
 *
 * Where several orientations fit equally well, the one already set wins --
 * there is no sense in talking someone into a change that measures the same
 * -- and failing that the plainest name, which is the lowest value.
 */
export function detectOrientation (samples, current = 0) {
  const usable = (samples || []).filter(
    (s) => s && s.acc && Math.hypot(...s.acc) > 4.0)
  if (usable.length < 2) {
    return { ok: false, why: 'at least two attitudes are needed', ranked: [], tied: [] }
  }
  const cur = BY_VALUE.get(Number(current)) || BY_VALUE.get(0)
  const inv = transpose(cur.m)

  const ranked = ROTATIONS.map((rot) => {
    let worst = 0
    for (const s of usable) {
      const pose = POSES.find((p) => p.id === s.pose)
      if (!pose) continue
      const sensor = mul(inv, s.acc)
      const predicted = norm(mul(rot.m, sensor))
      // -g · down, as a unit vector
      const expect = norm([-pose.down[0], -pose.down[1], -pose.down[2]])
      const dot = Math.max(-1, Math.min(1,
        predicted[0] * expect[0] + predicted[1] * expect[1] + predicted[2] * expect[2]))
      worst = Math.max(worst, Math.acos(dot) / D)
    }
    return { ...rot, error: worst }
  }).sort((a, b) => a.error - b.error)

  const fit = ranked[0].error
  const tied = ranked.filter((r) => r.error <= fit + TIE_DEG)
  const best = tied.find((r) => r.value === Number(current)) || tied[0]
  // only names for the same rotation, or a tilt too small to measure, are
  // worth mentioning -- and only when they are not the answer already
  const also = tied.filter((r) => r.value !== best.value)
  return {
    ok: fit < FIT_DEG,
    best,
    fit,
    tied,
    also,
    unchanged: best.value === Number(current),
    ranked: ranked.slice(0, 5),
    why: fit >= FIT_DEG
      ? 'none of the orientations fits these readings — was the drone held still, and in each attitude asked for?'
      : null,
  }
}
