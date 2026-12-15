import { useEffect, useRef, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import { noLinkIdle, onGroundIdle } from '../../lib/status'
import Icon from '../common/Icon'
import styles from './EmergencyLandButton.module.css'
import { tr } from '../../i18n'

// One press sends LAND straight to the flight controller (POST
// /api/emergency/land). It never goes through the LLM or the planner, and it
// works whatever the mission is doing. It does not ask "are you sure?".
// It is disabled while the flight controller reports (fresh heartbeat) that it
// is disarmed and no mission is running: there is nothing to land, and the
// backend would send nothing. With a stale link it stays enabled.
// nav: the short form in the bottom bar on narrow screens.
export default function EmergencyLandButton({ compact = false, nav = false }) {
  const { emergencyLand, telemetry, mission } = useDrone()
  const [state, setState] = useState('idle') // idle | sending | sent | skipped | failed
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const idle = onGroundIdle(telemetry, mission)
  // no link and nothing flying: calm look, still pressable
  const quiet = !idle && noLinkIdle(telemetry, mission) && state === 'idle'

  const press = async () => {
    clearTimeout(timer.current)
    setState('sending')
    let next = 'failed'
    try {
      const r = await emergencyLand()
      next = r.skipped ? 'skipped' : r.confirmed ? 'sent' : 'failed'
    } catch {
      next = 'failed'
    }
    setState(next)
    timer.current = setTimeout(() => setState('idle'), next === 'skipped' ? 3500 : 6000)
  }

  // 'sent' only bridges the gap until the heartbeat shows LAND; from then on
  // the label follows the telemetry, so a cancelled landing reads normal again
  const mode = telemetry?.mode
  useEffect(() => {
    if (state === 'sent' && mode === tr('LAND')) { clearTimeout(timer.current); setState('idle') }
  }, [state, mode])

  // LANDING only while the drone is armed: a disarmed FC left in LAND is on
  // the ground, and the banner under the top bar offers to switch it back.
  const landing = !!telemetry?.armed && mode === tr('LAND')
  const label = state === 'sending' ? tr('SENDING LAND…')
    : state === 'failed' ? tr('NOT CONFIRMED: USE RADIO')
      : state === 'skipped' ? tr('ON THE GROUND')
        : landing ? tr('LANDING')
          : state === 'sent' ? tr('LAND SENT')
            : tr('EMERGENCY LAND')
  const short = state === 'sending' ? '…' : state === 'failed' ? tr('RADIO!') : landing ? tr('LANDING') : tr('LAND')
  const disabled = idle || state === 'sending'

  return (
    <button
      type="button"
      onClick={press}
      disabled={disabled}
      className={`${styles.btn} ${compact ? styles.compact : ''} ${nav ? styles.nav : ''} ${idle ? styles.off : ''} ${quiet ? styles.quiet : ''} ${state === 'failed' ? styles.failed : ''} ${landing ? styles.landing : ''}`}
      aria-label={idle ? tr('Emergency landing (disabled: the drone is disarmed on the ground)') : tr('Emergency landing: sends LAND directly to the flight controller')}
      title={idle
        ? tr('The drone is disarmed on the ground and no mission is running: nothing to land.')
        : tr('Sends LAND directly to the flight controller. No LLM involved.')}
    >
      <Icon name="land" size={nav ? 18 : compact ? 18 : 22} strokeWidth={2.4} />
      <span className={styles.text}>
        <span>{nav ? short : label}</span>
        {!nav && !compact && idle && <small>{tr('drone disarmed: nothing to land')}</small>}
        {!nav && !compact && quiet && <small>{tr('no link to the drone')}</small>}
      </span>
    </button>
  )
}
