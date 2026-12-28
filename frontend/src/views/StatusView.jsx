import { useEffect, useRef, useState } from 'react'
import { useDrone } from '../context/DroneContext'
import Button from '../components/common/Button'
import Icon from '../components/common/Icon'
import Panel from '../components/common/Panel'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import FloatingLog from '../components/mission/FloatingLog'
import MissionLog from '../components/mission/MissionLog'
import AtAGlance from '../components/status/AtAGlance'
import FlightDisplay from '../components/status/FlightDisplay'
import LiveDrone from '../components/status/LiveDrone'
import SensorGrid from '../components/status/SensorGrid'
import VehicleInfo from '../components/status/VehicleInfo'
import s from '../components/status/Status.module.css'
import { liveAttitude } from '../lib/liveAttitude'
import styles from './Views.module.css'
import { tr } from '../i18n'

// The drone at a glance, before and during a flight: how it is sitting or
// flying right now, what its sensors report, power, link and position, and
// the log. Apart from the emergency button, which every view carries, nothing
// on this page sends anything to the drone.

const FRONT_KEY = 'rf.status.front'

// The heading the view faces, kept between visits. "Reset front" turns the
// view so the drone's nose points away from you, the way Betaflight's
// "Reset Z axis" does; it changes the picture only.
function useFront () {
  const [front, setFront] = useState(() => {
    const v = Number(localStorage.getItem(FRONT_KEY))
    return Number.isFinite(v) ? v : 0
  })
  useEffect(() => { localStorage.setItem(FRONT_KEY, String(front)) }, [front])
  return [front, setFront]
}

function Attitude ({ t }) {
  const [front, setFront] = useFront()
  const a = t?.attitude
  const has = a?.roll_deg != null
  const yaw = t?.heading_deg ?? a?.yaw_deg
  const age = t?.ages?.attitude
  const stale = has && age != null && age > 2
  const off = Math.round(((front % 360) + 360) % 360)
  const attitude = has ? { ...a, yaw_deg: yaw } : null
  const dim = !has || !t?.connected

  return (
    <Panel title={tr('Attitude')} icon="drone" className={s.attitude}
      actions={(
        <span className={s.front}>
          <span className={s.offset}>{tr('front {deg}°', { deg: off })}</span>
          {off !== 0 && (
            <button type="button" className={s.iconBtn} onClick={() => setFront(0)}
              title={tr('Back to north away from you')} aria-label={tr('Back to north away from you')}>
              <Icon name="undo" size={14} />
            </button>
          )}
          <Button size="sm" variant="secondary" icon="refresh" disabled={yaw == null}
            onClick={() => setFront(Math.round(liveAttitude()?.yaw_deg ?? yaw))}
            title={tr("Turn the view so the drone's nose points away from you. Only the picture changes.")}>
            {tr('Reset front')}
          </Button>
        </span>
      )}>
      <div className={s.stage}>
        <div className={s.view}>
          <div className={s.scene}>
            <LiveDrone attitude={attitude} view={front} armed={!!t?.armed} dim={dim} />
            {t?.armed ? <span className={`${s.badge} ${s.badgeArmed}`}><Icon name="fan" size={13} /> {tr('Armed')}</span>
              : stale ? <span className={`${s.badge} ${s.badgeWarn}`}>{tr('{s} s old', { s: Math.round(age) })}</span>
                : !has ? <span className={s.badge}>{t?.connected ? tr('Waiting for attitude') : tr('No drone')}</span> : null}
          </div>
          <AtAGlance t={t} dim={!t?.connected} />
        </div>
        <FlightDisplay attitude={attitude} dim={dim} speed={t?.speed?.ground_mps} climb={t?.speed?.vertical_mps}
          height={t?.altitude?.rangefinder_m ?? t?.altitude?.relative_m} />
      </div>
    </Panel>
  )
}

export default function StatusView () {
  const { telemetry: t, wsUp } = useDrone()
  const log = useRef(null)
  return (
    <div className={styles.status}>
      <div className={styles.stCol}>
        <Attitude t={t} />
        <SensorGrid t={t} />
      </div>
      {/* in a low window the column grows, instead of the log covering what is above it */}
      <div className={`${styles.stCol} ${styles.stSide}`} {...(__AUTOFLIGHT__ ? {} : { style: { minHeight: 'max-content' } })}>
        <div className={styles.elandBig}><EmergencyLandButton /></div>
        <VehicleInfo t={t} wsUp={wsUp} />
        <div ref={log} className={styles.stLog}><MissionLog /></div>
      </div>
      <FloatingLog of={log} />
    </div>
  )
}
