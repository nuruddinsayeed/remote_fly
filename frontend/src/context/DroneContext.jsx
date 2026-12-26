import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { pushAttitude } from '../lib/liveAttitude'
import { tr } from '../i18n'
import { trb } from '../i18n/backend'

// One WebSocket carries everything live: telemetry (5 Hz), attitude as it
// arrives (up to 50 Hz, kept out of React state: see lib/liveAttitude.js),
// camera status, mission state, detections and log lines. REST is used for
// actions. In the version without a backend, api.socket() stands in for the
// WebSocket and brings the same messages from the drone code in this browser.

const DroneContext = createContext(null)
const MAX_LOG = 500

export function DroneProvider({ children }) {
  const [wsUp, setWsUp] = useState(false)
  const [telemetry, setTelemetry] = useState(null)
  const [camera, setCamera] = useState(null)
  const [mission, setMission] = useState(null)
  const [detections, setDetections] = useState(null)
  const [logs, setLogs] = useState([])
  const [planning, setPlanning] = useState(null)
  const [paramRead, setParamRead] = useState(null)   // progress of a parameter read
  const [logProgress, setLogProgress] = useState(null)   // a log being fetched
  const [camcal, setCamcal] = useState(null)             // a camera calibration in progress
  const [system, setSystem] = useState(null)
  const [settings, setSettings] = useState(null)
  const [toasts, setToasts] = useState([])
  const wsRef = useRef(null)

  const notify = useCallback((text, level = 'info', ms = 4500) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, text, level }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms)
  }, [])

  // live channel with automatic reconnect
  useEffect(() => {
    let closed = false
    let retry = null
    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = __AUTOFLIGHT__ ? new WebSocket(`${proto}://${window.location.host}/ws`) : api.socket()
      wsRef.current = ws
      ws.onopen = () => setWsUp(true)
      ws.onclose = () => {
        setWsUp(false)
        if (!closed) retry = setTimeout(connect, 1500)
      }
      ws.onmessage = (ev) => {
        let msg
        try { msg = JSON.parse(ev.data) } catch { return }
        const d = msg.data
        switch (msg.type) {
          case 'hello':
            setMission(d.mission); setTelemetry(d.telemetry); setCamera(d.camera)
            setLogs(d.log || [])
            setParamRead(d.params || null)
            break
          case 'params': setParamRead(d); break
          case 'logs': setLogProgress(d); break
          case 'camcal': setCamcal(d); break
          case 'attitude': pushAttitude(d); break
          case 'telemetry': setTelemetry(d); break
          case 'camera': setCamera(d); break
          case 'mission':
            setMission(d)
            if (d && d.status !== 'idle') setPlanning(null)
            break
          case 'detections': setDetections({ ...d, t: Date.now() / 1000 }); break  // browser clock: no skew
          case 'planning': setPlanning(d); break
          case 'log': setLogs((l) => (l.length >= MAX_LOG ? [...l.slice(-MAX_LOG + 1), d] : [...l, d])); break
          default: break
        }
      }
    }
    connect()
    return () => { closed = true; clearTimeout(retry); wsRef.current?.close() }
  }, [])

  const refreshSystem = useCallback(async () => {
    try { setSystem(await api.system()) } catch { /* shown as offline */ }
  }, [])
  const refreshSettings = useCallback(async () => {
    try { setSettings(await api.settings()) } catch { /* ignore */ }
  }, [])

  useEffect(() => { refreshSystem(); refreshSettings() }, [refreshSystem, refreshSettings])
  useEffect(() => { if (wsUp) refreshSystem() }, [wsUp, refreshSystem])

  const saveSettings = useCallback(async (patch, quiet = false) => {
    const s = await api.saveSettings(patch)
    setSettings(s)
    if (!quiet) notify(tr('Settings saved'), 'ok', 2500)
    refreshSystem()
    return s
  }, [notify, refreshSystem])

  // cameraMission: the id of a fixed camera mission, planned without a model
  const plan = useCallback(async (instruction, cameraMission) => {
    setPlanning({ instruction, started: Date.now() / 1000 })
    try {
      const m = cameraMission ? await api.planCameraMission(cameraMission) : await api.plan(instruction)
      setMission(m)
      return m
    } catch (e) {
      notify(tr('Planning failed: {why}', { why: e.message }), 'error', 8000)
      throw e
    } finally {
      setPlanning(null)
    }
  }, [notify])

  const act = useCallback(async (fn, okText) => {
    try {
      const m = await fn()
      if (m && m.status) setMission(m)
      if (okText) notify(okText, 'ok', 2500)
      return m
    } catch (e) {
      notify(e.message, 'error', 8000)
      throw e
    }
  }, [notify])

  const approve = useCallback((id) => act(() => api.approve(id), tr('Plan approved: mission starting')), [act])
  const reject = useCallback((id) => act(() => api.reject(id), tr('Plan rejected')), [act])
  const abort = useCallback(() => act(() => api.abort(), tr('Stop sent: the stack is landing')), [act])

  const emergencyLand = useCallback(async () => {
    try {
      const r = await api.emergencyLand()
      if (r.skipped) notify(tr('Nothing sent: the drone is disarmed on the ground and no mission is running.'), 'info', 6000)
      else if (r.confirmed) notify(tr('EMERGENCY LAND: flight controller in {mode}', { mode: r.mode }), 'warn', 8000)
      else notify(tr('LAND sent but not confirmed: {why}', { why: trb(r.error) || tr('take over with the radio') }), 'error', 12000)
      return r
    } catch (e) {
      notify(tr('EMERGENCY LAND FAILED: {why}', { why: e.message }), 'error', 15000)
      throw e
    }
  }, [notify])

  const armDrone = useCallback(async () => {
    try {
      const r = await api.arm()
      notify(r.switched ? tr('Armed (mode {mode}). Keep clear of the props.', { mode: r.switched }) : tr('Armed. Keep clear of the props.'), 'warn', 6000)
      return r
    } catch (e) {
      notify(e.message, 'error', 10000)
      throw e
    }
  }, [notify])

  const disarmDrone = useCallback(async () => {
    try {
      const r = await api.disarm()
      notify(tr('Disarmed'), 'ok', 3000)
      return r
    } catch (e) {
      notify(e.message, 'error', 10000)
      throw e
    }
  }, [notify])

  const runQuick = useCallback(async (id, label) => {
    try {
      const r = await api.runQuick(id)
      notify(tr('Quick mission started: {label}', { label: trb(label) }), 'ok', 3500)
      return r
    } catch (e) {
      notify(tr('Not started: {why}', { why: trb(e.message) }), 'error', 9000)
      throw e
    }
  }, [notify])

  const cancelLanding = useCallback(async () => {
    try {
      const r = await api.cancelLanding()
      if (r.confirmed) {
        notify(r.armed
          ? tr('Landing cancelled: flight controller in {mode}. Fly it with the radio; the mission stays stopped.', { mode: r.mode })
          : tr('Flight controller back in {mode}: it can be armed again.', { mode: r.mode }), r.armed ? 'warn' : 'ok', 9000)
      } else {
        notify(tr("Still in LAND: {why}. Use the radio's mode switch.", { why: trb(r.error) || tr('mode change not confirmed') }), 'error', 12000)
      }
      return r
    } catch (e) {
      notify(tr('Cancel failed: {why}', { why: e.message }), 'error', 12000)
      throw e
    }
  }, [notify])

  const value = {
    wsUp, telemetry, camera, mission, detections, logs, planning, paramRead, logProgress, camcal, setCamcal,
    system, settings, toasts,
    notify, refreshSystem, refreshSettings, saveSettings, plan, approve, reject, abort, emergencyLand,
    cancelLanding, armDrone, disarmDrone, runQuick,
  }
  return <DroneContext.Provider value={value}>{children}</DroneContext.Provider>
}

export function useDrone() {
  const ctx = useContext(DroneContext)
  if (!ctx) throw new Error('useDrone must be used inside <DroneProvider>')
  return ctx
}
