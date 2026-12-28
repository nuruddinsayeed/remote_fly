// Putting ArduPilot on a flight controller: what the Firmware page shows, and
// what its buttons do.
//
// All of it is kept here and not in the page, because it goes on while the
// operator looks at another one. It uses the USB cable itself, whichever
// version of the app this is: RemoteFly's own connection over that cable is
// given up first.
//
//   flash    a board that has ArduPilot: its own bootloader takes an .apj
//   renew    any board, in DFU mode: erase the chip, then write a _with_bl.hex
//   erase    the same without the writing
//
// Texts are in English here and are translated where they are shown.
import { useSyncExternalStore } from 'react'
import { api } from '../api/client'
import { mono, sleep } from '../engine/bus'
import { tr } from '../i18n'
import { boardPort, usedPort } from '../lib/boardPort'
import { shell } from '../lib/shell'
import { ON_ANDROID, SYSTEM } from '../lib/system'
import { webSerialUnavailable } from '../lib/webSerial'
import { identify, Line, restart } from './board'
import { Bootloader, fits, TOO_LARGE, WRONG_BOARD } from './bootloader'
import { Dfu, STM32 } from './dfu'
import { readApj, readHex } from './files'
import { FILES, find, LIST } from './list'

const OPEN_S = 4                 // the port may still be in use by the connection that was given up
const ASK_S = 6                  // the browser may not know the bootloader's port: then it has to be chosen
const LOADER_S = 120             // and this long there is time for that
const TALK_MS = 1500             // firmware says something every second, a bootloader nothing
const QUIET_MS = 20_000          // a download from which nothing comes for this long has failed

let state = {
  mode: 'flash',                 // 'flash' | 'renew' | 'erase'
  list: null,                    // the boards there is firmware for (list.js)
  listError: null,
  board: null,                   // what was chosen: one of the list,
  among: null,                   // or the few of them that the detected board can be,
  vehicle: null,                 // the name of a vehicle, and one of its versions
  version: null,
  file: null,                    // instead of all that, a file of the operator's (files.js)
  job: null,                     // what is going on: { what, step, percent, stop, choose }
  done: null,                    // how it ended: { ok, text }
}
const listeners = new Set()

function set (change) {
  state = { ...state, ...change }
  listeners.forEach((fn) => fn())
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
export const useFlasher = () => useSyncExternalStore(subscribe, () => state)
/** Whether the board has to be left alone right now. */
export const useFlashing = () => useSyncExternalStore(subscribe, () => !!state.job)

// ───────────── the worker
let worker = null
let last = 0
const waiting = new Map()

function ask (question) {
  if (!worker) {
    worker = new Worker(new URL('./firmwareWorker.js', import.meta.url), { type: 'module', name: 'firmware' })
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id) }
    worker.onerror = () => {                             // it was not loaded: try again the next time
      worker = null
      waiting.forEach((answer) => answer({ error: 'the page is not complete' }))
      waiting.clear()
    }
  }
  return new Promise((resolve) => {
    waiting.set(++last, resolve)
    worker.postMessage({ id: last, ...question })
  })
}

/** A timer that is on time while nobody looks at the page, and at worst a bit late. */
const wait = (ms) => Promise.race([ask({ wait: ms }), sleep(ms / 1000 + 1)])

// ───────────── what is chosen
let loading = false
export async function loadList () {
  if (state.list || loading) return
  loading = true
  set({ listError: null })
  const { result, error } = await ask({ list: LIST })
  loading = false
  set(result?.length ? { list: result } : { listError: error || 'nothing in it' })
}

const newest = (versions) => versions.find((v) => v.stable) ?? versions[0]

export const setMode = (mode) => set({ mode, done: null })

/** A board, with the vehicle that is wanted if there is firmware for it. */
function choice (board, wanted) {
  const vehicle = board.vehicles[wanted] ? wanted : Object.keys(board.vehicles)[0]
  return { board, vehicle, version: newest(board.vehicles[vehicle]), among: null, file: null }
}
export const setBoard = (board) => set({ ...choice(board, state.vehicle), done: null })

export const setVehicle = (vehicle) => set({ vehicle, version: newest(state.board.vehicles[vehicle]), done: null })

export const setVersion = (name) =>
  set({ version: state.board.vehicles[state.vehicle].find((v) => v.version === name), done: null })

/** Use a file of the operator's, or none any more. */
export async function setFile (file) {
  if (!file) { set({ file: null, done: null }); return }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const firmware = bytes[0] === 0x7b ? await readApj(bytes) : readHex(bytes)       // an .apj begins with '{'
    set({ file: { ...firmware, file: file.name }, done: null })
  } catch (e) {
    set({ file: null, done: { ok: false, text: e.message } })
  }
}

/** Why this browser cannot reach a board the way that was chosen, or null. */
export function unreachable (mode) {
  if (shell) return null
  if (mode !== 'flash') return navigator.usb ? null : tr('This browser cannot reach a board in DFU mode. Use Chrome or Edge.')
  return webSerialUnavailable() ?? (ON_ANDROID ? tr('This browser cannot open USB ports. Use Chrome or Edge on a computer.') : null)
}

/** Why what was chosen cannot be flashed the way that was chosen, or null. */
export function misfit ({ mode, file, version }) {
  if (mode === 'flash') return file?.kind === 'hex' ? 'This file has a bootloader in it. Use it with “Erase and flash”.' : null
  if (mode === 'erase') return null
  if (file) return file.kind === 'apj' ? 'An .apj has no bootloader, and a full erase removes the one on the board. Use a file that ends in _with_bl.hex.' : null
  return version && !version.hex ? 'ArduPilot has no file with a bootloader for this version.' : null
}

// ───────────── one thing at a time
//
// The steps of each, and how much of the bar they take. How far a board is
// with erasing itself is not known, so the bar stands still meanwhile.
const STEPS = {
  detect: {},
  flash: { download: 10, restart: 5, erase: 15, write: 65, verify: 5 },
  renew: { download: 5, erase: 30, write: 40, verify: 25 },
  erase: { erase: 100 },
}
const STOPPED = new Error('stopped by the operator')

const stay = (e) => { e.preventDefault(); e.returnValue = true }

/** Do something with the board. `run(job)` returns what has changed by it. */
async function start (what, run) {
  if (state.job) return
  const { signal, stop } = stopper()
  const show = (change) => set({ job: { ...state.job, ...change } })
  const steps = Object.entries(STEPS[what])
  const step = (name, part) => {
    const at = steps.findIndex(([other]) => other === name)
    const before = steps.slice(0, at).reduce((sum, [, share]) => sum + share, 0)
    const percent = Math.floor(before + (part ?? 0) * steps[at][1])
    // from the moment the board is touched there is no way back
    if (name !== state.job.step || percent !== state.job.percent) show({ step: name, percent, stop: name === 'download' ? stop : null, choose: null })
  }
  set({ done: null, job: { what, step: null, percent: 0, stop, choose: null } })
  window.addEventListener('beforeunload', stay)
  let change
  try {
    change = await run({ signal, stop, show, step })
  } catch (e) {
    change = { done: e === STOPPED ? null : { ok: false, text: e.message } }
  }
  window.removeEventListener('beforeunload', stay)
  set({ job: null, ...change })
}
const well = (text) => ({ done: { ok: true, text } })

function stopper () {
  const controller = new AbortController()
  return { signal: controller.signal, stop: () => controller.abort() }
}

const ARMED = 'The drone is armed. Disarm it first.'
const CONNECTED = 'The drone is still connected. Unplug it, then plug it in with BOOT held.'

/** What has to be done first, or null. In DFU mode the chip does not run its
    firmware, so a drone that is connected is not the board that is waiting. */
export function first (mode, telemetry) {
  if (!telemetry?.connected) return null
  return telemetry.armed ? ARMED : mode === 'flash' ? null : CONNECTED
}
const refuse = (mode, telemetry) => { const why = first(mode, telemetry); if (why) throw new Error(why) }

const reason = (e) => ({ message: e.message.replace(/\.$/, '') })

// ───────────── the firmware
async function download (path, { signal, step }) {
  step('download', 0)
  const { signal: ended, stop } = stopper()
  signal.addEventListener('abort', stop)
  let patience
  const stillThere = () => { clearTimeout(patience); patience = setTimeout(stop, QUIET_MS) }
  try {
    stillThere()
    const res = await fetch(FILES + path, { signal: ended })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const size = Number(res.headers.get('Content-Length'))
    const pieces = []
    let length = 0
    for (const reader = res.body.getReader(); ;) {
      const { value, done } = await reader.read()
      if (done) break
      stillThere()
      pieces.push(value)
      length += value.length
      if (size) step('download', Math.min(1, length / size))
    }
    return new Uint8Array(await new Blob(pieces).arrayBuffer())
  } catch (e) {
    if (signal.aborted) throw STOPPED
    throw new Error(tr('The firmware could not be downloaded: {message}. Is there internet?', reason(e)))
  } finally {
    clearTimeout(patience)
  }
}

/** What is to be flashed: the operator's file, or the one for the chosen version. */
async function firmware (job) {
  const { mode, file, version } = state
  if (file) return file
  if (mode === 'renew') return readHex(await download(`${version.at}_with_bl.hex`, job))
  const apj = await readApj(await download(`${version.at}.apj`, job))
  if (!fits(version.id, apj.id)) throw new Error(WRONG_BOARD)
  return apj
}

// ───────────── a board on its own USB port
const NOT_ALLOWED = 'Android did not get your permission to use this port.'

/** The ports to look for the board at. A browser has the operator choose, and
    only right after a click, unless it is known which one it is. */
async function ports () {
  if (shell) {
    const all = await shell.ports()
    if (!all.length) throw new Error('No board is plugged in.')
    return all
  }
  let port
  try {
    port = await boardPort() ?? await navigator.serial.requestPort()
  } catch (e) {
    throw e.name === 'NotFoundError' ? new Error('No port was chosen.') : e
  }
  if (port.getInfo().bluetoothServiceClassId) throw new Error('Firmware does not go over Bluetooth. Use the USB cable.')
  return [port]
}

/** Give up RemoteFly's own connection if it is over a cable. */
const release = (telemetry) => (['browser', 'serial'].includes(telemetry?.link?.transport) ? api.linkDisconnect() : null)

async function open (port) {
  if (shell && !await shell.allow(port)) throw new Error(NOT_ALLOWED)
  for (const end = mono() + OPEN_S; ;) {
    const line = new Line()
    try {
      await line.open(port)
      return line
    } catch (e) {
      if (mono() > end) {
        throw new Error(tr('Could not open the port: {message}. Is another program (QGroundControl, Mission Planner) using it?', reason(e)))
      }
    }
    await sleep(0.3)
  }
}

/** The line to the board, and what it is. Null when nothing answers. */
async function reach (all) {
  for (const port of all) {
    const line = await open(port)
    const board = await identify(line).catch(() => null)
    if (board) {
      if (!shell) usedPort(port)
      return { line, board, port }
    }
    await line.close()
  }
  if (!shell) usedPort(null)     // have it chosen the next time
  return null
}

// ───────────── which board is it?
const NOT_DETECTED = 'Could not detect the flight controller'

async function lookAtBoard (telemetry) {
  const all = await ports()
  await release(telemetry)
  const it = await reach(all)
  await it?.line.close()
  return it?.board
}

// ArduPilot's firmware says at its start what it is
const FLIES = { ArduCopter: 'Copter', ArduPlane: 'Plane', ArduRover: 'Rover', ArduSub: 'Sub' }

export const detect = (telemetry) => start('detect', async () => {
  // the drone that is connected has said it already
  let board = telemetry?.connected && telemetry.fc?.board ? { name: telemetry.fc.board, vehicle: FLIES[telemetry.fc.vehicle] } : null
  let found = board ? find(state.list, board) : []
  if (!found.length) {
    board = await lookAtBoard(telemetry).catch(() => null)
    found = board?.id || board?.name ? find(state.list, board) : []
  }
  if (!found.length) throw new Error(NOT_DETECTED)
  const vehicle = board.vehicle ?? state.vehicle
  return found.length === 1 ? choice(found[0], vehicle) : { among: found, board: null, vehicle, version: null, file: null }
})

// ───────────── a board that has ArduPilot
const OTHER_FIRMWARE = 'There is no ArduPilot on this board. Use “Erase and flash”.'
const NOTHING_THERE = 'Nothing answers on this port. Many boards show two: choose the other one.'
const NO_BOOTLOADER = 'The board did not start its bootloader. Use “Erase and flash”.'

export const flash = (telemetry) => start('flash', async (job) => {
  refuse('flash', telemetry)
  const all = await ports()
  const apj = await firmware(job)
  job.step('restart')
  await release(telemetry)
  const it = await reach(all)
  if (!it) throw new Error(NOTHING_THERE)
  const { board, port } = it
  let { line } = it
  let stopped = false            // the firmware that was running, by us
  try {
    if (board.in === 'other') throw new Error(OTHER_FIRMWARE)
    if (board.armed) throw new Error(ARMED)
    if (board.id && !fits(board.id, apj.id)) throw new Error(WRONG_BOARD)
    if (board.in === 'flight') {
      const others = (await known()).filter((p) => p !== port && !(shell && p.at.device === port.at.device))
      await restart(line, board.target)
      stopped = true
      await line.close()
      line = await loaderLine(others, job)
    }
    const loader = new Bootloader(line)
    await loader.board()
    try {
      await loader.flash(apj, job.step)
    } catch (e) {
      // Nothing was erased: back to what it was. A board that was waiting in its
      // bootloader is left there. It may be half written, and this would start it.
      if (stopped && [WRONG_BOARD, TOO_LARGE].includes(e.message)) await loader.start().catch(() => {})
      throw e
    }
    await loader.start()
  } finally {
    await line.close()
  }
  return well('Done. The board starts with the new firmware.')
})

const known = () => (shell ? shell.ports() : navigator.serial.getPorts())

/** The line to the bootloader, once the board is back with it. To the browser
    that can be another device, which the operator has to choose first. */
async function loaderLine (others, { signal, stop, show }) {
  let chosen = null
  const choose = () => navigator.serial.requestPort().then((port) => { chosen = port }, () => {})
  for (const began = mono(); mono() - began < LOADER_S;) {
    for (const port of chosen ? [chosen] : await known()) {
      if (others.includes(port)) continue
      // Android asks by itself whether RemoteFly may use what was plugged in
      if (shell && !port.at.allowed && mono() - began < ASK_S) continue
      if (shell && !await shell.allow(port)) throw new Error(NOT_ALLOWED)
      const line = new Line()
      try {
        await line.open(port)
      } catch {
        continue                 // not ready yet
      }
      if (await new Bootloader(line).isThere()) return line
      const talks = (await line.some(TALK_MS).catch(() => [])).length > 0
      await line.close()
      if (talks) throw new Error(NO_BOOTLOADER)
    }
    if (!shell && !state.job.choose && mono() - began > ASK_S) show({ choose, stop })
    if (signal.aborted) throw STOPPED
    await sleep(0.3)
  }
  throw new Error(NO_BOOTLOADER)
}

// ───────────── any board, in DFU mode
const CONNECTION_LOST = 'The connection to the board was lost. Put it into DFU mode again and repeat it.'

/** What this computer needs before a browser can use such a board. */
const NEEDS = {
  windows: 'On Windows it needs the WinUSB driver first: install that with Zadig (zadig.akeo.ie).',
  linux: 'On Linux your account needs the right to use it: run “echo \'SUBSYSTEM=="usb", ATTR{idVendor}=="0483", ATTR{idProduct}=="df11", TAG+="uaccess"\' | sudo tee /etc/udev/rules.d/70-dfu.rules”, then plug it in again.',
}
const needs = () => (!shell && NEEDS[SYSTEM] ? ` ${tr(NEEDS[SYSTEM])}` : '')

const isChip = (d) => d.vendorId === STM32.vendorId && d.productId === STM32.productId

/** The board. A browser has the operator choose it, unless it is known. */
async function chip () {
  if (shell) {
    const [device] = (await shell.usbDevices()).filter(isChip)
    if (!device) throw new Error('No board in DFU mode is plugged in.')
    if (!await shell.allow(device)) throw new Error(NOT_ALLOWED)
    return device
  }
  const all = (await navigator.usb.getDevices()).filter(isChip)
  if (all.length === 1) return all[0]
  try {
    return await navigator.usb.requestDevice({ filters: [STM32] })
  } catch (e) {
    throw e.name === 'NotFoundError' ? new Error(tr('No board in DFU mode was chosen.') + (SYSTEM === 'windows' ? needs() : '')) : e
  }
}

const inDfuMode = (what) => (telemetry) => start(what, async (job) => {
  refuse(what, telemetry)
  const device = await chip()
  const hex = what === 'renew' ? await firmware(job) : null
  const dfu = new Dfu(device, wait)
  let isOpen = false
  try {
    await dfu.open()
    isOpen = true
    await dfu.erase(job.step)
    if (hex) {
      await dfu.write(hex.image, job.step)
      await dfu.start().catch(() => {})
    }
  } catch (e) {
    if (!(e instanceof DOMException)) throw e
    throw new Error(isOpen ? CONNECTION_LOST : tr('The board could not be opened: {message}.', reason(e)) + needs())
  } finally {
    await dfu.close()
  }
  return well(hex ? 'Done. If the board does not start by itself, plug it in again.' : 'Done. The chip is empty.')
})
export const renew = inDfuMode('renew')
export const erase = inDfuMode('erase')
