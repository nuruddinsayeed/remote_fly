import Icon from '../common/Icon'
import Panel from '../common/Panel'
import s from './Status.module.css'
import { tr } from '../../i18n'

// What the flight controller says about each of its sensors, from the three
// bitmasks in SYS_STATUS (the backend names them; see SYS_SENSORS in
// mavlink_link.py): whether the board has it, uses it, and finds it working.
// Nothing here is guessed from other telemetry: a sensor the board does not
// report is shown as not fitted, in grey.

const SENSORS = [
  { k: 'gyro', label: 'Gyro', icon: 'gyro' },
  { k: 'accel', label: 'Accelerometer', icon: 'accel' },
  { k: 'mag', label: 'Compass', icon: 'compass' },
  { k: 'baro', label: 'Barometer', icon: 'baro' },
  { k: 'gps', label: 'GPS', icon: 'gps' },
  { k: 'flow', label: 'Optical flow', icon: 'eye' },
  { k: 'vision', label: 'External vision', sub: 'VIO', icon: 'scan' },
  { k: 'rangefinder', label: 'Rangefinder', icon: 'ruler' },
]

const SYSTEMS = [
  { k: 'ahrs', label: 'AHRS', icon: 'horizon' },
  { k: 'rc', label: 'RC receiver', icon: 'radio' },
  { k: 'battery', label: 'Battery monitor', icon: 'battery' },
  { k: 'motors', label: 'Motor outputs', icon: 'fan' },
  { k: 'logging', label: 'Logging', icon: 'log' },
  { k: 'prearm', label: 'Pre-arm checks', icon: 'shield' },
]

function stateOf (k, f, t) {
  if (!f) return { tone: 'none', text: tr('No data') }
  if (!f.present) return { tone: 'absent', text: tr('Not fitted') }
  if (!f.enabled) return { tone: 'off', text: tr('Disabled') }
  if (k === 'prearm') return f.healthy ? { tone: 'ok', text: tr('Passing') } : { tone: 'bad', text: tr('Failing') }
  if (f.healthy) return { tone: 'ok', text: tr('Healthy') }
  // ArduPilot calls a GPS healthy only with a 3D fix: indoors that is normal
  if (k === 'gps' && (t?.gps?.fix_type ?? 0) < 3) return { tone: 'warn', text: tr('No 3D fix') }
  return { tone: 'bad', text: tr('Unhealthy') }
}

function detailOf (k, t) {
  if (!t) return null
  if (k === 'mag' && t.heading_deg != null) return `${String(Math.round(t.heading_deg) % 360).padStart(3, '0')}°`
  // without a 3D fix the state line already says so: just the satellites
  if (k === 'gps' && t.gps) {
    const sats = tr('{n} sats', { n: t.gps.satellites ?? '—' })
    return (t.gps.fix_type ?? 0) < 3 || !t.gps.fix_label ? sats : `${tr(t.gps.fix_label)} · ${sats}`
  }
  if (k === 'rangefinder' && t.altitude?.rangefinder_m != null) return `${t.altitude.rangefinder_m.toFixed(2)} m`
  return null
}

const yn = (v) => (v ? tr('yes') : tr('no'))
const why = (f) => (f ? tr('present {a} · enabled {b} · healthy {c}', { a: yn(f.present), b: yn(f.enabled), c: yn(f.healthy) }) : tr('no SYS_STATUS yet'))

export default function SensorGrid ({ t }) {
  const flags = t?.sensors
  const age = t?.ages?.sys
  const stale = flags && age != null && age > 5
  // the reason a failing pre-arm check gives, if the board has said it
  const prearm = [...(t?.statustext || [])].reverse().find((m) => /^PreArm:/i.test(m.text))
  const note = !t?.connected ? tr('No drone connected: these are the last states it reported.')
    : !flags ? tr("Waiting for the flight controller's sensor report (SYS_STATUS, once a second).")
      : stale ? tr('Last report {s} s ago. A running mission turns SYS_STATUS off to keep the radio link free.', { s: Math.round(age) })
        : null

  return (
    <Panel title={tr('Sensors')} icon="gyro" className={stale || !t?.connected ? s.staleSensors : ''}>
      {note && <p className={s.note}><Icon name="info" size={14} /> {note}</p>}
      <div className={s.sensors}>
        {SENSORS.map(({ k, label, sub, icon }) => {
          const f = flags?.[k]
          const st = stateOf(k, f, t)
          const d = st.tone === 'ok' || st.tone === 'warn' ? detailOf(k, t) : null
          return (
            <div key={k} className={`${s.sensor} ${s['t_' + st.tone]}`} title={`${tr(label)}: ${why(f)}`}>
              <span className={s.sIcon}><Icon name={icon} size={24} strokeWidth={1.7} /></span>
              <span className={s.sName}>{tr(label)}{sub && <small> {sub}</small>}</span>
              <span className={s.sState}><span className={s.dot} />{st.text}</span>
              {d && <span className={`${s.sDetail} mono`} title={d}>{d}</span>}
            </div>
          )
        })}
      </div>
      <div className={s.systems} aria-label={tr('Flight systems')}>
        {SYSTEMS.map(({ k, label, icon }) => {
          const f = flags?.[k]
          const st = stateOf(k, f, t)
          return (
            <span key={k} className={`${s.chip} ${s['t_' + st.tone]}`} title={`${tr(label)}: ${st.text} (${why(f)})`}>
              <Icon name={icon} size={14} /> {tr(label)}
              <span className={s.chipState}>{st.text}</span>
            </span>
          )
        })}
      </div>
      {flags?.prearm?.present && !flags.prearm.healthy && prearm && (
        <p className={s.prearm}><Icon name="warn" size={14} /> {prearm.text}</p>
      )}
    </Panel>
  )
}
