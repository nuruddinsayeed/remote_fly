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
const OUT = '/tmp/claude-0/-home-claude/f198bd07-7f85-5293-9839-a805b19d27a5/scratchpad/shots'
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
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))

  await page.goto(`${B}/#config`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)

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
  await page.waitForTimeout(2500)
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
  await page.getByRole('button', { name: /^Ports$/ }).click()
  await page.waitForTimeout(700)
  const ports = await page.locator('main').innerText()
  ok(/stop the flight controller sending\s+status messages|stops? the flight controller sending/.test(ports.replace(/\s+/g, ' ')),
    'the Ports page explains the bit that silences status messages',
    ports.replace(/\s+/g, ' ').slice(0, 400))
  const clear = page.getByRole('button', { name: /^Clear it$|^Clear them$/ }).first()
  ok(await clear.count() >= 1, 'and offers to clear it')
  await page.screenshot({ path: `${OUT}/52-ports-quiet-warning.png`, fullPage: false })

  const mavBefore = await val('MAV2_OPTIONS')
  ok(mavBefore === 2, 'MAV2_OPTIONS starts at 2, the private bit', String(mavBefore))
  await clear.click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^Review \d+ change/ }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^Write \d+ to the drone$/ }).click()
  await page.waitForTimeout(2500)
  const mavAfter = await val('MAV2_OPTIONS')
  ok(mavAfter === 0, 'clearing it writes 0, leaving the other bits alone', String(mavAfter))
  const gone = await page.locator('main').innerText()
  ok(!/stops the flight controller sending/.test(gone.replace(/\s+/g, ' ')),
    'and the warning goes away once it is clear')

  ok(errs.length === 0, 'no page errors', errs.join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
