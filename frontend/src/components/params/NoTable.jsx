import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import Icon from '../common/Icon'
import styles from './Params.module.css'
import { tr } from '../../i18n'
import { trb } from '../../i18n/backend'

/**
 * In place of the parameters while they are not there.
 *
 * They are loaded by themselves when a drone connects, so this says what that
 * is waiting for. The button is for when nothing more happens by itself: the
 * load was stopped or went wrong, or the drone is in the air.
 */
export default function NoTable () {
  const { telemetry: t, mission, paramRead: p, notify } = useDrone()
  // they are there, and the page is just about to get them
  if (p?.received && p.status !== 'reading') return null
  const flying = MISSION_ACTIVE.has(mission?.status)
  const coming = p?.status === 'reading' || (!!p?.due && !t?.armed)
  const text = !t?.connected ? tr('The parameters are loaded by themselves as soon as a drone is connected.')
    : flying ? tr('A mission is flying on this link. Parameters are read and written between flights.')
      : coming ? tr('The parameters are being loaded from the drone.')
        : p?.due ? tr('The drone is armed. Its parameters are loaded as soon as it is disarmed.')
          : p?.status === 'failed' ? tr('The parameters could not be loaded: {why}', { why: trb(p.phase) })
            : tr('The parameters have not been loaded.')

  const read = async () => {
    try { await api.readParams() } catch (e) { notify(e.message, 'error', 9000) }
  }

  return (
    <div className={styles.empty}>
      <Icon name="sliders" size={28} />
      <p>{text}</p>
      {t?.connected && !flying && !coming && (
        <Button variant="primary" icon="refresh" onClick={read}>{tr('Read from the drone')}</Button>
      )}
    </div>
  )
}
