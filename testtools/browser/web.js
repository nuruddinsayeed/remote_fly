// The version without a backend, driven as an operator would: choose the USB
// port, look around, change parameters, fetch logs, arm, land, pull the cable.
// run_web.sh starts what each part needs and runs them side by side.
//
//   node web.js pages|air|cable|twoports|relay|layout
const { readFileSync } = require('fs')
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'
const PART = process.argv[2] || 'pages'
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}

let page
const errs = []
const until = async (fn, secs = 10) => {
  for (const end = Date.now() + secs * 1000; Date.now() < end;) {
    if (await fn()) return true
    await page.waitForTimeout(100)
  }
  return false
}
const cable = (what) => fetch(`${B}/test/${what}`, { method: 'POST' })
const drone = async () => (await fetch(`${B}/api/telemetry`)).json()
const up = (secs = 6) => until(async () => (await drone()).connected, secs)
const bar = () => page.locator('header').first().innerText()
const main = () => page.locator('main').innerText()
const tab = (name) => page.locator('nav[aria-label="Views"] button', { hasText: name }).first().click()
const button = (name) => page.getByRole('button', { name }).first()
const toast = (text, secs = 6) => page.locator('[role="status"][aria-live] > div', { hasText: text }).first()
  .waitFor({ timeout: secs * 1000 }).then(() => true, () => false)
const link = () => page.locator('button[title="Connect the drone by USB or radio"]')
const popover = () => page.getByRole('dialog', { name: 'Connection' })
const leaving = () => page.evaluate(() => {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
})
/** Choose a port: its place in the browser's list, or -1 to close the list. */
const choose = async (n = 0) => {
  await page.evaluate((i) => { window.__pick = i }, n)
  if (!await popover().count()) await link().click()
  await button(/^(Choose|Change) port$/).click()
}
const saved = async (click) => {
  const [file] = await Promise.all([page.waitForEvent('download'), click()])
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) }
}
const readTable = async () => {
  await tab('Params')
  await page.locator('main').getByRole('button', { name: /^(Read|Re-read)$/ }).first().click()
  return until(async () => /TABLE\s*READ\b(?!ING)/i.test(await main()), 25)
}

const PARTS = {
  // a board on the bench, and every page once
  async pages () {
    const tabs = await page.locator('nav[aria-label="Views"]').first().locator('button').allInnerTexts()
    ok(tabs.join() === 'Status,Configure,Params,Logs', 'there are four tabs', tabs.join())
    ok(/NO LINK/.test(await bar()) && /CONNECT/.test(await bar()), 'nothing is connected by itself')
    await choose(-1)
    ok(await until(async () => /No port was chosen/.test(await popover().innerText()), 3), 'closing the browser\'s list is no accident', await popover().innerText())
    await choose()
    ok(await up(), 'the chosen port is connected')
    ok(await until(async () => !await popover().count(), 2), 'and the panel closes')
    ok(await until(async () => /MicoAir743v2/.test(await main()), 5), 'the board has said its name')
    ok(/UP/.test(await bar()) && /STABILIZE/.test(await bar()), 'the top bar has the link and the mode', await bar())
    ok(await until(async () => /ArduCopter 4\.7\.1/.test(await main()) && /USB 1209:5740/.test(await main()), 5), 'the Status tab has its firmware and the port')
    await page.screenshot({ path: `${OUT}/70-web-status.png` })

    ok(await readTable(), 'the parameters are read', (await main()).slice(0, 200))
    ok(/421 parameters/.test(await main()), 'all of them')
    const row = page.locator('[class*="rowWrap"]').first()
    await page.locator('[class*="search"] input').fill('ATC_RAT_RLL_P')
    await row.locator('input').fill('0.12')
    await button(/^Review 1 change/).click()
    await button(/^Write 1 to the drone/).click()
    ok(await until(async () => /written/.test(await row.innerText()), 6), 'a change is written and confirmed by the drone', await row.innerText())
    await button(/Automatic backups/).click()
    ok(await until(async () => await button(/^Compare$/).count() === 1, 3), 'the table from before was saved')
    await button(/^Compare$/).click()
    ok(await until(async () => /0\.12\s*→\s*0\.105/.test(await main()), 4), 'and would undo the change', (await main()).slice(0, 700))
    await button(/^Discard$/).click()

    const file = await saved(() => button(/Save all to a file/).click())
    ok(/^params_\d{4}-\d\d-\d\d_\d{4}\.param$/.test(file.name), 'the table is saved as a file', file.name)
    ok(/^ATC_RAT_RLL_P,0\.12$/m.test(String(file.bytes)), 'with the new value in it')
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'mine.param', mimeType: 'text/plain', buffer: file.bytes })
    ok(await toast('mine.param matches the drone'), 'and the file matches the drone')
    ok(!await leaving(), 'the page may be closed')

    await tab('Logs')
    await button(/Read the list/).click()
    ok(await until(async () => /2 LOGS/i.test(await main()), 6), 'the flight controller\'s logs are listed')
    await page.locator('main li', { hasText: '35.2 kB' }).getByRole('button', { name: /Fetch/ }).click()
    ok(await until(() => leaving(), 3), 'while a log is coming down the page asks before it is closed')
    ok(await until(async () => /MicoAir743v2_0042_.*\.bin/.test(await main()) && /DONE/.test(await main()), 25), 'a log is fetched', (await main()).slice(0, 300))
    const log = await saved(() => page.locator('main li', { hasText: '_0042_' }).getByRole('button', { name: /^Save$/ }).click())
    ok(log.bytes.length === 36000 && log.bytes.every((b, i) => b === (i * 7 + 42) % 251), 'and saved to a file, every byte of it', `${log.name}: ${log.bytes.length}`)
    await page.screenshot({ path: `${OUT}/71-web-logs.png` })
    await button(/Filter review/).click()
    const kept = page.locator('main button', { hasText: '_0042_' })
    ok(/0\.0 MB/.test(await kept.innerText()), 'the filter review offers it, with its size', await kept.innerText())
    await kept.click()
    ok(await until(async () => await page.locator('main [class*="err"]').count() > 0, 5), 'and opens it (it is no real log, and that is what it says)')

    await page.reload({ waitUntil: 'networkidle' })
    ok(/CONNECT/.test(await bar()), 'after a reload nothing is connected')
    ok(await until(async () => /_0042_/.test(await main()), 3), 'and the log is still there')
    await page.getByRole('button', { name: /^Delete MicoAir/ }).click()
    await button(/^Delete\?$/).click()
    ok(await until(async () => /None yet/.test(await main()), 3), 'until it is deleted')
    await tab('Params')
    await button(/Automatic backups/).click()
    ok(await until(async () => await button(/^Compare$/).count() === 1, 3), 'and so is the backup')

    await choose()
    ok(await up(), 'the same port is connected again')
    await page.waitForTimeout(400)
    for (const again of [1, 2]) { void again; await page.locator('header button[aria-pressed]').click(); await page.waitForTimeout(250) }
    ok(await until(async () => (await drone()).armed, 4), 'two clicks arm it')
    ok(await until(() => leaving(), 2), 'an armed drone keeps the page from being closed')
    await link().click()
    ok(/Disarm before changing/.test(await popover().innerText()) && await button(/^Change port$/).isDisabled()
      && await button(/^Disconnect/).isDisabled(), 'and the port from being changed')
    await link().click()
    await tab('Status')
    await button(/Emergency landing/).click()
    ok(await toast('EMERGENCY LAND: flight controller in LAND'), 'the emergency landing is confirmed by the drone')
    ok(await until(async () => /On the ground, still in LAND/i.test(await page.locator('body').innerText()), 6), 'it lands and disarms')
    await button(/^Switch to STABILIZE/).click()
    ok(await until(async () => (await drone()).mode === 'STABILIZE', 5), 'and is switched back so that it can be armed again')

    await link().click()
    await button(/^Disconnect/).click()
    ok(await until(async () => /CONNECT/.test(await bar()) && /NO LINK/.test(await bar()), 3), 'the port is let go again', await bar())

    // nothing on any page talks about what is not there
    const words = /backend|mission|\bLLM\b|planner|simulator|this radio|over the air|radio link/i
    const found = []
    const look = async (where) => {
      const text = (await page.locator('body').innerText()).replace(/Mission (Control|Planner)/gi, '')
      if (words.test(text)) found.push(`${where}: ${text.split('\n').filter((l) => words.test(l)).slice(0, 2).join(' / ')}`)
    }
    for (const t of ['Status', 'Configure', 'Params', 'Logs']) { await tab(t); await page.waitForTimeout(200); await look(t) }
    await button(/Filter review/).click()
    await look('Filter review')
    ok(!found.length, 'nothing speaks of a backend, a mission or a slow radio', found.join(' | '))
  },

  // the drone is already flying when it is connected
  async air () {
    await choose()
    ok(await up(), 'a flying drone can be connected')
    ok(await until(async () => (await drone()).armed, 3) && await until(() => leaving(), 2), 'and is seen to be armed')
    await button(/Emergency landing/).click()
    ok(await toast('EMERGENCY LAND: flight controller in LAND'), 'it is told to land')
    ok(await until(async () => /The drone is descending in LAND\.(?! The mission)/.test(await page.locator('body').innerText()), 3), 'and does')
    await button(/^Cancel landing/).click()
    await button(/^Confirm: switch to LOITER/).click()
    ok(await toast(/^Landing cancelled: flight controller in LOITER\. Fly it with the radio\.$/), 'the landing can be cancelled')
    ok(await until(async () => (await drone()).mode === 'LOITER', 3) && (await drone()).armed, 'into a mode that holds')
  },

  // a board that restarts, and a cable that is pulled
  async cable () {
    await choose()
    ok(await up() && await readTable(), 'connected, with its parameters')
    await choose()
    ok(await up() && await until(async () => !await popover().count(), 2), 'the port in use can be chosen again')

    const other = await page.context().newPage()
    await other.goto(B, { waitUntil: 'networkidle' })
    await other.locator('button[title="Connect the drone by USB or radio"]').click()
    await other.getByRole('button', { name: 'Choose port' }).click()
    ok(await other.getByText('Could not open the port: Failed to open serial port. Is another program').waitFor({ timeout: 4000 }).then(() => true, () => false),
      'but not in a second window at the same time', await other.getByRole('dialog').innerText())
    ok(/CONNECT/.test(await other.locator('header').first().innerText()) && (await drone()).connected, 'which leaves the first one alone')
    await other.close()

    ok(await readTable(), 'the parameters can be read again')
    await button(/REBOOT/).click()
    await button(/CONFIRM/).click()
    ok(await until(async () => (await drone()).link.away === 'reboot', 3), 'a reboot takes the port away', JSON.stringify((await drone()).link))
    await link().click()
    ok(await until(async () => /restarting/.test(await popover().innerText()), 1), 'and the page says what it is waiting for', await popover().innerText())
    await link().click()
    ok(await up(10), 'the board is connected again by itself')
    ok(await toast('The flight controller is back up'), 'which is said')
    ok(/REBOOT\b/.test(await bar()), 'and the button can be used again', await bar())
    ok(!await page.getByText('The USB cable was unplugged').count(), 'nobody unplugged anything')
    ok(/Read the (parameters|list|table) again|read the list again|Read them again|Re-read/i.test(await main()), 'its parameters have to be read again')

    await cable('unplug')
    ok(await toast('The USB cable was unplugged'), 'a pulled cable is noticed')
    ok(!(await drone()).connected && /NO LINK/.test(await bar()), 'and nothing pretends to be connected')
    await page.waitForTimeout(1000)
    await cable('plug')
    ok(await up(10), 'plugged in again it is connected by itself')

    await cable('unplug')
    ok(await until(async () => (await drone()).link.away === 'unplugged', 3), 'unplugged once more')
    await link().click()
    await button(/^Disconnect/).click()
    await cable('plug')
    await page.waitForTimeout(1500)
    ok((await drone()).link.transport === null, 'after Disconnect it is left alone')
    await choose()
    ok(await up(), 'until it is chosen again')
    ok(await readTable(), 'and everything works')
  },

  // a board with two ports, of which only the second one speaks MAVLink
  async twoports () {
    await choose(0)
    ok(await toast('Nothing arrives on this USB port', 9), 'the silent port is noticed')
    await link().click()
    ok(/Many flight controllers show two/.test(await popover().innerText()), 'and the reason given', await popover().innerText())
    await choose(1)
    ok(await up(), 'the other one is connected')
    await cable('unplug')
    await page.waitForTimeout(800)
    await cable('plug')
    ok(await up(12), 'and found again after the cable was pulled')
  },

  // a browser without Web Serial in workers: the page opens the port
  async relay () {
    const mine = () => page.evaluate(async () => (await navigator.serial.getPorts()).map((p) => !!p.readable).join())
    await choose()
    ok(await up() && await mine() === 'true', 'the page opens the port and passes it on', await mine())
    ok(await readTable(), 'the parameters are read')
    await button(/REBOOT/).click()
    await button(/CONFIRM/).click()
    ok(await until(async () => (await drone()).link.away === 'reboot', 3) && await up(10), 'a restarted board is connected again')
    await cable('unplug')
    ok(await toast('The USB cable was unplugged'), 'a pulled cable is noticed')
    await cable('plug')
    ok(await up(10), 'and connected again')
    await choose()
    ok(await until(async () => /connected/.test(await link().innerText()) || await up(5), 6) && await mine() === 'true', 'choosing the same port again works')
    ok(await readTable(), 'and is a working connection')
    await page.evaluate(() => { window.__busy = true })
    await choose()
    ok(await until(async () => /Could not open the port/.test(await popover().innerText()), 3)
      && await until(async () => /CONNECT/.test(await bar()), 2), 'a port that cannot be opened leaves nothing half connected', await bar())
    const linux = await page.context().newPage()       // where the reason is often another one
    await linux.addInitScript(() => {
      localStorage.setItem('rf.lang', 'en')
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => ({ platform: 'Linux' }) })
      window.__busy = true
    })
    await linux.goto(B, { waitUntil: 'load' })
    await linux.locator('button[title="Connect the drone by USB or radio"]').click()
    await linux.getByRole('button', { name: /^Choose port/ }).click()
    ok(await linux.getByText('usermod -aG dialout').waitFor({ timeout: 6000 }).then(() => true, () => false), 'on Linux it says how to get the right to')
    await linux.close()
    await page.evaluate(() => { window.__busy = false })
    await choose()
    ok(await up(), 'and can be tried again')
    await link().click()
    await button(/^Disconnect/).click()
    ok(await until(async () => await mine() === 'false', 4), 'the port is let go')
  },

  // the top bar, for the longest flight mode, in both languages
  async layout () {
    for (const lang of ['de', 'en']) {
      await page.evaluate((l) => { localStorage.setItem('rf.lang', l); location.reload() }, lang)
      await page.waitForTimeout(1500)
      const cut = []
      for (let w = 360; w <= 2200; w += 20) {
        await page.setViewportSize({ width: w, height: 900 })
        const bad = await page.evaluate(() => {
          const kids = [...document.querySelector('header').children].filter((e) => e.offsetWidth)
          const right = (e) => e.getBoundingClientRect().right
          return kids.some((e) => e.scrollWidth > e.clientWidth + 1)
            || kids.slice(1).some((e, i) => e.getBoundingClientRect().left < right(kids[i]) - 1)
            || document.documentElement.scrollWidth > window.innerWidth
        })
        if (bad) cut.push(w)
      }
      ok(!cut.length, `nothing in the top bar is cut off (${lang})`, cut.join(' '))
    }
  },
}

;(async () => {
  const browser = await chromium.launch()
  page = await (await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage()
  if (PART !== 'layout') await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
  await page.goto(B, { waitUntil: 'networkidle' })
  try {
    await PARTS[PART]()
  } catch (e) {
    ok(false, `${PART} ran to its end`, e.message)
    await page.screenshot({ path: `${OUT}/79-web-${PART}.png` })
  }
  ok(!errs.length, 'no errors in the console', errs.slice(0, 3).join(' | '))
  await browser.close()
  console.log(fail.length ? `\nFAILED (${PART}): ${fail.join('; ')}` : `\nall ${PART} checks passed`)
  process.exit(fail.length ? 1 : 0)
})()
