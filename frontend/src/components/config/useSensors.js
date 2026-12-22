import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { tr } from '../../i18n'

// The live IMU and compass readings, and the history behind the traces.
//
// The readings cost bandwidth on an ELRS link, so the flight controller only
// sends them while a page has asked. This hook is that asking: it turns the
// stream on when a calibration page mounts and off when it leaves, and keeps
// a rolling window of what has arrived. Telemetry comes over the socket at
// about 5 Hz, so a window of 150 is around half a minute of trace.
//
// Which instances exist is not configuration to look up: the board simply
// does not send a message for an instance it has no sensor for, so the keys
// that turn up *are* the answer.

const WINDOW = 150

export function useSensors (active, hz = 10) {
  const { telemetry, notify } = useDrone()
  const [, tick] = useState(0)
  // instance -> {acc: [[x,y,z], …], gyro: […], mag: […]}
  const hist = useRef({})
  const lastT = useRef({})

  useEffect(() => {
    if (!active) return undefined
    let gone = false
    api.sensorStream(true, hz).catch((e) => {
      if (!gone) notify(tr('Sensor readings: {message}', { message: e.message }), 'warn', 7000)
    })
    return () => {
      gone = true
      // the board keeps streaming until it is told otherwise, so give the
      // bandwidth back even though the page is already on its way out
      api.sensorStream(false).catch(() => {})
      hist.current = {}
      lastT.current = {}
    }
  }, [active, hz, notify])

  // fold each new telemetry frame into the history
  const imu = telemetry?.imu
  const mag = telemetry?.mag
  useEffect(() => {
    if (!active) return
    let moved = false
    const push = (key, kind, v) => {
      const h = hist.current[key] || (hist.current[key] = { acc: [], gyro: [], mag: [] })
      h[kind] = h[kind].concat([v]).slice(-WINDOW)
      moved = true
    }
    for (const [i, r] of Object.entries(imu || {})) {
      if (r?.t && lastT.current[`a${i}`] === r.t) continue
      lastT.current[`a${i}`] = r?.t
      if (r?.acc) push(i, 'acc', r.acc)
      if (r?.gyro) push(i, 'gyro', r.gyro)
    }
    for (const [i, r] of Object.entries(mag || {})) {
      if (r?.t && lastT.current[`m${i}`] === r.t) continue
      lastT.current[`m${i}`] = r?.t
      if (r?.field) push(i, 'mag', r.field)
    }
    if (moved) tick((n) => n + 1)
  }, [imu, mag, active])

  const imuIds = Object.keys(imu || {}).sort()
  const magIds = Object.keys(mag || {}).sort()
  return {
    imuIds,
    magIds,
    // a fresh object each render: the arrays inside only change identity when
    // something was appended, but a consumer memoising on `history` has to
    // see a new reference or it will score the first, empty reading for ever
    history: { ...hist.current },
    // true once anything has arrived, so a page can tell "not asked yet" from
    // "asked, and the board is not answering"
    live: imuIds.length > 0 || magIds.length > 0,
  }
}

/**
 * The calibration conversation, polled while one is running.
 *
 * It rides in telemetry too, but a calibration is a short, focused exchange
 * and the page wants it promptly; polling the one endpoint keeps it in step
 * with the board rather than with the telemetry tick.
 */
export function useCalibration (watch) {
  const [cal, setCal] = useState(null)
  const timer = useRef(null)

  useEffect(() => {
    if (!watch) { setCal(null); return undefined }
    let gone = false
    const poll = async () => {
      try {
        const c = await api.calibration()
        if (!gone) setCal(c)
      } catch { /* a dropped poll is not worth a toast */ }
      if (!gone) timer.current = setTimeout(poll, 400)
    }
    poll()
    return () => { gone = true; clearTimeout(timer.current) }
  }, [watch])

  return [cal, setCal]
}
