// Thin wrappers around the FastAPI backend. Every call returns parsed JSON or
// throws an Error whose message is the backend's explanation, in the page's
// language where a translation is known.
import { trb } from '../i18n/backend'

async function request(method, path, body) {
  const opts = { method, headers: {} }
  if (body instanceof FormData) {
    opts.body = body
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(body)
  }
  const res = await fetch(path, opts)
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const detail = data && typeof data === 'object' ? data.detail : data
    throw new Error(typeof detail === 'string' ? trb(detail) : `HTTP ${res.status}`)
  }
  return data
}

export const api = {
  // system & settings
  system: () => request('GET', '/api/system'),
  settings: () => request('GET', '/api/settings'),
  saveSettings: (patch) => request('PUT', '/api/settings', patch),

  // LLM
  testLlm: (cfg) => request('POST', '/api/llm/test', cfg),
  plan: (instruction) => request('POST', '/api/plan', { instruction }),

  // mission
  mission: () => request('GET', '/api/mission'),
  approve: (planId) => request('POST', '/api/mission/approve', { plan_id: planId }),
  reject: (planId) => request('POST', '/api/mission/reject', { plan_id: planId }),
  abort: () => request('POST', '/api/mission/abort'),

  // safety: goes straight to the flight controller, never through the LLM
  emergencyLand: () => request('POST', '/api/emergency/land'),
  // leave LAND after an emergency landing (altitude-holding mode in the air)
  cancelLanding: () => request('POST', '/api/emergency/cancel'),

  // arming from the top bar (never during a mission: the stack arms itself)
  arm: () => request('POST', '/api/arm'),
  disarm: () => request('POST', '/api/disarm'),
  // restart the board, so parameters marked RebootRequired take effect
  reboot: () => request('POST', '/api/reboot'),

  // drone profiles (Setup > Drones)
  drones: () => request('GET', '/api/drones'),
  addDrone: (d) => request('POST', '/api/drones', d),
  updateDrone: (id, d) => request('PUT', `/api/drones/${encodeURIComponent(id)}`, d),
  deleteDrone: (id) => request('DELETE', `/api/drones/${encodeURIComponent(id)}`),
  selectDrone: (id) => request('POST', `/api/drones/${encodeURIComponent(id)}/select`),
  checkIntrinsics: (file) => request('GET', `/api/intrinsics/check?file=${encodeURIComponent(file)}`),

  // camera calibration (Setup > Drones > Calibrate camera); live progress
  // arrives on the WebSocket as `camcal`
  camcal: (droneId) => request('GET', `/api/camcal?drone=${encodeURIComponent(droneId || '')}`),
  camcalStart: (b) => request('POST', '/api/camcal/start', b),
  camcalResume: () => request('POST', '/api/camcal/resume'),
  camcalStop: () => request('POST', '/api/camcal/stop'),
  camcalReset: () => request('POST', '/api/camcal/reset'),
  camcalTake: () => request('POST', '/api/camcal/take'),
  camcalFit: (exclude) => request('POST', '/api/camcal/fit', exclude ? { exclude } : undefined),
  camcalChoose: (fit) => request('POST', '/api/camcal/choose', { fit }),
  camcalVerify: () => request('POST', '/api/camcal/verify'),
  camcalTilt: (b) => request('POST', '/api/camcal/tilt', b),
  camcalTiltClear: () => request('POST', '/api/camcal/tilt/clear'),
  camcalTiltSuggest: () => request('GET', '/api/camcal/tilt/suggest'),
  camcalSave: (b) => request('POST', '/api/camcal/save', b),
  camcalViewUrl: (sid, i) => `/api/camcal/view/${i}.jpg?s=${sid}`,
  camcalBoardUrl: ({ paper, cols, rows, square_mm }) =>
    `/api/camcal/board.pdf?paper=${paper}&cols=${cols}&rows=${rows}&square_mm=${square_mm}`,

  // quick missions: fixed plans, no LLM, no camera
  quickMissions: () => request('GET', '/api/quick'),
  runQuick: (id) => request('POST', `/api/quick/${encodeURIComponent(id)}`),

  // camera missions: fixed plans that wait for approval like any plan
  cameraMissions: () => request('GET', '/api/camera-missions'),
  planCameraMission: (id) => request('POST', `/api/camera-missions/${encodeURIComponent(id)}`),

  // flight-controller parameters (Params). Reading and writing both wait for
  // the aircraft to be idle: the backend refuses them during a mission.
  params: () => request('GET', '/api/params'),
  readParams: () => request('POST', '/api/params/read'),
  cancelParamRead: () => request('POST', '/api/params/cancel'),
  writeParams: (changes) => request('POST', '/api/params/write', { changes }),
  getParamDescriptions: () => request('POST', '/api/params/descriptions'),
  paramBackups: () => request('GET', '/api/params/backups'),
  compareParamBackup: (name) => request('GET', `/api/params/backups/${encodeURIComponent(name)}`),
  compareParamFile: (file) => {
    const fd = new FormData()
    fd.append('file', file, file.name || 'params.param')
    return request('POST', '/api/params/compare', fd)
  },
  paramExportUrl: '/api/params/export',

  // Configure. Parameter changes go through writeParams like everything
  // else; these two are the ones that are not parameters.
  motorTest: (body) => request('POST', '/api/config/motor_test', body),
  motorTestStop: () => request('POST', '/api/config/motor_test/stop'),
  rcStream: (on) => request('POST', '/api/config/rc_stream', { on }),
  // how the backend reaches the drone: the radio it listens on by default,
  // or a wire somebody chose
  linkState: () => request('GET', '/api/link'),
  linkSerial: (device, baud) => request('POST', '/api/link/serial', { device, baud }),
  linkUdp: () => request('POST', '/api/link/udp'),
  linkDisconnect: () => request('POST', '/api/link/disconnect'),
  // the per-instance IMU and compass readings, asked for while the
  // accelerometer and compass pages are open
  sensorStream: (on, hz) => request('POST', '/api/config/sensor_stream', { on, hz }),
  calibration: () => request('GET', '/api/config/calibration'),
  calibrateLevel: () => request('POST', '/api/config/calibrate/level'),
  calibrateAccel: () => request('POST', '/api/config/calibrate/accel'),
  accelPosition: (position) =>
    request('POST', '/api/config/calibrate/accel/position', { position }),
  calibrateCompass: (body = {}) =>
    request('POST', '/api/config/calibrate/compass', body),
  acceptCompassCal: (mask = 0) =>
    request('POST', '/api/config/calibrate/compass/accept', { mask }),
  cancelCompassCal: (mask = 0) =>
    request('POST', '/api/config/calibrate/compass/cancel', { mask }),

  // the flight controller's own .bin logs (Logs). Slow over this radio, so
  // everything reports progress and can be stopped.
  fcLogs: () => request('GET', '/api/logs/fc'),
  refreshFcLogs: () => request('POST', '/api/logs/fc/refresh'),
  downloadFcLog: (id) => request('POST', `/api/logs/fc/${encodeURIComponent(id)}/download`),
  cancelFcLog: () => request('POST', '/api/logs/fc/cancel'),
  eraseFcLogs: () => request('POST', '/api/logs/fc/erase'),
  fcLogFileUrl: (name) => `/api/logs/files/${encodeURIComponent(name)}`,
  // the same files, for the filter review to read and analyse in the browser
  savedLogs: async () => ({ files: (await request('GET', '/api/logs/fc')).files || [] }),
  savedLogUrl: (name) => `/api/logs/files/${encodeURIComponent(name)}`,

  // cameras
  cameras: (os, probe = false) =>
    request('GET', `/api/cameras?os=${encodeURIComponent(os)}&probe=${probe}`),
  selectCamera: (index) => request('POST', '/api/camera/select', { index }),
  streamUrl: '/api/camera/stream.mjpg',

  // the stack's Python: can it import what run_mission.py needs?
  stackCheck: (refresh = true) => request('GET', `/api/stack/check?refresh=${refresh}`),

  // voice
  voiceStatus: () => request('GET', '/api/voice/status'),
  transcribe: (blob) => {
    const fd = new FormData()
    fd.append('audio', blob, 'speech.webm')
    return request('POST', '/api/voice/transcribe', fd)
  },
}
