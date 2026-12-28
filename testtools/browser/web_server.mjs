// The version without a backend (frontend/dist-web) with a pretend USB port and
// a pretend Bluetooth module, so that it can be driven without a board:
//
//   npm --prefix ../../frontend run build:web
//   node web_server.mjs [port]                           8011 unless given
//   python3 -I ../fake_fc.py 900                         the board on the cable
//
//   RF_DIST       the built page (../../frontend/dist-web)
//   RF_UDP_PORT   where fake_fc.py sends to (14550)
//   RF_PLUGGED=1  connected as soon as a page is open, and several pages may
//                 share the port: for the drives that were written for the
//                 backend
//   RF_PORTS=2    the board has two ports, and the first one is silent
//   RF_BOOT_S     how long the ports are away after a reboot command (1.5)
//   RF_RELAY=1    there is no Web Serial in workers: the page opens the port
//
//   POST /test/unplug, /test/plug      the cable; /test/unplug?at=5000 pulls it
//                                      when the board has got so much firmware
//   POST /test/leave, /test/return     the Bluetooth module, which stays on
//                                      when the board restarts
//   POST /test/mute, /test/unmute      its port on the board is not set up
//   GET  /test/flashed                 the firmware the board was given last
//
// Told to, the board restarts into its bootloader (../fake_flash.mjs), which is
// another device to the browser, until that starts the firmware.
//
// The backend's REST addresses are answered by the drone code in the open page.
// Needs the `ws` package, where the drives find playwright.
import { createSocket } from 'node:dgram'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Parser } from '../../frontend/src/engine/mavlink.js'
import { serveApi } from '../engine_routes.mjs'
import { FakeLoader } from '../fake_flash.mjs'

const { WebSocketServer } = createRequire(import.meta.url)('ws')
const here = fileURLToPath(new URL('.', import.meta.url))
const PORT = Number(process.argv[2] || 8011)
const DIST = process.env.RF_DIST || join(here, '../../frontend/dist-web')
const UDP = Number(process.env.RF_UDP_PORT || 14550)
const PLUGGED = process.env.RF_PLUGGED === '1'
const PORTS = Number(process.env.RF_PORTS || 1)
const BOOT_MS = Number(process.env.RF_BOOT_S || 1.5) * 1000
const REBOOT = 246                         // MAV_CMD_PREFLIGHT_REBOOT_SHUTDOWN

// ───────────── the board and its cable
let ports = []                             // what is plugged in now
let last = 0
const newPort = (product, more) => {
  const port = { id: ++last, vendor: 0x1209, product, open: new Set(), ...more }
  ports.push(port)
  return port
}
const isEmpty = () => loader?.flash.subarray(0, 32).every((b) => b === 0xff)      // there is nothing to start
const plug = () => {
  if (ports.length) return
  if (isEmpty()) plugLoader(loader.flash)
  else for (let i = 1; i <= PORTS; i++) newPort(0x5740, { speaks: i === PORTS })
}
// The operator allows a kind of device, not a port: one that comes back is allowed.
const allowed = new Set(PLUGGED ? [0x5740] : [])

let loader = null
let pullAt = Infinity
const plugLoader = (flash) => {
  const port = newPort(0x5741, { hear: (data) => loader.hear(data) })
  loader = new FakeLoader({ eraseMs: 300,
    say: (data) => {
      port.open.forEach((ws) => ws.send(data))
      if (loader.at > pullAt) { pullAt = Infinity; unplug() }
    },
    onStart: () => { if (!isEmpty()) { setTimeout(unplug, 100); setTimeout(plug, 100 + BOOT_MS) } } })
  if (flash) loader.flash = flash
}
const unplug = () => {
  const were = ports
  ports = []
  were.forEach((p) => p.open.forEach((ws) => ws.close()))
}

const module = { near: true, mute: false, user: null }       // it takes one at a time

const board = createSocket('udp4')
const told = new Parser()
let peer = null
let armed = false
board.on('message', (data, from) => {
  peer = from
  told.push(new Uint8Array(data)).forEach((m) => { if (m.name === 'HEARTBEAT') armed = !!(m.f.base_mode & 128) })
  ports.find((p) => p.speaks)?.open.forEach((ws) => ws.send(data))
  if (!module.mute) module.user?.send(data)
})
board.bind(UDP, '127.0.0.1')

const sent = new Parser()
function toBoard (data) {
  if (peer) board.send(data, peer.port, peer.address)
  const restart = sent.push(new Uint8Array(data)).find((m) => m.name === 'COMMAND_LONG' && m.f.command === REBOOT)
  if (!restart || armed) return
  setTimeout(unplug, 100)
  setTimeout(() => (restart.f.param1 === 3 ? plugLoader() : plug()), 100 + BOOT_MS)
}

// What the Firmware page asks a board before it knows what it is, and what
// ArduPilot does not answer: is this a bootloader, or Betaflight?
const NOT_FOR_IT = [Buffer.from([0x21, 0x20]), Buffer.from([0x24, 0x4d, 0x3c, 0, 2, 2]), Buffer.from([0x24, 0x4d, 0x3c, 0, 4, 4])]

/** One of the board's ports. Each puts the messages together again by itself,
    whatever pieces they come in. The app sends MAVLink 1. */
function wire () {
  let rest = Buffer.alloc(0)
  return (data) => {
    rest = Buffer.concat([rest, data])
    for (let odd; (odd = NOT_FOR_IT.find((q) => rest.subarray(0, q.length).equals(q)));) rest = rest.subarray(odd.length)
    while (rest.length > 1 && rest.length >= rest[1] + 8) {
      if (rest[0] !== 0xfe) console.log('a message arrived in pieces that do not fit')
      toBoard(rest.subarray(0, rest[1] + 8))
      rest = rest.subarray(rest[1] + 8)
    }
  }
}

// ───────────── the drone code in the page's worker
const workers = []
const asked = new Map()
let calls = 0
const ask = (name, args = []) => new Promise((resolve, reject) => {
  const ws = workers[0]
  if (!ws) { reject(Object.assign(new Error('no page is open'), { status: 503 })); return }
  const id = `test-${++calls}`
  asked.set(id, { resolve, reject })
  ws.send(JSON.stringify({ id, call: name, args }))
})
const api = new Proxy({}, { get: (_, name) => (...args) => ask(name, args) })

function onWorker (ws) {
  workers.push(ws)
  ws.on('close', () => workers.splice(workers.indexOf(ws), 1))
  ws.on('message', (data) => {
    const { id, result, error } = JSON.parse(data)
    if (id === 'plugged') return
    const { resolve, reject } = asked.get(id)
    asked.delete(id)
    if (error !== undefined) reject(Object.assign(new Error(error), { status: 409 }))
    else resolve(result?.base64 === undefined ? result : Buffer.from(result.base64, 'base64'))
  })
  if (!PLUGGED) return
  const tell = (call, args) => ws.send(JSON.stringify({ id: 'plugged', call, args }))
  tell('openUsb', [{ index: PORTS - 1, ids: '1209:5740', baud: 115200, label: 'USB 1209:5740' }])
}

// ───────────── the page
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const code = (name) => readFileSync(join(here, name), 'utf8').replace(/^export /gm, '')
const serial = () => `self.__relay = ${process.env.RF_RELAY === '1'};
{ ${code('../fake_bluetooth.mjs')}; ${code('../fake_flash.mjs')}; ${code('../serial_options.mjs')}; ${code('web_serial.js')}; }
`
const rest = serveApi(api)

const server = createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x')
  const send = (body, type = 'application/json') => {
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
    res.end(body)
  }
  if (pathname.startsWith('/api/')) return rest(req, res)
  if (pathname === '/test/ports') return send(JSON.stringify(ports.map(({ id, vendor, product }) => ({ id, vendor, product, allowed: allowed.has(product) }))))
  if (pathname === '/test/allow') { allowed.add(Number(searchParams.get('product'))); return send('{}') }
  if (pathname === '/test/flashed') return send(Buffer.from(loader?.flash.subarray(0, loader.at) ?? []), 'application/octet-stream')
  if (pathname === '/test/unplug') {
    if (searchParams.has('at')) pullAt = Number(searchParams.get('at'))
    else unplug()
    return send('{}')
  }
  if (pathname === '/test/plug') { plug(); return send('{}') }
  if (pathname === '/test/leave') { module.near = false; module.user?.close(); return send('{}') }
  if (pathname === '/test/return') { module.near = true; return send('{}') }
  if (/^\/test\/(un)?mute$/.test(pathname)) { module.mute = pathname === '/test/mute'; return send('{}') }
  if (pathname === '/test/serial.js') return send(serial(), TYPES['.js'])
  const file = join(DIST, normalize(pathname === '/' ? '/index.html' : pathname))
  if (!file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end(); return undefined }
  const body = readFileSync(file)
  if (pathname === '/') return send(String(body).replace('<head>', '<head><script src="/test/serial.js"></script>'), TYPES['.html'])
  if (/^\/assets\/worker-.*\.js$/.test(pathname)) return send(serial() + body, TYPES['.js'])
  return send(body, TYPES[extname(file)])
})

const sockets = new WebSocketServer({ noServer: true })
server.on('upgrade', (req, socket, head) => {
  if (req.url === '/test/module') {
    if (!module.near || module.user) { socket.destroy(); return }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const port = wire()
      module.user = ws
      ws.on('close', () => { module.user = null })
      ws.on('message', (data) => { if (!module.mute) port(data) })
    })
    return
  }
  const id = /^\/test\/usb\/(\d+)$/.exec(req.url)?.[1]
  const port = ports.find((p) => p.id === Number(id))
  if (id && (!port || (port.open.size && !PLUGGED))) { socket.destroy(); return }     // gone, or in use
  sockets.handleUpgrade(req, socket, head, (ws) => {
    if (!id) { onWorker(ws); return }
    const input = wire()
    port.open.add(ws)
    ws.on('close', () => port.open.delete(ws))
    ws.on('message', (data) => { if (port.hear) port.hear(data); else if (port.speaks) input(data) })
  })
})

plug()
server.listen(PORT, '127.0.0.1', () => console.log(`the version without a backend on http://127.0.0.1:${PORT}, its board on UDP ${UDP}`))
