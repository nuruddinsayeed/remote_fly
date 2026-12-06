/**
 * The signal processing behind the filter review: an FFT, a window, and the
 * frequency response of the biquads ArduPilot actually runs.
 *
 * Nothing here is approximate. The notch and low-pass coefficients are the
 * ones the firmware computes (NotchFilter::init_with_A_and_Q and
 * DigitalBiquadFilter::compute_params), so the estimated post-filter curve
 * is what the aircraft would really produce, not a sketch of it. That is the
 * whole point of the page: changing a number here has to predict the next
 * flight well enough to be worth not flying.
 */

// ───────────────────────── FFT

/**
 * In-place radix-2 FFT. `re` and `im` are Float64Array of the same power-of-two
 * length. Iterative Cooley-Tukey: bit-reversal, then log2(n) butterfly passes.
 */
export function fft (re, im) {
  const n = re.length
  if (n <= 1) return
  if ((n & (n - 1)) !== 0) throw new Error(`FFT length ${n} is not a power of two`)

  for (let i = 1, j = 0; i < n; i++) {        // bit-reversal permutation
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wr = Math.cos(ang)
    const wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1
      let ci = 0
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k]
        const ai = im[i + k]
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr
        re[i + k] = ar + br
        im[i + k] = ai + bi
        re[i + k + len / 2] = ar - br
        im[i + k + len / 2] = ai - bi
        const ncr = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = ncr
      }
    }
  }
}

/** Hanning window of length n, and the coherent gain to divide results by. */
export function hann (n) {
  const w = new Float64Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)))
    sum += w[i]
  }
  return { w, gain: sum / n }
}

export const nextPow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(1, n)))
export const prevPow2 = (n) => 2 ** Math.floor(Math.log2(Math.max(1, n)))

/**
 * Amplitude spectrum of one window of samples.
 *
 * Returns single-sided amplitude in the signal's own units, corrected for the
 * window's coherent gain, so a 1 rad/s sine reads 1 at its bin whatever the
 * window length.
 */
export function spectrum (samples, { window } = {}) {
  const n = samples.length
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  const win = window || hann(n)
  let mean = 0
  for (let i = 0; i < n; i++) mean += samples[i]
  mean /= n
  for (let i = 0; i < n; i++) re[i] = (samples[i] - mean) * win.w[i]
  fft(re, im)
  const half = n / 2
  const out = new Float64Array(half)
  const scale = 2 / (n * win.gain)
  for (let i = 0; i < half; i++) out[i] = Math.hypot(re[i], im[i]) * scale
  out[0] /= 2
  return out
}

/**
 * Average the spectra of every window across a set of sample runs.
 *
 * Each batch in the log is one continuous run of samples; windows never cross
 * a batch boundary, because the gap between batches is not signal and an FFT
 * across it would smear a step into every bin.
 */
export function averageSpectrum (runs, size, sampleRate) {
  const win = hann(size)
  const half = size / 2
  const acc = new Float64Array(half)
  let used = 0
  for (const run of runs) {
    for (let at = 0; at + size <= run.length; at += size) {
      const s = spectrum(run.subarray(at, at + size), { window: win })
      for (let i = 0; i < half; i++) acc[i] += s[i]
      used++
    }
  }
  if (used) for (let i = 0; i < half; i++) acc[i] /= used
  const freq = new Float64Array(half)
  for (let i = 0; i < half; i++) freq[i] = (i * sampleRate) / size
  return { freq, amp: acc, windows: used, resolution: sampleRate / size }
}

// ───────────────────────── biquad frequency response

/**
 * |H(f)| of one biquad, from its coefficients, with a0 already divided out:
 *
 *     H(z) = (b0 + b1 z^-1 + b2 z^-2) / (1 + a1 z^-1 + a2 z^-2)
 *
 * evaluated on the unit circle at z = e^{jw}.
 */
export function biquadGain (c, freq, sampleRate) {
  const w = (2 * Math.PI * freq) / sampleRate
  const cw = Math.cos(w)
  const sw = Math.sin(w)
  const c2w = Math.cos(2 * w)
  const s2w = Math.sin(2 * w)
  const nr = c.b0 + c.b1 * cw + c.b2 * c2w
  const ni = -(c.b1 * sw + c.b2 * s2w)
  const dr = 1 + c.a1 * cw + c.a2 * c2w
  const di = -(c.a1 * sw + c.a2 * s2w)
  const den = Math.hypot(dr, di)
  return den === 0 ? 0 : Math.hypot(nr, ni) / den
}

/**
 * ArduPilot's notch biquad: NotchFilter::init_with_A_and_Q.
 *
 *     omega = 2 pi fc / fs ,  alpha = sin(omega) / 2Q
 *     b0 = 1 + alpha A^2 , b1 = -2 cos(omega) , b2 = 1 - alpha A^2
 *     a0 = 1 + alpha     , a1 = b1            , a2 = 1 - alpha
 */
export function notchCoeffs (sampleRate, centerHz, A, Q) {
  if (!(centerHz > 0) || centerHz >= 0.5 * sampleRate || !(Q > 0)) return null
  const omega = (2 * Math.PI * centerHz) / sampleRate
  const alpha = Math.sin(omega) / (2 * Q)
  const a0 = 1 + alpha
  const b1 = -2 * Math.cos(omega)
  return {
    b0: (1 + alpha * A * A) / a0,
    b1: b1 / a0,
    b2: (1 - alpha * A * A) / a0,
    a1: b1 / a0,
    a2: (1 - alpha) / a0,
  }
}

/**
 * Attenuation and quality from the shape the parameters ask for:
 * NotchFilter::calculate_A_and_Q.
 */
export function notchAQ (centerHz, bandwidthHz, attenuationDb) {
  const A = 10 ** (-attenuationDb / 40)
  if (centerHz > 0.5 * bandwidthHz) {
    const octaves = Math.log2(centerHz / (centerHz - bandwidthHz / 2)) * 2
    return { A, Q: Math.sqrt(2 ** octaves) / (2 ** octaves - 1) }
  }
  return { A, Q: 0 }
}

/**
 * ArduPilot's second-order low-pass, INS_GYRO_FILTER:
 * DigitalBiquadFilter::compute_params. A zero cutoff passes everything.
 */
export function lowPassCoeffs (sampleRate, cutoffHz) {
  const fc = Math.min(cutoffHz, sampleRate * 0.4)
  if (!(fc > 0)) return null
  const fr = sampleRate / fc
  const ohm = Math.tan(Math.PI / fr)
  const c = 1 + 2 * Math.cos(Math.PI / 4) * ohm + ohm * ohm
  const b0 = (ohm * ohm) / c
  return {
    b0,
    b1: 2 * b0,
    b2: b0,
    a1: (2 * (ohm * ohm - 1)) / c,
    a2: (1 - 2 * Math.cos(Math.PI / 4) * ohm + ohm * ohm) / c,
  }
}

/** |H(f)| of a chain of biquads: the product of their magnitudes. */
export function chainGain (chain, freq, sampleRate) {
  let g = 1
  for (const c of chain) if (c) g *= biquadGain(c, freq, sampleRate)
  return g
}

export const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-30))
export const fromDb = (db) => 10 ** (db / 20)
