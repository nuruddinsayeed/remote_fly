import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import Compass from './Compass'
import styles from './TelemetryPanel.module.css'
import { tr } from '../../i18n'

const fmt = (v, d = 1, unit = '') => (v == null || Number.isNaN(v) ? '—' : `${Number(v).toFixed(d)}${unit}`)

function Tile({ icon, label, value, unit, sub, tone, children }) {
  return (
    <div className={`${styles.tile} ${tone ? styles[tone] : ''}`}>
      <div className={styles.tileHead}><Icon name={icon} size={14} /> {label}</div>
      <div className={styles.value}>
        <span className="mono">{value}</span>{unit && <small>{unit}</small>}
      </div>
      {sub && <div className={styles.sub}>{sub}</div>}
      {children}
    </div>
  )
}

// '· 14 s old' when a value stopped arriving (the stack mutes some streams in flight)
const stale = (age) => (age != null && age > 3 ? ` · ${tr('{s} s old', { s: Math.round(age) })}` : '')

export default function TelemetryPanel({ compact = false }) {
  const { telemetry: t, wsUp } = useDrone()
  const b = t?.battery || {}
  const pct = b.remaining_pct
  const battTone = pct == null ? null : pct < 20 ? 'danger' : pct < 35 ? 'warn' : 'ok'
  const alt = t?.altitude || {}
  const gps = t?.gps || {}
  const link = t?.link || {}
  const hb = t?.heartbeat_age_s
  const connTone = !wsUp || !t?.connected ? 'danger' : hb > 1.5 ? 'warn' : 'ok'

  return (
    <Panel title={tr('Telemetry')} icon="flight" className={styles.panel}
      actions={<span className={`${styles.src} mono`}>{t?.source === 'sim' ? tr('SIMULATOR') : 'MAVLINK'}</span>}>
      <div className={`${styles.grid} ${compact ? styles.compact : ''}`}>
        <Tile icon="battery" label={tr('Battery')} value={fmt(b.voltage, 2)} unit="V" tone={battTone}
          sub={`${pct ?? '—'}% · ${fmt(b.current, 1, ' A')}${stale(t?.ages?.battery)}`}>
          <div className={styles.bar}><span style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} /></div>
        </Tile>
        <Tile icon="altitude" label={tr('Altitude')} value={fmt(alt.rangefinder_m ?? alt.relative_m, 2)} unit="m"
          sub={`${alt.source ? tr(alt.source) : '—'} · EKF ${fmt(alt.relative_m, 2, ' m')}${stale(t?.ages?.range)}`} />
        <Tile icon="speed" label={tr('Speed')} value={fmt(t?.speed?.ground_mps, 2)} unit="m/s"
          sub={tr('vertical {v}', { v: fmt(t?.speed?.vertical_mps, 2, ' m/s') })} />
        <Tile icon="gps" label="GPS" value={gps.fix_label ? tr(gps.fix_label) : '—'} tone={gps.fix_type >= 3 ? 'ok' : gps.fix_type != null ? 'warn' : null}
          sub={`${tr('{n} sats', { n: gps.satellites ?? '—' })}${gps.lat != null ? ` · ${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}` : ''}${stale(t?.ages?.gps)}`} />
        <div className={`${styles.tile} ${styles.heading}`}>
          <div className={styles.tileHead}><Icon name="heading" size={14} /> {tr('Heading')}</div>
          <Compass heading={t?.heading_deg} size={compact ? 104 : 124} />
          <div className={`${styles.headingValue} mono`}>
            {t?.heading_deg == null ? '---' : `${String(Math.round(t.heading_deg) % 360).padStart(3, '0')}°`}
          </div>
          <div className={styles.sub}>
            {tr('roll')} {fmt(t?.attitude?.roll_deg, 1, '°')} · {tr('pitch')} {fmt(t?.attitude?.pitch_deg, 1, '°')}
          </div>
        </div>
        <Tile icon="link" label={tr('Connection')} tone={connTone}
          value={!wsUp ? 'OFFLINE' : t?.connected ? tr('CONNECTED') : tr('NO LINK')}
          sub={[
            !wsUp ? tr('backend not reachable') : hb != null ? tr('heartbeat {s} ago', { s: fmt(hb, 1, ' s') }) : tr('no heartbeat yet'),
            link.rx_packets_s ? `${link.rx_packets_s} pkt/s` : null,
            link.rssi != null ? `RSSI ${link.rssi}` : null,
            link.mission_attached ? tr('mission on link') : null,
          ].filter(Boolean).join(' · ')} />
      </div>
      {t?.statustext?.length > 0 && (
        <ul className={styles.fc}>
          {t.statustext.slice(-3).reverse().map((m) => (
            <li key={m.t + m.text} className={m.severity <= 4 ? styles.fcWarn : ''}><span>FC</span>{m.text}</li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
