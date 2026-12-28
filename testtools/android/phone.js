// The simulated phone for app.js: the app in it, Android around the app, and
// the pretend drones at its three ends: the radio, the USB cable and Bluetooth.
const { execFileSync, spawn } = require('child_process')
const { createSocket } = require('dgram')
const { existsSync, readFileSync, writeFileSync } = require('fs')
const { createServer } = require('net')
const { homedir } = require('os')
const { join } = require('path')
const { chromium } = require('playwright')

const APP = 'com.remotefly.missioncontrol'
const OUT = process.env.OUT || '.'
const SDK = [process.env.ANDROID_HOME, `${homedir()}/Library/Android/sdk`, `${homedir()}/Android/Sdk`].find((d) => d && existsSync(`${d}/platform-tools`))
const PYTHON = process.env.PYTHON || 'python3'
const BUMBLE = process.env.BUMBLE || 'python3'

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const until = async (fn, secs = 10) => {
  for (const end = Date.now() + secs * 1000; Date.now() < end; await wait(100)) if (await fn()) return true
  return false
}

const adb = (args, encoding = 'utf8') => execFileSync(`${SDK}/platform-tools/adb`, args, { encoding, maxBuffer: 1 << 28 })
// The tests delete files and settings. Never those of somebody's own phone.
if (!adb(['get-serialno']).startsWith('emulator-')) throw new Error('this is not a simulated phone')
/** A command in the phone, as root. */
const sh = (command) => adb(['shell', command])
const API = Number(sh('getprop ro.build.version.sdk'))      // 37 is Android 17
const shot = (name) => writeFileSync(join(OUT, `${name}.png`), adb(['exec-out', 'screencap', '-p'], 'buffer'))

/** The colour of a point on the screen; a negative one is counted from the end. */
function pixel (x, y) {
  const raw = adb(['exec-out', 'screencap'], 'buffer')
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4), i = 16 + 4 * ((y < 0 ? h + y : y) * w + (x < 0 ? w + x : x))
  return [...raw.subarray(i, i + 3)]
}
const isLight = (colour) => colour.reduce((a, b) => a + b) > 384

// ───────────── what Android itself shows
/** All that is on the screen, as XML. The phone's command for it fails now and then. */
const dump = () => sh('rm -f /sdcard/ui.xml; for i in 1 2 3; do uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && break; done; cat /sdcard/ui.xml 2> /dev/null || true')
/** The texts and buttons on the screen that do not belong to the page. */
function screen () {
  return [...dump().matchAll(/<node ([^>]*)>/g)].map(([, node]) => {
    const get = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? ''
    const [l, t, r, b] = get('bounds').match(/\d+/g).map(Number)
    return { text: get('text') || get('content-desc'), id: get('resource-id').replace(/.*\//, ''), app: get('package'), x: (l + r) / 2, y: (t + b) / 2, top: t, bottom: b }
  }).filter((x) => x.app !== APP && (x.text || x.id))
}
/** A finger on the glass. The phone's own command `input tap` is not one, for Android 11's file chooser. */
const tap = ({ x, y }) => { for (const down of ['1', '0']) adb(['emu', 'event', 'mouse', String(Math.round(x)), String(Math.round(y)), '0', down]) }
/** Tap what has this text or name as soon as it is there. Whether it was. */
async function press (what, secs = 5) {
  let it
  return await until(() => (it = screen().find((x) => what.test(x.text) || what.test(x.id))), secs) && (tap(it), true)
}
/** Answer a question of Android. Returns the question, or null if there was none. */
async function answer (button, { always = false, secs = 4 } = {}) {
  let all
  if (!await until(() => (all = screen()).some((x) => button.test(x.text)), secs)) return null
  if (always) tap(all.find((x) => x.id === 'alwaysUse'))
  tap(all.find((x) => button.test(x.text)))
  return all.filter((x) => /alertTitle|message/.test(x.id)).map((x) => x.text).join(' ')
}
const key = (name) => sh(`input keyevent KEYCODE_${name}`)

// ───────────── the app
let port = 9400
/** As on a phone that has never seen it. */
function install () {
  try { adb(['uninstall', APP]) } catch { /* it was not there */ }
  const root = join(__dirname, '../..')
  adb(['install', join(root, `mobile/RemoteFly-${readFileSync(join(root, 'VERSION'), 'utf8').trim()}.apk`)])
}
const stopApp = () => sh(`am force-stop ${APP}`)
const openApp = () => sh(`am start -W -n ${APP}/.MainActivity`)
/** Whether it is the app that is on the screen, and nothing of Android's in front of it. */
const inFront = () => new RegExp(` ResumedActivity: .*${APP}`).test(sh('dumpsys activity activities'))
/** The page in the running app, with the things an operator does on it. */
async function attach () {
  let pid
  if (!await until(() => { try { pid = sh(`pidof ${APP}`).trim() } catch { pid = '' } return pid }, 8)) throw new Error('the app is not running')
  const at = port++
  adb(['forward', `tcp:${at}`, `localabstract:webview_devtools_remote_${pid}`])
  let browser
  await until(async () => { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${at}`, { noDefaults: true }) } catch { /* not yet */ } return browser }, 10)
  const page = browser.contexts()[0].pages()[0]
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const text = (selector) => page.locator(selector).first().innerText()
  const v = {
    page, errors, pid,
    bar: () => text('header'),
    main: () => text('main'),
    // the first <nav> is the one in the top bar, hidden on a phone
    tab: (name) => page.locator('nav button:visible', { hasText: name }).first().click(),
    button: (name) => page.getByRole('button', { name }).first(),
    toast: (what, secs = 6) => page.locator('[role="status"][aria-live] > div', { hasText: what }).first()
      .waitFor({ timeout: secs * 1000 }).then(() => true, () => false),
    panel: () => page.locator('header').getByRole('dialog'),
    /** With a finger: Android shows the keyboard only then. */
    touch: async (what) => {
      const box = await what.boundingBox(), dpr = await page.evaluate(() => window.devicePixelRatio)
      const top = Number(dump().match(/class="android.webkit.WebView"[^>]*bounds="\[\d+,(\d+)\]/)[1])
      tap({ x: (box.x + box.width / 2) * dpr, y: top + (box.y + box.height / 2) * dpr })
    },
    /** Open the Connect panel, once it knows what is plugged in. */
    connect: async () => {
      if (!await v.panel().count()) await page.locator('header button[aria-haspopup="dialog"]').click()
      await wait(400)
      return v.panel()
    },
    says: (what, secs = 4) => until(async () => what.test(await v.panel().innerText().catch(() => '')), secs),
    radio: async () => (await v.connect()).getByRole('button', { name: /^(Radio|Funk) \(/ }).click(),
    usb: async (n) => {
      const p = await v.connect()
      if (n !== undefined) await p.getByRole('combobox', { name: 'Port' }).selectOption(String(n))
      await p.getByRole('button', { name: /^(Connect|Verbinden)$/ }).click()
    },
    /** The app's list of Bluetooth devices, which goes on growing. */
    bluetooth: async () => {
      await v.connect()
      if (!await v.panel().getByRole('button', { name: /^(Back|Zurück)$/ }).count()) await v.panel().getByRole('button', { name: /^Bluetooth/ }).click()
      return v.panel().getByRole('listitem')
    },
    /** Choose a device in it. Whether it was there. */
    module: async (name) => {
      const it = (await v.bluetooth()).filter({ hasText: name }).getByRole('button')
      return await it.waitFor({ timeout: 25000 }).then(() => true, () => false) && (await it.click(), true)
    },
    disconnect: async () => (await v.connect()).getByRole('button', { name: /^(Disconnect|Trennen)/ }).click(),
    /** Connected to a drone, and by what: 'ELRS module at …' or 'USB cable (…)'. */
    via: async () => {
      await v.connect()                 // it closes by itself when something gets connected
      const said = await v.panel().innerText({ timeout: 1000 }).catch(() => '')
      await page.keyboard.press('Escape')
      return said.split('\n')[0]
    },
    up: (secs = 8) => until(async () => /ARMED|SCHARF/.test(await v.bar()), secs),
    down: (secs = 5) => until(async () => /NO LINK|KEIN LINK/.test(await v.bar()), secs),
    // usually three seconds; the simulated Wi-Fi sometimes loses a hundred messages in a row
    tableLoaded: async (secs = 40) => {
      await v.tab(/Params|Parameter/)
      return until(async () => /TABLE\s*READ\b(?!ING)/i.test(await v.main()), secs)
    },
    close: async () => { await browser.close(); adb(['forward', '--remove', `tcp:${at}`]) },
  }
  return v
}
const visit = async () => { stopApp(); openApp(); return attach() }

// ───────────── the drones
function flightController (to, args) {
  const p = spawn(PYTHON, ['-I', join(__dirname, '../fake_fc.py'), '300', '--burst', '100', ...args],
    { env: { ...process.env, RF_UDP_PORT: String(to) }, stdio: 'ignore' })
  process.on('exit', () => p.kill())
  return p
}
const bind = (socket, at) => new Promise((resolve, reject) => { socket.once('error', reject).bind(at, '127.0.0.1', resolve) })

/** A drone behind an ELRS backpack. In the phone 10.0.0.1:14555 leads to this
    computer (host.sh). It says nothing before somebody speaks to it. */
async function radio (...args) {
  const air = createSocket('udp4'), fc = createSocket('udp4')
  let phone, board
  const it = { heard: 0, stop () { p.kill(); air.close(); fc.close() } }
  air.on('message', (m, from) => { it.heard++; phone = from; if (board) fc.send(m, board.port, board.address) })
  fc.on('message', (m, from) => { board = from; if (phone) air.send(m, phone.port, phone.address) })
  await Promise.all([bind(air, 14555), bind(fc, 14655)])
  const p = flightController(14655, args)
  return it
}

/** A flight controller for the USB cable: board.sh leads its first serial port
    to this computer. */
async function board (...args) {
  const fc = createSocket('udp4')
  let line, at
  const it = { heard: () => {}, stop () { p.kill(); line?.destroy(); server.close(); fc.close() } }
  const server = createServer((c) => {
    line = c
    c.setNoDelay(true).on('error', () => {}).on('data', (m) => { it.heard(m); if (at) fc.send(m, at.port, at.address) })
  })
  fc.on('message', (m, from) => { at = from; line?.write(m) })
  await Promise.all([bind(fc, 14656), new Promise((resolve) => { server.listen(14700, '127.0.0.1', resolve) })])
  const p = flightController(14656, args)
  return it
}
/** A board's bootloader (../fake_flash.mjs), for plug({ tcp: 14701 }). */
async function bootloader (about) {
  const { FakeLoader } = await import('../fake_flash.mjs')
  let line
  const loader = new FakeLoader({ ...about, say: (bytes) => line?.write(bytes) })
  const server = createServer((c) => {
    line = c
    c.setNoDelay(true).on('error', () => {}).on('data', (m) => loader.hear(m))
  })
  await new Promise((resolve) => { server.listen(14701, '127.0.0.1', resolve) })
  return Object.assign(loader, { stop () { line?.destroy(); server.close() } })
}
const bluetoothIs = (on) => until(() => sh('settings get global bluetooth_on').trim() === (on ? '1' : '0'), 10)
/** Forget every device that was paired. */
async function unpair () {
  sh('svc bluetooth disable'); await bluetoothIs(false); await wait(1000)
  sh('rm -f /data/misc/bluedroid/bt_config*')
  sh('svc bluetooth enable'); await bluetoothIs(true)
}
/** A flight controller with a Bluetooth module (bluetooth.py says what it can be). */
let last = 0
async function bluetoothModule (about, ...args) {
  const n = ++last, udp = 14660 + n
  about = { address: `DA:4C:10:DE:17:${String(n).padStart(2, '0')}`, udp, ...about }
  const fc = flightController(udp, args)
  let p
  const it = {
    said: '',
    /** In reach, until it leaves. */
    async come (more) {
      it.said = ''
      p = spawn(BUMBLE, ['-I', join(__dirname, 'bluetooth.py'), JSON.stringify({ ...about, ...more })])
      for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { it.said += d })
      if (!await until(() => /^ready$/m.test(it.said), 15)) throw new Error(`no Bluetooth module: ${it.said}`)
    },
    leave: () => new Promise((resolve) => { p.on('exit', resolve).kill('SIGKILL') }),
    async stop () { fc.kill(); await it.leave() },
  }
  process.on('exit', () => p?.kill('SIGKILL'))
  await it.come()
  return it
}

const NAME = 'MicoAir743v2'
const inPhone = (script, ...args) => sh(`sh /data/local/tmp/${script}.sh ${args.join(' ')}`)
const plug = ({ ports = 2, name = NAME, speaks = true, product = '0x5740', tcp = 14700 } = {}) => inPhone('board', 'plug', ports, name, speaks ? tcp : 0, product)
const unplug = () => inPhone('board', 'unplug')

/** Make the phone ready: 10.0.0.1 is this computer, and with `usb` it takes a USB device. */
async function prepare (usb) {
  adb(['root'])
  if (!await until(() => { try { return sh('id -u').trim() === '0' } catch { return false } }, 10)) throw new Error('this phone does not let the tests be root')
  for (const name of ['host', 'board']) adb(['push', '-q', join(__dirname, `${name}.sh`), '/data/local/tmp/'])
  inPhone('host', 'radio')
  if (!usb) return
  inPhone('host', 'usb')
  const awake = () => {
    try { return /usb.host/.test(sh('pm list features 2>&1')) && / ResumedActivity: (?!.*FallbackHome)/.test(sh('dumpsys activity activities 2>&1')) && /Download/.test(sh('ls /sdcard/ 2>&1')) } catch { return false }
  }
  if (!await until(awake, 90)) throw new Error('no USB host in this phone')
}

module.exports = { API, APP, NAME, adb, answer, attach, bluetoothIs, bluetoothModule, board, bootloader, inFront, inPhone, install, isLight, key, openApp, pixel, plug, prepare, press, radio, screen, sh, shot, stopApp, unpair, unplug, until, visit, wait }
