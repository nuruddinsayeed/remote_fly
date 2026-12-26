// The drone code of the version without a backend (frontend/src/engine), given
// the backend's addresses, so that the suites written against the Python
// backend can be run against it unchanged:
//
//   node engine_server.mjs [port]        8011 unless given
//
//   RF_UDP_PORT        where the drone is listened for (14550)
//   RF_QUIET_AFTER_S   as for the backend
//   RF_PDEF            ArduPilot's apm.pdef.json, to use instead of downloading it
//
// For tests only: the app itself runs this code in the browser, not here.
import { createSocket } from 'node:dgram'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createEngine } from '../frontend/src/engine/engine.js'
import { readDefinitions } from '../frontend/src/engine/paramsMeta.js'
import { MemoryStore } from '../frontend/src/engine/store.js'
import { serveApi } from './engine_routes.mjs'

const PORT = Number(process.argv[2] || 8011)
const UDP = Number(process.env.RF_UDP_PORT || 14550)

const store = new MemoryStore()
if (process.env.RF_PDEF) {
  store.meta.set('pdef', { table: readDefinitions(JSON.parse(readFileSync(process.env.RF_PDEF, 'utf8'))), note: 'from a file' })
}
const engine = createEngine({ store, version: 'test',
  quietAfterS: Number(process.env.RF_QUIET_AFTER_S || 25) })
const { api, hub } = engine

/** Listen on a port and answer whoever last sent something, as the backend does. */
function udpLink (port) {
  const socket = createSocket({ type: 'udp4', reuseAddr: true })
  let peer = null
  const link = {
    kind: 'udp',
    baud: 0,
    ready: () => peer !== null,
    send (bytes) {
      if (!peer) return false
      socket.send(bytes, peer.port, peer.address)
      return true
    },
    close: () => socket.close(),
    describe: () => ({ transport: 'udp', listen: `127.0.0.1:${port}`, drone_addr: peer && `${peer.address}:${peer.port}` }),
  }
  socket.on('message', (data, from) => {
    peer = from
    hub.feed(link, new Uint8Array(data))
  })
  socket.bind(port, '127.0.0.1')
  return link
}
hub.use(udpLink(UDP), `listening for MAVLink on 127.0.0.1:${UDP}`)

createServer(serveApi(api)).listen(PORT, '127.0.0.1', () => console.log(`engine on http://127.0.0.1:${PORT}, drone on UDP ${UDP}`))

process.on('SIGTERM', () => { engine.stop(); process.exit(0) })
