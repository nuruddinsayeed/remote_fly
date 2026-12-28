// A wire plugged into THIS computer, relayed to the backend.
//
// The backend may run on another machine, so it cannot open a USB port here.
// Instead the browser asks the operator to pick the port (Web Serial: Chrome
// and Edge, on https or localhost), opens it, and relays the raw MAVLink bytes
// both ways over a WebSocket to /ws/serial. The backend treats that socket as
// one more transport, so everything else -- telemetry, params, missions --
// works over it unchanged.
//
// Module-level on purpose: the link must outlive whichever component started
// it, and there is only ever one.
import { tr } from '../i18n'
import { trb } from '../i18n/backend'
import { usedPort } from './boardPort'

let state = { status: 'idle', label: null, error: null }   // idle | picking | opening | connected
const listeners = new Set()
let port = null
let reader = null
let writer = null
let ws = null

function set(patch) {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn(state))
}

export function webSerialState() { return state }

export function subscribeWebSerial(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Why Web Serial cannot be used here, or null if it can. */
export function webSerialUnavailable() {
  if (typeof navigator === 'undefined' || !('serial' in navigator)) {
    return tr('This browser cannot open USB ports. Use Chrome or Edge on a computer.')
  }
  if (!window.isSecureContext) {
    return tr('USB needs a secure page: open the dashboard over https, or on localhost.')
  }
  return null
}

function hex(n) { return n == null ? '????' : n.toString(16).padStart(4, '0') }

function labelFor(p) {
  const i = p.getInfo ? p.getInfo() : {}
  return i.usbVendorId != null ? `USB ${hex(i.usbVendorId)}:${hex(i.usbProductId)}` : 'USB serial'
}

async function teardown(error = null) {
  const p = port, r = reader, w = writer, s = ws
  port = reader = writer = ws = null
  try { if (s && s.readyState <= 1) s.close() } catch { /* already gone */ }
  try { await r?.cancel() } catch { /* already gone */ }
  try { r?.releaseLock() } catch { /* already released */ }
  try { w?.releaseLock() } catch { /* already released */ }
  try { await p?.close() } catch { /* already closed */ }
  set({ status: 'idle', label: null, error })
}

/**
 * Show the browser's port picker, open the chosen port and relay it to the
 * backend. Resolves once the backend has accepted the link; throws with a
 * readable message otherwise (including when the picker is cancelled).
 */
export async function connectWebSerial(baud = 115200) {
  const why = webSerialUnavailable()
  if (why) throw new Error(why)
  if (state.status !== 'idle') await teardown()

  set({ status: 'picking', error: null })
  let picked
  try {
    picked = await navigator.serial.requestPort()
  } catch (e) {
    set({ status: 'idle' })
    if (e?.name === 'NotFoundError') throw new Error(tr('No port was chosen.'))
    throw e
  }

  set({ status: 'opening' })
  try {
    await picked.open({ baudRate: Number(baud), bufferSize: 65536 })
  } catch (e) {
    set({ status: 'idle' })
    throw new Error(tr('Could not open the port: {message}. Is another program (QGroundControl, Mission Planner) using it?', { message: e.message }))
  }
  port = picked
  usedPort(port)
  const label = labelFor(picked)

  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  const q = new URLSearchParams({ label, baud: String(baud) })
  const sock = new WebSocket(`${proto}://${window.location.host}/ws/serial?${q}`)
  sock.binaryType = 'arraybuffer'
  ws = sock

  // the backend answers with one {"ok": true} text frame, or closes with the reason
  await new Promise((resolve, reject) => {
    let settled = false
    const done = (fn, v) => { if (!settled) { settled = true; clearTimeout(t); fn(v) } }
    const t = setTimeout(() => done(reject, new Error(tr('The backend did not answer.'))), 8000)
    sock.onmessage = (ev) => { if (typeof ev.data === 'string') done(resolve) }
    sock.onerror = () => done(reject, new Error(tr('Could not reach the backend.')))
    sock.onclose = (ev) => done(reject, new Error(trb(ev.reason) || tr('The backend refused the wire.')))
  }).catch(async (e) => { await teardown(); throw e })

  writer = picked.writable.getWriter()
  sock.onmessage = (ev) => {
    if (typeof ev.data !== 'string') writer?.write(new Uint8Array(ev.data)).catch(() => {})
  }
  sock.onclose = (ev) => {
    // the backend let go (switched to the radio, disconnected) or went down
    if (ws === sock) teardown(ev.code === 1000 || ev.code === 1005 ? null : ev.reason || null)
  }
  set({ status: 'connected', label })

  // port -> backend, until either side ends
  ;(async () => {
    reader = picked.readable.getReader()
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        if (value?.length && sock.readyState === 1) sock.send(value)
      }
    } catch {
      /* unplugged: fall through */
    }
    if (ws === sock) teardown(tr('The USB cable was unplugged.'))
  })()
}

/** Close the port here. The backend notices and goes back to the radio. */
export function disconnectWebSerial() {
  return teardown()
}
