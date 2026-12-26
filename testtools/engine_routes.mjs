// The backend's REST addresses, answered by the drone code of the version
// without a backend, so that what was written to test the Python backend can
// test that as well. Used by engine_server.mjs, where the drone code runs in
// Node, and by browser/web_server.mjs, where it runs in the page being driven.

// [method, address, what answers it: (api, body, the part of the address in brackets, query)]
const ROUTES = [
  ['GET', '/api/system', (api) => api.system()],
  ['GET', '/api/telemetry', (api) => api.telemetry()],
  ['GET', '/api/logs', (api, b, x, q) => api.log(Number(q.get('n') || 300))],
  ['POST', '/api/emergency/land', (api) => api.emergencyLand()],
  ['POST', '/api/emergency/cancel', (api) => api.cancelLanding()],
  ['POST', '/api/arm', (api) => api.arm()],
  ['POST', '/api/disarm', (api) => api.disarm()],
  ['POST', '/api/reboot', (api) => api.reboot()],
  ['GET', '/api/params', (api) => api.params()],
  ['POST', '/api/params/read', (api) => api.readParams()],
  ['POST', '/api/params/cancel', (api) => api.cancelParamRead()],
  ['POST', '/api/params/write', (api, b) => api.writeParams(b.changes)],
  ['POST', '/api/params/compare', (api, b) => api.compareParamFile(b.text)],
  ['POST', '/api/params/descriptions', (api) => api.getParamDescriptions()],
  ['GET', '/api/params/export', (api) => api.exportParams()],
  ['GET', '/api/params/backups', (api) => api.paramBackups()],
  ['GET', '/api/params/backups/(.+)', (api, b, name) => api.compareParamBackup(name)],
  ['POST', '/api/config/motor_test', (api, b) => api.motorTest(b)],
  ['POST', '/api/config/motor_test/stop', (api) => api.motorTestStop()],
  ['POST', '/api/config/rc_stream', (api, b) => api.rcStream(b.on)],
  ['POST', '/api/config/sensor_stream', (api, b) => api.sensorStream(b.on, b.hz)],
  ['GET', '/api/config/calibration', (api) => api.calibration()],
  ['POST', '/api/config/calibrate/level', (api) => api.calibrateLevel()],
  ['POST', '/api/config/calibrate/accel', (api) => api.calibrateAccel()],
  ['POST', '/api/config/calibrate/accel/position', (api, b) => api.accelPosition(b.position)],
  ['POST', '/api/config/calibrate/compass', (api, b) => api.calibrateCompass(b)],
  ['POST', '/api/config/calibrate/compass/accept', (api, b) => api.acceptCompassCal(b.mask)],
  ['POST', '/api/config/calibrate/compass/cancel', (api, b) => api.cancelCompassCal(b.mask)],
  ['GET', '/api/logs/fc', (api) => api.fcLogs()],
  ['POST', '/api/logs/fc/refresh', (api) => api.refreshFcLogs()],
  ['POST', '/api/logs/fc/cancel', (api) => api.cancelFcLog()],
  ['POST', '/api/logs/fc/erase', (api) => api.eraseFcLogs()],
  ['POST', '/api/logs/fc/(\\d+)/download', (api, b, id) => api.downloadFcLog(Number(id))],
  ['GET', '/api/logs/files/(.+)', (api, b, name) => api.savedLog(name)],
  ['POST', '/api/link/disconnect', (api) => api.linkDisconnect()],
].map(([method, path, fn]) => [method, new RegExp(`^${path}$`), fn])

/** A request handler for node:http. `api` has the functions of api.js. */
export const serveApi = (api) => async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let raw = ''
  for await (const chunk of req) raw += chunk
  const send = (status, body, type = 'application/json') => {
    res.writeHead(status, { 'Content-Type': type })
    res.end(body)
  }
  for (const [method, path, fn] of ROUTES) {
    const m = method === req.method && path.exec(url.pathname)
    if (!m) continue
    try {
      const out = await fn(api, raw ? JSON.parse(raw) : {}, m[1] && decodeURIComponent(m[1]), url.searchParams)
      if (out instanceof Uint8Array) send(200, out, 'application/octet-stream')
      else if (typeof out === 'string') send(200, out, 'text/plain')
      else send(200, JSON.stringify(out))
    } catch (e) {
      if (!e.status) console.error(e)          // not a refusal: a mistake in the engine
      send(e.status || 500, JSON.stringify({ detail: e.message }))
    }
    return
  }
  send(404, JSON.stringify({ detail: 'Not Found' }))
}
