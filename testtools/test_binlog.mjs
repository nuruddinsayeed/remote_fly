// Reading an ArduPilot .bin, against a log whose answer is known: the samples
// in it are named sine waves, so the peaks have to land where they were put.
//
//   python3 -I gen_binlog.py _binlogs/known.bin
//   python3 -I gen_binlog.py _binlogs/torn.bin --torn
//   node test_binlog.mjs [/path/to/drone-dashboard]
import { readFileSync } from 'node:fs'

const ROOT = process.argv[2] || '../drone-dashboard'
const lib = (f) => new URL(`${ROOT}/frontend/src/lib/${f}`, import.meta.url).href
const { readLog, groupBatches, gyroCount, batchMode, walk } = await import(lib('binlog.js'))
const { averageSpectrum, toDb } = await import(lib('dsp.js'))

const pass = []; const fail = []
const ok = (name, cond, note = '') => (cond ? pass : fail).push([name, note])
const near = (name, got, want, tol) =>
  ok(name, Math.abs(got - want) <= tol, `got ${got}, want ${want} (±${tol})`)

const read = (p) => {
  const b = readFileSync(new URL(p, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
}

// the tones gen_binlog.py put in, and the one the "post filter" removes
const TONES = { x: [[100, 1.0], [300, 0.4]], y: [[150, 0.8], [450, 0.25]], z: [[220, 0.6]] }
const KILLED = { x: 100, y: 150, z: 220 }

// the largest bin within one bin-width of where the tone was put: a tone
// exactly on a bin reads its own amplitude, one between bins splits across
// the two either side of it
function peakAt (freq, amp, hz, atHz) {
  const step = hz[1] - hz[0]
  let best = -1
  for (let i = 0; i < hz.length; i++) {
    if (Math.abs(hz[i] - atHz) <= step * 1.01 && amp[i] > best) best = amp[i]
  }
  return best
}

for (const [label, file] of [['a clean log', './_binlogs/known.bin'],
  ['a log with a torn block in it', './_binlogs/torn.bin']]) {
  const log = readLog(read(file))

  ok(`${label}: the parameters come out`, log.params.size >= 12, `${log.params.size}`)
  near(`${label}: INS_HNTCH_FREQ`, log.params.get('INS_HNTCH_FREQ'), 80, 1e-6)
  near(`${label}: INS_HNTCH_HMNCS`, log.params.get('INS_HNTCH_HMNCS'), 21, 1e-6)
  ok(`${label}: attitude is read for the flight plot`, log.flight.t.length >= 50,
    `${log.flight.t.length} points`)

  const gyros = groupBatches(log.batches, gyroCount(log), batchMode(log.params))
  ok(`${label}: one gyro, with pre and post sets`,
    gyros.length === 1 && gyros[0].pre.length > 0 && gyros[0].post.length > 0,
    JSON.stringify(gyros.map((g) => [g.index, g.pre.length, g.post.length])))
  const g = gyros[0]
  near(`${label}: the sample rate comes off the header`, g.rate, 2048, 1e-6)
  ok(`${label}: the pre-filter batches are instance 0`,
    g.pre.every((b) => b.instance === 0))
  ok(`${label}: the post-filter batches are offset by the gyro count`,
    g.post.every((b) => b.instance === 3))
  ok(`${label}: each batch has its full sample count`,
    g.pre.every((b) => b.x.length === 1024),
    JSON.stringify(g.pre.map((b) => b.x.length)))

  for (const axis of ['x', 'y', 'z']) {
    const pre = averageSpectrum(g.pre.map((b) => b[axis]), 1024, g.rate)
    const post = averageSpectrum(g.post.map((b) => b[axis]), 1024, g.rate)
    for (const [f, amp] of TONES[axis]) {
      near(`${label}: ${axis} pre-filter has ${f} Hz at ${amp}`,
        peakAt(f, pre.amp, pre.freq, f), amp, amp * 0.06)
    }
    // the tone the post data removes must be gone there and nowhere else
    const killed = KILLED[axis]
    const survivor = TONES[axis].find(([f]) => f !== killed)
    ok(`${label}: ${axis} post-filter has lost ${killed} Hz`,
      toDb(peakAt(killed, post.amp, post.freq, killed))
        - toDb(peakAt(killed, pre.amp, pre.freq, killed)) < -30,
      `${(toDb(peakAt(killed, post.amp, post.freq, killed))
        - toDb(peakAt(killed, pre.amp, pre.freq, killed))).toFixed(1)} dB`)
    if (survivor) {
      near(`${label}: ${axis} post-filter keeps ${survivor[0]} Hz`,
        peakAt(survivor[0], post.amp, post.freq, survivor[0]), survivor[1], survivor[1] * 0.06)
    }
  }
}

// the torn log must not simply end at the damage
{
  const clean = readLog(read('./_binlogs/known.bin'))
  const torn = readLog(read('./_binlogs/torn.bin'))
  ok('a torn block costs at most one batch, not the rest of the flight',
    torn.batches.length >= clean.batches.length - 2,
    `${torn.batches.length} of ${clean.batches.length}`)
  ok('and the damage is counted rather than ignored', torn.info.skipped > 0,
    `${torn.info.skipped} bytes stepped over`)
}

// a file that is not a log at all must come back empty, not throw
{
  const junk = new Uint8Array(5000).map((_, i) => (i * 37) & 0xff)
  let threw = false
  let out = null
  try { out = readLog(junk.buffer) } catch { threw = true }
  ok('rubbish is not mistaken for a log', !threw && out.batches.length === 0,
    threw ? 'it threw' : `${out.batches.length} batches`)
}

// an unknown message type is skipped without stopping the walk
{
  const log = readLog(read('./_binlogs/known.bin'))
  const seen = new Set()
  walk(read('./_binlogs/known.bin'), new Set(['ISBH', 'ATT', 'PARM', 'CTUN', 'ISBD']),
    (name) => seen.add(name))
  ok('every declared message type is reachable',
    ['ISBH', 'ISBD', 'ATT', 'PARM', 'CTUN'].every((n) => seen.has(n)),
    [...seen].join(','))
  ok('and the type table was learned from the file itself',
    log.info.types.size >= 6, `${log.info.types.size}`)
}

// ───────────────────────── the gyro count, which decides pre from post
//
// The regression this guards: a board with two IMUs writes its post-filter
// batches at instance 0 + 2, and code assuming three gyros reads them as a
// third gyro's raw data -- so the log appears to have no post-filter samples
// at all, which is exactly what a real MicoAir743 log did.
for (const [label, file, imus] of [
  ['a three-IMU board', './_binlogs/known.bin', 3],
  ['a two-IMU board', './_binlogs/twoimu.bin', 2],
]) {
  const log = readLog(read(file))
  ok(`${label}: the IMU count is read from the log`, log.imus.length === imus,
    JSON.stringify(log.imus))
  ok(`${label}: and gyroCount agrees`, gyroCount(log) === imus, `${gyroCount(log)}`)
  const mode = batchMode(log.params)
  ok(`${label}: INS_LOG_BAT_OPT 4 is pre-and-post`, mode.kind === 'both' && mode.offset,
    JSON.stringify(mode))
  const g = groupBatches(log.batches, gyroCount(log), mode)
  ok(`${label}: one gyro with both sets, not two with one each`,
    g.length === 1 && g[0].pre.length > 0 && g[0].post.length > 0,
    JSON.stringify(g.map((x) => [x.index, x.pre.length, x.post.length])))
  const pre = averageSpectrum(g[0].pre.map((b) => b.x), 1024, g[0].rate)
  const post = averageSpectrum(g[0].post.map((b) => b.x), 1024, g[0].rate)
  const i = Math.round(100 / pre.resolution)
  ok(`${label}: the post set is the one with 100 Hz removed`,
    toDb(post.amp[i]) - toDb(pre.amp[i]) < -30,
    `${(toDb(post.amp[i]) - toDb(pre.amp[i])).toFixed(1)} dB`)
}

// assuming the wrong count is what broke it, so prove the failure mode
{
  const log = readLog(read('./_binlogs/twoimu.bin'))
  const wrong = groupBatches(log.batches, 3, batchMode(log.params))
  ok('assuming three gyros on a two-IMU board invents a gyro and loses the post set',
    wrong.length === 2 && wrong.every((g) => g.post.length === 0),
    JSON.stringify(wrong.map((x) => [x.index, x.pre.length, x.post.length])))
}

// post-filter logging alone: no offset, and everything in the log is post
{
  const log = readLog(read('./_binlogs/postonly.bin'))
  const mode = batchMode(log.params)
  ok('INS_LOG_BAT_OPT 2 is post-filter only', mode.kind === 'post' && !mode.offset,
    JSON.stringify(mode))
  const g = groupBatches(log.batches, gyroCount(log), mode)
  ok('and its batches are read as post-filter, not pre',
    g.length === 1 && g[0].post.length > 0 && g[0].pre.length === 0,
    JSON.stringify(g.map((x) => [x.index, x.pre.length, x.post.length])))
}

console.log(`\n${pass.length} passed, ${fail.length} failed`)
for (const [n, note] of fail) console.log(`  FAIL ${n}${note ? `\n       ${note}` : ''}`)
process.exit(fail.length ? 1 : 0)
