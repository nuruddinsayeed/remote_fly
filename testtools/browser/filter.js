// The filter review, end to end in a browser: drop a log whose contents are
// known, check the page reads it, shows the right peaks, lets the filters be
// edited and recalculated, and writes the result to the flight controller.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const LOGS = process.env.RF_BINLOGS || '../_binlogs'
const B = process.env.RF || 'http://127.0.0.1:8011'
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}
const val = async (name) => {
  const r = await (await fetch(`${B}/api/params`)).json()
  const p = (r.params || []).find((x) => x.name === name)
  return p ? p.value : undefined
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1680, height: 1200 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })

  await page.goto(`${B}/#logs`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)

  // ── the vertical rail
  const rail = page.locator('nav[aria-label="Log pages"]')
  ok(await rail.count() === 1, 'the Logs tab has a vertical rail')
  ok(await rail.getByRole('button', { name: /Flight controller logs/ }).count() === 1,
    'with the existing log download page')
  const tab = rail.getByRole('button', { name: /Filter review/ })
  ok(await tab.count() === 1, 'and a Filter review page')
  await tab.click()
  await page.waitForTimeout(600)

  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Filter review' }) }).first()
  ok(await panel.count() === 1, 'the filter review opens')
  ok(/Drop a \.bin log here/.test(await panel.innerText()), 'and invites a log to be dropped')

  // ── load the log with the known tones in it
  await page.setInputFiles('input[type=file]', `${LOGS}/known.bin`)
  await page.waitForTimeout(400)
  await page.waitForFunction(
    () => /sample sets/.test(document.querySelector('main')?.innerText || ''),
    null, { timeout: 30000 })
  const summary = await panel.innerText()
  ok(/known\.bin/.test(summary), 'the file name is shown', summary.slice(0, 200))
  ok(/12 sample sets/.test(summary), 'with the number of sample sets', summary.slice(0, 300))
  ok(/1 gyro/.test(summary), 'and the gyro count')
  ok(/2048 Hz/.test(summary), 'and the sample rate off the log', summary.slice(0, 300))

  // ── flight data, with a draggable window
  const flight = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Flight data' }) }).first()
  ok(await flight.count() === 1, 'the flight data plot is there')
  ok(/s analysed/.test(await flight.innerText()), 'and says how much is being analysed')
  ok(await flight.locator('canvas').count() === 1, 'drawn on a canvas')

  // ── the spectrum
  const spec = page.locator('section').filter({ has: page.getByRole('heading', { name: 'IMU spectrum' }) }).first()
  ok(await spec.count() === 1, 'the IMU spectrum is there')
  const specText = await spec.innerText()
  ok(/Pre-filter/.test(specText) && /Post-filter/.test(specText)
    && /Estimated post-filter/.test(specText), 'with all three sets', specText.slice(0, 300))
  ok(/windows averaged/.test(specText), 'and says how many windows were averaged')
  ok(await spec.getByRole('checkbox').count() >= 9, 'three axes for each set',
    String(await spec.getByRole('checkbox').count()))

  // the estimate needs turning on, and then it draws
  await spec.locator('div').filter({ hasText: /^Estimated post-filter/ }).first()
    .getByRole('checkbox').first().check()
  await page.waitForTimeout(500)
  ok(errs.length === 0, 'turning the estimate on does not error', errs.join(' | '))
  await spec.screenshot({ path: `${OUT}/60-imu-spectrum.png` })

  // ── filter configuration, seeded from the log's own parameters
  const cfgPanel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Filter configuration' }) }).first()
  ok(await cfgPanel.count() === 1, 'the filter configuration is there')
  const cfgText = await cfgPanel.innerText()
  ok(/INS_GYRO_FILTER/.test(cfgText), 'it names the real parameters', cfgText.slice(0, 200))
  ok(/INS_HNTCH/.test(cfgText) && /INS_HNTC2/.test(cfgText), 'all four notches are reachable')
  const freq = cfgPanel.locator('input').nth(2)
  const seeded = await cfgPanel.locator('input[inputmode="decimal"]').first().inputValue()
  ok(seeded === '51', 'INS_GYRO_FILTER is seeded from the log (51)', seeded)
  ok(/3: ESC Telemetry/.test(cfgText), 'and the tracking mode comes from the log too',
    cfgText.slice(0, 400))
  ok(/tracking/.test(cfgText), 'it says what the notch is tracking over this window')

  // ── recalculate
  const recalc = cfgPanel.getByRole('button', { name: /Recalculate/ })
  ok(await recalc.isDisabled(), 'Recalculate is off until something changes')
  const bw = cfgPanel.locator('input[inputmode="decimal"]').nth(3)   // BW
  await bw.fill('30')
  await page.waitForTimeout(300)
  ok(!(await recalc.isDisabled()), 'and comes alive when a value is edited')
  await recalc.click()
  await page.waitForTimeout(800)
  ok(errs.length === 0, 'recalculating does not error', errs.join(' | '))
  await cfgPanel.screenshot({ path: `${OUT}/61-filter-config.png` })

  // ── spectrogram
  const sg = page.locator('section').filter({ has: page.getByRole('heading', { name: 'IMU spectrogram' }) }).first()
  ok(await sg.count() === 1, 'the spectrogram is there')
  await page.waitForFunction(
    () => /columns/.test(document.querySelector('main')?.innerText || ''),
    null, { timeout: 30000 })
  const sgText = await sg.innerText()
  ok(/columns/.test(sgText) && /bins/.test(sgText), 'with its size', sgText.slice(0, 200))
  ok(/Notch tracking/.test(sgText), 'and notch tracking toggles')
  // filtering and axis are toggle rows rather than dropdowns: on a page this
  // dense, one click beats open-pick-close
  const segs = await sg.locator('[class*="segGroup"] label').allInnerTexts()
  ok(segs.map((x) => x.trim()).join('|')
    === 'Pre-filter|Post-filter|Estimated post-filter|X|Y|Z',
  'with pre/post and the axis as toggle rows', segs.join('|'))
  ok(await sg.locator('[class*="segGroup"] input[type="radio"]').count() === 6
    && await sg.locator('select').count() === 0,
  'and no dropdowns left on the spectrogram',
  `${await sg.locator('select').count()} selects`)
  await sg.screenshot({ path: `${OUT}/62-spectrogram.png` })

  // ── write the result to the flight controller, once its parameters are here
  const write = cfgPanel.getByRole('button', { name: /Write to the flight controller/ })
  ok(await write.count() === 1, 'there is a write button')
  for (let i = 0; i < 150 && !await write.isEnabled(); i++) await page.waitForTimeout(100)
  const before = await val('INS_HNTCH_BW')
  ok(before === 40, 'the flight controller starts at BW 40', String(before))
  await write.click()
  await page.waitForTimeout(3500)
  const after = await val('INS_HNTCH_BW')
  ok(after === 30, 'and the edited bandwidth reaches the aircraft', String(after))
  const after2 = await cfgPanel.innerText()
  ok(/written/.test(after2), 'the panel reports the write', after2.slice(-200))
  // nothing may be refused: the panel only offers parameters this aircraft
  // actually has, so a refusal means it offered one that does not exist
  ok(/0 refused/.test(after2), 'and nothing was refused', after2.slice(-240))
  // the panel names what it is leaving out rather than offering it and
  // letting the flight controller refuse it
  ok(/so they are left out|so it is left out/.test(after2),
    'parameters the board does not have are named as left out', after2.slice(-260))
  ok(/This flight controller has no/.test(after2) && /INS_HNTC3_ENABLE/.test(after2),
    'and the missing notches are the ones named', after2.slice(-260))

  await page.screenshot({ path: `${OUT}/63-filter-review-full.png`, fullPage: true })
  ok(errs.length === 0, 'no page errors anywhere', errs.join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
