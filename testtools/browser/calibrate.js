// Drive the Accelerometer and Compass pages against the fake flight
// controller: the orientation wizard, the six-position accelerometer
// conversation, and a compass run from start to saved offsets.
//
//   RF_PLAIN=1 node calibrate.js     in a browser without a graphics card
const { chromium } = require('playwright')
const { drawn, seen } = require('./picture')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'
const PLAIN = process.env.RF_PLAIN === '1'
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}

// How the drone has to lie in the picture, which is drawn from behind it: where
// its nose is (blue) and its tail (red), and to which side its top faces, by
// what is on it (white). The pictures of the two sides were once swapped, and
// the ones of nose up and nose down as well.
const across = (p) => p.white.x - p.body.x - (PLAIN ? 0 : 0.08)     // the 3D one has it on its tail, which is to the right
const LIES = {
  'Level, right way up': (p) => p.blue.y < p.red.y - 0.05 && p.blue.x < p.red.x - 0.1 && p.white.y < p.body.y,
  'On its left side': (p) => across(p) < -0.02 && p.blue.x < p.red.x - 0.1,
  'On its right side': (p) => across(p) > 0.02 && p.blue.x < p.red.x - 0.1,
  'Nose down': (p) => p.blue.y > p.red.y + 0.2,
  'Nose up': (p) => p.blue.y < p.red.y - 0.2,
  'Upside down, on its back': (p) => p.blue.y < p.red.y - 0.05 && p.blue.x < p.red.x - 0.1 && p.white.y > p.body.y,
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({
    viewport: { width: 1680, height: 1180 }, deviceScaleFactor: 2,
  })
  await page.addInitScript(() => {
    localStorage.setItem('rf.lang', 'en')        // the checks read English
    localStorage.setItem('rf.theme', 'dark')     // and look for the antennas, which are white in this one only
  })
  if (PLAIN) {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest) }
    })
  }
  const PICTURE = `main [role="img"] ${PLAIN ? 'svg' : 'canvas'}`
  const look = () => (PLAIN ? drawn : seen)(page, PICTURE)
  /** The picture of the drone, once it has stopped turning. */
  const settled = async () => {
    let now = await look()
    for (let i = 0; i < 20; i++) {
      const before = now
      await page.waitForTimeout(300)
      now = await look()
      if (JSON.stringify(now) === JSON.stringify(before)) break
    }
    return now
  }
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })

  await page.goto(`${B}/#config`, { waitUntil: 'networkidle' })
  await page.locator('[class*="frameCard"]').first().waitFor()      // the parameters are loaded by themselves
  await page.waitForTimeout(500)

  // ── the rail is in the order the drone gets set up in
  const rail = await page.locator('nav[aria-label="Configure sections"] button')
    .allInnerTexts()
  ok(rail.join('|').startsWith('Frame type|Ports|Accelerometer|Compass|RC input|Motors'),
    'the Configure rail is in setup order', rail.join(' | '))

  // ───────────────────────── Accelerometer
  await page.getByRole('button', { name: /^Accelerometer$/ }).click()
  await page.waitForTimeout(2500)

  const main = page.locator('main')
  ok(/AHRS_ORIENTATION/.test(await main.innerText()),
    'board orientation comes first, named by its parameter')

  // the live traces turn up once the stream has been asked for
  await page.waitForTimeout(2500)
  const traces = page.locator('canvas[aria-label$="trace"]')
  ok(await traces.count() === 2, 'an accelerometer and a gyroscope trace',
    await traces.count())
  const tabs = page.locator('[role="tab"]')
  ok(await tabs.count() >= 2, 'one tab per IMU', await tabs.count())
  ok(/−?9\.[0-9]|-9\.[0-9]/.test(await main.innerText()),
    'and the accelerometer reads about one g')
  // ArduPilot names the first three IMUs' parameters flat and irregularly, so
  // a pattern-derived name like INS_ACC1OFFS_X finds nothing and the row
  // quietly fills with dashes
  const meta1 = await page.locator('[class*="meta"]').first().innerText()
  ok(/OFFSETS[\s\S]*?-?\d+\.\d\d/.test(meta1)
    && /SCALE[\s\S]*?\d\.\d\d\d/.test(meta1),
  'the IMU 1 offsets and scale are read under their real names',
  meta1.replace(/\n/g, ' '))
  await page.screenshot({ path: `${OUT}/40-accel.png` })

  // the second IMU has its own trace
  await tabs.nth(1).click()
  await page.waitForTimeout(900)
  ok(await page.locator('[role="tab"][aria-selected="true"]').innerText()
    .then((t) => /IMU 2/.test(t)), 'switching IMU tabs works')
  const meta2 = await page.locator('[class*="meta"]').first().innerText()
  ok(meta2 !== meta1 && /-?\d+\.\d\d/.test(meta2),
    'and IMU 2 has its own calibration figures', meta2.replace(/\n/g, ' '))

  // ── the orientation wizard
  await page.getByRole('button', { name: /Measure it/ }).click()
  await page.waitForTimeout(1200)
  ok(/Level/.test(await main.innerText()), 'the wizard asks for the first attitude')
  ok(await page.locator('[role="img"][aria-label*="Level"]').count() === 1
    && await page.locator(PICTURE).count() === 1, 'and draws the drone in it')
  await page.screenshot({ path: `${OUT}/41-orientation.png` })

  // The fake board can be picked up: outside a calibration it takes an
  // ACCELCAL_VEHICLE_POS as "the drone is now in this attitude". Level, nose
  // up, left side down — the three the wizard asks for, in its order.
  const putIn = (pos) => page.evaluate((p) => fetch(
    '/api/config/calibrate/accel/position',
    { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ position: p }) }).then((r) => r.ok), pos)

  let took = 0
  for (const pos of [1, 5, 2]) {
    const btn = page.getByRole('button', { name: /^Take reading/ })
    if (!await btn.count()) break
    await putIn(pos)
    await page.waitForTimeout(2400)          // let the trace fill with the new attitude
    for (let w = 0; w < 25 && await btn.isDisabled(); w++) await page.waitForTimeout(400)
    if (await btn.isDisabled()) break
    await btn.click(); took++
    await page.waitForTimeout(700)
  }
  ok(took >= 2, 'readings can be taken once the drone is still', `took ${took}`)
  const wizText = await main.innerText()
  ok(/Already correct/.test(wizText),
    'and an unrotated board is measured as already correct',
    wizText.slice(wizText.indexOf('BOARD ORIENTATION'), 900).replace(/\n/g, ' '))
  await putIn(1)                             // put it back down
  await page.screenshot({ path: `${OUT}/42-orientation-result.png` })
  const closeBtn = page.getByRole('button', { name: /^Close$|^Leave it$/ })
  ok(await closeBtn.count() >= 1, 'the result can be dismissed')
  await closeBtn.first().click()
  await page.waitForTimeout(600)
  ok(await page.getByRole('button', { name: /Measure it/ }).count() === 1,
    'and the wizard closes')

  // a drone that was never actually moved must not produce an answer
  await page.getByRole('button', { name: /Measure it/ }).click()
  await page.waitForTimeout(1500)
  for (let i = 0; i < 3; i++) {
    const btn = page.getByRole('button', { name: /^Take reading/ })
    if (!await btn.count()) break
    for (let w = 0; w < 25 && await btn.isDisabled(); w++) await page.waitForTimeout(400)
    if (await btn.isDisabled()) break
    await btn.click()
    await page.waitForTimeout(700)
  }
  ok(/No orientation fits/.test(await main.innerText()),
    'a drone that never moved gets no answer at all',
    (await main.innerText()).slice(0, 200).replace(/\n/g, ' '))
  await page.screenshot({ path: `${OUT}/42b-orientation-nofit.png` })
  await page.getByRole('button', { name: /^Close$/ }).first().click()
  await page.waitForTimeout(600)

  // ── level calibration
  await page.getByRole('button', { name: /Calibrate level/ }).click()
  await page.waitForTimeout(4000)
  ok(/Level calibration saved|Levelling/.test(await main.innerText()),
    'a level calibration reports back', (await main.innerText()).slice(0, 200))

  // ── the six-position accelerometer calibration
  await page.getByRole('button', { name: /Calibrate accelerometer/ }).click()
  await page.waitForTimeout(3500)
  ok(/It is in position/.test(await main.innerText()),
    'the board asks for a position and waits')
  await page.screenshot({ path: `${OUT}/43-accel-cal.png` })

  const asked = []
  const wrong = []
  for (let i = 0; i < 6; i++) {
    const btn = page.getByRole('button', { name: /It is in position/ })
    if (!await btn.count()) break
    const label = (await page.locator('[class*="wizSide"] strong').first().innerText()).trim()
    asked.push(label)
    const p = await settled()
    if (!LIES[label]?.(p)) wrong.push(`${label}: ${JSON.stringify(p)}`)
    await btn.click()
    await page.waitForTimeout(2600)
  }
  ok(asked.length === 6, 'all six positions are asked for', asked.join(' → '))
  ok(/left side/i.test(asked.join(' ')) && /nose up/i.test(asked.join(' ')),
    'including the side and nose attitudes', asked.join(' → '))
  ok(!wrong.length, 'and the drone in the picture lies the same way', wrong.join(' | '))
  await page.waitForTimeout(2500)
  ok(/Calibration saved/.test(await main.innerText()),
    'and the run finishes', (await main.innerText()).slice(0, 300))
  await page.screenshot({ path: `${OUT}/44-accel-done.png` })

  // ───────────────────────── Compass
  await page.getByRole('button', { name: /^Compass$/ }).click()
  await page.waitForTimeout(3000)
  const ct = await main.innerText()
  ok(/COMPASS_USE/.test(ct), 'the compass page names its parameters')
  ok(await page.locator('canvas[aria-label$="trace"]').count() === 1,
    'and shows one live field trace')
  ok(await page.locator('[role="tab"]').count() >= 2, 'one tab per compass')
  ok(/mG/.test(ct), 'with the field strength in milliGauss')
  await page.screenshot({ path: `${OUT}/45-compass.png` })

  await page.getByRole('button', { name: /Start compass calibration/ }).click()
  await page.waitForTimeout(2500)
  ok(/Calibrating/.test(await main.innerText()), 'a compass run reports progress',
    (await main.innerText()).slice(0, 220))
  ok(await page.locator('table[class*="calTable"]').count() === 1,
    'per-compass progress is a table')
  await page.screenshot({ path: `${OUT}/46-compass-running.png` })

  for (let i = 0; i < 40; i++) {
    if (/Calibration finished|Calibration failed/.test(await main.innerText())) break
    await page.waitForTimeout(700)
  }
  const done = await main.innerText()
  ok(/Calibration finished/.test(done), 'and finishes', done.slice(0, 260))
  ok(/Fitness|fitness/.test(done), 'reporting a fitness per compass')
  ok(await page.getByRole('button', { name: /Save the offsets/ }).count() === 1,
    'with the offsets offered for saving')
  await page.screenshot({ path: `${OUT}/47-compass-done.png` })
  await page.getByRole('button', { name: /Save the offsets/ }).click()
  await page.waitForTimeout(1200)

  // leaving the page gives the bandwidth back
  await page.getByRole('button', { name: /^Frame type$/ }).click()
  await page.waitForTimeout(4500)      // readings age out after three seconds
  const tel = await page.evaluate(() =>
    fetch('/api/telemetry').then((r) => r.json()))
  ok(Object.keys(tel.imu || {}).length === 0 && Object.keys(tel.mag || {}).length === 0,
    'leaving the calibration pages stops the sensor stream',
    JSON.stringify({ imu: Object.keys(tel.imu || {}), mag: Object.keys(tel.mag || {}) }))

  ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '))
  await browser.close()
  console.log(`\n${fail.length ? `${fail.length} FAILED` : 'all passed'}`)
  process.exit(fail.length ? 1 : 0)
})()
