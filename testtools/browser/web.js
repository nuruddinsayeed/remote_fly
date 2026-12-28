// The version without a backend, driven as an operator would: choose the USB
// port, look around, change parameters, fetch logs, arm, land, pull the cable.
// run_web.sh starts what each part needs and runs them side by side.
//
//   node web.js pages|air|cable|bluetooth|search|twoports|relay|layout|status|loading
const { readFileSync } = require('fs')
const { chromium } = require('playwright')
const { seen } = require('./picture')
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
const LINK = 'button[title="Connect the drone by radio, Bluetooth or USB"]'
const link = () => page.locator(LINK)
const popover = () => page.getByRole('dialog', { name: 'Connection' })
const says = (what, secs = 3) => until(async () => what.test(await popover().innerText().catch(() => '')), secs)
const via = async () => (await drone()).link
const shows = (state) => until(async () => new RegExp(`BLUETOOTH\\s+${state}`).test(await bar()), 4)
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
/** Choose a Bluetooth module, with the button for one kind or the other. */
const chooseModule = async (how, n = 0) => {
  await page.evaluate((i) => { window.__pick = i }, n)
  if (!await popover().count()) await link().click()
  await popover().getByRole('button', { name: how, exact: true }).click()
}
const saved = async (click) => {
  const [file] = await Promise.all([page.waitForEvent('download'), click()])
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) }
}
/** The parameters are loaded by themselves when a drone is there. */
const tableLoaded = async () => {
  await tab('Params')
  return until(async () => /TABLE\s*READ\b(?!ING)/i.test(await main()), 25)
}
const readAgain = async () => {
  await tab('Params')
  await page.locator('main').getByRole('button', { name: /^Re-read$/ }).first().click()
  return await until(async () => /READING/.test(await main()), 3) && tableLoaded()
}
// the loading line below the top bar, and what it says when it has ended
const strip = () => page.locator('[role="progressbar"]')
const lastWord = () => page.locator('[role="progressbar"] + [role="status"]')

const DRONE = 'main [role="img"] canvas'
const DISPLAY = 'main canvas[role="img"]'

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

    ok(await tableLoaded(), 'the parameters are loaded by themselves', (await main()).slice(0, 200))
    ok(await until(async () => /421 parameters/.test(await main()), 3), 'all of them', (await main()).slice(0, 200))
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
    for (const t of ['Status', 'Configure', 'Params', 'Logs']) {
      await tab(t)
      if (t === 'Params') await page.locator('[class*="search"] input').fill('FRAME_CLASS')      // not what ArduPilot writes about the others
      await page.waitForTimeout(200)
      await look(t)
    }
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
    ok(await up() && await tableLoaded(), 'connected, with its parameters')
    await choose()
    ok(await up() && await until(async () => !await popover().count(), 2), 'the port in use can be chosen again')

    const other = await page.context().newPage()
    await other.goto(B, { waitUntil: 'networkidle' })
    await other.locator('button[title="Connect the drone by radio, Bluetooth or USB"]').click()
    await other.getByRole('button', { name: 'Choose port' }).click()
    ok(await other.getByText('Could not open the port: Failed to open serial port. Is another program').waitFor({ timeout: 4000 }).then(() => true, () => false),
      'but not in a second window at the same time', await other.getByRole('dialog').innerText())
    ok(/CONNECT/.test(await other.locator('header').first().innerText()) && await up(2), 'which leaves the first one alone',
      `${await other.locator('header').first().innerText()} ${JSON.stringify(await drone())}`)
    await other.close()

    ok(await readAgain(), 'the parameters can be read again')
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
    ok(await until(async () => await strip().count() > 0, 5) && await tableLoaded(), 'and its parameters are loaded again')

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
    ok(await tableLoaded(), 'and everything works')
  },

  // a board with a Bluetooth module that is paired with the computer
  async bluetooth () {
    await link().click()
    ok(await says(/MicoAir743 v2, HC-05: pair it in the system settings first/), 'it is said what has to be paired first', await popover().innerText())
    await page.screenshot({ path: `${OUT}/76-web-connect.png` })
    await chooseModule('Paired device', -1)
    ok(await says(/Only paired devices are listed/), 'nothing to choose from is explained', await popover().innerText())
    await chooseModule('Paired device')
    ok(await up() && await shows('connected'), 'a paired module is connected', await bar())
    ok(await until(async () => /VIA\s+Bluetooth\b/i.test(await main()), 4), 'and said to be how', (await main()).slice(-500))
    ok(await tableLoaded(), 'the parameters are loaded')

    await cable('leave')
    ok(await toast('Bluetooth has lost the board'), 'out of reach, that is said')
    ok(!(await drone()).connected && await shows('waiting for board'), 'and nothing pretends to be connected', await bar())
    await cable('return')
    ok(await up(12) && await tableLoaded(), 'back in reach it is connected by itself')

    await button(/REBOOT/).click()
    await button(/CONFIRM/).click()
    ok(await until(async () => !(await drone()).connected, 4) && !await toast('The flight controller is back up', 1), 'a restart is waited for')
    ok(await toast('The flight controller is back up', 12) && await up(1), 'the module has stayed connected, and the board is there again', JSON.stringify(await via()))
    ok(await until(async () => await strip().count() > 0, 6) && await tableLoaded(), 'its parameters are loaded again')

    // chosen while a board is there, which must not pass for one on the new connection
    await cable('mute')
    await chooseModule('Paired device')
    ok(await toast('Nothing arrives over Bluetooth', 9), 'a module whose port is not set up is noticed')
    await link().click()
    ok(await says(/MAVLink 2 and 115200 baud/) && await says(/SERIAL8/), 'and the reason given', await popover().innerText())
    await page.screenshot({ path: `${OUT}/77-web-bluetooth-silent.png` })
    await cable('unmute')
    ok(await up() && await says(/Connected: Bluetooth\./), 'once it is, the board is there', await popover().innerText())
    await page.setViewportSize({ width: 756, height: 469 })
    await button(/^Disconnect/).click({ timeout: 12000 })
    ok(await until(async () => (await via()).transport === null, 3), 'it can be let go, in a low window too')

    // where the browser does not hear that the module is there
    const mac = await page.context().newPage()
    await mac.addInitScript(() => {
      window.__mac = 1
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => ({ platform: 'macOS' }) })
    })
    await mac.goto(B, { waitUntil: 'load' })
    const connect = async (what) => {
      await mac.locator(LINK).click()
      await mac.getByRole('dialog', { name: 'Connection' }).getByRole('button', { name: 'Paired device', exact: true }).click()
      return mac.getByText(what).first().waitFor({ timeout: 9000 }).then(() => true, () => false)
    }
    ok(await connect(/BLUETOOTH\s*connected/), 'on a Mac it is asked for a second time, and connected', await mac.locator('header').first().innerText())
    await mac.reload({ waitUntil: 'load' })
    await mac.evaluate(() => { window.__mac = 2 })
    ok(await connect(/Quit it with ⌘Q/), 'and it is said when the browser cannot open it again', await mac.locator('header').first().innerText())
    await mac.close()
  },

  // a module of the newer kind, found by searching, and the ways between them
  async search () {
    await chooseModule('Search', -1)
    ok(await says(/Was the board not in the list\?/), 'a board that cannot be found is explained', await popover().innerText())
    await page.evaluate(() => { window.__kind = 'loudspeaker' })
    await chooseModule('Search')
    ok(await says(/Could not connect: it has no serial port that RemoteFly knows/, 8), 'something that is no module is refused', await popover().innerText())
    for (const kind of ['hm10', 'nordic']) {
      await page.evaluate((k) => { window.__kind = k }, kind)
      await chooseModule('Search')
      ok(await until(async () => (await via()).device === 'Bluetooth HMSoft', 5) && await up(), `a module that was found is connected: ${kind}`, JSON.stringify(await via()))
    }
    ok(await tableLoaded(), 'the parameters come in pieces')
    await cable('leave')
    ok(await until(async () => (await via()).away === 'unplugged', 4) && await shows('waiting for board'), 'out of reach, that is said', await bar())
    await cable('return')
    ok(await up(12), 'and back in reach it is there again')

    await chooseModule('Search', -1)
    ok(await says(/Was the board not in the list\?/) && await up(1) && (await via()).device === 'Bluetooth HMSoft', 'choosing nothing leaves it connected')
    await choose(0)
    ok(await until(async () => (await via()).transport === 'browser', 5) && await up(), 'the cable can be chosen instead', JSON.stringify(await via()))
    await choose(1)
    ok(await until(async () => (await via()).device === 'Bluetooth', 5) && await up(), 'a paired module is also in the list of ports, and known for what it is', JSON.stringify(await via()))

    const old = await page.context().newPage()
    await old.addInitScript(() => { window.__old = window.__off = true })
    await old.goto(B, { waitUntil: 'load' })
    await old.locator(LINK).click()
    const told = async (how, what) => {
      await old.getByRole('dialog', { name: 'Connection' }).getByRole('button', { name: how, exact: true }).click()
      return old.getByText(what).waitFor({ timeout: 3000 }).then(() => true, () => false)
    }
    ok(await told('Paired device', 'Use the newest Chrome or Edge'), 'a browser that cannot list them is told apart')
    ok(await told('Search', 'Bluetooth is switched off, or this device has none.'), 'and so is Bluetooth that is off')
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
    ok(await tableLoaded(), 'the parameters are loaded')
    await button(/REBOOT/).click()
    await button(/CONFIRM/).click()
    ok(await until(async () => (await drone()).link.away === 'reboot', 3) && await up(10), 'a restarted board is connected again')
    await cable('unplug')
    ok(await toast('The USB cable was unplugged'), 'a pulled cable is noticed')
    await cable('plug')
    ok(await up(10), 'and connected again')
    await choose()
    ok(await until(async () => /connected/.test(await link().innerText()) || await up(5), 6) && await mine() === 'true', 'choosing the same port again works')
    ok(await tableLoaded(), 'and is a working connection')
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
    await linux.locator('button[title="Connect the drone by radio, Bluetooth or USB"]').click()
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

  // the drone in 3D and the flight display, for one that is armed, rolled 20
  // degrees right, 10 nose down, faces east, and sinks from 2 m
  async status () {
    const told = 'Flight display: roll 20.0°, pitch −10.0°, heading 90°, speed 3.2 m/s, height 2.0 m, climb −0.6 m/s'
    const label = () => page.locator(DISPLAY).getAttribute('aria-label')
    ok(await until(async () => await label() === told, 6), 'the flight display has what the drone reports', await label())
    ok(await page.locator(DRONE).waitFor({ timeout: 5000 }).then(() => true, () => false), 'the drone is there in 3D')
    await page.waitForTimeout(1500)                       // until everything has arrived
    const h = await seen(page, DISPLAY)
    ok(h.brown.y > h.blue.y && h.brown.share > h.blue.share, 'nose down, there is more ground than sky, and it is below', JSON.stringify(h))
    ok(h.blue.tilt < -0.03 && h.blue.x < 0.47, 'rolled right, the horizon is higher on the right', JSON.stringify(h.blue))
    let d = await seen(page, DRONE)
    ok(d.blue.x > d.red.x + 0.15, 'facing east, its nose points to the right', JSON.stringify(d))
    await page.screenshot({ path: `${OUT}/75-web-status.png` })

    // the row below it, for an empty battery, a good GPS, and an EKF that no longer believes the position
    const row = page.locator('main [class*="_glance_"]')
    const says = await row.locator('[title]').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label') || e.title).join(' | '))
    ok(says === 'Mode: GUIDED | Battery: 11% | GPS: 3D fix | EKF: Unhealthy, Velocity 0.12, Position 1.60, Altitude 0.55, Compass 0.21, Terrain 0.03',
      'below it: the mode, the battery, the GPS and the EKF', says)
    ok(await row.innerText().then((x) => x.replace(/\s+/g, ' ')) === 'GUIDED 13.1 V 14 EKF VEL POS HGT MAG TER', 'in very few words', await row.innerText())
    const bars = await row.locator('[role="img"] i > i').evaluateAll((all) => all.map((e) => `${parseFloat(e.style.width)} ${getComputedStyle(e).backgroundColor}`))
    const [good, bad, poor] = bars.map((x) => x.slice(x.indexOf(' ') + 1))
    ok(bars.join() === `12 ${good},100 ${bad},55 ${poor},21 ${good},3 ${good}` && new Set([good, bad, poor]).size === 3, 'the worse a measurement, the longer its bar, in three colours', bars.join())

    await button(/^Reset front$/).click()
    ok(await until(async () => /front 90°/.test(await main()), 2), 'the front is where the nose points')
    await page.waitForTimeout(1200)
    const some = []                                       // the middle of a colour swings with the spinning props
    for (let i = 0; i < 12; i++) { some.push(d = await seen(page, DRONE)); await page.waitForTimeout(80) }
    const [x, y, tilt] = [(p) => p.blue.x - p.red.x, (p) => p.blue.y - p.red.y, (p) => p.blue.tilt].map((of) => some.reduce((sum, p) => sum + of(p), 0) / some.length)
    ok(Math.abs(x) < 0.08 && y < -0.05, 'and now it points away from the viewer', `${x} ${y}`)
    ok(tilt > 0.1, 'with its right side down', tilt)

    await page.evaluate((selector) => {
      const lose = document.querySelector(selector).getContext('webgl2').getExtension('WEBGL_lose_context')
      lose.loseContext()
      setTimeout(() => lose.restoreContext(), 300)
    }, DRONE)
    await page.waitForTimeout(1500)
    const back = await seen(page, DRONE)
    ok(Math.abs(back.light - d.light) < 4 && Math.abs(back.body.share - d.body.share) < 0.01, 'it is back after the graphics card was gone', JSON.stringify([d, back]))

    await page.locator('header button[aria-label^="Switch to"]').click()
    await page.waitForTimeout(600)
    const other = await seen(page, DRONE)
    ok(Math.abs(other.light - d.light) > 15, 'the other theme has other colours', JSON.stringify([d.light, other.light]))
    for (let i = 0; i < 20; i++) { await tab(i % 2 ? 'Status' : 'Logs'); await page.waitForTimeout(60) }
    await page.waitForTimeout(400)
    const again = await seen(page, DRONE)
    ok(await page.locator('main canvas').count() === 2 && Math.abs(again.light - other.light) < 4, 'and stays the same however often the tab is opened', JSON.stringify([other.light, again.light]))

    const cut = []
    for (const [w, tall] of [[360, 740], [768, 1024], [1100, 700], [1500, 1000], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: tall })
      await page.waitForTimeout(250)
      const bad = await page.evaluate((selectors) => {
        const [drone, display, row] = selectors.map((x) => document.querySelector(x).getBoundingClientRect())
        const apart = drone.right <= display.left + 1 || row.bottom <= display.top
        const whole = [...document.querySelectorAll(`${selectors[2]} *`)].every((e) => { const b = e.getBoundingClientRect(); return b.left >= row.left && b.right <= row.right && b.bottom <= row.bottom })
        return document.documentElement.scrollWidth > window.innerWidth || !apart || drone.bottom > row.top || !whole || row.height > 75
          || [drone, display].some((b) => b.width < 230 || b.height < 230)
      }, [DRONE, DISPLAY, 'main [class*="_glance_"]'])
      if (bad) cut.push(w)
    }
    ok(!cut.length, 'all three have their room, from a phone to a big monitor', cut.join(' '))

    // the log: at the end of the page in a small window, so its newest line floats at the bottom
    const newest = page.locator('button[title="Show the log"]'), whole = page.locator('main section', { has: page.locator('button[aria-label="Close"]') })
    ok(!await newest.count(), 'the log is on the page of a big monitor')
    await page.setViewportSize({ width: 360, height: 740 })
    ok(await until(() => newest.count(), 3), 'on a phone, where it is further down, its newest line floats')
    const floating = () => page.evaluate(() => {
      const float = document.querySelector('[data-floating-log]'), box = float.getBoundingClientRect(), tabs = [...document.querySelectorAll('nav')].pop().getBoundingClientRect()
      return { same: float.innerText.trim() === [...document.querySelectorAll('main [class*="_list_"] [class*="_text_"]')].pop().innerText.trim(), gap: tabs.top - box.bottom, left: box.left, right: innerWidth - box.right }
    })
    ok(await until(async () => { const f = await floating(); return f.same && f.gap > 0 && f.left >= 0 && f.right >= 0 }, 3), 'just above the tabs', JSON.stringify(await floating()))     // it slides in
    await newest.click()
    ok(await whole.count() === 1 && await whole.locator('[class*="_line_"]').count() > 3 && !await newest.count(), 'a tap opens the whole log')
    await page.screenshot({ path: `${OUT}/77-web-status-log.png` })
    await page.keyboard.press('Escape')
    ok(await until(async () => !await whole.count() && await newest.count(), 2), 'Escape closes it')
    await page.evaluate(() => window.scrollTo(0, 1e6))
    ok(await until(async () => !await newest.count(), 2), 'at the end of the page, where the log is, nothing floats')

    const plain = await page.context().newPage()          // a computer that cannot draw in 3D
    await plain.addInitScript(() => {
      localStorage.setItem('rf.lang', 'de')
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest) }
    })
    await plain.goto(B, { waitUntil: 'load' })
    ok(await plain.locator('main [role="img"][aria-label="Fluglage der Drohne: Roll 20°, Nick -10°, Kurs 90°"] svg').waitFor({ timeout: 6000 }).then(() => true, () => false),
      'without a graphics card there is a simpler drawing')
    ok(/^Fluganzeige: Roll 20\.0°, Nick −10\.0°, Kurs 90°/.test(await plain.locator(DISPLAY).getAttribute('aria-label')), 'and the flight display, in German here')
    await plain.screenshot({ path: `${OUT}/76-web-status-plain.png` })
    await plain.close()
  },

  // the parameters come by themselves, slowly here, and a line below the top
  // bar shows it on every page without being in the way
  async loading () {
    const says = (what, secs = 5) => until(async () => await lastWord().count() > 0 && what.test(await lastWord().innerText()), secs)
    const at = async () => await strip().count() ? Number(await strip().getAttribute('aria-valuenow')) : -1
    // whether the line, or its last word, is where it should be at every width
    const misplaced = async (what, name) => {
      const wrong = []
      for (const [w, tall] of [[360, 740], [768, 1024], [1100, 700], [1500, 1000], [2560, 1300]]) {
        await page.setViewportSize({ width: w, height: tall })
        await page.waitForTimeout(80)
        const bad = await page.evaluate((sel) => {
          window.scrollTo(0, 0)
          const el = document.querySelector(sel)
          if (!el) return 'not there'
          const line = document.querySelector('[role="progressbar"]').getBoundingClientRect()
          const top = document.querySelector('header').getBoundingClientRect()
          if (Math.abs(line.top - top.bottom) > 1 || line.width < top.width || line.height > 4) return 'not a thin line below the top bar'
          const box = el.getBoundingClientRect()
          if (box.left < 0 || box.right > innerWidth) return 'cut off'
          if (el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) return 'takes presses'
          const words = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT)
          while (words.nextNode()) {
            const range = document.createRange()
            range.selectNodeContents(words.currentNode)
            if ([...range.getClientRects()].some((r) => r.width && r.top < box.bottom - 1 && r.bottom > box.top && r.left < box.right && r.right > box.left)) return `covers "${words.currentNode.data}"`
          }
          return ''
        }, what)
        if (bad) wrong.push(`${name} ${w}: ${bad}`)
      }
      await page.setViewportSize({ width: 1500, height: 1000 })
      return wrong
    }
    const LINE = '[role="progressbar"]', WORD = `${LINE} + [role="status"]`
    const y = () => page.evaluate(() => document.querySelector('main > *').getBoundingClientRect().y)
    await tab('Configure')
    const before = await y()
    ok(/loaded by themselves as soon as a drone is connected/.test(await main()) && !await strip().count(), 'without a drone the page says what it is waiting for', await main())
    await choose()
    ok(await until(async () => await strip().count() === 1, 5), 'with a drone the parameters are loaded, and nobody asked')
    const first = await until(async () => await at() > 0, 5) && await at()
    ok(first > 0 && await until(async () => await at() > first, 5), 'and the line grows with them', `${first} ${await at()}`)
    ok(await strip().innerText() === '' && !await lastWord().count(), 'it is a line without words')
    ok(/being loaded from the drone/.test(await main()), 'the page does not show half a table', await main())
    await page.screenshot({ path: `${OUT}/77-web-loading.png` })

    const wrong = []
    for (const name of ['Status', 'Configure', 'Params', 'Logs']) {
      await tab(name)
      wrong.push(...await misplaced(LINE, name))
    }
    ok(!wrong.length, 'it is a thin line below the top bar on every page, and covers no word and no button', wrong.join(' | '))
    await tab('Configure')
    ok(await strip().count() === 1 && await y() === before, 'and nothing has moved to make room for it', `${before} ${await y()}`)

    await tab('Params')
    await button(/^Stop$/).click()
    ok(await says(/^\d+ of 601 parameters loaded$/), 'it can be stopped, and then it says how many there are')
    const hides = await misplaced(WORD, 'Params')
    ok(!hides.length, 'which covers nothing either', hides.join(' | '))
    ok(await until(async () => !await strip().count(), 8), 'and the line goes away')
    await page.waitForTimeout(3000)
    ok(!await strip().count() && /INCOMPLETE/.test(await main()), 'nothing starts again on its own')
    await button(/^Re-read$/).click()
    ok(await until(async () => await at() > 0 && !await lastWord().count(), 5) && await says(/^601 parameters loaded$/, 20), 'until somebody asks for it')
    ok(await until(async () => !await strip().count() && !await lastWord().count(), 4), 'when it is done the line goes away')
    await tab('Configure')
    ok(await until(async () => /FRAME CLASS/i.test(await main()), 3), 'and the pages have what they need', (await main()).slice(0, 200))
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
    await tab('Params'); await tableLoaded()
    const cut = []
    for (let w = 360; w <= 2200; w += 40) {
      await page.setViewportSize({ width: w, height: 900 })
      const n = await page.evaluate(() => [...document.querySelectorAll('main [class*="nameCell"]')].filter((cell) => {
        const name = cell.querySelector('.mono')
        return name.scrollWidth > name.clientWidth || name.getBoundingClientRect().right > cell.getBoundingClientRect().right
      }).length)
      if (n) cut.push(`${n} at ${w} px`)
    }
    ok(!cut.length, 'nor the name of a parameter', cut.join(', '))
  },
}

;(async () => {
  const browser = await chromium.launch()
  page = await (await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage()
  if (PART !== 'layout') await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))
  page.on('pageerror', (e) => errs.push(String(e)))
  // that the pretend module is out of reach is found out by asking
  page.on('console', (m) => { if (m.type() === 'error' && !/\/test\/module' failed/.test(m.text())) errs.push(m.text()) })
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
