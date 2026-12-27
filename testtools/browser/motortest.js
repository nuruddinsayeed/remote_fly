// The bug this reproduces: ArduPilot arms the motors for the length of a
// motor test. The Configure page read that as an aircraft arming itself,
// hid the whole test panel and told the operator to disarm the thing its own
// Spin button had just armed. Run against fake_fc.py, which now arms the same
// way the real firmware does.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1680, height: 1080 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))

  await page.goto(`${B}/#config`, { waitUntil: 'networkidle' })
  await page.locator('[class*="frameCard"]').first().waitFor()      // the parameters are loaded by themselves
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^Motors$/ }).click()
  await page.waitForTimeout(600)
  await page.getByRole('checkbox', { name: /Propellers are off/ }).check()
  await page.waitForTimeout(400)

  // ── a single motor spin
  await page.getByRole('button', { name: /^Motor 1$/ }).click()
  await page.waitForTimeout(1600)
  const armed = await (await fetch(`${B}/api/telemetry`)).json()
  ok(armed.armed === true, 'the flight controller really does arm for the test', JSON.stringify(armed.motor_test))
  ok(armed.motor_test?.active === true, 'and the backend knows the test is why')

  const body = await page.locator('main').innerText()
  ok(!/Disarm before testing motors/.test(body),
    'the page does not tell the operator to disarm its own test', body.slice(0, 220))
  ok(/armed because the test is running/.test(body),
    'it explains why the motors are armed instead', body.slice(0, 220))
  ok(await page.getByRole('button', { name: /^Motor 2$/ }).count() === 1,
    'and the motor buttons are still there')
  ok(await page.getByRole('button', { name: /Guided mapping/ }).count() === 1,
    'as is guided mapping')
  ok(await page.getByRole('button', { name: /Emergency landing/ }).count() === 0,
    'no emergency-landing button for a bench test')
  await page.screenshot({ path: `${OUT}/30-motortest-armed.png`, fullPage: true })

  // ── the same during the guided run, which is where it was reported
  await page.getByRole('button', { name: /Guided mapping/ }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^Spin$/ }).click()
  await page.waitForTimeout(1600)
  ok(await page.locator('[class*="wizard"]').count() === 1,
    'the guided run survives its own spin')
  const picks = page.locator('[class*="wizard"] g[role="button"]')
  ok(await picks.count() === 4, 'and every motor is still clickable', await picks.count())
  await page.screenshot({ path: `${OUT}/31-motortest-wizard.png` })

  // click one through to the next step
  await picks.nth(0).click()
  await page.waitForTimeout(500)
  ok(/2\/4/.test(await page.locator('[class*="wizard"]').innerText()),
    'picking a motor moves the run on')

  // ── stop ends it and the aircraft disarms again
  await page.getByRole('button', { name: /Cancel/ }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^Stop$/ }).click()
  await page.waitForTimeout(2500)
  const after = await (await fetch(`${B}/api/telemetry`)).json()
  ok(after.armed === false, 'stopping the test disarms', JSON.stringify(after.motor_test))
  ok(after.motor_test?.active === false, 'and clears the test state')

  // ── a genuine arm still blocks the test
  await fetch(`${B}/api/arm`, { method: 'POST' })
  await page.waitForTimeout(2000)
  const body2 = await page.locator('main').innerText()
  ok(/Disarm before testing motors/.test(body2),
    'arming for real still blocks motor testing', body2.slice(0, 200))
  ok(await page.getByRole('button', { name: /Emergency landing/ }).count() >= 1,
    'and the emergency-landing button does come back')
  await page.screenshot({ path: `${OUT}/32-really-armed.png` })
  await fetch(`${B}/api/disarm`, { method: 'POST' })
  await page.waitForTimeout(1500)

  // ── Ports: the bit lists are folded away
  await page.getByRole('button', { name: /^Ports$/ }).click()
  await page.waitForTimeout(800)
  const ports = await page.locator('main').innerText()
  ok(!/InvertRX/.test(ports), 'port option bits are folded away by default')
  const toggles = page.getByRole('button', { name: /Port options/ })
  ok(await toggles.count() >= 4, 'each port has a button to open them', await toggles.count())
  await toggles.first().click()
  await page.waitForTimeout(400)
  ok(/InvertRX/.test(await page.locator('main').innerText()), 'which opens them')
  const mav = page.getByRole('button', { name: /MAVLink options/ })
  ok(await mav.count() >= 1, 'and MAVLink ports have their own', await mav.count())
  await mav.first().click()
  await page.waitForTimeout(400)
  ok(/Accept unsigned/.test(await page.locator('main').innerText()), 'which open too')
  await page.screenshot({ path: `${OUT}/33-ports-folded.png`, fullPage: true })

  ok(errs.length === 0, 'no console errors', errs.slice(0, 2).join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall motor-test and ports checks passed')
  process.exit(fail.length ? 1 : 0)
})()
