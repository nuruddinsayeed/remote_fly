// The Logs panel on the Flight tab, against a board that never sends a
// STATUSTEXT -- the symptom the user reported. The panel should say so, and
// name the parameter responsible, instead of just sitting there empty.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8012'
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

  await page.goto(`${B}/#flight`, { waitUntil: 'networkidle' })

  // wait for the backend to decide the link is quiet and find the reason
  let q = null
  for (let i = 0; i < 40; i++) {
    q = (await (await fetch(`${B}/api/telemetry`)).json()).fc_quiet
    if (q.quiet && q.suspects.length) break
    await page.waitForTimeout(1000)
  }
  ok(q && q.quiet, 'the backend reports the link as quiet', JSON.stringify(q))
  await page.waitForTimeout(1200)

  const logs = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Logs' }) }).first()
  const text = (await logs.innerText()).replace(/\s+/g, ' ')
  ok(/Nothing from the flight controller/.test(text),
    'the Logs panel says the flight controller is silent', text.slice(0, 300))
  ok(/MAV2_OPTIONS/.test(text), 'and names the parameter', text.slice(0, 300))
  ok(/Configure.{0,3}→.{0,3}Ports|Configure → Ports/.test(text),
    'and where to fix it', text.slice(0, 400))
  ok(/reboot/i.test(text), 'and that a reboot is needed', text.slice(0, 400))
  await logs.screenshot({ path: `${OUT}/53-logs-quiet-banner.png` })

  // the FC filter chip shows it too -- that is where someone looking for
  // flight-controller lines would go first
  await logs.getByRole('tab', { name: 'FC' }).click()
  await page.waitForTimeout(400)
  const fcText = (await logs.innerText()).replace(/\s+/g, ' ')
  ok(/Nothing from the flight controller/.test(fcText),
    'and the FC filter explains the empty list', fcText.slice(0, 200))

  // it is not shown on a filter it has nothing to do with
  await logs.getByRole('tab', { name: 'Operator' }).click()
  await page.waitForTimeout(400)
  const opText = (await logs.innerText()).replace(/\s+/g, ' ')
  ok(!/Nothing from the flight controller/.test(opText),
    'but not on an unrelated filter', opText.slice(0, 200))

  ok(errs.length === 0, 'no page errors', errs.join(' | '))
  await browser.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
