import { useEffect, useState } from 'react'
import { useDrone } from '../context/DroneContext'
import Button from '../components/common/Button'
import Icon from '../components/common/Icon'
import Panel from '../components/common/Panel'
import Compass from '../components/flight/Compass'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import MissionLog from '../components/mission/MissionLog'
import LiveQuad from '../components/status/LiveQuad'
import SensorGrid from '../components/status/SensorGrid'
import VehicleInfo from '../components/status/VehicleInfo'
import s from '../components/status/Status.module.css'
import { liveAttitude, useLiveAttitude } from '../lib/liveAttitude'
import styles from './Views.module.css'
import { tr } from '../i18n'

// The drone at a glance, before and during a flight: how it is sitting or
// flying right now, what its sensors report, power, link and position, and
// the log. Apart from the emergency button, which every view carries, nothing
// on this page sends anything to the drone.

const FRONT_KEY = 'rf.status.front'
const deg = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d)}°`)
const hdg = (v) => (v == null ? '—' : `${String(Math.round(((v % 360) + 360) % 360) % 360).padStart(3, '0')}°`)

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

// The numbers change at a pace that can be read, the dial at one that looks
// like turning. Each re-renders by itself, not the panel around it.
function Readout ({ fallback }) {
  const a = useLiveAttitude(fallback, 10)
  return (
    <dl className={s.readout} aria-label={tr('Attitude')}>
      <dt>{tr('Heading')}</dt><dd className="mono">{hdg(a?.yaw_deg)}</dd>
      <dt>{tr('Pitch')}</dt><dd className="mono">{deg(a?.pitch_deg)}</dd>
      <dt>{tr('Roll')}</dt><dd className="mono">{deg(a?.roll_deg)}</dd>
    </dl>
  )
}

function Dial ({ fallback }) {
  const a = useLiveAttitude(fallback, 30)
  return <div className={s.dial}><Compass heading={a?.yaw_deg} size={92} live /></div>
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
        <LiveQuad attitude={attitude} view={front}
          armed={!!t?.armed} dim={!has || !t?.connected} />
        <Readout fallback={attitude} />
        <Dial fallback={attitude} />
        {t?.armed ? <span className={`${s.badge} ${s.badgeArmed}`}><Icon name="fan" size={13} /> {tr('Armed')}</span>
          : stale ? <span className={`${s.badge} ${s.badgeWarn}`}>{tr('{s} s old', { s: Math.round(age) })}</span>
            : !has ? <span className={s.badge}>{t?.connected ? tr('Waiting for attitude') : tr('No drone')}</span> : null}
      </div>
    </Panel>
  )
}

export default function StatusView () {
  const { telemetry: t, wsUp } = useDrone()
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
        <div className={styles.stLog}><MissionLog /></div>
      </div>
    </div>
  )
}
