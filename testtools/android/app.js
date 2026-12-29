// The Android app (../../mobile), in a simulated phone: what it does that the
// website cannot. The pages themselves are tested in ../browser.
//
//   node app.js radio|usb|firmware|bluetooth|modules|files|phone     one part; run.sh
//                                                                    says what is needed
const { createSocket } = require('dgram')
const { mkdtempSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join } = require('path')
const { API, APP, NAME, adb, answer, attach, bluetoothIs, bluetoothModule, board, bootloader, inFront, inPhone, install, isLight, key, openApp, pixel, plug, prepare, press, radio, screen, sh, shot, stopApp, unpair, unplug, until, visit, wait } = require('./phone')

const PART = process.argv[2]
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}
const BL = `${NAME}-BL`
let v

const PARTS = {
  async radio () {
    let d = await radio('--drop', '9')
    sh(`pm clear ${APP}`)                                    // Android has not asked yet
    v = await visit()
    await v.radio()
    if (API >= 37) {
      const asked = await answer(/^Don.t allow$/)
      ok(/nearby devices/.test(asked), 'Android asks whether the app may use the local network', asked)
      ok(await v.says(/Android keeps the radio from this app/), 'without permission the way out is shown', await v.panel().innerText())
      await v.radio()
      await answer(/^Allow$/)
    }
    ok(await v.up(), 'the drone is there: the app has spoken first', await v.bar())
    ok(await v.via() === 'ELRS module at 10.0.0.1:14555.', 'by radio', await v.via())
    ok(await v.tableLoaded(), 'the parameters are loaded, with losses on the way')
    ok(/421 parameters/.test(await v.main()), 'all of them')
    shot('90-app-params')

    // another drone in reach, from another address
    adb(['emu', 'redir', 'add', 'udp:24550:14550'])
    const other = createSocket('udp4')
    const heartbeat = Buffer.from('fe09000101000000000002035104036ee4', 'hex')
    const noise = setInterval(() => other.send(heartbeat, 24550, '127.0.0.1'), 100)
    await wait(1500)
    ok(/10\.0\.0\.1/.test(await v.via()) && await v.up(1), 'a second radio does not get in between', await v.via())
    clearInterval(noise); other.close(); adb(['emu', 'redir', 'del', 'udp:24550'])

    // the Wi-Fi of an ELRS module has no internet: Android takes the mobile network for everything else
    inPhone('host', 'offline')
    sh('svc wifi disable')
    ok(await v.down(12), 'without the Wi-Fi the drone is gone', await v.bar())
    sh('svc wifi enable')
    ok(await v.up(25), 'and comes back with it, by itself', await v.bar())
    const elsewhere = () => {
      const all = sh('dumpsys connectivity').split('\n'), id = all.join().match(/Active default network: (\d+)/)?.[1]
      return all.some((x) => /^ *NetworkAgentInfo/.test(x) && x.includes(`network{${id}}`) && !/ni\{[^}]*WIFI/.test(x))
    }
    ok(await until(elsewhere, 12) && await v.up(2), 'also when it has no internet, beside a mobile network that has', await v.bar())
    inPhone('host', 'online')

    for (const click of [1, 2]) { void click; await v.page.locator('header button[aria-pressed]').click(); await wait(250) }
    ok(await until(async () => /(^|\W)ARMED/.test(await v.bar()), 5), 'it can be armed', await v.bar())
    await v.tab('Status')
    await v.button(/LAND/).click()
    ok(await until(async () => /LAND/.test(await v.main()), 5) && await until(async () => /DISARMED/.test(await v.bar()), 10), 'and landed', await v.bar())

    d.stop()
    await v.down(12)
    await v.disconnect()
    ok(await until(async () => /Not connected/.test(await v.via()), 3), 'it is disconnected')
    sh('setsid dnsmasq -k -p 14550 -R -h -C /dev/null -u root -x /data/local/tmp/pid > /dev/null 2>&1 < /dev/null &')
    await wait(500)
    await v.radio()
    ok(await v.says(/Another app is using the radio/), 'when another app has the port, that is said', await v.panel().innerText())
    sh('pkill -x dnsmasq')
    await v.radio()
    ok(await v.toast('Nothing arrives from the drone', 9), 'without an ELRS module there is help', await v.bar())
    await v.connect()
    shot('91-app-radio-help')
    await v.button('Wi-Fi settings').click()
    ok(await until(() => screen().some((x) => /settings/.test(x.app)), 5), 'and a way to the Wi-Fi settings', JSON.stringify(screen().slice(0, 3)))
    key('BACK')
  },

  async usb () {
    unplug(); install(); key('HOME')
    let b = await board('--drop', '0', '--reboot-s', '2', '--logs', '41:120000,42:1500000', '--log-drop', '0', '--log-rate', '400')
    plug()
    const offer = await answer(/^OK$/, { always: true })
    ok(offer?.includes(`Open RemoteFly to handle ${NAME}?`), 'plugging a board in offers to open the app', offer)
    v = await attach()
    ok(await v.up(6), 'and it is connected without another tap', await v.bar())
    ok(await v.via() === `USB cable (${NAME}).`, 'by USB', await v.via())
    ok(await v.tableLoaded(), 'the parameters are loaded')

    await v.button(/REBOOT/).click(); await v.button(/REBOOT|CONFIRM/).click()
    await wait(500); unplug()
    ok(await v.down(), 'the board restarts')
    plug({ ports: 1, name: BL, speaks: false, product: '0x5741' })      // its bootloader
    await answer(/^OK$/, { always: true, secs: 3 })
    ok(!/ARMED/.test(await v.bar()), 'its bootloader is not taken for it', await v.bar())
    unplug(); await wait(300); plug()
    ok(await v.up(10) && await v.toast('The flight controller is back up'), 'and it is connected again by itself', await v.bar())

    unplug()
    ok(await v.toast('The USB cable was unplugged'), 'pulling the cable out is noticed')
    await wait(500); plug()
    ok(await v.up(10), 'plugging it in again is enough', await v.bar())

    await v.tab('Logs')
    await v.button(/Read the list/).click()
    await v.page.locator('main li', { hasText: '1.4 MB' }).getByRole('button', { name: /Fetch/ }).click()
    const t = Date.now()
    ok(await until(async () => /DONE/.test(await v.main()), 40), 'a large log is fetched', (await v.main()).slice(0, 300))
    console.log(`        1.5 MB in ${((Date.now() - t) / 1000).toFixed(1)} s`)

    await v.disconnect()
    ok(await v.down(), 'it is disconnected')
    await v.usb(1)
    ok(await v.toast('Nothing arrives on this USB port', 9), 'the wrong one of two ports is noticed')
    ok(/choose the other one/.test(await v.via()), 'and the panel says what to do', await v.via())
    shot('92-app-usb')
    await v.usb(0)
    ok(await v.up(), 'the right one works', await v.bar())

    const d = await radio('--board', 'RadioBoard', '--params', '40')
    await v.radio()
    await answer(/^Allow$/, { secs: 2 })
    ok(await until(async () => /10\.0\.0\.1/.test(await v.via()), 6) && await v.up(), 'the radio can be used instead', await v.via())
    await v.usb(0)
    ok(await until(async () => /USB cable/.test(await v.via()), 6) && await v.up(), 'and the cable again', await v.via())
    const heard = d.heard; await wait(1500)
    ok(d.heard === heard, 'which lets go of the radio')
    d.stop()

    unplug(); await v.down(); await v.disconnect(); b.stop()
    b = await board('--drop', '0', '--params', '40', '--board', 'OnePort')
    plug({ ports: 1, name: 'OnePort' })
    await answer(/^Cancel$/)
    const p = await v.connect()
    ok(/OnePort/.test(await p.innerText()) && !await p.getByRole('combobox', { name: 'Port' }).count(), 'a board with one port needs no choice', await p.innerText())
    await v.usb()
    ok(/Allow RemoteFly to access OnePort/.test(await answer(/^OK$/)), 'Android asks for a board it did not open the app for')
    ok(await v.up(), 'then it is connected', await v.bar())
    unplug(); b.stop()
  },

  // new firmware for a board, which restarts into its bootloader for that
  async firmware () {
    const { Parser } = await import('../../frontend/src/engine/mavlink.js')
    const { apj, made } = await import('../fake_firmware.mjs')
    unplug(); install(); key('HOME')
    const b = await board('--drop', '0', '--params', '40', '--reboot-s', '1')
    const image = made(400_000)
    const loader = await bootloader({ eraseMs: 1000, onStart: () => { setTimeout(() => { unplug(); plug() }, 100) } })
    const parser = new Parser()
    let restarts = 0
    b.heard = (m) => parser.push(new Uint8Array(m)).forEach(({ name, f }) => {
      if (name !== 'COMMAND_LONG' || f.command !== 246 || f.param1 !== 3) return
      restarts++
      setTimeout(() => { unplug(); plug({ ports: 1, name: BL, product: '0x5741', tcp: 14701 }) }, 100)
    })
    plug()
    await answer(/^OK$/, { always: true })
    v = await attach()
    ok(await v.up(), 'the board is connected', await v.bar())
    await v.tab('Firmware')
    const panel = v.page.locator('main section')
    const says = (what, secs) => until(async () => what.test(await panel.innerText()), secs)
    const flash = panel.getByRole('button', { name: 'Flash', exact: true })
    await panel.locator('input[type="file"]').setInputFiles({ name: 'mine.apj', mimeType: 'application/octet-stream', buffer: Buffer.from(apj(image)) })
    ok(await says(/mine\.apj\s+MicoAir743v2/, 3), 'a file is opened', await panel.innerText())
    await flash.click(); await flash.click()
    await until(() => !inFront(), 12); await wait(6500)      // somebody who takes their time
    const offer = await answer(/^OK$/, { always: true })
    ok(restarts === 1 && offer?.includes(BL), 'the board has restarted into its bootloader, and Android asks for that one too', `${restarts} ${offer}`)
    ok(await until(inFront, 3), 'but only once')
    ok(await says(/Writing/, 10), 'it is written', await panel.innerText())
    const t = Date.now()
    shot('89-app-flashing')
    ok(await says(/Done\. The board starts with the new firmware/, 40), 'to the end', await panel.innerText())
    console.log(`        ${image.length / 1000} kB in ${((Date.now() - t) / 1000).toFixed(1)} s`)
    ok(Buffer.from(loader.flash.subarray(0, image.length)).equals(Buffer.from(image)), 'every byte of it')
    ok(await v.up(15), 'and the board is connected again by itself', await v.bar())

    // A board in DFU mode is spoken to by control transfers. This one has such, too.
    await v.disconnect(); await v.down()
    const native = (name, args = {}) => v.page.evaluate(([n, a]) => window.Capacitor.nativePromise('Drone', n, a).catch((e) => ({ error: e.message })), [name, args])
    const control = async (type, request, value, more) => {
      const it = await native('control', { type, request, value, index: 0, ...more })
      return it.data === undefined ? it : { ...it, data: Buffer.from(it.data, 'base64').toString('hex') }
    }
    const { devices } = await native('usbDevices')
    ok(devices.length === 1 && devices[0].vendor === 0x1209 && devices[0].allowed, 'the USB devices are listed', JSON.stringify(devices))
    ok(!(await native('openChip', { device: devices[0].device })).error && !(await native('useInterface', { number: 0, alternate: 0 })).error, 'one of them is opened')
    ok(/interface/.test((await native('useInterface', { number: 7, alternate: 0 })).error), 'but not for something it does not have')
    ok(/^1201.{12}09124057/.test((await control(0x80, 6, 0x0100, { length: 18 })).data), 'it says what it is', JSON.stringify(await control(0x80, 6, 0x0100, { length: 18 })))
    const rate = '00e1000000000800'.slice(0, 14)                                // 57600 baud
    const sent = await control(0x21, 0x20, 0, { data: Buffer.from(rate, 'hex').toString('base64') })
    ok(sent.stall === false && (await control(0xa1, 0x21, 0, { length: 7 })).data === rate, 'what is sent arrives, and can be read back', JSON.stringify([sent, await control(0xa1, 0x21, 0, { length: 7 })]))
    ok((await control(0xa1, 0x7f, 0, { length: 7 })).stall === true, 'what it refuses is no error')
    unplug(); await wait(500)
    ok(/not plugged in any more/.test((await control(0x80, 6, 0x0100, { length: 18 })).error), 'that it was unplugged is one')
    await native('closeChip')
    b.stop(); loader.stop()
  },

  async bluetooth () {
    const { KINDS } = await import('../fake_bluetooth.mjs')
    const keys = join(mkdtempSync(join(tmpdir(), 'rf-')), 'keys.json')
    const AUDIO = 0x240404
    await unpair()
    sh(`pm clear ${APP}`)                                    // Android has not asked yet
    const all = await Promise.all([
      bluetoothModule({ name: NAME, classic: true, keys }, '--drop', '0', '--reboot-s', '3'),
      bluetoothModule({ name: 'HMSoft', low: KINDS.hm10 }, '--drop', '0', '--params', '60', '--board', 'HmBoard'),
      bluetoothModule({ name: 'Loudspeaker', classic: true, serial: false, kind: AUDIO }),
      bluetoothModule({ name: 'Thermometer', low: KINDS.loudspeaker, hidden: true })])
    const [mico, hm] = all
    v = await visit()
    await v.bluetooth()
    let asked = await answer(/^Don.t allow$/)
    ok(/find, connect to.*nearby devices/.test(asked), 'Android asks whether the app may use Bluetooth', asked)
    ok(await v.says(/Android keeps Bluetooth from this app/), 'without permission the way out is shown', await v.panel().innerText())
    await v.panel().getByRole('button', { name: 'Back' }).click()
    await v.bluetooth()
    await answer(/^Allow$/)
    const list = async () => (await (await v.bluetooth()).allInnerTexts()).map((x) => x.trim())
    ok(await until(async () => (await list()).length === 4, 25), 'the devices nearby are listed, of both kinds', String(await list()))
    ok(/HMSoft/.test((await list()).slice(0, 2)) && (await list()).slice(0, 2).join().includes(NAME), 'boards first', String(await list()))
    shot('98-app-bluetooth')

    await v.module(NAME)
    asked = await answer(/^Pair$/, { secs: 8 })
    ok(asked?.includes(NAME), 'Android asks whether the two are to be paired', asked)
    ok(await v.up() && await v.via() === `Connected: Bluetooth ${NAME}.`, 'then it is connected: the older kind', await v.via())
    ok(await v.tableLoaded() && /421 parameters/.test(await v.main()), 'the parameters are loaded')
    await mico.leave()
    ok(await v.toast('Bluetooth has lost the board', 14), 'out of reach, that is said', await v.bar())
    await mico.come()
    ok(await v.up(20), 'back in reach it is connected by itself', await v.bar())
    await v.button(/REBOOT/).click(); await v.button(/REBOOT|CONFIRM/).click()
    ok(await v.down() && await v.toast('The flight controller is back up', 14), 'it stays connected while the board restarts', await v.bar())

    await v.module('HMSoft')
    ok(await until(async () => /HMSoft/.test(await v.via()), 12) && await v.up(), 'the newer kind is connected, without pairing', await v.via())
    ok(await v.tableLoaded() && await until(async () => /\b61 parameters/.test(await v.main()), 6), 'and its parameters loaded', (await v.main()).slice(0, 300))      // one is the board's own
    await hm.leave()
    ok(await v.toast('Bluetooth has lost the board', 14), 'it is missed')
    await hm.come()
    ok(await v.up(25), 'and found again', await v.bar())
    ok((await until(async () => (await list()).some((x) => new RegExp(`${NAME}\\s+paired`).test(x)), 10)), 'the paired one is marked', String(await list()))

    await v.module('Thermometer')
    ok(await v.says(/it has no serial port that RemoteFly knows/, 20), 'something that is no module is refused', await v.panel().innerText())
    ok(await v.down(), 'and nothing pretends to be connected', await v.bar())
    await v.module('Loudspeaker')
    ok(await v.says(/it does not answer/, 40), 'also of the older kind', await v.panel().innerText())
    await Promise.all(all.map((m) => m.stop()))
  },

  // modules that make it harder, and Bluetooth that is switched off
  async modules () {
    const { KINDS } = await import('../fake_bluetooth.mjs')
    const keys = join(mkdtempSync(join(tmpdir(), 'rf-')), 'keys.json')
    await unpair()
    sh(`pm clear ${APP}`)
    for (const what of ['SCAN', 'CONNECT']) sh(`pm grant ${APP} android.permission.BLUETOOTH_${what}`)
    const [hc, both, deaf] = await Promise.all([
      bluetoothModule({ name: 'HC-05', classic: true, pin: '1234', keys }, '--drop', '0', '--params', '60'),
      bluetoothModule({ name: 'BlueBerryH743', low: KINDS.nordic, hidden: true }, '--drop', '0', '--params', '60'),
      bluetoothModule({ name: 'JDY-23', low: KINDS.hm19 }, '--drop', '0', '--params', '60')])
    v = await visit()
    await v.module('HC-05')
    ok(await until(() => screen().some((x) => /PIN|HC-05/.test(x.text)), 8), 'an old module has a number, which Android asks for')
    sh('input text 1234'); await press(/^(OK|Pair)$/)
    ok(await v.up(12), 'then it is connected', await v.bar())
    await v.disconnect()
    ok(await v.down(), 'it is disconnected')
    await hc.leave()
    await v.module('HC-05')
    await wait(8000)
    await hc.come()
    ok(await v.up(25), 'one that misses the first calls is called again', await v.bar())
    await v.disconnect(); await v.down()
    await v.module('BlueBerryH743')
    ok(await v.up(12) && await v.tableLoaded(), 'a module that does not say which kind it is')

    ok(await until(async () => (await (await v.bluetooth()).filter({ hasText: 'JDY-23' }).count()) > 0, 20), 'a module')
    await deaf.leave()
    await v.module('JDY-23')
    const t = Date.now()
    ok(await v.says(/it does not answer/, 25), `that does not answer any more is given up (${((Date.now() - t) / 1000).toFixed(0)} s)`, await v.panel().innerText())
    await deaf.come()
    await v.module('JDY-23')
    ok(await v.up(20), 'and can be tried again', await v.bar())

    sh('svc bluetooth disable')
    ok(await v.toast('Bluetooth has lost the board', 14), 'without Bluetooth the board is gone')
    sh('svc bluetooth enable'); await bluetoothIs(true)
    ok(await v.up(30), 'and comes back with it', await v.bar())
    await v.disconnect(); await v.down()
    sh('svc bluetooth disable'); await bluetoothIs(false)
    await v.bluetooth()
    ok(/Bluetooth/.test(await answer(/^Deny$/)), 'Android offers to switch it on')
    ok(await v.says(/Bluetooth is switched off/), 'if nobody wants that, it is said', await v.panel().innerText())
    await v.panel().getByRole('button', { name: 'Back' }).click()
    await v.bluetooth()
    await answer(/^Allow$/)
    ok(await v.module('HC-05') && await v.up(20), 'otherwise it goes on', await v.bar())
    await Promise.all([hc, both, deaf].map((m) => m.stop()))
  },

  async files () {
    const FILES = '/sdcard/Download'
    /** Change files from outside, and have Android notice it. */
    const behind = (command) => { sh(command); sh('content call --uri content://media --method scan_volume --arg external_primary') }
    behind(`rm -rf ${FILES}/*`)
    const saved = (name) => adb(['exec-out', `cat ${FILES}/${name}`], 'buffer')
    const there = () => sh(`ls ${FILES}`).trim()
    /** Android's page for saving a file: keep the name it offers. */
    const save = async () => await press(/^Save$/i) && until(inFront, 5)
    unplug(); install()
    const b = await board('--drop', '0', '--logs', '41:120000,42:900000', '--log-drop', '0', '--log-rate', '400')
    openApp(); v = await attach()
    plug(); await answer(/^OK$/, { always: true })
    ok(await v.up() && await v.tableLoaded(), 'a board is there')

    await v.button(/Save all to a file/).click()
    ok(await save(), 'Android asks where to save the parameters')
    ok(await until(() => /^params_\d{4}-\d\d-\d\d_\d{4}\.param$/.test(there()), 4), 'and keeps the name of the file', there())
    const params = String(saved(there()))
    ok(params.split('\n').filter((l) => /^\w+,/.test(l)).length === 421, 'all 421 are in it', params.slice(0, 200))

    // changed by hand, and read again
    const mine = join(mkdtempSync(join(tmpdir(), 'rf-')), 'mine.param')
    writeFileSync(mine, params.replace(/^ATC_RAT_RLL_P,.*$/m, 'ATC_RAT_RLL_P,0.12'))
    adb(['push', '-q', mine, FILES]); behind(`rm ${FILES}/params_*`)
    await v.button(/Compare a file/).click()
    ok(await press(/^mine\.param$/), 'a .param file can be chosen', JSON.stringify(screen().map((x) => x.text).filter(Boolean).slice(0, 12)))
    ok(await until(async () => /mine\.param.*1 different/s.test(await v.main()), 5), 'and is compared with the drone', (await v.main()).slice(0, 500))
    await v.button(/^Review 1 change/).click(); await v.button(/^Write 1 to the drone/).click()
    ok(await until(async () => /written/.test(await v.main()), 6), 'the difference is written')

    await v.button(/Save all to a file/).click()
    await until(() => screen().some((x) => /^Save$/i.test(x.text)), 5)
    key('BACK'); await wait(700)
    if (!inFront()) key('BACK')                              // the first one was for the keyboard
    ok(await until(inFront, 4) && there() === 'mine.param', 'saving can be called off', there())
    ok(!await v.toast(/^(?!.*written)/, 1), 'without a complaint', await v.page.locator('[role="status"][aria-live]').innerText())

    await v.tab('Logs')
    await v.button(/Read the list/).click()
    await v.page.locator('main li', { hasText: '878.9 kB' }).getByRole('button', { name: /Fetch/ }).click()
    ok(await until(async () => /DONE/.test(await v.main()), 30), 'a log is fetched', (await v.main()).slice(0, 400))
    await v.page.locator('main li', { hasText: '_0042_' }).getByRole('button', { name: /^Save$/ }).click()
    ok(await save() && await until(() => /_0042_/.test(there()), 5), 'and saved', there())
    const name = there().split('\n').find((f) => /_0042_/.test(f))
    let log
    ok(await until(() => (log = saved(name)).length === 900000, 6) && log.every((x, i) => x === (i * 7 + 42) % 251), 'every byte of it', `${name}: ${log.length}`)
    await v.button('Filter review').click()
    await v.page.locator('label', { hasText: 'Choose a file' }).click()
    ok(await press(new RegExp(`^${name}$`)), 'a .bin file can be chosen')
    ok(await until(async () => await v.page.locator('main [class*="err"]').count() > 0, 6), 'and is opened (it is no real log, and that is what it says)')

    await v.tab('Status')
    await v.button(/^Export$/).click()
    ok(await save() && await until(() => /remotefly-log-/.test(there()), 5), 'the app\'s own log is saved', there())
    ok(/connected over USB/.test(String(saved(there().split('\n').find((f) => /remotefly-log/.test(f))))), 'with what has happened')
    unplug(); b.stop(); behind(`rm -rf ${FILES}/*`)
  },

  async phone () {
    unplug(); sh(`pm clear ${APP}`)
    if (API >= 37) sh(`pm grant ${APP} android.permission.ACCESS_LOCAL_NETWORK`)
    // looked at while no test is attached to the page: that keeps the screen on too
    const staysOn = () => sh('dumpsys window windows').split('Window #').some((w) => w.includes(APP) && /KEEP_SCREEN_ON/.test(w))
    const d = await radio('--drop', '0', '--board', NAME)
    stopApp(); openApp(); await wait(1500)
    ok(!staysOn(), 'without a drone the screen may go off')
    v = await attach()
    await v.radio()
    ok(await v.up(), 'a drone is there', await v.bar())
    await v.close(); await wait(300)
    ok(staysOn(), 'with one it stays on')
    v = await attach()
    const { page } = v
    const at = () => page.evaluate(() => window.location.hash.slice(1) || 'status')
    const back = async () => { key('BACK'); await wait(400) }

    ok(isLight(pixel(20, 20)) && isLight(pixel(20, -20)), 'Android\'s bars are light with the page', `${pixel(20, 20)} ${pixel(20, -20)}`)
    await v.button(/Switch to dark/).click()
    ok(await until(() => !isLight(pixel(20, 20)) && !isLight(pixel(20, -20)), 3), 'and dark with it', `${pixel(20, 20)} ${pixel(20, -20)}`)
    await page.evaluate(() => { window.__same = true })

    await v.connect()
    await back()
    ok(!await v.panel().count() && inFront(), 'Back closes the panel')
    ok(await v.tableLoaded(), 'the parameters are loaded', (await v.main()).slice(0, 400))
    await v.tab('Configure')
    await v.button('Ports').click()
    await page.locator('main button', { hasText: /SERIAL|TELEM|UART|GPS/ }).first().click()
    const picker = page.locator('section[aria-label^="What is connected to"]')
    ok(await until(() => picker.count(), 3), 'choosing a device for a port')
    await back()
    ok(!await picker.count() && await at() === 'config', 'Back closes that as well', await at())
    await back(); const one = await at(); await back(); const two = await at()
    ok(one === 'params' && two === 'status', 'then it goes to the pages before', `${one} ${two}`)
    const log = page.locator('button[title="Show the log"]')
    ok(await until(() => log.count(), 4), 'the newest line of the log floats above the tabs')
    await log.click(); await wait(500)
    const whole = await page.locator('main section', { has: page.locator('button[aria-label="Close"]') }).boundingBox()
    ok(!await log.count() && whole?.height > 300 && whole.y > 60, 'a tap opens the whole log', JSON.stringify(whole)); shot('92-app-log')
    await back()
    ok(await log.count() === 1 && inFront(), 'and Back closes it')

    for (const click of [1, 2]) { void click; await page.locator('header button[aria-pressed]').click(); await wait(250) }
    ok(await until(async () => /(^|\W)ARMED/.test(await v.bar()), 5), 'the drone is armed', await v.bar())
    await back()
    ok(inFront() && await v.toast('Stay in the app'), 'now Back does not leave the app', `${await at()}, ${inFront() ? 'without a word' : 'it did'}`)
    for (const click of [1, 2]) { void click; await page.locator('header button[aria-pressed]').click(); await wait(250) }
    await until(async () => /DISARMED/.test(await v.bar()), 5)
    await back()
    ok(await until(() => !inFront(), 3), 'when it is disarmed, it does')
    openApp()
    ok(await page.evaluate(() => window.__same) && await v.up(3), 'and the app is as it was when it is opened again', await v.bar())

    await v.tab('Status')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await wait(400); shot('92-app-legal')
    await v.touch(page.getByRole('link', { name: 'Impressum' }))
    const asked = () => sh('dumpsys activity activities').match(/dat=https:\/\/remotefly\.de\S* .*?cmp=([\w.]+)\//)?.[1]
    ok(await until(() => !inFront() && asked(), 6), 'the Impressum opens in the phone\'s browser', `${inFront()} ${asked()}`)
    sh(`am force-stop ${asked()}`)                         // on a new phone its welcome page may come up late, over the app
    openApp()
    ok(await page.evaluate(() => window.__same) && await v.up(3), 'and the drone is still there after it', await v.bar())

    // the same page in other sizes: nothing is cut off, nothing scrolls sideways, nothing starts again
    const pages = async (what) => {
      const wrong = []
      for (const name of ['status', 'config', 'params', 'logs', 'firmware']) {
        await page.evaluate((h) => { window.location.hash = h }, name)
        await wait(350)
        const [wide, cut] = await page.evaluate(() => [document.documentElement.scrollWidth - window.innerWidth,
          [...document.querySelectorAll('header button, nav button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.right > window.innerWidth + 1 || r.left < -1) && !b.closest('main') }).length])
        if (wide > 0 || cut) wrong.push(`${name}: ${wide} px too wide, ${cut} buttons cut off`)
      }
      ok(!wrong.length && await page.evaluate(() => window.__same), what, wrong.join(', ') || 'the page was loaded again')
    }
    await pages('all pages fit a phone')
    sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); await wait(1200)
    await pages('on its side'); shot('93-app-landscape')
    sh('settings put system user_rotation 0; wm size 1080x1920; wm density 480'); await wait(1200)
    await pages('a small one'); shot('94-app-small')
    sh('wm size 1600x2560; wm density 320'); await wait(1200)
    await pages('and a tablet'); shot('95-app-tablet')
    sh('wm size reset; wm density reset'); await wait(1200)

    await v.tab('Params')
    const names = page.locator('main [class*="rowWrap"] [class*="name"].mono')
    const there = await until(async () => await names.count() > 5, 4)
    const short = await names.evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.innerText))
    ok(there && !short.length, 'no name of a parameter is cut off', there ? short.join(' ') : 'there are none')
    const low = page.locator('main [class*="rowWrap"] input:not([type="checkbox"])').nth(9)
    await low.evaluate((e) => { e.scrollIntoView({ block: 'center' }); window.scrollBy(0, -200) })      // down there, but above the tabs
    await v.touch(low)
    ok(await until(() => /mInputShown=true/.test(sh('dumpsys input_method')), 4), 'the keyboard comes up')
    const type = Number(sh('dumpsys input_method').match(/mInputEditorInfo:\s+inputType=(0x\w+)/)[1])
    ok((type & 0x3002) === 0x3002, 'for numbers, with a comma or a minus as well', type.toString(16))
    let box, high
    ok(await until(async () => {                           // when the page has moved up
      box = await low.boundingBox(); high = await page.evaluate(() => window.innerHeight)
      return high < 700 && box.y > 0 && box.y + box.height < high
    }, 4), 'and does not cover what is typed into', JSON.stringify({ box, high }))
    shot('96-app-keyboard')
    await back()

    if (API >= 33) sh(`cmd locale set-app-locales ${APP} --locales de-DE`)     // an older one has no such command
    await wait(500); await v.close(); v = await visit()
    ok(await until(async () => /NO LINK|KEIN LINK/.test(await v.bar()), 3) && !isLight(pixel(20, 20)), 'started again, it is still dark', await v.bar())
    if (API >= 33) {
      ok(/KEIN LINK/.test(await v.bar()), 'and German on a German phone', await v.bar())
      ok(/Den Flugcontroller einstecken/.test(await (await v.connect()).innerText()), 'the panel too', await v.panel().innerText())
      shot('97-app-german')
      sh(`cmd locale set-app-locales ${APP} --locales ""`)
    }
    d.stop()
  },
}

;(async () => {
  console.log(`the Android app: ${PART}`)
  await prepare(/usb|files|firmware/.test(PART))
  await PARTS[PART]()
  ok(!v.errors.length, 'no errors on the page', v.errors.join(' | ').slice(0, 300))
  await v.close(); stopApp()                               // or it would talk to the next test's drone
  console.log(fail.length ? `\n${fail.length} FAILED: ${fail.join(' | ')}` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); try { shot(`99-app-${PART}`) } catch { /* no phone */ } process.exit(1) })
