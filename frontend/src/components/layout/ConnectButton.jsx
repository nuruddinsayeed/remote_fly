import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import {
  connectWebSerial, subscribeWebSerial, webSerialState, webSerialUnavailable,
} from '../../lib/webSerial'
import Icon from '../common/Icon'
import styles from './ConnectButton.module.css'

const BAUDS = [57600, 115200, 230400, 460800, 921600]

/**
 * How the dashboard reaches the drone, from the top bar.
 *
 * The radio (UDP) is what the backend starts on, so the drone turns up by
 * itself with nothing clicked. From here the operator can disconnect, go back
 * to the radio, or plug a USB cable into THIS computer: the browser shows its
 * own port picker and relays the port to the backend (see lib/webSerial.js),
 * so it works even when the backend runs on another machine.
 * Setup > Connection still offers the backend's own serial ports.
 */
export default function ConnectButton() {
  const { telemetry: t, mission, system, notify } = useDrone()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(null)        // null | 'udp' | 'usb' | 'off'
  const [error, setError] = useState(null)
  const [baud, setBaud] = useState(115200)
  const [ws, setWs] = useState(webSerialState())
  const box = useRef(null)

  useEffect(() => subscribeWebSerial(setWs), [])
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  // a USB link that dropped by itself says why
  const lastErr = useRef(null)
  useEffect(() => {
    if (ws.error && ws.error !== lastErr.current) notify(`${ws.error} Back on the radio.`, 'warn', 8000)
    lastErr.current = ws.error
  }, [ws.error, notify])

  const sim = !!system?.sim
  const transport = t?.link?.transport ?? null
  const connected = !!t?.connected
  const armed = !!t?.armed
  const locked = armed || MISSION_ACTIVE.has(mission?.status)
  const usbWhy = webSerialUnavailable()

  const [label, sub, tone] = sim ? ['SIMULATOR', 'no real link', 'idle']
    : busy || ws.status === 'picking' || ws.status === 'opening' ? ['CONNECTING', 'please wait', 'busy']
      : transport === null ? ['CONNECT', 'not connected', 'off']
        : transport === 'udp' ? ['RADIO', connected ? 'connected' : 'waiting for drone', connected ? 'on' : 'wait']
          : transport === 'browser' ? ['USB', connected ? 'this computer' : 'waiting for board', connected ? 'on' : 'wait']
            : ['WIRE', connected ? 'backend port' : 'waiting for board', connected ? 'on' : 'wait']

  const run = async (kind, fn) => {
    setBusy(kind); setError(null)
    try {
      await fn()
      setOpen(false)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(null)
    }
  }

  const useRadio = () => run('udp', () => api.linkUdp())
  const useUsb = () => run('usb', () => connectWebSerial(baud))
  const disconnect = () => run('off', () => api.linkDisconnect())

  const where = transport === null ? 'Not connected. Nothing is listening for the drone.'
    : transport === 'udp' ? `Radio: listening on ${t?.link?.listen || 'UDP'}${connected ? '' : ', nothing has arrived yet'}.`
      : transport === 'browser' ? `USB cable on this computer (${t?.link?.device}).`
        : `Wire on the backend's computer: ${t?.link?.device}.`

  return (
    <div className={styles.wrap} ref={box}>
      <button type="button" disabled={sim}
        className={`${styles.btn} ${styles[tone] || ''}`}
        onClick={() => { setError(null); setOpen((v) => !v) }}
        aria-haspopup="dialog" aria-expanded={open}
        title={sim ? 'The backend is running the simulator.' : 'Choose how the dashboard reaches the drone'}>
        <Icon name={transport === 'browser' || transport === 'serial' ? 'usb' : transport === 'udp' ? 'radio' : 'link'}
          size={16} strokeWidth={2.2} />
        <span className={styles.text}>
          <strong>{label}</strong>
          <small>{sub}</small>
        </span>
      </button>

      {open && (
        <div className={styles.pop} role="dialog" aria-label="Connection">
          <p className={styles.where}>
            <span className={`${styles.dot} ${connected ? styles.dotOn : ''}`} />{where}
          </p>
          {locked && <p className={styles.note}>{armed ? 'The drone is armed. Disarm before changing the link.' : 'A mission is running. Stop it before changing the link.'}</p>}

          <button type="button" className={styles.opt} onClick={useRadio}
            disabled={locked || !!busy || transport === 'udp'}>
            <Icon name="radio" size={18} />
            <span><strong>Radio (UDP / Wi-Fi)</strong>
              <small>{transport === 'udp' ? 'In use. ' : ''}The ELRS backpack link the backend listens on.</small></span>
          </button>

          <div className={`${styles.opt} ${styles.usb} ${locked || busy || usbWhy ? styles.optOff : ''}`}>
            <Icon name="usb" size={18} />
            <span><strong>USB cable on this computer</strong>
              <small>{usbWhy || 'Your browser asks which port. Works even when the backend is remote.'}</small>
              {!usbWhy && (
                <span className={styles.usbRow}>
                  <select value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={locked || !!busy}
                    aria-label="Baud rate" title="Only matters on a USB-to-serial adapter; the flight controller's own USB port ignores it.">
                    {BAUDS.map((b) => <option key={b} value={b}>{b} baud</option>)}
                  </select>
                  <button type="button" className={styles.go} onClick={useUsb} disabled={locked || !!busy}>
                    {busy === 'usb' ? 'Choose a port…' : transport === 'browser' ? 'Change port' : 'Choose port'}
                  </button>
                </span>
              )}
            </span>
          </div>

          {transport !== null && (
            <button type="button" className={`${styles.opt} ${styles.off}`} onClick={disconnect}
              disabled={locked || !!busy}>
              <Icon name="x" size={18} />
              <span><strong>Disconnect</strong>
                <small>Stop talking to the drone until you connect again.</small></span>
            </button>
          )}

          {error && <p className={styles.err}>{error}</p>}
        </div>
      )}
    </div>
  )
}
