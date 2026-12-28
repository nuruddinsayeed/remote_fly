import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { useFlashing } from '../../flash/flasher'
import { MISSION_ACTIVE } from '../../lib/status'
import {
  connectWebSerial, subscribeWebSerial, webSerialState, webSerialUnavailable,
} from '../../lib/webSerial'
import Icon from '../common/Icon'
import styles from './ConnectButton.module.css'
import { tr } from '../../i18n'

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
  const flashing = useFlashing()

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
    if (ws.error && ws.error !== lastErr.current) notify(`${ws.error} ${tr('Back on the radio.')}`, 'warn', 8000)
    lastErr.current = ws.error
  }, [ws.error, notify])

  const sim = !!system?.sim
  const transport = t?.link?.transport ?? null
  const connected = !!t?.connected
  const armed = !!t?.armed
  const locked = armed || MISSION_ACTIVE.has(mission?.status)
  const usbWhy = webSerialUnavailable()

  const [label, sub, tone] = sim ? [tr('SIMULATOR'), tr('no real link'), 'idle']
    : busy || ws.status === 'picking' || ws.status === 'opening' ? [tr('CONNECTING'), tr('please wait'), 'busy']
      : transport === null ? [tr('CONNECT'), tr('not connected'), 'off']
        : transport === 'udp' ? [tr('RADIO'), connected ? tr('connected') : tr('waiting for drone'), connected ? 'on' : 'wait']
          : transport === 'browser' ? ['USB', connected ? tr('this computer') : tr('waiting for board'), connected ? 'on' : 'wait']
            : [tr('WIRE'), connected ? tr('backend port') : tr('waiting for board'), connected ? 'on' : 'wait']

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

  const where = transport === null ? tr('Not connected. Nothing is listening for the drone.')
    : transport === 'udp' ? (connected ? tr('Radio: listening on {at}.', { at: t?.link?.listen || 'UDP' }) : tr('Radio: listening on {at}, nothing has arrived yet.', { at: t?.link?.listen || 'UDP' }))
      : transport === 'browser' ? tr('USB cable on this computer ({device}).', { device: t?.link?.device })
        : tr("Wire on the backend's computer: {device}.", { device: t?.link?.device })

  return (
    <div className={styles.wrap} ref={box}>
      <button type="button" disabled={sim || flashing}
        className={`${styles.btn} ${styles[tone] || ''}`}
        onClick={() => { setError(null); setOpen((v) => !v) }}
        aria-haspopup="dialog" aria-expanded={open}
        title={sim ? tr('The backend is running the simulator.') : tr('Choose how the dashboard reaches the drone')}>
        <Icon name={transport === 'browser' || transport === 'serial' ? 'usb' : transport === 'udp' ? 'radio' : 'plug'}
          size={20} strokeWidth={2.2} />
        <span className={styles.text}>
          <strong>{label}</strong>
          <small>{sub}</small>
        </span>
      </button>

      {open && (
        <div className={styles.pop} role="dialog" aria-label={tr('Connection')}>
          <p className={styles.where}>
            <span className={`${styles.dot} ${connected ? styles.dotOn : ''}`} />{where}
          </p>
          {locked && <p className={styles.note}>{armed ? tr('The drone is armed. Disarm before changing the link.') : tr('A mission is running. Stop it before changing the link.')}</p>}

          <button type="button" className={styles.opt} onClick={useRadio}
            disabled={locked || !!busy || transport === 'udp'}>
            <Icon name="radio" size={18} />
            <span><strong>{tr('Radio (UDP / Wi-Fi)')}</strong>
              <small>{transport === 'udp' ? tr('In use. ') : ''}{tr('The ELRS backpack link the backend listens on.')}</small></span>
          </button>

          <div className={`${styles.opt} ${styles.usb} ${locked || busy || usbWhy ? styles.optOff : ''}`}>
            <Icon name="usb" size={18} />
            <span><strong>{tr('USB cable on this computer')}</strong>
              <small>{usbWhy || tr('Your browser asks which port. Works even when the backend is remote.')}</small>
              {!usbWhy && (
                <span className={styles.usbRow}>
                  <select value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={locked || !!busy}
                    aria-label={tr('Baud rate')} title={tr("Only matters on a USB-to-serial adapter; the flight controller's own USB port ignores it.")}>
                    {BAUDS.map((b) => <option key={b} value={b}>{b} baud</option>)}
                  </select>
                  <button type="button" className={styles.go} onClick={useUsb} disabled={locked || !!busy}>
                    {busy === 'usb' ? tr('Choose a port…') : transport === 'browser' ? tr('Change port') : tr('Choose port')}
                  </button>
                </span>
              )}
            </span>
          </div>

          {transport !== null && (
            <button type="button" className={`${styles.opt} ${styles.off}`} onClick={disconnect}
              disabled={locked || !!busy}>
              <Icon name="x" size={18} />
              <span><strong>{tr('Disconnect')}</strong>
                <small>{tr('Stop talking to the drone until you connect again.')}</small></span>
            </button>
          )}

          {error && <p className={styles.err}>{error}</p>}
        </div>
      )}
    </div>
  )
}
