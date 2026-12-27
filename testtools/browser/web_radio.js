// The radio of the version without a backend: from the page through the
// helper (radio/remotefly_radio.py) to a pretend drone on UDP. Everything but
// the drone is the real thing. It starts and stops whatever it needs.
//
//   node web_radio.js               run_web.sh runs it beside the others
//
// The page is served by this computer, as ./start.sh does it. For the page as
// a website see web_site.js.
const { createSocket } = require('dgram')
const { readFileSync } = require('fs')
const { join } = require('path')
const { chromium } = require('playwright')
const { OUT, SCRIPT, board, finish, helper, listens, ok, start, stop, stopAll, until, visit, wait } = require('./bench')
const AT = 'http://127.0.0.1:8067'
const UDP = 14617
// that nobody is there yet is found out by asking: the page, whether there is
// a helper, and this test, whether the page is ready
const expected = /127\.0\.0\.1:14559|\/api\//

async function run (context) {
  const drone = (...args) => board(UDP, ...args)
  let v = await visit(context, AT, { expected })
  const state = () => v.page.evaluate(async () => (await fetch('/api/telemetry')).json())
  const link = async () => (await state()).link
  const up = (secs = 6) => until(async () => (await state()).connected, secs)

  await v.radio()
  ok(await v.says('Waiting for the helper'), 'without the helper it is explained', await v.pop().innerText())
  for (const [name, text] of [['Windows', 'Double-click the file'], ['Linux', 'python3 ~/Downloads/remotefly_radio.py'], ['Mac', 'developer tools']]) {
    await v.pop().getByRole('button', { name, exact: true }).click()
    ok(await v.says(text, 1), `for ${name}`)
  }
  await v.page.screenshot({ path: `${OUT}/72-web-radio.png` })
  const got = await v.download()
  ok(got.name === 'remotefly_radio.py' && got.text === readFileSync(SCRIPT, 'utf8'), 'the helper can be downloaded')

  let h = await helper(got.file, UDP)
  ok(await until(async () => (await link()).transport === 'udp', 6), 'as soon as it runs the page is connected')
  ok(await until(async () => !await v.pop().count() && await v.shows('waiting for drone'), 3), 'and waits for the drone', await v.bar())
  let d = drone('--params', '420', '--drop', '9', '--reboot-s', '5')
  ok(await up(), 'which is there as soon as it sends', JSON.stringify(await link()))
  ok(/^127\.0\.0\.1:\d+$/.test((await link()).drone_addr) && await until(() => v.shows('connected'), 3), 'and shown', await v.bar())
  ok(await v.tableLoaded(), 'the parameters are loaded, with losses on the way')

  const second = await visit(context, AT, { expected })
  await second.radio()
  ok(await second.says('Another page on this computer is using the radio', 4), 'a second page is told who has the radio', await second.pop().innerText())
  await second.page.close()
  ok((await state()).connected, 'and the first one keeps it')

  await v.button(/REBOOT/).click()
  await v.button(/CONFIRM/).click()
  ok(await v.toast('Rebooting'), 'the board is restarted')
  await wait(3000)
  ok(/REBOOTING/.test(await v.bar()), 'it is not taken to be back too early', await v.bar())
  ok(await v.toast('The flight controller is back up', 9) && await up(1), 'only when it is')

  await v.page.reload({ waitUntil: 'load' })
  ok(await up(8), 'a page that is reloaded goes back to the radio by itself')

  const wired = board(UDP + 1, '--board', 'WiredBoard', '--params', '40')
  await v.connect().click()
  await v.pop().getByRole('button', { name: /^Choose port/ }).click()
  ok(await until(async () => /"browser".*WiredBoard|WiredBoard.*"browser"/.test(JSON.stringify(await state())), 8), 'the USB cable can be chosen instead', JSON.stringify(await state()).slice(0, 400))
  ok(/the page has gone\s*$/.test(h.said), 'which lets go of the radio', h.said)
  await v.radio()
  ok(await until(async () => (await link()).transport === 'udp' && /MicoAir/.test(JSON.stringify(await state())), 8), 'and the radio again')
  await stop(wired)

  await stop(h)
  ok(await v.toast('The radio helper has stopped'), 'a helper that stops is noticed')
  ok(await until(async () => await v.shows('helper stopped') && !(await state()).connected, 5), 'and nothing pretends to be connected', await v.bar())
  h = await helper(got.file, UDP)
  ok(await up(6) && await until(() => v.shows('connected'), 3), 'started again it is connected by itself', await v.bar())

  await stop(d)
  d = drone('--armed', '--alt', '3', '--params', '40')
  ok(await until(async () => (await state()).armed && (await state()).connected, 12), 'another drone at the same address')
  await v.tab('Status').click()
  await v.button(/Emergency landing/).click()
  ok(await v.toast('EMERGENCY LAND: flight controller in LAND'), 'lands when it is told to')
  ok(await until(async () => !(await state()).armed, 20), 'and is disarmed on the ground')

  await v.connect().click()
  await v.pop().getByRole('button', { name: /^Disconnect/ }).click()
  ok(await until(async () => (await link()).transport === null, 3) && await until(() => /the page has gone\s*$/.test(h.said), 3), 'disconnecting lets go of the radio', h.said)
  await v.page.reload({ waitUntil: 'load' })
  await wait(1500)
  ok((await link()).transport === null, 'for good')
  const other = createSocket('udp4')
  await new Promise((resolve) => other.bind(UDP, resolve))
  await v.radio()
  ok(await v.says('Another program on this computer is using the radio'), 'if another program has the port, it is said', await v.pop().innerText())
  await new Promise((resolve) => other.close(resolve))
  await v.radio()
  ok(await up(), 'and it works once that is closed')
  await stop(d)
  await v.connect().click()
  ok(await v.says('nothing comes from the drone', 5), 'the radio without a drone is told from no radio', await v.pop().innerText())
}

;(async () => {
  if (await listens(14559)) {
    console.log('left out: a radio helper is running on this computer')
    process.exit(0)
  }
  start('node', [join(__dirname, 'web_server.mjs'), '8067'], { RF_UDP_PORT: String(UDP + 1) })
  await until(() => listens(8067), 5)
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })
  try {
    await run(context)
  } catch (e) {
    ok(false, 'it ran to its end', e.message)
    await context.pages()[0]?.screenshot({ path: `${OUT}/79-web-radio.png` }).catch(() => {})
  }
  await browser.close()
  await stopAll()
  finish('radio')
})()
