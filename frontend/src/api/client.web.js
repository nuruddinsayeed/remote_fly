// client.js for the version without a backend: the same calls under the same
// names, answered by the drone code in this browser (src/engine/worker.js)
// instead of by FastAPI. Vite takes this file in place of client.js when it
// builds that version (vite.config.js). Only the calls of the pages it has are
// here.
//
// The worker opens the USB port itself. Where a browser does not let it, the
// page opens the port and passes the bytes on (relay below). So it does on a
// phone or a tablet, where the app around the page has the USB cable and the
// radio (lib/shell.web.js).
import radioHelper from '../../../radio/remotefly_radio.py?raw'
import { HELPER, NO_HELPER, OTHER_SITE, TOO_OLD } from '../engine/radioPort'
import { UsbPort, usbIds } from '../engine/usbPort'
import { tr } from '../i18n'
import { trb } from '../i18n/backend'
import { saveFile } from '../lib/saveFile'
import { shell } from '../lib/shell'
import { FROM_HERE, SYSTEM } from '../lib/system'
import { webSerialUnavailable } from '../lib/webSerial'

const HURRY_MS = 10_000          // for the calls a person waits for with a hand on the radio
const HURRY = new Set(['emergencyLand', 'cancelLanding', 'arm', 'disarm', 'reboot', 'motorTestStop'])

let worker = null
let last = 0                     // the last number given to a call or a port
const waiting = new Map()        // the calls not answered yet: number -> { resolve, reject }
const sockets = new Set()
let own = null                   // the port this page passes on: { key, port }

function start () {
  if (worker) return worker
  const w = new Worker(new URL('../engine/worker.js', import.meta.url), { type: 'module', name: 'drone' })
  let up = false
  w.onmessage = ({ data }) => {
    up = true
    if (data.id) answered(data)
    else if (data.event) sockets.forEach((s) => s.hear(data.event))
    else if (data.hello) sockets.forEach((s) => s.open(data.hello))
    else if (data.write && own?.key === data.key) own.port.write(data.write)
    else if (data.close && own?.key === data.close) letGo()
  }
  w.onerror = () => {
    if (up) return               // a mistake in one place does not end the worker
    worker = null
    waiting.forEach(({ reject }) => reject(new Error(tr('The page could not be loaded completely. Reload it.'))))
    waiting.clear()
    sockets.forEach((s) => s.close())
  }
  worker = w
  return w
}

function answered ({ id, result, error }) {
  const call = waiting.get(id)
  waiting.delete(id)
  if (error === undefined) { call?.resolve(result); return }
  const [why, ...details] = error.split('\n')
  call?.reject(failure(why, details))
}

/** An error in the operator's language. `why` keeps the English text, for
    whoever has to tell one reason from another. */
const failure = (why, details = []) => Object.assign(new Error([trb(why), ...details].join('\n')), { why })

function call (name, ...args) {
  return new Promise((resolve, reject) => {
    const id = ++last
    waiting.set(id, { resolve, reject })
    start().postMessage({ id, call: name, args })
    if (HURRY.has(name)) {
      setTimeout(() => {
        if (waiting.delete(id)) reject(new Error(tr('No answer. Use the radio, then reload this page.')))
      }, HURRY_MS)
    }
  })
}

/** The part of a WebSocket that DroneContext uses. Its first message is
    `hello`, with everything a page needs that has just been opened. */
class EngineSocket {
  constructor () {
    sockets.add(this)
    start().postMessage({ hello: true })
  }

  open (hello) {
    if (this.up) return
    this.up = true
    this.onopen?.()
    this.onmessage?.({ data: hello })
  }

  hear (event) { if (this.up) this.onmessage?.({ data: event }) }

  close () { if (sockets.delete(this)) this.onclose?.() }
}

// ───────────── a port this page passes on
const letGo = async () => {
  const port = own?.port
  own = null
  await port?.close()
}

/** Have the worker use a port that has just been opened. The one before it is
    given up once that has worked. */
async function passOn (port, name, about) {
  const before = own
  own = { key: about.key, port }
  try {
    const res = await call(name, about)
    before?.port.close()
    return res
  } catch (e) {
    own = before
    port.close()
    throw e
  }
}

// ───────────── the USB cable
async function relay (serial, port, about) {
  await call('linkSwitchable')
  const cable = own?.port instanceof UsbPort
  if (cable) await letGo()       // it may be the same port
  const key = ++last
  const usb = new UsbPort({ serial, baud: about.baud,
    onBytes: (bytes) => start().postMessage({ bytes, key }), onState: (state) => start().postMessage({ usb: state, key }) })
  try {
    await usb.open(port)
  } catch (e) {
    if (cable) await call('linkDisconnect')
    const why = tr('Could not open the port: {message}. Is another program (QGroundControl, Mission Planner) using it?',
      { message: trb(e.message.replace(/\.$/, '')) })
    throw new Error(SYSTEM === 'linux' && !shell
      ? `${why} ${tr('On Linux your account also needs the right to use serial ports: run “sudo usermod -aG dialout $USER”, then log in again.')}` : why)
  }
  return passOn(usb, 'relayUsb', { ...about, key })
}

/** The backups and logs are worth keeping when the disk gets full. */
const keepStorage = () => { navigator.storage?.persist?.().catch(() => {}) }

/** Ask the operator for a port, and connect to it. */
async function connectUsb (baud) {
  const why = webSerialUnavailable()
  if (why) throw new Error(why)
  let port
  try {
    port = await navigator.serial.requestPort()
  } catch (e) {
    throw e?.name === 'NotFoundError' ? new Error(tr('No port was chosen.')) : e
  }
  keepStorage()
  const ids = usbIds(port)
  const about = { ids, baud, label: ids ? `USB ${ids}` : 'USB' }
  const index = (await navigator.serial.getPorts()).indexOf(port)
  let res = await call('openUsb', { ...about, index })
  if (!res.here) res = await relay(navigator.serial, port, about)
  onRadio(false)
  return res
}

/** The same in the app, where the operator has chosen one of shell.ports(). */
async function connectPort (port, baud) {
  if (!await shell.allow(port)) throw new Error(tr('Android did not get your permission to use this port.'))
  keepStorage()
  const res = await relay(shell.serial, port, { baud, label: port.at.name || `USB ${usbIds(port)}` })
  onRadio(false)
  return res
}

// ───────────── the radio
const RADIO_PORT = 14550         // where a radio expects the ground station
const NO_RADIO = {
  TAKEN: 'Another app is using the radio, for example QGroundControl. Close it.',
  DENIED: 'Android keeps the radio from this app. Allow “Nearby devices” in the settings of the app.',
}

/** The app receives the radio itself. */
async function throughApp () {
  await call('linkSwitchable')
  const key = ++last
  const tell = (what) => start().postMessage({ ...what, key })
  let from = null                // the radio may be there before the worker knows about it
  let port
  try {
    port = await shell.openRadio(RADIO_PORT, {
      onBytes: (bytes) => tell({ bytes }),
      onRadio: (radio) => { from = radio; tell({ radio }) },
      onEnd: () => { if (own?.key === key) call('linkDisconnect') },
    })
  } catch (e) {
    throw NO_RADIO[e.code] ? failure(NO_RADIO[e.code]) : e
  }
  const using = passOn(port, 'relayRadio', { key, port: RADIO_PORT })
  if (from) tell({ radio: from })
  const res = await using
  onRadio(true)
  return res
}

const BLOCKED = 'The browser blocks the way to the helper. Click the icon left of the address and switch on “Apps on device”.'

/** Whether the browser lets this page reach a program on this computer:
    'granted', 'denied', or 'prompt' when it is going to ask. A page that is
    served by this computer needs no permission. */
async function helperAccess () {
  if (FROM_HERE) return 'granted'
  try {
    return (await navigator.permissions.query({ name: 'loopback-network' })).state
  } catch {
    return 'granted'             // a browser that does not ask
  }
}

/** A website in Safari or Firefox may be kept from the helper without anybody
    being told. */
const helperMayBeBlocked = !FROM_HERE && !('serial' in navigator)

/** Connect to the radio through its helper. The page knocks first: a browser
    asks for its permission here, not when the worker connects. */
async function throughHelper () {
  try {
    await fetch(`http://${HELPER}/`, { mode: 'no-cors', cache: 'no-store' })
  } catch {
    throw failure(await helperAccess() === 'denied' ? BLOCKED : NO_HELPER)
  }
  keepStorage()
  const res = await call('openRadio')
  onRadio(true)
  return res
}
let coming = null                // one attempt at a time, whoever asks
const connectRadio = () => (coming ??= (shell ? throughApp() : throughHelper()).finally(() => { coming = null }))

/** Whether an attempt failed for a reason the instructions for the helper
    can do something about. */
const aboutHelper = (e) => [NO_HELPER, TOO_OLD, OTHER_SITE, BLOCKED].includes(e.why)

/** This tab is on the radio, or not any more. A page that is reloaded in the
    middle of a flight goes back to it by itself. */
const KEY = 'rf.radio'
function onRadio (yes) {
  try {
    if (yes) sessionStorage.setItem(KEY, '1')
    else sessionStorage.removeItem(KEY)
  } catch { /* no storage: it has to be clicked again */ }
}
function backToRadio () {
  try {
    if (sessionStorage.getItem(KEY)) connectRadio().catch(() => onRadio(false))
  } catch { /* the same */ }
}

/** The helper as a file. It takes orders only from the address written in it. */
function saveRadioHelper () {
  const site = FROM_HERE ? '' : window.location.origin
  saveFile('remotefly_radio.py', radioHelper.replace(/^SITE = ""/m, `SITE = "${site}"`))
}

// ───────────── files for the operator
const minute = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
  return d.toISOString().slice(0, 16).replace('T', '_').replace(':', '')
}

const CALLS = ['system', 'emergencyLand', 'cancelLanding', 'arm', 'disarm', 'reboot',
  'params', 'readParams', 'cancelParamRead', 'writeParams', 'getParamDescriptions', 'paramBackups', 'compareParamBackup',
  'motorTest', 'motorTestStop', 'rcStream', 'sensorStream',
  'calibration', 'calibrateLevel', 'calibrateAccel', 'accelPosition',
  'calibrateCompass', 'acceptCompassCal', 'cancelCompassCal',
  'fcLogs', 'refreshFcLogs', 'downloadFcLog', 'cancelFcLog', 'eraseFcLogs', 'deleteSavedLog']

export const api = {
  ...Object.fromEntries(CALLS.map((name) => [name, (...args) => call(name, ...args)])),
  socket: () => new EngineSocket(),
  connectUsb,
  connectPort,
  connectRadio,
  helperAccess,
  helperMayBeBlocked,
  aboutHelper,
  saveRadioHelper,
  linkDisconnect: () => call('linkDisconnect').then((res) => { onRadio(false); return res }),
  settings: async () => null,                    // there are none: those pages are not here
  compareParamFile: async (file) => call('compareParamFile', await file.text()),
  saveParams: async () => saveFile(`params_${minute()}.param`, await call('exportParams')),
  savedLogs: async () => ({ files: (await call('savedLogs')).files.map((f) => ({ ...f, bytes: f.size })) }),
  /** A log fetched earlier, as a fetch() of it would give it. */
  savedLog: async (name) => new Response(await call('savedLog', name)),
  saveLog: async (name) => saveFile(name, await call('savedLog', name)),
}

backToRadio()
