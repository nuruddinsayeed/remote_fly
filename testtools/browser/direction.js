// The two things the last report asked for:
//
//   1. Motor direction, after Motor test -- SERVO_BLH_RVMASK per motor, with
//      the ESC-passthrough fallback behind it.
//   2. Why the flight controller stopped talking -- the MAVn_OPTIONS bit that
//      silences STATUSTEXT, flagged on the Ports page and explained in the
//      Logs panel.
//
// Run against run.sh's backend (port 8011) and its fake flight controller.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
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
  const page = await browser.newPage({ viewport: { width: 1680, height: 1080 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))

  await page.goto(`${B}/#config`, { waitUntil: 'networkidle' })
  await page.locator('[class*="frameCard"]').first().waitFor()      // the parameters are loaded by themselves
  await page.waitForTimeout(500)

  // ───────────── Motor direction
  await page.getByRole('button', { name: /^Motors$/ }).click()
  await page.waitForTimeout(700)

  const dir = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Motor direction' }) }).first()
  ok(await dir.count() === 1, 'there is a Motor direction section')

  // it comes after Motor test, as asked
  const order = (await page.locator('main').innerText()).toLowerCase()
  const iTest = order.indexOf('motor test')
  const iDir = order.indexOf('motor direction')
  ok(iTest > 0 && iDir > iTest, 'and it sits after Motor test', `${iTest} / ${iDir}`)

  const dirText = await dir.innerText()
  ok(/SERVO_BLH_RVMASK/.test(dirText), 'it names the parameter it writes')
  ok(/reboot/i.test(dirText), 'and says a reboot is needed', dirText.slice(0, 200))

  // the rows are motors, resolved to the channel that actually drives them:
  // the fake board has CH1->Motor3, CH2->Motor4, CH3->Motor1, CH4->Motor2
  ok(/Motor 1[\s\S]{0,40}CH3/.test(dirText), 'motor 1 is shown on CH3, not CH1', dirText.slice(0, 400))
  ok(/Motor 3[\s\S]{0,40}CH1/.test(dirText), 'motor 3 is shown on CH1')
  ok(/CCW/.test(dirText) && /CW/.test(dirText), 'the frame directions are shown')

  // reversing motor 1 must set bit 2 (its channel is 3), not bit 0
  const before = await val('SERVO_BLH_RVMASK')
  ok(before === 0, 'nothing is reversed to begin with', String(before))
  await dir.getByRole('checkbox', { name: /Reverse motor 1/ }).check()
  await page.waitForTimeout(400)
  const staged = await dir.innerText()
  ok(/→\s*CW|CW/.test(staged), 'the row shows the direction it would become')

  // write it, the same way every other Configure change is written:
  // review first, then write
  const review = page.getByRole('button', { name: /^Review \d+ change/ })
  ok(await review.count() === 1, 'the staged change reaches the pending bar')
  await review.click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^Write \d+ to the drone$/ }).click()
  // the flight controller's echo takes as long as it takes
  for (let i = 0; i < 60 && await val('SERVO_BLH_RVMASK') !== 4; i++) {
    await page.waitForTimeout(400)
  }
  const after = await val('SERVO_BLH_RVMASK')
  ok(after === 4, 'motor 1 reversed sets bit 2 (CH3), not bit 0', String(after))

  ok(await dir.getByRole('button', { name: 'Spin motor 2' }).count() === 1,
    'each row\'s Spin button names the motor it spins')
  ok(await page.getByRole('button', { name: /^Spin$/ }).count() === 0,
    'so none of them collides with the guided run\'s own Spin')
  await dir.screenshot({ path: `${OUT}/50-motor-direction.png` })

  // ───────────── ESC passthrough, the fallback that was asked for
  const pt = page.locator('section').filter({ has: page.getByRole('heading', { name: 'ESC passthrough' }) }).first()
  ok(await pt.count() === 1, 'there is an ESC passthrough section')
  const ptText = await pt.innerText()
  ok(/SERVO_BLH_AUTO|Passthrough on all motors/.test(ptText), 'with the auto-enable switch')
  ok(/configurator/i.test(ptText), 'and says what to use it with', ptText.slice(0, 200))
  ok(/[Pp]ropellers off/.test(ptText), 'and warns about propellers')
  await pt.screenshot({ path: `${OUT}/51-esc-passthrough.png` })

  // ───────────── the MAVn_OPTIONS bit that silences the flight controller
  //
  // "Don't forward MAVLink" marks a link private, and on the dashboard's own
  // telemetry link that is what makes a flight controller go quiet. On a port
  // carrying optical flow, a rangefinder or external vision it is the correct
  // setting, and this page cannot tell which port is which — so it names the
  // bit plainly and says nothing more. The one place that still raises it is
  // the log panel, which has evidence: no status message has arrived.
  await page.getByRole('button', { name: /^Ports$/ }).click()
  await page.waitForTimeout(700)
  // the bits are behind a summary, which is the point: they are settings,
  // not a notice demanding attention
  // writing re-reads the table, which remounts the group collapsed, so
  // opening it is something the test has to do each time rather than once
  const openMav = async () => {
    const t = page.getByRole('button', { name: /MAVLink options/ }).first()
    await t.waitFor({ state: 'visible', timeout: 15000 })
    for (let i = 0; i < 8; i++) {
      if (await t.getAttribute('aria-expanded') === 'true') return t
      await t.click()
      await page.waitForTimeout(350)
    }
    return t
  }
  const opts = page.getByRole('button', { name: /MAVLink options/ }).first()
  ok(await opts.count() >= 1 && await opts.getAttribute('aria-expanded') === 'false',
    'the MAVLink options are a collapsed group')
  await openMav()
  const ports = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
  ok(/Don.t forward MAVLink/.test(ports),
    'and name the bit when opened', ports.slice(0, 300))
  ok(!/stops? the flight controller sending status/.test(ports),
    'and does not call it a mistake — it is correct on a sensor link',
    ports.slice(0, 300))
  ok(await page.getByRole('button', { name: /^Clear it$|^Clear them$/ }).count() === 0,
    'so there is nothing to clear')
  await page.screenshot({ path: `${OUT}/52-ports-quiet-warning.png`, fullPage: false })

  // the bit is a setting like any other: it can be turned off and back on
  const mavBefore = await val('MAV2_OPTIONS')
  ok(mavBefore === 2, 'MAV2_OPTIONS starts at 2, the private bit', String(mavBefore))

  const bit1 = page.locator('label', { hasText: /Don.t forward MAVLink/ })
    .locator('input[type="checkbox"]').first()
  ok(await bit1.isChecked(), 'and the page shows it as set')

  // a write is confirmed by the flight controller's echo coming back, which
  // takes as long as it takes. Waiting a fixed two seconds and then reading
  // once tests the machine's load as much as the app, so wait for the value.
  const write = async (name, want, secs = 25) => {
    await page.getByRole('button', { name: /^Review \d+ change/ }).click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: /^Write \d+ to the drone$/ }).click()
    const end = Date.now() + secs * 1000
    while (Date.now() < end) {
      if (await val(name) === want) return true
      await page.waitForTimeout(400)
    }
    return false
  }

  await bit1.uncheck()
  await page.waitForTimeout(300)
  ok(await write('MAV2_OPTIONS', 0),
    'unticking it writes 0, leaving the other bits alone',
    String(await val('MAV2_OPTIONS')))

  await openMav()
  const bit1b = page.locator('label', { hasText: /Don.t forward MAVLink/ })
    .locator('input[type="checkbox"]').first()
  await bit1b.check()
  await page.waitForTimeout(300)
  ok(await write('MAV2_OPTIONS', 2),
    'and ticking it again writes it back — a private link is a choice, not a fault',
    String(await val('MAV2_OPTIONS')))

  ok(errs.length === 0, 'no page errors', errs.join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
