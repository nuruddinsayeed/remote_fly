// The Connection panel, with a real wire behind it: a pty pair stands in for
// the flight controller's USB port, and the drone on the far end of it is a
// different board from the one on the radio, so "did the link actually move"
// has an answer that cannot be faked by a stale cache.
const { chromium } = require('playwright')
const OUT = process.env.OUT || process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'
const PORT = process.env.RF_WIRE || ''
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}
const until = async (page, fn, secs = 30) => {
  for (let i = 0; i < secs * 3; i++) {
    if (await fn()) return true
    await page.waitForTimeout(333)
  }
  return false
}

;(async () => {
  const br = await chromium.launch()
  const page = await br.newPage({ viewport: { width: 1680, height: 1100 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })

  const link = () => page.evaluate(() => fetch('/api/link').then((r) => r.json()))
  const board = () => page.evaluate(() =>
    fetch('/api/telemetry').then((r) => r.json()).then((t) => t.fc && t.fc.board))

  await page.goto(`${B}/#setup`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)

  const panel = page.locator('section').filter({ hasText: /^CONNECTION/i }).first()
  ok(await panel.count() === 1, 'there is a Connection panel in Setup')

  let txt = await panel.innerText()
  ok(/Radio/.test(txt), 'it starts on the radio, with nothing clicked',
    txt.replace(/\n/g, ' ').slice(0, 160))
  ok(/listening on/i.test(txt), 'and says what it is listening on')
  ok(await panel.getByRole('button', { name: /Connect over the wire/ }).count() === 1,
    'the wire is offered but not taken')

  // the baud default, and the thing about it worth knowing
  const bauds = await panel.locator('select').nth(1).locator('option').allInnerTexts()
  ok(/921600/.test(await panel.locator('select').nth(1).inputValue()),
    'the baud defaults to 921600', await panel.locator('select').nth(1).inputValue())
  ok(bauds.some((b) => /921600 — default/.test(b)), 'and is marked as the default',
    bauds.join(', '))
  ok(/ignores it|does not matter|Only matters/i.test(txt),
    'the panel says where the baud rate actually applies',
    txt.replace(/\n/g, ' ').slice(0, 400))
  await panel.screenshot({ path: `${OUT}/60-link-radio.png` })

  const onRadio = await board()
  ok(onRadio === 'MicoAir743v2', 'a board is on the radio to begin with', String(onRadio))

  if (!PORT) {
    console.log('  (no RF_WIRE given — stopping before the wire)')
  } else {
    // ── pick the wire and connect
    // A pty is a real serial port that comports() does not advertise, which
    // is exactly the case the typed path exists for -- the same case as a
    // /dev/serial/by-id name on a real machine.
    const sel = panel.locator('select').first()
    const opts = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value))
    ok(opts.includes('__other__'), 'a path can be typed as well as picked',
      opts.join(', '))
    await sel.selectOption('__other__')
    await page.waitForTimeout(400)
    const path = panel.getByPlaceholder(/dev\/serial\/by-id/)
    ok(await path.count() === 1, 'choosing that reveals a path box')
    await path.fill(PORT)
    await page.waitForTimeout(300)

    await panel.getByRole('button', { name: /Connect over the wire/ }).click()
    ok(await until(page, async () => (await link()).link.transport === 'serial'),
      'clicking Connect moves the link onto the wire',
      JSON.stringify((await link()).link))

    await page.waitForTimeout(1200)
    txt = await panel.innerText()
    ok(/Wired/.test(txt), 'and the panel says so', txt.replace(/\n/g, ' ').slice(0, 160))
    ok(txt.includes(PORT), 'naming the port it is on')
    ok(/921600 baud/.test(txt), 'and the baud it opened at')
    ok(await panel.getByRole('button', { name: /back to the radio/ }).count() === 1,
      'with the way back offered')
    // the chooser is for choosing, and there is nothing left to choose: a port
    // and a baud still sitting there next to "Wired" read as the ones in use,
    // which they are not — the one in use is named in the line above them
    ok(await panel.locator('select').count() === 0,
      'and the port and baud chooser is put away while a wire is up',
      String(await panel.locator('select').count()))
    await panel.screenshot({ path: `${OUT}/61-link-wired.png` })

    ok(await until(page, async () => await board() === 'WiredBoard'),
      'the drone on the wire is the one being shown — not the radio one',
      String(await board()))

    const volts = () => page.evaluate(() => fetch('/api/telemetry')
      .then((r) => r.json()).then((t) => (t.battery || {}).voltage || 0))
    ok(await until(page, async () => await volts() > 5, 20),
      'telemetry is arriving over the wire', String(await volts()))

    // ── and back
    await panel.getByRole('button', { name: /back to the radio/ }).click()
    ok(await until(page, async () => (await link()).link.transport === 'udp'),
      'disconnecting puts the radio back',
      JSON.stringify((await link()).link))
    ok(await until(page, async () => await board() === 'MicoAir743v2'),
      'and the drone on the radio comes back', String(await board()))
    txt = await panel.innerText()
    ok(/Radio/.test(txt), 'the panel agrees')
    ok(await until(page, async () => await panel.locator('select').count() === 2, 10),
      'and the chooser comes back, ready for the next wire',
      String(await panel.locator('select').count()))
  }

  ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '))
  await br.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
