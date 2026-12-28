import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import styles from './RebootButton.module.css'
import { tr } from '../../i18n'

const CONFIRM_MS = 4000
const BACK_BY_S = 30        // how long to wait for the board before giving up
const ON_ITS_WAY_MS = 4000  // without a cable, what comes this early was sent before the restart

/**
 * RebootButton.jsx for the version without a backend. The reasons for it and
 * its two clicks are written down there. What differs is how the board is seen
 * to be back: over USB it can be away for less than two seconds, so this goes
 * by the link having dropped and returned, not by the time that took.
 */
export default function RebootButton () {
  const { telemetry: t, notify } = useDrone()
  const connected = !!t?.connected
  const armed = !!t?.armed
  const cable = t?.link?.transport === 'browser'
  const radio = t?.link?.transport === 'udp'
  const [confirm, setConfirm] = useState(false)
  const [phase, setPhase] = useState(null)   // null | 'going' | 'waiting'
  const timer = useRef(null)
  const since = useRef(0)
  const dropped = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => { setConfirm(false); clearTimeout(timer.current) }, [armed])

  useEffect(() => {
    if (!phase) return undefined
    if (!connected) dropped.current = true
    const over = () => {
      setPhase(null)
      if (connected) notify(tr('The flight controller is back up. Its parameters are being loaded again.'), 'ok', 9000)
      else if (cable) notify(tr('No heartbeat {s} s after the reboot. Check the USB cable, or choose the port again.', { s: BACK_BY_S }), 'error', 12000)
      else if (radio) notify(tr('No heartbeat {s} s after the reboot. Check power and the radio.', { s: BACK_BY_S }), 'error', 12000)
      else notify(tr('No heartbeat {s} s after the reboot. Is the board still on?', { s: BACK_BY_S }), 'error', 12000)
    }
    if (phase !== 'waiting') return undefined
    const back = connected && dropped.current
    const left = since.current + (back ? (cable ? 0 : ON_ITS_WAY_MS) : BACK_BY_S * 1000) - Date.now()
    if (back && left <= 0) { over(); return undefined }
    const id = setTimeout(over, left)
    return () => clearTimeout(id)
  }, [phase, connected, cable, radio, notify])

  const click = async () => {
    if (armed || phase) return
    if (!confirm) {
      setConfirm(true)
      timer.current = setTimeout(() => setConfirm(false), CONFIRM_MS)
      return
    }
    clearTimeout(timer.current)
    setConfirm(false)
    dropped.current = false
    since.current = Date.now()
    setPhase('going')
    try {
      await api.reboot()
      setPhase('waiting')
      notify(tr('Rebooting. The link drops for a few seconds.'), 'warn', 7000)
    } catch (e) {
      setPhase(null)
      notify(e.message, 'error', 10000)
    }
  }

  const label = phase === 'waiting' ? tr('REBOOTING') : confirm ? tr('CONFIRM') : tr('REBOOT')
  const sub = armed ? tr('disarm first')
    : phase === 'waiting' ? tr('waiting for the board')
      : confirm ? tr('click again') : tr('flight controller')
  const title = armed ? tr('Armed. Disarm before rebooting the flight controller.')
    : tr('Restart the flight controller, so parameters marked REBOOT take effect. ')
      + tr('Click, then click again within 4 s.')

  return (
    <button type="button" onClick={click} disabled={armed || !!phase} title={title} data-asking={confirm || undefined}
      className={`${styles.btn} ${confirm ? styles.confirm : ''} ${phase ? styles.busy : ''}`}>
      <Icon name="refresh" size={16} strokeWidth={2.2} />
      <span className={styles.text}>
        <strong>{label}</strong>
        <small>{sub}</small>
      </span>
    </button>
  )
}
