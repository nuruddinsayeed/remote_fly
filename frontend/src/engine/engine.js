// The drone side of the version that has no backend, put together.
//
//   mavlink.js      bytes <-> messages
//   hub.js          the link: telemetry, commands and their answers
//   params.js       the parameter table
//   logs.js         the flight controller's logs
//   api.js          what the page may ask for, and when it is refused
//   store.js        what is kept between visits
//
// Nothing in this folder knows about the page, a language or a browser window,
// so it runs in a worker (worker.js) and in Node (testtools/engine_server.mjs)
// alike. It is one drone at a time over one link.
import { makeApi } from './api.js'
import { Bus } from './bus.js'
import { Hub } from './hub.js'
import { LogStore } from './logs.js'
import { ParamStore } from './params.js'

const TELEMETRY_S = 0.2

export function createEngine ({ store, version, quietAfterS }) {
  const bus = new Bus()
  const hub = new Hub(bus, { quietAfterS })
  const params = hub.params = new ParamStore(hub, bus, store)
  const logs = hub.logs = new LogStore(hub, bus, store)
  const api = makeApi({ hub, bus, params, logs, store, version })
  hub.start()
  const pump = setInterval(() => bus.publish('telemetry', hub.telemetry()), TELEMETRY_S * 1000)
  return {
    bus,
    hub,
    api,
    /** Everything a page needs that has just been opened. */
    hello: () => ({ mission: null, camera: null, telemetry: hub.telemetry(), log: bus.recent(), params: params.progress() }),
    stop () {
      clearInterval(pump)
      hub.stop()
    },
  }
}
