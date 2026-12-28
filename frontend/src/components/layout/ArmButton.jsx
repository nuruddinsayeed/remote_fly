import { useEffect, useRef, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Icon from '../common/Icon'
import styles from './ArmButton.module.css'
import { tr } from '../../i18n'

const CONFIRM_MS = 4000

// Top-bar arm switch. It shows what the flight controller reports: ARMED
// (green, glowing) or DISARMED. A click asks for confirmation and a second
// click within 4 s sends it: arming spins the props, and this corner used to
// hold the emergency button. Locked while a mission runs (the stack arms and
// disarms itself). Disarm is not forced: ArduCopter refuses it in the air.
export default function ArmButton() {
  const { telemetry: t, mission, armDrone, disarmDrone } = useDrone()
  const known = !!t?.state_known
  const armed = !!t?.armed
  const locked = MISSION_ACTIVE.has(mission?.status)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])
  // a pending confirmation does not survive a change of state
  useEffect(() => { setConfirm(false); clearTimeout(timer.current) }, [armed, known, locked])

  const click = async () => {
    if (!known || locked || busy) return
    if (!confirm) {
      setConfirm(true)
      timer.current = setTimeout(() => setConfirm(false), CONFIRM_MS)
      return
    }
    clearTimeout(timer.current)
    setConfirm(false)
    setBusy(true)
    try { await (armed ? disarmDrone() : armDrone()) } catch { /* the toast says why */ }
    setBusy(false)
  }

  const label = !known ? tr('NO LINK')
    : busy ? (armed ? tr('DISARMING…') : tr('ARMING…'))
      : confirm ? (armed ? tr('CONFIRM DISARM') : tr('CONFIRM ARM'))
        : armed ? tr('ARMED') : tr('DISARMED')
  const sub = !known ? null
    : locked ? tr('mission in control')
      : confirm ? tr('click again to send') : armed ? tr('click to disarm') : tr('click to arm')
  const tone = !known ? styles.unknown : confirm ? styles.confirm : armed ? styles.armed : styles.disarmed
  const title = !known ? tr('No fresh heartbeat from the flight controller')
    : locked ? tr('A mission is running: the stack arms and disarms. Use Stop or Emergency Land.')
      : armed ? tr('Armed. Click, then click again within 4 s, to disarm (refused by the FC while flying).')
        : tr('Disarmed. Click, then click again within 4 s, to arm. Keep clear of the props.')

  return (
    <button type="button" onClick={click} disabled={!known || locked || busy}
      className={`${styles.btn} ${tone}`} aria-pressed={armed} aria-busy={busy} title={title}
      data-asking={confirm || busy || undefined}>
      <span className={styles.icon}><Icon name={known ? 'power' : 'nolink'} size={17} strokeWidth={2.4} /></span>
      <span className={styles.text}>
        <strong>{label}</strong>
        {sub && <small>{sub}</small>}
      </span>
      {confirm && <span className={styles.bar} style={{ animationDuration: `${CONFIRM_MS}ms` }} />}
    </button>
  )
}
