import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import styles from './LandingBanner.module.css'
import { tr } from '../../i18n'

const CONFIRM_MS = 4000

// Shown while the flight controller is in LAND because of the dashboard's
// emergency landing (telemetry.eland.active).
//  - In the air: "Cancel landing" switches to a mode that holds altitude by
//    itself (LOITER, or ALT_HOLD if LOITER is refused). Two clicks: the first
//    arms it for 4 s. The mission stays stopped; the radio flies it after.
//  - On the ground: ArduCopter will not arm in LAND, so one click switches it
//    back (previous mode or STABILIZE). It can also be hidden.
export default function LandingBanner() {
  const { telemetry: t, cancelLanding } = useDrone()
  const e = t?.eland
  const armed = !!t?.armed
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState(null) // the eland.since that was hidden
  const ref = useRef(null)
  const timer = useRef(null)

  const show = !!e?.active && !(!armed && hidden != null && hidden === e.since)

  // the views' sticky columns sit below the banner: publish its height
  useLayoutEffect(() => {
    const root = document.documentElement
    const el = ref.current
    if (!show || !el) {
      root.style.setProperty('--banner-h', '0px')
      return undefined
    }
    const set = () => root.style.setProperty('--banner-h', `${el.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => { ro.disconnect(); root.style.setProperty('--banner-h', '0px') }
  }, [show])

  // a pending confirmation does not survive a change of situation
  useEffect(() => { setConfirming(false); clearTimeout(timer.current) }, [armed, e?.active])
  useEffect(() => () => clearTimeout(timer.current), [])

  if (!show) return null
  const target = e.cancel_target || (armed ? 'LOITER' : 'STABILIZE')

  const send = async () => {
    setConfirming(false)
    clearTimeout(timer.current)
    setBusy(true)
    try { await cancelLanding() } catch { /* toast already shown */ }
    setBusy(false)
  }
  const click = () => {
    if (busy) return
    if (!armed || confirming) { send(); return }
    setConfirming(true)
    timer.current = setTimeout(() => setConfirming(false), CONFIRM_MS)
  }

  const holds = target === 'ALT_HOLD' ? tr('holds altitude') : tr('holds position and altitude')
  return (
    <div ref={ref} className={`${styles.banner} ${armed ? styles.air : styles.ground}`} role="alert">
      <span className={styles.icon}><Icon name={armed ? 'land' : 'warn'} size={20} strokeWidth={2.2} /></span>
      <div className={styles.text}>
        <strong className={styles.title}>{armed ? tr('Emergency landing') : tr('On the ground, still in LAND')}</strong>
        <span className={styles.detail}>
          {armed
            ? (confirming
              ? tr('{target} {holds} and takes the radio sticks. Centre the throttle stick, then confirm.', { target, holds })
              : tr('The drone is descending in LAND. The mission is stopped.'))
            : tr('The drone is disarmed. LAND blocks arming: switch the mode back here or with the radio’s mode switch.')}
        </span>
      </div>
      <div className={styles.actions}>
        <button type="button" className={`${styles.cancel} ${confirming ? styles.confirming : ''}`}
          onClick={click} disabled={busy}
          title={armed ? tr('Switches the flight controller from LAND to {target}; ALT_HOLD if {target} is refused', { target }) : tr('Switches the flight controller from LAND to {target}', { target })}>
          {busy ? tr('Switching…')
            : armed ? (confirming ? tr('Confirm: switch to {target}', { target }) : tr('Cancel landing'))
              : tr('Switch to {target}', { target })}
        </button>
        {!armed && (
          <button type="button" className={styles.hide} onClick={() => setHidden(e.since)}
            aria-label={tr('Hide this message')} title={tr('Hide (the flight controller stays in LAND)')}>
            <Icon name="x" size={16} />
          </button>
        )}
      </div>
    </div>
  )
}
