// Drive the Configure Flight Controller tab.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8111'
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
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })

  await page.goto(`${B}/#config`, { waitUntil: 'networkidle' })
  await page.locator('[class*="frameCard"]').first().waitFor()      // the parameters are loaded by themselves
  await page.waitForTimeout(500)

  ok(await page.locator('header').first().innerText().then((t) => /Configure/.test(t)),
    'the Configure tab is in the top bar')

  // ── Frame type
  const cards = page.locator('[class*="frameCard"]')
  ok(await cards.count() >= 10, 'frame class and type cards render', await cards.count())
  ok(await page.locator('svg[class*="frameSvg"]').count() >= 10, 'each one draws a frame diagram')
  // the type cards carry the direction labels from ArduPilot's own table
  const frameText = await page.locator('main').innerText()
  ok(/CCW/.test(frameText) && /\bCW\b/.test(frameText),
    'propeller directions are labelled on the type cards')
  ok(/FRAME_CLASS/.test(frameText) && /FRAME_TYPE/.test(frameText),
    'and the page names the parameters it writes')
  await page.screenshot({ path: `${OUT}/20-config-frame.png` })

  // pick Hexa and check the type list changes
  await page.getByRole('button', { name: /Hexa/ }).first().click()
  await page.waitForTimeout(500)
  const bar = page.locator('[class*="pendingBar"]')
  ok(await bar.count() === 1, 'choosing a frame stages a change rather than writing it')
  const barText = await bar.innerText()
  ok(/change/.test(barText), 'and the staged bar says so', barText.replace(/\n/g, ' '))
  await page.screenshot({ path: `${OUT}/21-config-hexa.png` })
  // put it back
  await page.getByRole('button', { name: /Quad/ }).first().click()
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /Discard/ }).first().click().catch(() => {})
  await page.waitForTimeout(400)

  // ── Motors
  await page.getByRole('button', { name: /^Motors$/ }).click()
  await page.waitForTimeout(800)
  ok(/SERVO/.test(await page.locator('main').innerText()), 'the motor page names SERVOn_FUNCTION')
  const propsOff = page.getByRole('checkbox', { name: /Propellers are off/ })
  ok(await propsOff.count() === 1, 'a motor test is behind a props-off confirmation')
  ok(await page.getByRole('button', { name: /Guided mapping/ }).count() === 0,
    'and guided mapping is hidden until that is ticked')
  await propsOff.check()
  await page.waitForTimeout(400)
  ok(await page.getByRole('button', { name: /Guided mapping/ }).count() === 1,
    'guided mapping appears once the propellers are confirmed off')
  await page.screenshot({ path: `${OUT}/22-config-motors.png`, fullPage: true })

  // run one step of the wizard
  await page.getByRole('button', { name: /Guided mapping/ }).click()
  await page.waitForTimeout(400)
  ok(/1\/4/.test(await page.locator('[class*="wizard"]').innerText()), 'the wizard counts the steps')
  await page.getByRole('button', { name: /^Spin$/ }).click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/23-config-wizard.png` })
  const pick = page.locator('[class*="wizard"] g[role="button"]')
  ok(await pick.count() === 4, 'every motor on the diagram is clickable', await pick.count())
  await page.getByRole('button', { name: /Cancel/ }).first().click()
  await page.waitForTimeout(300)

  // ── RC
  await page.getByRole('button', { name: /RC input/ }).click()
  await page.waitForTimeout(700)
  const rcText = await page.locator('main').innerText()
  ok(/Roll/.test(rcText) && /Throttle/.test(rcText), 'RC channels are listed by name')
  ok(/FLTMODE/.test(rcText), 'and the flight-mode slots name their parameters')
  await page.screenshot({ path: `${OUT}/24-config-rc.png` })

  // ── Ports
  await page.getByRole('button', { name: /^Ports$/ }).click()
  await page.waitForTimeout(700)
  const portText = await page.locator('main').innerText()
  ok(/SERIAL1/.test(portText) && /SERIAL8/.test(portText), 'every serial port is listed')
  ok(/MAV\d/.test(portText), 'and MAVLink ports are tagged', portText.slice(0, 200))
  // ArduPilot counts SERIAL0, the USB console, when it hands out MAVn. The
  // fake board is MAVLink on SERIAL0, 1, 6 and 8, so the first port in the
  // list is MAV2 and the last is MAV4 -- the numbering MicoAir's own
  // configurator shows, and the one this page used to get wrong.
  const mavTags = await page.locator('[class*="tagMav"]').allInnerTexts()
    .then((t) => t.map((x) => x.replace(/\D/g, '')))
  ok(mavTags.join(',') === '2,3,4', 'and numbered the way the firmware does, '
    + 'counting the USB console as MAV1', mavTags.join(','))
  ok(/MAVLink options/.test(portText), 'with MAVn_OPTIONS on 4.7')
  await page.screenshot({ path: `${OUT}/25-config-ports.png`, fullPage: true })

  // ── Auto tuning
  await page.getByRole('button', { name: /Auto tuning/ }).click()
  await page.waitForTimeout(700)
  await page.locator('input[placeholder*="3.5"]').fill('3.5')
  await page.getByRole('button', { name: /Calculate/ }).click()
  await page.waitForTimeout(600)
  const tuneText = await page.locator('[class*="preview"]').first().innerText()
  ok(/ATC_RAT_RLL_P/.test(tuneText), 'a tune is calculated and previewed', tuneText.slice(0, 160))
  ok(await bar.count() === 0, 'and nothing is staged until it is applied')
  await page.getByRole('button', { name: /Stage these/ }).click()
  await page.waitForTimeout(500)
  ok(await bar.count() === 1, 'applying it stages the parameters')
  await page.screenshot({ path: `${OUT}/26-config-tune.png` })
  await page.locator('button', { hasText: /Discard/ }).first().click()
  await page.waitForTimeout(400)

  // ── EKF
  await page.getByRole('button', { name: /^EKF$/ }).click()
  await page.waitForTimeout(700)
  const ekf = await page.locator('main').innerText()
  ok(/EK3_SRC1_VELXY/.test(ekf), 'the EKF page names every parameter it writes', ekf.slice(0, 200))
  ok(/OpticalFlow/.test(ekf), 'with the firmware\'s own option names')
  await page.getByRole('button', { name: /EK3_SRC2/ }).click()
  await page.waitForTimeout(400)
  ok(/EK3_SRC2_VELXY/.test(await page.locator('main').innerText()), 'and all three source sets are reachable')
  await page.screenshot({ path: `${OUT}/27-config-ekf.png` })

  // ── Fail safe
  await page.getByRole('button', { name: /Fail safe/ }).click()
  await page.waitForTimeout(700)
  const fs = await page.locator('main').innerText()
  ok(/FS_THR_ENABLE/.test(fs) && /BATT_/.test(fs) && /RTL_ALT/.test(fs),
    'the fail-safe page covers radio, battery and RTL')
  ok(!/\bOSD\b/.test(await page.locator('nav[aria-label="Configure sections"]').innerText()),
    'there is no OSD section')
  await page.screenshot({ path: `${OUT}/28-config-failsafe.png`, fullPage: true })

  // ── a real write, end to end
  await page.getByRole('button', { name: /^EKF$/ }).click()
  await page.waitForTimeout(600)
  const sel = page.locator('select').first()
  await sel.selectOption({ index: 1 }).catch(() => {})
  await page.waitForTimeout(500)
  if (await bar.count()) {
    await page.locator('button', { hasText: /^Review/ }).first().click()
    await page.waitForTimeout(400)
    ok(await page.locator('button', { hasText: /Write \d+ to the drone/ }).count() === 1,
      'a change from Configure goes through the same two-click write')
    await page.locator('button', { hasText: /Write \d+ to the drone/ }).first().click()
    // the echo decides when this is done, not the clock
    for (let i = 0; i < 60; i++) {
      if (/written/.test(await page.locator('main').innerText())) break
      await page.waitForTimeout(400)
    }
    ok(/written/.test(await page.locator('main').innerText()), 'and reports what was written')
  } else {
    ok(false, 'changing a dropdown stages a change')
  }

  // narrow
  const phone = await browser.newPage({ viewport: { width: 414, height: 900 }, deviceScaleFactor: 2 })
  await phone.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  await phone.goto(`${B}/#config`, { waitUntil: 'networkidle' })
  await phone.locator('[class*="frameCard"]').first().waitFor()
  await phone.waitForTimeout(500)
  await phone.screenshot({ path: `${OUT}/29-config-phone.png` })
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  ok(!wide, 'no sideways scrolling at phone width')

  ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall Configure checks passed')
  process.exit(fail.length ? 1 : 0)
})()
