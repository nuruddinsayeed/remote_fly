import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Icon from '../common/Icon'
import styles from './RebootButton.module.css'
import { tr } from '../../i18n'

const CONFIRM_MS = 4000
const BACK_BY_S = 30        // how long to wait for the board before giving up

/**
 * Restart the flight controller from the top bar.
 *
 * A good share of ArduPilot's parameters are read once at startup and do
 * nothing at all until the board restarts -- the notch filters, the ESC
 * protocol, the reversed-motor mask, everything the parameter list marks
 * REBOOT. Writing one and flying on is a common way to spend an afternoon
 * wondering why nothing changed, so the restart belongs where it can be
 * reached, next to the arm switch.
 *
 * It takes two clicks, like arming, and is refused while armed or while a
 * mission is running. The board never acknowledges the command -- it is gone
 * before an ack could be sent -- so this watches for the heartbeat to drop
 * and come back instead of waiting for an answer.
 */
export default function RebootButton() {
  const { telemetry: t, mission, notify } = useDrone()
  const connected = !!t?.connected
  const armed = !!t?.armed
  const locked = MISSION_ACTIVE.has(mission?.status)
  const [confirm, setConfirm] = useState(false)
  const [phase, setPhase] = useState(null)   // null | 'going' | 'waiting'
  const timer = useRef(null)
  const since = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => { setConfirm(false); clearTimeout(timer.current) }, [armed, locked])

  // the board is back when a heartbeat returns after the link dropped
  useEffect(() => {
    if (phase !== 'waiting') return undefined
    if (connected && Date.now() - since.current > 2500) {
      setPhase(null)
      notify(tr('The flight controller is back up. Its parameters are being loaded again.'), 'ok', 9000)
      return undefined
    }
    const id = setTimeout(() => {
      if (Date.now() - since.current > BACK_BY_S * 1000) {
        setPhase(null)
        notify(tr('No heartbeat {s} s after the reboot. Check power and the radio.', { s: BACK_BY_S }),
          'error', 12000)
      }
    }, 1000)
    return () => clearTimeout(id)
  }, [phase, connected, notify])

  const click = async () => {
    if (armed || locked || phase) return
    if (!confirm) {
      setConfirm(true)
      timer.current = setTimeout(() => setConfirm(false), CONFIRM_MS)
      return
    }
    clearTimeout(timer.current)
    setConfirm(false)
    setPhase('going')
    try {
      await api.reboot()
      since.current = Date.now()
      setPhase('waiting')
      notify(tr('Rebooting. The link drops for a few seconds.'), 'warn', 7000)
    } catch (e) {
      setPhase(null)
      notify(e.message, 'error', 10000)
    }
  }

  const disabled = armed || locked || !!phase
  const label = phase === 'waiting' ? tr('REBOOTING') : confirm ? tr('CONFIRM') : tr('REBOOT')
  const sub = armed ? tr('disarm first')
    : locked ? tr('mission running')
      : phase === 'waiting' ? tr('waiting for the board')
        : confirm ? tr('click again') : tr('flight controller')
  const title = armed ? tr('Armed. Disarm before rebooting the flight controller.')
    : locked ? tr('A mission is running. Stop it first.')
      : tr('Restart the flight controller, so parameters marked REBOOT take effect. ')
        + tr('Click, then click again within 4 s.')

  return (
    <button type="button" onClick={click} disabled={disabled} title={title} data-asking={confirm || undefined}
      className={`${styles.btn} ${confirm ? styles.confirm : ''} ${phase ? styles.busy : ''}`}>
      <Icon name="refresh" size={18} strokeWidth={2.2} />
      <span className={styles.text}>
        <strong>{label}</strong>
        <small>{sub}</small>
      </span>
    </button>
  )
}
