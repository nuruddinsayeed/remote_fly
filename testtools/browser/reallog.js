// The filter review against the operator's own flight log: the one from the
// MicoAir743 (two IMUs, pre- and post-filter recorded) that the ArduPilot
// tool was used on, so the two can be compared directly.
const { chromium } = require('playwright')
const OUT = '/tmp/claude-0/-home-claude/f198bd07-7f85-5293-9839-a805b19d27a5/scratchpad/shots'
const LOG = '/tmp/claude-0/-home-claude/f198bd07-7f85-5293-9839-a805b19d27a5/scratchpad/userlog/7.BIN'
const B = process.env.RF || 'http://127.0.0.1:8011'
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1900, height: 1250 }, deviceScaleFactor: 2 })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })

  await page.goto(`${B}/#logs`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: /Filter review/ }).click()
  await page.waitForTimeout(500)
  await page.setInputFiles('input[type=file]', LOG)
  await page.waitForFunction(
    () => /sample sets/.test(document.querySelector('main')?.innerText || ''),
    null, { timeout: 60000 })
  await page.waitForTimeout(2500)

  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Filter review' }) }).first()
  const head = await panel.innerText()
  ok(/7\.BIN/.test(head), 'the log loads', head.slice(0, 200))
  ok(/1 gyro of 2 IMUs/.test(head), 'two IMUs are found, one with batch data', head.slice(0, 260))
  ok(/pre- and post-filter logged/.test(head), 'and the logging mode is read off INS_LOG_BAT_OPT', head.slice(0, 260))
  ok(/2004 Hz|2005 Hz/.test(head), 'at the gyro rate the ArduPilot tool reports', head.slice(0, 260))
  ok(/inspired by|Inspired by/i.test(head), 'the ArduPilot tool is credited')
  ok(/firmware\.ardupilot\.org/.test(await panel.locator('a').first().getAttribute('href') || ''),
    'with a link to it')

  // ── the post-filter trace is there now, not "no post-filter data"
  const spec = page.locator('section').filter({ has: page.getByRole('heading', { name: 'IMU spectrum' }) }).first()
  const specText = await spec.innerText()
  ok(!/no post-filter data/.test(specText), 'the post-filter trace is available', specText.slice(0, 300))
  const postBoxes = spec.locator('div').filter({ hasText: /^Post-filter/ }).first().getByRole('checkbox')
  ok(await postBoxes.first().isEnabled(), 'and its axes can be turned on')
  ok(await postBoxes.first().isChecked(), 'and are on by default')

  // ── flight window picked automatically
  const flight = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Flight data' }) }).first()
  const ft = await flight.innerText()
  const m = /([\d.]+)\s*–\s*([\d.]+)\s*s/.exec(ft.replace(/\s+/g, ' '))
  ok(!!m, 'a window is chosen', ft.slice(0, 160))
  if (m) {
    const [from, to] = [Number(m[1]), Number(m[2])]
    ok(from > 45 && to < 95 && to - from > 15,
      `and it is the hover, not the whole flight (${from}–${to} s)`, `${from}-${to}`)
  }
  ok(await flight.getByRole('button', { name: /Steadiest hover/ }).count() === 1, 'with a button to re-pick it')
  ok(await flight.getByRole('button', { name: /Whole flight/ }).count() === 1, 'and one for the whole flight')
  await flight.screenshot({ path: `${OUT}/70-flight-auto.png` })

  // ── the spectrum tooltip
  const canvas = spec.locator('canvas')
  const bb = await canvas.boundingBox()
  await page.mouse.move(bb.x + bb.width * 0.32, bb.y + bb.height * 0.4)
  await page.waitForTimeout(400)
  const tip = spec.locator('[class*="tip"]').first()
  ok(await tip.count() >= 1, 'hovering the spectrum shows a tooltip')
  if (await tip.count()) {
    const tt = await tip.innerText()
    ok(/Hz/.test(tt) && /dB/.test(tt), 'with the frequency and the amplitude', tt.slice(0, 160))
    ok(/Pre-filter|Post-filter/.test(tt), 'and which trace each reading is', tt.slice(0, 160))
    ok(/RPM/.test(tt), 'and the equivalent RPM', tt.slice(0, 160))
  }
  await spec.screenshot({ path: `${OUT}/71-spectrum-real.png` })

  // ── the spectrogram: colours, key, zoom
  const sg = page.locator('section').filter({ has: page.getByRole('heading', { name: 'IMU spectrogram' }) }).first()
  await sg.scrollIntoViewIfNeeded()
  await page.waitForTimeout(2500)
  const sgText = await sg.innerText()
  ok(/Fundamental/.test(sgText), 'the spectrogram names the fundamental in its key', sgText.slice(0, 300))
  ok(/Harmonic 3/.test(sgText) && /Harmonic 5/.test(sgText),
    'and the 3rd and 5th harmonics this aircraft tracks', sgText.slice(0, 300))
  await sg.screenshot({ path: `${OUT}/72-spectrogram-real.png` })
  // the selection marquee, mid-drag, where it has to stay visible
  const sgc0 = sg.locator('canvas')
  const sb0 = await sgc0.boundingBox()
  await page.mouse.move(sb0.x + sb0.width * 0.45, sb0.y + sb0.height * 0.80)
  await page.mouse.down()
  await page.mouse.move(sb0.x + sb0.width * 0.45, sb0.y + sb0.height * 0.42, { steps: 10 })
  await page.waitForTimeout(350)
  await sg.screenshot({ path: `${OUT}/75-marquee.png` })
  await page.mouse.up()
  await page.waitForTimeout(500)
  await sg.getByRole('button', { name: /Reset zoom/ }).click()
  await page.waitForTimeout(400)

  // drag to zoom
  const sgc = sg.locator('canvas')
  const sb = await sgc.boundingBox()
  await page.mouse.move(sb.x + sb.width * 0.5, sb.y + sb.height * 0.78)
  await page.mouse.down()
  await page.mouse.move(sb.x + sb.width * 0.5, sb.y + sb.height * 0.45, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(700)
  const zoomed = await sg.innerText()
  ok(/showing/.test(zoomed), 'dragging zooms the frequency axis', zoomed.slice(-200))
  ok(await sg.getByRole('button', { name: /Reset zoom/ }).count() === 1, 'with a reset')
  await sg.screenshot({ path: `${OUT}/73-spectrogram-zoom.png` })
  await sg.getByRole('button', { name: /Reset zoom/ }).click()
  await page.waitForTimeout(400)

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
  await page.screenshot({ path: `${OUT}/74-real-full.png`, fullPage: true })
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
