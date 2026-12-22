import { useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Icon from '../common/Icon'
import styles from './Params.module.css'
import { tr } from '../../i18n'
import { trb } from '../../i18n/backend'

/**
 * The table in hand no longer matches the aircraft.
 *
 * Two things cause it, and both are invisible without being told. Writing an
 * enable-style parameter -- INS_HNTC2_ENABLE, a second battery monitor, a
 * rangefinder type -- makes ArduPilot grow a whole subtree of parameters that
 * did not exist a moment ago, or take one away; the list on screen then has
 * holes in it, or rows for parameters the aircraft no longer has. Rebooting
 * does the same, since the firmware comes back having rebuilt its tree.
 *
 * Nothing in the MAVLink protocol announces either. What does change is the
 * parameter count, which rides along on every PARAM_VALUE, so the backend
 * checks it after any write that could have moved it and marks the table
 * stale. This is that mark, in both places the table is used.
 */
export default function StaleBanner() {
  const { paramRead, telemetry, notify } = useDrone()
  const [busy, setBusy] = useState(false)
  if (paramRead?.status !== 'stale') return null

  const read = async () => {
    setBusy(true)
    try { await api.readParams() } catch (e) { notify(e.message, 'error', 9000) }
    setBusy(false)
  }

  return (
    <div className={styles.stale} role="status">
      <Icon name="warn" size={17} />
      <div>
        <strong>{tr('The parameter list is out of date.')}</strong>
        <p>
          {tr('{v} Read it again so the values and the list of parameters both match the flight controller.', { v: trb(paramRead?.phase) || tr('The aircraft has a different set of parameters than the one on screen.') })}
        </p>
      </div>
      <Button variant="primary" icon="refresh" loading={busy}
        disabled={!telemetry?.connected} onClick={read}>{tr('Re-read')}</Button>
    </div>
  )
}
