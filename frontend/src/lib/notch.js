/**
 * ArduPilot's harmonic notch filter, as a frequency response.
 *
 * This is the model behind the estimated post-filter curve: given the
 * INS_HNTCH_* parameters and a centre frequency, it places exactly the notches
 * the firmware would place and returns their combined gain at any frequency.
 * It follows HarmonicNotchFilter::init / update / set_center_frequency, down
 * to the details that are easy to miss and change the answer:
 *
 *   - A and Q come from the bandwidth divided by the number of composite
 *     notches, so a double notch is two narrower notches, not two wide ones.
 *   - the composite notches are spread by bandwidth / (32 * centre), and the
 *     spread is applied last, after the harmonic multiplier and the minimum,
 *     so the group stays symmetric about its centre.
 *   - a notch at or above 0.48 of the sample rate is not run at all.
 *   - below INS_HNTCH_FM_RAT of the reference the attenuation fades out
 *     linearly rather than switching off, and below a quarter of it the notch
 *     is dropped -- unless the TreatLowAsMin option is set, which instead
 *     scales the floor up with the harmonic.
 *
 * Getting any of these wrong produces a plausible-looking curve that would
 * send someone to fly a tune that does not exist, which is worse than no
 * curve at all.
 */
import { chainGain, lowPassCoeffs, notchAQ, notchCoeffs } from './dsp.js'

export const NYQUIST_CUTOFF = 0.48        // HARMONIC_NYQUIST_CUTOFF
export const ATTENUATION_CUTOFF = 0.25    // NOTCHFILTER_ATTENUATION_CUTOFF

// INS_HNTCH_OPTS bits, from HarmonicNotchFilterParams::Options
export const OPT = {
  DOUBLE: 1 << 0,
  DYNAMIC_HARMONIC: 1 << 1,
  LOOP_RATE: 1 << 2,
  ALL_IMUS: 1 << 3,
  TRIPLE: 1 << 4,
  LOW_AS_MIN: 1 << 5,
  QUINTUPLE: 1 << 6,
}

// INS_HNTCH_MODE
export const MODE = {
  0: 'Fixed',
  1: 'Throttle',
  2: 'RPM sensor',
  3: 'ESC Telemetry',
  4: 'In-flight FFT',
  5: 'RPM sensor 2',
}

/** How many notches each centre becomes: num_composite_notches(). */
export function compositeNotches (opts) {
  if (opts & OPT.DOUBLE) return 2
  if (opts & OPT.TRIPLE) return 3
  if (opts & OPT.QUINTUPLE) return 5
  return 1
}

/** The harmonics bitmask as a list of multipliers: bit 0 is the fundamental. */
export function harmonicList (mask) {
  const out = []
  for (let i = 0; i < 16; i++) if (mask & (1 << i)) out.push(i + 1)
  return out
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const lerp = (from, to, x, x0, x1) =>
  x1 === x0 ? to : from + ((to - from) * (x - x0)) / (x1 - x0)

/**
 * One configured notch filter.
 *
 * `cfg` is the parameter set as it appears in the aircraft:
 *   { enable, freq, bw, att, ref, fmRat, harmonics, opts, mode }
 */
export class HarmonicNotch {
  constructor (cfg, sampleRate) {
    this.cfg = cfg
    this.fs = sampleRate
    this.composite = compositeNotches(cfg.opts || 0)
    this.harmonics = harmonicList(cfg.harmonics || 1)
    this.nyquist = sampleRate * NYQUIST_CUTOFF

    // init(): A and Q are computed once, from the configured centre
    const bw = Math.max(0, cfg.bw || 0)
    const bandwidthLimit = bw * 0.52
    this.minFreq = (cfg.freq || 0) * (cfg.fmRat ?? 1)
    const centre = clamp(cfg.freq || 0, bandwidthLimit, this.nyquist)
    this.spread = centre > 0 ? bw / (32 * centre) : 0
    const { A, Q } = notchAQ(centre, bw / this.composite, cfg.att ?? 40)
    this.A = A
    this.Q = Q
    this.enabled = !!cfg.enable && Q > 0 && centre > 0
  }

  /** set_center_frequency(): one notch, or null if the firmware disables it. */
  one (centreHz, spreadMul, harmonicMul) {
    let c = centreHz * harmonicMul
    if (c >= this.nyquist) return null
    let minFreq = this.minFreq
    let A = this.A
    if (this.cfg.opts & OPT.LOW_AS_MIN) {
      minFreq *= harmonicMul
    } else {
      const disableAt = minFreq * ATTENUATION_CUTOFF
      if (c < disableAt) return null
      if (c < minFreq) A = lerp(A, 1.0, c, minFreq, disableAt)
    }
    c = Math.max(c, minFreq)
    c *= spreadMul
    return notchCoeffs(this.fs, c, A, this.Q)
  }

  /** Every biquad this filter runs for a given set of centre frequencies. */
  biquads (centres) {
    if (!this.enabled) return []
    const out = []
    for (const mul of this.harmonics) {
      for (const raw of centres) {
        const c = clamp(raw, 0, this.nyquist)
        if (this.composite !== 2) out.push(this.one(c, 1, mul))
        if (this.composite > 1) {
          out.push(this.one(c, 1 - this.spread, mul))
          out.push(this.one(c, 1 + this.spread, mul))
        }
        if (this.composite > 3) {
          out.push(this.one(c, 1 - 2 * this.spread, mul))
          out.push(this.one(c, 1 + 2 * this.spread, mul))
        }
      }
    }
    return out.filter(Boolean)
  }

  /**
   * Where each notch sits and how wide it is, for the tracking lines on a
   * spectrogram and the shaded bands on a spectrum.
   *
   * Q is computed once, from the fundamental, and every harmonic reuses it --
   * so a notch at the fifth harmonic is five times as wide in Hz as the one
   * at the fundamental. The -3 dB width of a biquad notch is centre / Q,
   * which is the number that says whether a peak is actually covered.
   */
  centres (centres) {
    if (!this.enabled) return []
    const out = []
    for (const mul of this.harmonics) {
      for (const raw of centres) {
        const c = clamp(raw, 0, this.nyquist) * mul
        if (c > 0 && c < this.nyquist) {
          out.push({ harmonic: mul, hz: c, bw: this.Q > 0 ? c / this.Q : 0 })
        }
      }
    }
    return out
  }
}

/**
 * Pull one notch's parameters out of a table, under either spelling.
 * INS_HNTCH_* is the first filter; the rest are INS_HNTC2_*, INS_HNTC3_*,
 * INS_HNTC4_*.
 */
export const notchPrefix = (n) => (n === 1 ? 'INS_HNTCH_' : `INS_HNTC${n}_`)

export function readNotch (get, n) {
  const p = notchPrefix(n)
  const v = (k, d) => {
    const x = get(p + k)
    return x === undefined || x === null || Number.isNaN(x) ? d : Number(x)
  }
  return {
    n,
    enable: v('ENABLE', 0) >= 0.5,
    freq: v('FREQ', 0),
    bw: v('BW', 0),
    att: v('ATT', 40),
    ref: v('REF', 0),
    fmRat: v('FM_RAT', 1),
    harmonics: Math.round(v('HMNCS', 1)),
    opts: Math.round(v('OPTS', 0)),
    mode: Math.round(v('MODE', 0)),
    escMask: Math.round(v('ESCMSK', 0)),
  }
}

/**
 * The whole gyro filter chain's gain at one frequency: every enabled notch,
 * then the low-pass INS_GYRO_FILTER.
 */
export function chainFor (notches, centresFor, gyroFilterHz, sampleRate) {
  const chain = []
  for (const nf of notches) chain.push(...nf.biquads(centresFor(nf)))
  const lp = lowPassCoeffs(sampleRate, gyroFilterHz)
  if (lp) chain.push(lp)
  return chain
}

/** |H(f)| of that chain across a frequency axis. */
export function responseOver (chain, freqs, sampleRate) {
  const out = new Float64Array(freqs.length)
  for (let i = 0; i < freqs.length; i++) out[i] = chainGain(chain, freqs[i], sampleRate)
  return out
}

/**
 * The centre frequency a notch is tracking at a moment in the flight.
 *
 * Fixed notches sit at INS_HNTCH_FREQ. The dynamic modes follow the motors:
 * ESC telemetry and the RPM sensors give a rotation rate directly, and
 * throttle mode scales the configured frequency by the square root of
 * throttle over the reference, which is how thrust and rotor speed relate.
 * Below FM_RAT of the configured frequency the firmware stops following.
 */
export function centresAt (cfg, { escHz, throttle }) {
  const floor = cfg.freq * (cfg.fmRat ?? 1)
  if (cfg.mode === 0 || !cfg.mode) return [cfg.freq]
  if (cfg.mode === 1) {
    if (!cfg.ref || !(throttle > 0)) return [cfg.freq]
    return [Math.max(floor, cfg.freq * Math.sqrt(throttle / cfg.ref))]
  }
  // 2, 3 and 5 all end up as a measured rotation rate in Hz
  if (escHz && escHz.length) {
    const used = cfg.opts & OPT.DYNAMIC_HARMONIC ? escHz : [mean(escHz)]
    return used.filter((x) => x > 0).map((x) => Math.max(floor, x))
  }
  return [cfg.freq]
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

/** Index of the last sample at or before `t`, by binary search. */
function at (ts, t) {
  let lo = 0
  let hi = ts.length - 1
  if (!ts.length || t <= ts[0]) return 0
  if (t >= ts[hi]) return hi
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ts[mid] <= t) lo = mid
    else hi = mid - 1
  }
  return lo
}

/**
 * Each motor's rotation rate at one moment, interpolated.
 *
 * This is what makes the tracking lines on the spectrogram follow the noise
 * instead of sitting flat: a dynamic notch is chasing the motors from one
 * loop to the next, so drawing it at the window's average frequency shows a
 * straight line where the firmware was actually drawing a wiggle -- and a
 * straight line through a sloping band is indistinguishable from a notch
 * that is missing it.
 */
export function escAt (esc, t) {
  const out = []
  for (const e of esc || []) {
    if (!e.t?.length) continue
    const i = at(e.t, t)
    const j = Math.min(i + 1, e.t.length - 1)
    const span = e.t[j] - e.t[i]
    const k = span > 0 ? (t - e.t[i]) / span : 0
    const hz = e.hz[i] + (e.hz[j] - e.hz[i]) * Math.max(0, Math.min(1, k))
    if (hz > 0) out.push(hz)
  }
  return out
}

/** Throttle at one moment, from CTUN's own clock. */
export function throttleAt (flight, t) {
  if (!flight?.ct?.length) return null
  const i = at(flight.ct, t)
  const v = flight.thr[i]
  return Number.isFinite(v) ? v : null
}
