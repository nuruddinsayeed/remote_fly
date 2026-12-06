/**
 * Finding the steady part of a flight.
 *
 * A spectrum averaged over a takeoff, a hover and a landing is three
 * different aircraft smeared together: the motors change speed, so the noise
 * moves, and the peaks come out as smears nobody can place a notch on. What
 * is wanted is the longest stretch where the aircraft was holding still and
 * the throttle was steady -- and picking that out by eye every time is the
 * tedious part of this work.
 *
 * The score is deliberately simple and readable rather than clever: slide a
 * window over the flight, and prefer the one where roll, pitch and throttle
 * vary least, provided the motors were actually turning.
 */

/** Mean and standard deviation of a slice, skipping anything not finite. */
function stats (xs, from, to) {
  let n = 0
  let sum = 0
  for (let i = from; i < to; i++) if (Number.isFinite(xs[i])) { sum += xs[i]; n++ }
  if (!n) return null
  const mean = sum / n
  let v = 0
  for (let i = from; i < to; i++) if (Number.isFinite(xs[i])) v += (xs[i] - mean) ** 2
  return { mean, sd: Math.sqrt(v / n), n }
}

/** Index of the first sample at or after `t` in a sorted time array. */
function indexAt (ts, t) {
  let lo = 0
  let hi = ts.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (ts[mid] < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * The steadiest window of about `want` seconds, as [from, to].
 *
 * `flight` is what readLog produces: t/roll/pitch for attitude, and ct/thr
 * for throttle on its own clock. `limit` bounds the search to the span the
 * batch sampler actually covered -- there is no point choosing a beautiful
 * hover from a part of the flight with no IMU samples in it.
 */
export function steadiestWindow (flight, limit, want = 20, esc = null) {
  const t = flight?.t
  if (!t || t.length < 8) return limit || null
  const [lo, hi] = limit || [t[0], t[t.length - 1]]
  const span = hi - lo
  if (!(span > 0)) return limit || null
  // a short flight is taken whole; there is nothing to choose between
  const width = Math.min(want, span * 0.6)
  if (width < 2 || span < 6) return [lo, hi]

  const step = Math.max(width / 8, span / 120)
  let best = null
  for (let from = lo; from + width <= hi + 1e-6; from += step) {
    const to = from + width
    const a = indexAt(t, from)
    const b = indexAt(t, to)
    if (b - a < 5) continue
    const roll = stats(flight.roll, a, b)
    const pitch = stats(flight.pitch, a, b)
    if (!roll || !pitch) continue

    let thrSd = 0
    let thrMean = null
    if (flight.ct?.length) {
      const ca = indexAt(flight.ct, from)
      const cb = indexAt(flight.ct, to)
      const th = stats(flight.thr, ca, cb)
      if (th) { thrSd = th.sd; thrMean = th.mean }
    }
    // Throttle near zero means the motors were not turning: a perfectly
    // still aircraft sitting on the bench scores wonderfully and tells us
    // nothing about vibration in flight.
    if (thrMean !== null && thrMean < 0.05) continue

    // Motor speed is the one that matters most. The noise this page is about
    // *is* the motors, so a window where their speed wandered produces a
    // smeared spectrum however level the aircraft looked.
    let rpmSd = 0
    let rpmMean = null
    if (esc?.length) {
      let sd = 0
      let mean = 0
      let n = 0
      for (const e of esc) {
        const a2 = indexAt(e.t, from)
        const b2 = indexAt(e.t, to)
        const s = stats(e.hz, a2, b2)
        if (s && s.mean > 0) { sd += s.sd; mean += s.mean; n++ }
      }
      if (n) { rpmSd = sd / n; rpmMean = mean / n }
    }
    if (rpmMean !== null && rpmMean < 10) continue    // motors not spinning

    // degrees, throttle fraction and Hz are not the same units, so each is
    // divided by roughly what counts as "a lot" of it
    const score = (roll.sd + pitch.sd) / 4 + thrSd / 0.03 + rpmSd / 3
    if (!best || score < best.score) best = { score, from, to }
  }
  if (!best) return [lo, hi]
  return [best.from, best.to]
}
