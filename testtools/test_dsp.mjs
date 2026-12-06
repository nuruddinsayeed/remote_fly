// The signal processing behind the filter review, checked against things
// that are true independently of this code: an analytic FFT, the known gain
// of a notch at its own centre, and ArduPilot's own arithmetic worked by hand.
//
//   node test_dsp.mjs /path/to/drone-dashboard
const ROOT = process.argv[2] || '../drone-dashboard'
const { averageSpectrum, biquadGain, fft, lowPassCoeffs, notchAQ, notchCoeffs, spectrum, toDb } =
  await import(new URL(`${ROOT}/frontend/src/lib/dsp.js`, import.meta.url).href)
const { HarmonicNotch, compositeNotches, harmonicList, centresAt, OPT } =
  await import(new URL(`${ROOT}/frontend/src/lib/notch.js`, import.meta.url).href)

const pass = []; const fail = []
const ok = (name, cond, note = '') => (cond ? pass : fail).push([name, note])
const near = (name, got, want, tol = 1e-6) =>
  ok(name, Math.abs(got - want) <= tol, `got ${got}, want ${want} (±${tol})`)

// ───────────────────────── FFT
{
  // a pure tone must land in exactly one bin, at its own amplitude
  const n = 1024; const fs = 1000; const f0 = 125; const amp = 2.5
  const s = new Float64Array(n)
  for (let i = 0; i < n; i++) s[i] = amp * Math.sin((2 * Math.PI * f0 * i) / fs)
  const out = spectrum(s)
  const bin = Math.round((f0 * n) / fs)
  near('a pure tone reads its own amplitude', out[bin], amp, 0.02)
  const others = [...out].filter((_, i) => Math.abs(i - bin) > 2)
  ok('and nothing much anywhere else', Math.max(...others) < amp * 0.02,
    `biggest stray bin ${Math.max(...others).toExponential(2)}`)

  // DC must not leak: the mean is removed before the transform
  const dc = new Float64Array(n).fill(7)
  ok('a constant signal has no spectrum', Math.max(...spectrum(dc)) < 1e-9)

  // Parseval, loosely: two tones keep their own amplitudes
  // both tones sit exactly on a bin (k * fs / n); a tone between bins leaks
  // into its neighbours and reads low, which is a property of the DFT rather
  // than of this code
  const s2 = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    s2[i] = 1.0 * Math.sin((2 * Math.PI * 125 * i) / fs)
         + 0.5 * Math.sin((2 * Math.PI * 250 * i) / fs)
  }
  const o2 = spectrum(s2)
  near('two tones, first amplitude', o2[Math.round((125 * n) / fs)], 1.0, 0.03)
  near('two tones, second amplitude', o2[Math.round((250 * n) / fs)], 0.5, 0.03)
}
{
  // the FFT itself: a delta transforms to a flat spectrum of ones
  const n = 64
  const re = new Float64Array(n); const im = new Float64Array(n)
  re[0] = 1
  fft(re, im)
  let flat = true
  for (let i = 0; i < n; i++) if (Math.abs(Math.hypot(re[i], im[i]) - 1) > 1e-12) flat = false
  ok('an impulse transforms flat', flat)
  try { fft(new Float64Array(100), new Float64Array(100)); ok('non-power-of-two is refused', false) }
  catch { ok('non-power-of-two is refused', true) }
}
{
  // windows never cross a run boundary
  const runs = [new Float32Array(300), new Float32Array(300)]
  const r = averageSpectrum(runs, 256, 1000)
  ok('one window per 300-sample run', r.windows === 2, `got ${r.windows}`)
  near('and the bin spacing is fs/N', r.resolution, 1000 / 256, 1e-9)
}

// ───────────────────────── the notch, against ArduPilot's own arithmetic
{
  // calculate_A_and_Q, worked by hand:
  //   A = 10^(-40/40) = 0.1
  //   octaves = log2(80 / (80 - 40/2)) * 2 = log2(80/60)*2 = 0.8300749...
  //   Q = sqrt(2^oct) / (2^oct - 1)
  const { A, Q } = notchAQ(80, 40, 40)
  near('A is 10^(-att/40)', A, 0.1, 1e-12)
  const oct = Math.log2(80 / (80 - 20)) * 2
  near('Q follows the bandwidth in octaves', Q, Math.sqrt(2 ** oct) / (2 ** oct - 1), 1e-12)
  ok('a bandwidth wider than twice the centre gives no filter', notchAQ(10, 40, 40).Q === 0)
}
{
  // at its own centre a notch attenuates by very nearly the configured dB
  const fs = 2000; const f0 = 80; const att = 40
  const { A, Q } = notchAQ(f0, 40, att)
  const c = notchCoeffs(fs, f0, A, Q)
  near('40 dB notch is 40 dB down at its centre', toDb(biquadGain(c, f0, fs)), -att, 0.6)
  near('and passes DC untouched', toDb(biquadGain(c, 0, fs)), 0, 1e-6)
  near('and passes well above the notch', toDb(biquadGain(c, 700, fs)), 0, 1.5)
  ok('a notch above Nyquist is not built', notchCoeffs(fs, 1200, A, Q) === null)
  ok('a zero-Q notch is not built', notchCoeffs(fs, f0, A, 0) === null)
}
{
  // the low-pass: -3 dB at its cutoff is the definition
  const fs = 4000
  const c = lowPassCoeffs(fs, 51)
  near('the gyro low-pass is 3 dB down at its cutoff', toDb(biquadGain(c, 51, fs)), -3.0, 0.35)
  near('and flat at DC', toDb(biquadGain(c, 0, fs)), 0, 1e-9)
  ok('well above the cutoff it is far down', toDb(biquadGain(c, 500, fs)) < -35,
    `${toDb(biquadGain(c, 500, fs)).toFixed(1)} dB`)
  ok('a zero cutoff passes everything', lowPassCoeffs(fs, 0) === null)
}

// ───────────────────────── composition
{
  ok('no option is a single notch', compositeNotches(0) === 1)
  ok('bit 0 is a double notch', compositeNotches(OPT.DOUBLE) === 2)
  ok('bit 4 is a triple notch', compositeNotches(OPT.TRIPLE) === 3)
  ok('bit 6 is a quintuple notch', compositeNotches(OPT.QUINTUPLE) === 5)
  ok('double wins over triple, as the firmware orders them',
    compositeNotches(OPT.DOUBLE | OPT.TRIPLE) === 2)
  ok('harmonics 21 means the 1st, 3rd and 5th',
    JSON.stringify(harmonicList(21)) === JSON.stringify([1, 3, 5]))
  ok('harmonics 1 is the fundamental alone',
    JSON.stringify(harmonicList(1)) === JSON.stringify([1]))
}
{
  const fs = 2000
  const base = { enable: true, freq: 80, bw: 40, att: 40, fmRat: 1, harmonics: 1, opts: 0, mode: 0 }
  const single = new HarmonicNotch(base, fs)
  ok('one harmonic, one notch', single.biquads([80]).length === 1)

  const three = new HarmonicNotch({ ...base, harmonics: 21 }, fs)
  ok('1st/3rd/5th harmonics is three notches', three.biquads([80]).length === 3,
    `${three.biquads([80]).length}`)
  const cs = three.centres([80]).map((c) => Math.round(c.hz))
  ok('placed at 80, 240 and 400 Hz', JSON.stringify(cs) === JSON.stringify([80, 240, 400]),
    JSON.stringify(cs))

  const dbl = new HarmonicNotch({ ...base, opts: OPT.DOUBLE }, fs)
  ok('a double notch is two biquads, not three', dbl.biquads([80]).length === 2,
    `${dbl.biquads([80]).length}`)
  const tri = new HarmonicNotch({ ...base, opts: OPT.TRIPLE }, fs)
  ok('a triple notch is three', tri.biquads([80]).length === 3)
  const qui = new HarmonicNotch({ ...base, opts: OPT.QUINTUPLE }, fs)
  ok('a quintuple notch is five', qui.biquads([80]).length === 5)

  // a double notch still reaches the attenuation it was asked for
  const g = (nf, f) => toDb(nf.biquads([80]).reduce((a, c) => a * biquadGain(c, f, fs), 1))
  ok('a double notch still gets to about 40 dB at the centre', g(dbl, 80) < -30,
    `${g(dbl, 80).toFixed(1)} dB`)
  // the two notches sit at centre * (1 ± bandwidth/(32*centre)), so the
  // stopband has two minima with a shallower point between them -- the flat
  // bottom the parameter description is describing
  ok('its two minima are at the spread points, deeper than the single there',
    g(dbl, 78.75) < -45 && g(dbl, 81.25) < -45 && g(dbl, 78.75) < g(single, 78.75),
    `78.75 ${g(dbl, 78.75).toFixed(1)} / 81.25 ${g(dbl, 81.25).toFixed(1)} dB`)
  ok('and it is deeper than the single across the band around the centre',
    g(dbl, 76) < g(single, 76) && g(dbl, 84) < g(single, 84),
    `76 Hz double ${g(dbl, 76).toFixed(1)} vs single ${g(single, 76).toFixed(1)}`)
  ok('while the single, being lower Q, reaches further out',
    g(single, 95) < g(dbl, 95),
    `95 Hz single ${g(single, 95).toFixed(1)} vs double ${g(dbl, 95).toFixed(1)}`)

  // above Nyquist the firmware simply does not run the notch
  const high = new HarmonicNotch({ ...base, harmonics: 0xffff }, fs)
  const placed = high.biquads([80])
  // 0.48 * 2000 = 960, and the firmware disables at >= the limit, so the
  // 12th harmonic at exactly 960 Hz is not run: eleven, not twelve
  ok('harmonics at or above 0.48 of the sample rate are dropped',
    placed.length === 11, `${placed.length}`)

  // the low-frequency fade and cut-off
  const fm = new HarmonicNotch({ ...base, freq: 80, fmRat: 0.5 }, fs)   // min 40 Hz
  ok('a centre below a quarter of the minimum is dropped', fm.one(5, 1, 1) === null)
  ok('a centre between is faded, not dropped', fm.one(25, 1, 1) !== null)
  ok('and a centre above the minimum is built', fm.one(60, 1, 1) !== null)
}
{
  // dynamic tracking
  const cfg = { freq: 80, fmRat: 0.5, ref: 0.2, mode: 1, opts: 0 }
  near('throttle mode scales by sqrt(throttle/ref)',
    centresAt(cfg, { throttle: 0.8 })[0], 80 * Math.sqrt(0.8 / 0.2), 1e-9)
  near('and never goes below FM_RAT of the configured frequency',
    centresAt(cfg, { throttle: 0.001 })[0], 40, 1e-9)
  const esc = { freq: 80, fmRat: 0.5, mode: 3, opts: 0 }
  near('ESC mode averages the motors', centresAt(esc, { escHz: [100, 120, 140, 160] })[0], 130, 1e-9)
  const dyn = { ...esc, opts: OPT.DYNAMIC_HARMONIC }
  ok('with dynamic harmonics each motor gets its own notch',
    centresAt(dyn, { escHz: [100, 120, 140, 160] }).length === 4)
  ok('fixed mode ignores the motors', centresAt({ freq: 80, mode: 0 }, { escHz: [200] })[0] === 80)
}

console.log(`\n${pass.length} passed, ${fail.length} failed`)
for (const [n, note] of fail) console.log(`  FAIL ${n}${note ? `\n       ${note}` : ''}`)
process.exit(fail.length ? 1 : 0)
