// Drive the Params tab in a real browser: look at it, use it, and check the
// things a screenshot alone would not show.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'

const fail = []
const ok = (cond, what, detail = '') => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${what}${cond ? '' : '  <- ' + detail}`)
  if (!cond) fail.push(what)
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1680, height: 1050 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto(`${B}/#params`, { waitUntil: 'networkidle' })
  await page.locator('[class*="rowWrap"]').first().waitFor()        // the parameters are loaded by themselves
  await page.waitForTimeout(500)

  // the tab is there and selected
  ok(await page.locator('header button', { hasText: 'Params' }).count() > 0, 'the Params tab is in the top bar')
  const rows = page.locator('[class*="rowWrap"]')
  ok(await rows.count() > 50, 'the table has rows', await rows.count())

  // a float the flight controller reports as 0.10499999672174454
  const rll = rows.filter({ hasText: 'ATC_RAT_RLL_P' }).first()
  const rllVal = await rll.locator('input').inputValue()
  ok(rllVal === '0.105', 'a float is shown as 0.105, not its 32-bit tail', rllVal)
  ok(await rll.locator('[class*="isStaged"]').count() === 0, 'and is not marked as changed')

  await page.screenshot({ path: `${OUT}/01-params-table.png` })

  // pick a group. By the button's name, not by a class: the panel body and
  // the <ul> also carry a class containing "group" and contain the same text,
  // so a class match clicks the middle of the list instead of this group.
  await page.getByRole('button', { name: /EKF3 estimator/ }).click()
  await page.waitForTimeout(400)
  const n = await rows.count()
  ok(n > 2 && n < 100, 'picking a group narrows the table', n)

  // the flight controller's identity, read from its boot banner
  // .first(): every Panel has a <header> too
  const bar = await page.locator('header').first().innerText()
  ok(/MicoAir743v2/.test(bar), 'the top bar names the board', bar.replace(/\n/g, ' | '))
  ok(/ArduCopter v4\.7\.1/.test(bar), 'and the firmware version')

  // open a row: description, options, facts
  const velxy = rows.filter({ hasText: 'EK3_SRC1_VELXY' }).first()
  await velxy.getByRole('button').first().click()
  await page.waitForTimeout(300)
  const detail = await velxy.innerText()
  ok(/OpticalFlow/.test(detail), 'an opened row shows what the number means')
  ok(/uint8/.test(detail), 'and its type')
  await page.screenshot({ path: `${OUT}/02-row-open.png` })

  // the enum is a dropdown, not a free number box
  ok(await velxy.locator('select').count() === 1, 'a parameter with options gets a dropdown')
  await velxy.getByRole('button').first().click()
  await page.getByRole('button', { name: /All parameters/ }).click()
  await page.waitForTimeout(300)

  // stage a change by typing
  await page.locator('[class*="search"] input').fill('ATC_RAT_RLL_P')
  await page.waitForTimeout(400)
  const target = rows.first()
  await target.locator('input').fill('0.12')
  await page.waitForTimeout(400)
  ok(/0.105/.test(await target.innerText()) && /0.12/.test(await target.innerText()),
    'a staged row shows old and new side by side', await target.innerText())
  ok(await page.locator('[class*="pendingBar"]').count() === 1, 'the staged-changes bar appears')

  // type it back to what it was: that is not a change
  await target.locator('input').fill('0.105')
  await page.waitForTimeout(400)
  ok(await page.locator('[class*="pendingBar"]').count() === 0,
    'typing the original value back is not a change')

  // a fractional value in an integer parameter. RNGFND1_MAX_CM is a uint16
  // with no named options, so it is a box someone can type anything into --
  // a parameter like FENCE_ENABLE is a dropdown and cannot be mistyped at all
  await page.locator('[class*="search"] input').fill('RNGFND1_MAX_CM')
  await page.waitForTimeout(400)
  await rows.first().locator('input').fill('800.5')
  await page.waitForTimeout(400)
  ok(/whole numbers/.test(await rows.first().innerText()), 'a uint16 refuses 800.5 in the row itself',
    await rows.first().innerText())

  // one good change alongside the bad one: writing the good one and quietly
  // dropping the other is the mistake this has to prevent
  await page.locator('[class*="search"] input').fill('ATC_RAT_RLL_P')
  await page.waitForTimeout(400)
  await rows.first().locator('input').fill('0.12')
  await page.waitForTimeout(400)
  const review = page.locator('button', { hasText: /^Review/ }).first()
  ok(await review.count() === 1 && await review.isDisabled(),
    'a bad value anywhere blocks the write, valid changes and all')
  ok(/RNGFND1_MAX_CM/.test(await page.locator('[class*="pendingText"]').first().innerText()),
    'and the bar names the parameter to fix',
    await page.locator('[class*="pendingText"]').first().innerText())
  await page.screenshot({ path: `${OUT}/03-bad-value.png` })

  // fix it, and the write is available again
  await page.locator('[class*="search"] input').fill('RNGFND1_MAX_CM')
  await page.waitForTimeout(400)
  await rows.first().locator('input').fill('800')
  await page.waitForTimeout(400)
  ok(!(await page.locator('button', { hasText: /^Review/ }).first().isDisabled()),
    'once it is fixed the write is available again')
  await page.locator('[class*="search"] input').fill('')
  await page.waitForTimeout(300)

  // the bitmask editor
  await page.locator('[class*="search"] input').fill('ARMING_CHECK')
  await page.waitForTimeout(400)
  const arming = rows.first()
  const boxes = arming.getByRole('checkbox')
  ok(await boxes.count() >= 3, 'a bitmask shows a checkbox per bit without opening the row',
    await boxes.count())
  const numBox = arming.locator('input[inputmode="decimal"]')
  const before = await numBox.inputValue()
  await arming.getByRole('checkbox', { name: /GPS lock/ }).check()
  await page.waitForTimeout(300)
  const after = await numBox.inputValue()
  ok(before !== after, 'ticking a bit changes the number', `${before} -> ${after}`)

  // and the other way round: typing the number must move the boxes
  await numBox.fill('0')
  await page.waitForTimeout(300)
  const anyOn = await arming.getByRole('checkbox', { checked: true }).count()
  ok(anyOn === 0, 'typing 0 clears every box', anyOn)
  await numBox.fill(after)
  await page.waitForTimeout(300)
  ok(await arming.getByRole('checkbox', { checked: true }).count() > 0,
    'and typing the number back ticks them again')

  // the info button opens the description
  await arming.locator('[class*="info"]').first().click()
  await page.waitForTimeout(300)
  ok(/Pre-arm checks/.test(await arming.innerText()),
    'the info button opens the description', await arming.innerText())
  await page.screenshot({ path: `${OUT}/04-bitmask.png` })
  await arming.locator('[class*="info"]').first().click()
  await page.waitForTimeout(200)

  // review: two clicks before anything is written
  await page.locator('button', { hasText: /^Review/ }).first().click()
  await page.waitForTimeout(400)
  ok(await page.locator('button', { hasText: /Write \d+ to the drone/ }).count() === 1,
    'review turns the button into an explicit write')
  ok(/backup/.test(await page.locator('[class*="pendingText"]').first().innerText()),
    'and says a backup is saved first')
  await page.screenshot({ path: `${OUT}/05-review.png`, fullPage: true })

  // write it, for real, through the whole stack
  await page.locator('button', { hasText: /Write \d+ to the drone/ }).first().click()
  // wait for the flight controller's echo rather than a fixed guess at how
  // long it takes: on a loaded machine the guess is what fails, not the app
  for (let i = 0; i < 60; i++) {
    if (/written/.test(await page.locator('[class*="rowWrap"]').first().innerText())) break
    await page.waitForTimeout(400)
  }
  const row = page.locator('[class*="rowWrap"]').first()
  ok(/written/.test(await row.innerText()), 'the row reports what the flight controller said',
    await row.innerText())
  ok(await page.locator('[class*="pendingBar"]').count() === 0, 'and the staged bar is gone')
  await page.screenshot({ path: `${OUT}/06-written.png` })

  // the backup it left
  const r = await (await fetch(`${B}/api/params/backups`)).json()
  ok(r.files.length >= 1, 'a backup file exists afterwards', JSON.stringify(r.files))

  // ── the Logs tab
  await page.goto(`${B}/#logs`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  ok(await page.locator('header button', { hasText: 'Logs' }).count() > 0, 'the Logs tab is in the top bar')
  await page.getByRole('button', { name: /Read the list/ }).first().click()
  await page.waitForTimeout(3000)
  const logRows = page.locator('[class*="Logs-module"] li, ul li').filter({ hasText: /kB|MB/ })
  ok(await logRows.count() >= 2, 'the flight controller\'s logs are listed', await logRows.count())
  await page.screenshot({ path: `${OUT}/08-logs.png` })

  // fetch the smaller one and watch it through (the list is newest first)
  const fetchBtns = page.getByRole('button', { name: /^Fetch$/ })
  ok(await fetchBtns.count() >= 1, 'each log has a fetch button')
  await fetchBtns.first().click()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${OUT}/09-log-transfer.png` })
  // Poll the backend, not the DOM: the built CSS module class names are
  // hashed, so a [class*="Logs-module"] selector matches nothing and every
  // poll would sit out its own 30 s timeout instead of failing fast.
  let last = {}
  for (let i = 0; i < 150; i++) {
    last = (await (await fetch(`${B}/api/logs/fc`)).json()).transfer
    if (['done', 'failed', 'cancelled'].includes(last.status)) break
    await page.waitForTimeout(1000)
  }
  ok(last.status === 'done', 'a log downloads to the end', last)
  ok(last.received === last.size, 'with every byte', last)
  await page.waitForTimeout(1500)
  const shown = await page.locator('main').innerText()
  ok(/\.bin/.test(shown), 'and the page shows the saved file', shown.slice(0, 200))
  const saved = await (await fetch(`${B}/api/logs/fc`)).json()
  ok(saved.files.length >= 1, 'which is in the fetched list', JSON.stringify(saved.files))
  await page.screenshot({ path: `${OUT}/10-log-saved.png`, fullPage: true })

  // narrow screen
  await page.goto(`${B}/#params`, { waitUntil: 'networkidle' })
  const phone = await browser.newPage({ viewport: { width: 414, height: 900 }, deviceScaleFactor: 2 })
  await phone.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  await phone.goto(`${B}/#params`, { waitUntil: 'networkidle' })
  await phone.locator('[class*="rowWrap"]').first().waitFor()
  await phone.waitForTimeout(500)
  await phone.locator('[class*="search"] input').fill('ATC_RAT_PIT_P')
  await phone.waitForTimeout(500)
  ok(await phone.locator('[class*="rowWrap"]').count() >= 1, 'the table is reachable on a phone')
  await phone.locator('[class*="rowWrap"]').first().locator('input').fill('0.15')
  await phone.waitForTimeout(500)
  await phone.screenshot({ path: `${OUT}/07-phone.png` })
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  ok(!wide, 'no sideways scrolling on a phone-width screen')

  // the staged bar must not sit under the fixed bottom bar, which is where
  // the view tabs and the emergency land button live
  const clear = await phone.evaluate(() => {
    const bar = document.querySelector('[class*="pendingBar"]')
    const nav = document.querySelector('nav[aria-label="Views"]:not(header nav)')
    if (!bar || !nav) return null
    return nav.getBoundingClientRect().top - bar.getBoundingClientRect().bottom
  })
  ok(clear !== null && clear >= 0, 'the staged-changes bar clears the bottom bar', clear)

  ok(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall browser checks passed')
  process.exit(fail.length ? 1 : 0)
})()
