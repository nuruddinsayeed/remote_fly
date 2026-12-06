// ArduPilot's real motor layouts, read out of its own AP_MotorsMatrix.cpp
// rather than copied off a picture: for each frame, every motor's angle from
// the nose (degrees, clockwise), which way its propeller turns, and the order
// the Motor Test spins them in.
//
// The diagram drawn from this is ArduPilot's standard layout for the frame.
// It is what the firmware expects; whether this aircraft is wired that way is
// what Motor Test is for.
export const LAYOUT = {
  '1:0': [{m:1,deg:90,dir:"CCW",order:2}, {m:2,deg:-90,dir:"CCW",order:4}, {m:3,deg:0,dir:"CW",order:1}, {m:4,deg:180,dir:"CW",order:3}],
  '1:1': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:-135,dir:"CCW",order:3}, {m:3,deg:-45,dir:"CW",order:4}, {m:4,deg:135,dir:"CW",order:2}],
  '1:2': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:-135,dir:"CCW",order:3}, {m:3,deg:-45,dir:"CW",order:4}, {m:4,deg:135,dir:"CW",order:2}],
  '1:3': [{m:1,deg:45,dir:"CW",order:1}, {m:2,deg:-135,dir:"CW",order:3}, {m:3,deg:-45,dir:"CCW",order:4}, {m:4,deg:135,dir:"CCW",order:2}],
  '1:6': [{m:1,deg:90,dir:"CW",order:2}, {m:2,deg:-90,dir:"CW",order:4}, {m:3,deg:0,dir:"CCW",order:1}, {m:4,deg:180,dir:"CCW",order:3}],
  '1:12': [{m:1,deg:135,dir:"CW",order:2}, {m:2,deg:45,dir:"CCW",order:1}, {m:3,deg:-135,dir:"CCW",order:3}, {m:4,deg:-45,dir:"CW",order:4}],
  '1:13': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:-45,dir:"CW",order:4}, {m:3,deg:-135,dir:"CCW",order:3}, {m:4,deg:135,dir:"CW",order:2}],
  '1:14': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:135,dir:"CW",order:2}, {m:3,deg:-135,dir:"CCW",order:3}, {m:4,deg:-45,dir:"CW",order:4}],
  '1:16': [{m:1,deg:90,dir:"NONE",order:2}, {m:2,deg:-90,dir:"NONE",order:4}, {m:3,deg:0,dir:"NONE",order:1}, {m:4,deg:180,dir:"NONE",order:3}],
  '1:17': [{m:1,deg:45,dir:"NONE",order:1}, {m:2,deg:-135,dir:"NONE",order:3}, {m:3,deg:-45,dir:"NONE",order:4}, {m:4,deg:135,dir:"NONE",order:2}],
  '1:18': [{m:1,deg:135,dir:"CCW",order:2}, {m:2,deg:45,dir:"CW",order:1}, {m:3,deg:-135,dir:"CW",order:3}, {m:4,deg:-45,dir:"CCW",order:4}],
  '2:0': [{m:1,deg:0,dir:"CW",order:1}, {m:2,deg:180,dir:"CCW",order:4}, {m:3,deg:-120,dir:"CW",order:5}, {m:4,deg:60,dir:"CCW",order:2}, {m:5,deg:-60,dir:"CCW",order:6}, {m:6,deg:120,dir:"CW",order:3}],
  '2:1': [{m:1,deg:90,dir:"CW",order:2}, {m:2,deg:-90,dir:"CCW",order:5}, {m:3,deg:-30,dir:"CW",order:6}, {m:4,deg:150,dir:"CCW",order:3}, {m:5,deg:30,dir:"CCW",order:1}, {m:6,deg:-150,dir:"CW",order:4}],
  '2:3': [{m:1,deg:90,dir:"CW",order:2}, {m:2,deg:-90,dir:"CCW",order:5}, {m:3,deg:-45,dir:"CW",order:6}, {m:4,deg:135,dir:"CCW",order:3}, {m:5,deg:45,dir:"CCW",order:1}, {m:6,deg:-135,dir:"CW",order:4}],
  '2:13': [{m:1,deg:30,dir:"CCW",order:1}, {m:2,deg:-30,dir:"CW",order:6}, {m:3,deg:-90,dir:"CCW",order:5}, {m:4,deg:-150,dir:"CW",order:4}, {m:5,deg:150,dir:"CCW",order:3}, {m:6,deg:90,dir:"CW",order:2}],
  '2:14': [{m:1,deg:30,dir:"CCW",order:1}, {m:2,deg:90,dir:"CW",order:2}, {m:3,deg:150,dir:"CCW",order:3}, {m:4,deg:-150,dir:"CW",order:4}, {m:5,deg:-90,dir:"CCW",order:5}, {m:6,deg:-30,dir:"CW",order:6}],
  '3:0': [{m:1,deg:0,dir:"CW",order:1}, {m:2,deg:180,dir:"CW",order:5}, {m:3,deg:45,dir:"CCW",order:2}, {m:4,deg:135,dir:"CCW",order:4}, {m:5,deg:-45,dir:"CCW",order:8}, {m:6,deg:-135,dir:"CCW",order:6}, {m:7,deg:-90,dir:"CW",order:7}, {m:8,deg:90,dir:"CW",order:3}],
  '3:1': [{m:1,deg:22.5,dir:"CW",order:1}, {m:2,deg:-157.5,dir:"CW",order:5}, {m:3,deg:67.5,dir:"CCW",order:2}, {m:4,deg:157.5,dir:"CCW",order:4}, {m:5,deg:-22.5,dir:"CCW",order:8}, {m:6,deg:-112.5,dir:"CCW",order:6}, {m:7,deg:-67.5,dir:"CW",order:7}, {m:8,deg:112.5,dir:"CW",order:3}],
  '3:2': [{m:1,deg:-67.7,dir:"CW",order:7}, {m:2,deg:115.5,dir:"CW",order:3}, {m:3,deg:-115.5,dir:"CCW",order:6}, {m:4,deg:153.4,dir:"CCW",order:4}, {m:5,deg:-45,dir:"CCW",order:8}, {m:6,deg:67.7,dir:"CCW",order:2}, {m:7,deg:45,dir:"CW",order:1}, {m:8,deg:-153.4,dir:"CW",order:5}],
  '3:3': [{m:1,deg:45,dir:"CW",order:1}, {m:2,deg:-135,dir:"CW",order:5}, {m:3,deg:71.6,dir:"CCW",order:2}, {m:4,deg:135,dir:"CCW",order:4}, {m:5,deg:-45,dir:"CCW",order:8}, {m:6,deg:-108.4,dir:"CCW",order:6}, {m:7,deg:-71.6,dir:"CW",order:7}, {m:8,deg:108.4,dir:"CW",order:3}],
  '3:13': [{m:1,deg:22.5,dir:"CCW",order:1}, {m:2,deg:-22.5,dir:"CW",order:8}, {m:3,deg:-67.5,dir:"CCW",order:7}, {m:4,deg:-112.5,dir:"CW",order:6}, {m:5,deg:-157.5,dir:"CCW",order:5}, {m:6,deg:157.5,dir:"CW",order:4}, {m:7,deg:112.5,dir:"CCW",order:3}, {m:8,deg:67.5,dir:"CW",order:2}],
  '3:14': [{m:1,deg:22.5,dir:"CCW",order:1}, {m:2,deg:67.5,dir:"CW",order:2}, {m:3,deg:112.5,dir:"CCW",order:3}, {m:4,deg:157.5,dir:"CW",order:4}, {m:5,deg:-157.5,dir:"CCW",order:5}, {m:6,deg:-112.5,dir:"CW",order:6}, {m:7,deg:-67.5,dir:"CCW",order:7}, {m:8,deg:-22.5,dir:"CW",order:8}],
  '3:15': [{m:1,deg:-161.6,dir:"CW",order:5}, {m:2,deg:18.4,dir:"CW",order:1}, {m:3,deg:-135,dir:"CCW",order:6}, {m:4,deg:-18.4,dir:"CCW",order:8}, {m:5,deg:161.6,dir:"CCW",order:4}, {m:6,deg:45,dir:"CCW",order:2}, {m:7,deg:135,dir:"CW",order:3}, {m:8,deg:-45,dir:"CW",order:7}],
  '4:0': [{m:1,deg:0,dir:"CCW",order:1}, {m:2,deg:-90,dir:"CW",order:7}, {m:3,deg:180,dir:"CCW",order:5}, {m:4,deg:90,dir:"CW",order:3}, {m:5,deg:-90,dir:"CCW",order:8}, {m:6,deg:0,dir:"CW",order:2}, {m:7,deg:90,dir:"CCW",order:4}, {m:8,deg:180,dir:"CW",order:6}],
  '4:1': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:-45,dir:"CW",order:7}, {m:3,deg:-135,dir:"CCW",order:5}, {m:4,deg:135,dir:"CW",order:3}, {m:5,deg:-45,dir:"CCW",order:8}, {m:6,deg:45,dir:"CW",order:2}, {m:7,deg:135,dir:"CCW",order:4}, {m:8,deg:-135,dir:"CW",order:6}],
  '4:2': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:-45,dir:"CW",order:7}, {m:3,deg:-135,dir:"CCW",order:5}, {m:4,deg:135,dir:"CW",order:3}, {m:5,deg:-45,dir:"CCW",order:8}, {m:6,deg:45,dir:"CW",order:2}, {m:7,deg:135,dir:"CCW",order:4}, {m:8,deg:-135,dir:"CW",order:6}],
  '4:3': [{m:1,deg:45,dir:"CW",order:1}, {m:2,deg:-45,dir:"CCW",order:7}, {m:3,deg:-135,dir:"CW",order:5}, {m:4,deg:135,dir:"CCW",order:3}, {m:5,deg:-45,dir:"CW",order:8}, {m:6,deg:45,dir:"CCW",order:2}, {m:7,deg:135,dir:"CW",order:4}, {m:8,deg:-135,dir:"CCW",order:6}],
  '4:12': [{m:1,deg:135,dir:"CW",order:3}, {m:2,deg:45,dir:"CCW",order:1}, {m:3,deg:-135,dir:"CCW",order:5}, {m:4,deg:-45,dir:"CW",order:7}, {m:5,deg:135,dir:"CCW",order:4}, {m:6,deg:45,dir:"CW",order:2}, {m:7,deg:-135,dir:"CW",order:6}, {m:8,deg:-45,dir:"CCW",order:8}],
  '4:14': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:45,dir:"CW",order:2}, {m:3,deg:135,dir:"CW",order:3}, {m:4,deg:135,dir:"CCW",order:4}, {m:5,deg:-135,dir:"CCW",order:5}, {m:6,deg:-135,dir:"CW",order:6}, {m:7,deg:-45,dir:"CW",order:7}, {m:8,deg:-45,dir:"CCW",order:8}],
  '4:18': [{m:1,deg:135,dir:"CCW",order:3}, {m:2,deg:45,dir:"CW",order:1}, {m:3,deg:-135,dir:"CW",order:5}, {m:4,deg:-45,dir:"CCW",order:7}, {m:5,deg:135,dir:"CW",order:4}, {m:6,deg:45,dir:"CCW",order:2}, {m:7,deg:-135,dir:"CCW",order:6}, {m:8,deg:-45,dir:"CW",order:8}],
  '4:20': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:-45,dir:"CW",order:7}, {m:3,deg:-135,dir:"CCW",order:5}, {m:4,deg:135,dir:"CW",order:3}, {m:5,deg:-45,dir:"CW",order:8}, {m:6,deg:45,dir:"CCW",order:2}, {m:7,deg:135,dir:"CW",order:4}, {m:8,deg:-135,dir:"CCW",order:6}],
  '4:21': [{m:1,deg:45,dir:"CCW",order:1}, {m:2,deg:45,dir:"CCW",order:2}, {m:3,deg:135,dir:"CW",order:3}, {m:4,deg:135,dir:"CW",order:4}, {m:5,deg:-135,dir:"CCW",order:5}, {m:6,deg:-135,dir:"CCW",order:6}, {m:7,deg:-45,dir:"CW",order:7}, {m:8,deg:-45,dir:"CW",order:8}],
  '5:10': [{m:1,deg:63.4,dir:"CW",order:1}, {m:2,deg:63.4,dir:"CCW",order:2}, {m:3,deg:180,dir:"CW",order:3}, {m:4,deg:180,dir:"CCW",order:4}, {m:5,deg:-63.4,dir:"CW",order:5}, {m:6,deg:-63.4,dir:"CCW",order:6}],
  '5:11': [{m:1,deg:180,dir:"CCW",order:3}, {m:2,deg:63.4,dir:"CCW",order:1}, {m:3,deg:-63.4,dir:"CCW",order:5}, {m:4,deg:180,dir:"CW",order:4}, {m:5,deg:63.4,dir:"CW",order:2}, {m:6,deg:-63.4,dir:"CW",order:6}],
  '12:0': [{m:1,deg:0,dir:"CCW",order:1}, {m:2,deg:0,dir:"CW",order:2}, {m:3,deg:60,dir:"CW",order:3}, {m:4,deg:60,dir:"CCW",order:4}, {m:5,deg:120,dir:"CCW",order:5}, {m:6,deg:120,dir:"CW",order:6}, {m:7,deg:180,dir:"CW",order:7}, {m:8,deg:180,dir:"CCW",order:8}, {m:9,deg:-120,dir:"CCW",order:9}, {m:10,deg:-120,dir:"CW",order:10}, {m:11,deg:-60,dir:"CW",order:11}, {m:12,deg:-60,dir:"CCW",order:12}],
  '12:1': [{m:1,deg:30,dir:"CCW",order:1}, {m:2,deg:30,dir:"CW",order:2}, {m:3,deg:90,dir:"CW",order:3}, {m:4,deg:90,dir:"CCW",order:4}, {m:5,deg:150,dir:"CCW",order:5}, {m:6,deg:150,dir:"CW",order:6}, {m:7,deg:-150,dir:"CW",order:7}, {m:8,deg:-150,dir:"CCW",order:8}, {m:9,deg:-90,dir:"CCW",order:9}, {m:10,deg:-90,dir:"CW",order:10}, {m:11,deg:-30,dir:"CW",order:11}, {m:12,deg:-30,dir:"CCW",order:12}],
  '14:0': [{m:1,deg:0,dir:"CCW",order:1}, {m:2,deg:36,dir:"CW",order:2}, {m:3,deg:72,dir:"CCW",order:3}, {m:4,deg:108,dir:"CW",order:4}, {m:5,deg:144,dir:"CCW",order:5}, {m:6,deg:180,dir:"CW",order:6}, {m:7,deg:-144,dir:"CCW",order:7}, {m:8,deg:-108,dir:"CW",order:8}, {m:9,deg:-72,dir:"CCW",order:9}, {m:10,deg:-36,dir:"CW",order:10}],
  '14:14': [{m:1,deg:18,dir:"CCW",order:1}, {m:2,deg:54,dir:"CW",order:2}, {m:3,deg:90,dir:"CCW",order:3}, {m:4,deg:126,dir:"CW",order:4}, {m:5,deg:162,dir:"CCW",order:5}, {m:6,deg:-162,dir:"CW",order:6}, {m:7,deg:-126,dir:"CCW",order:7}, {m:8,deg:-90,dir:"CW",order:8}, {m:9,deg:-54,dir:"CCW",order:9}, {m:10,deg:-18,dir:"CW",order:10}],
  // Tricopter: AP_MotorsTri, not the matrix. Motors 1 and 2 are the front
  // arms and motor 4 is the tail, which is steered by a servo rather than by
  // differential torque -- so propeller direction is not critical, beyond the
  // two front motors turning opposite ways.
  '7:0': [{m:1,deg:60,dir:"CCW",order:1}, {m:2,deg:-60,dir:"CW",order:2}, {m:4,deg:180,dir:"NONE",order:3}],
}

export const TYPE_NAME = {
  0: "Plus (+)",
  1: "X",
  2: "V",
  3: "H",
  4: "V-Tail",
  5: "A-Tail",
  6: "Plus, reversed",
  10: "Y6B",
  11: "Y6F (FireFly)",
  12: "BetaFlight X",
  13: "DJI X",
  14: "Clockwise X",
  15: "I (sideways H)",
  16: "Plus, no yaw torque",
  17: "X, no yaw torque",
  18: "BetaFlight X, reversed",
  19: "Y4",
  20: "X8 co-rotating",
  21: "X8 co-rotating, CW order",
}

// FRAME_CLASS, with the frame types ArduPilot actually builds for each one.
// Only the multirotor classes are offered: helicopters, tailsitters and the
// scripting frames are set from the Params tab, because choosing one here
// would imply this page knows how to configure the rest of them.
export const CLASSES = [
  { value: 1, label: 'Quad', motors: 4, types: [1, 0, 2, 3, 6, 12, 13, 14, 18] },
  { value: 2, label: 'Hexa', motors: 6, types: [1, 0, 3, 13, 14] },
  { value: 3, label: 'Octa', motors: 8, types: [1, 0, 2, 3, 13, 14] },
  { value: 4, label: 'OctaQuad (X8)', motors: 8, types: [1, 0, 2, 3, 12, 14, 18, 20, 21] },
  { value: 5, label: 'Y6', motors: 6, types: [10, 11] },
  { value: 7, label: 'Tri', motors: 3, types: [0], fixedType: true },
  { value: 12, label: 'DodecaHexa', motors: 12, types: [1, 0] },
  { value: 14, label: 'Deca', motors: 10, types: [0, 14] },
]

export const classOf = (v) => CLASSES.find((c) => c.value === Number(v)) || null

// The layout for a class and type, falling back to the class's first type so
// a frame combination ArduPilot does not build still draws something rather
// than nothing.
export function layoutFor(frameClass, frameType) {
  const c = classOf(frameClass)
  if (!c) return null
  const exact = LAYOUT[`${Number(frameClass)}:${Number(frameType)}`]
  if (exact) return exact
  for (const t of c.types) {
    const got = LAYOUT[`${Number(frameClass)}:${t}`]
    if (got) return got
  }
  return null
}

// Coaxial frames put two motors at the same angle. They are drawn as an inner
// and an outer ring so both are visible and clickable.
export function withRings(motors) {
  const seen = new Map()
  return (motors || []).map((m) => {
    const n = seen.get(m.deg) || 0
    seen.set(m.deg, n + 1)
    return { ...m, ring: n }
  })
}
