import Icon from '../common/Icon'
import Panel from '../common/Panel'
import s from './Status.module.css'
import { tr } from '../../i18n'

// What the drone reports about itself, grouped the way you check it before a
// flight: power, the radio link, position, and the board.

const fmt = (v, d = 1, unit = '') => (v == null || Number.isNaN(v) ? '—' : `${Number(v).toFixed(d)}${unit}`)
// "· 14 s old" once a value stops arriving (a mission mutes some messages)
const old = (age) => (age != null && age > 3 ? tr('{s} s old', { s: Math.round(age) }) : null)

function Group ({ icon, title, tone, aside, top, children }) {
  return (
    <section className={`${s.group} ${tone ? s['g_' + tone] : ''}`}>
      <h3 className={s.gTitle}><Icon name={icon} size={14} /> {title}{aside && <span className={s.gAside}>{aside}</span>}</h3>
      {top}
      <dl className={s.rows}>{children}</dl>
    </section>
  )
}

const Row = ({ k, v, mono = true }) => (
  <><dt>{k}</dt><dd className={mono ? 'mono' : undefined}>{v}</dd></>
)

export default function VehicleInfo ({ t, wsUp }) {
  const b = t?.battery || {}
  const pct = b.remaining_pct
  const battTone = pct == null ? null : pct < 20 ? 'bad' : pct < 35 ? 'warn' : 'ok'
  const link = t?.link || {}
  const gps = t?.gps || {}
  const alt = t?.altitude || {}
  const fc = t?.fc || {}
  const hb = t?.heartbeat_age_s
  const linkTone = !wsUp || !t?.connected ? 'bad' : hb > 1.5 ? 'warn' : 'ok'
  const rssiPct = link.rssi != null ? Math.round((link.rssi / 255) * 100) : null

  return (
    <Panel title={tr('Vehicle')} icon="drone" className={s.info}
      actions={<span className={`${s.src} mono`}>{t?.source === 'sim' ? tr('SIMULATOR') : 'MAVLINK'}</span>}>
      <div className={s.groups}>
        <Group icon="battery" title={tr('Battery')} tone={battTone} aside={old(t?.ages?.battery)} top={(
          <>
            <div className={s.big}>
              <span className="mono">{fmt(b.voltage, 2)}</span><small>V</small>
              <span className={s.bigSide}>{pct ?? '—'}%</span>
            </div>
            <div className={s.bar}><span style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} /></div>
          </>
        )}>
          <Row k={tr('Current')} v={fmt(b.current, 1, ' A')} />
        </Group>

        <Group icon="link" title={tr('Radio link')} tone={linkTone}>
          <Row k="RSSI" v={rssiPct == null ? '—' : <>{rssiPct}%<small className={s.raw}> {link.rssi}/255</small></>} />
          {link.remrssi != null && <Row k={tr('Remote RSSI')} v={`${Math.round((link.remrssi / 255) * 100)}%`} />}
          {t?.rc?.rssi != null && <Row k={tr('Receiver RSSI')} v={`${t.rc.rssi}%`} />}
          <Row k={tr('Packets')} v={`${fmt(link.rx_packets_s, 1)}/s`} />
          <Row k={tr('Heartbeat')} v={!wsUp ? tr('backend off') : hb != null ? tr('{s} s ago', { s: fmt(hb, 1) }) : t?.connected ? tr('live') : tr('none yet')} />
          <Row k={tr('Via')} v={link.transport === 'serial' ? tr('wire {device}', { device: link.device || '' }) : link.drone_addr || (__AUTOFLIGHT__ ? link.transport : link.device) || '—'} />
        </Group>

        <Group icon="gps" title="GPS" tone={gps.fix_type >= 3 ? 'ok' : gps.fix_type != null ? 'warn' : null} aside={old(t?.ages?.gps)}>
          <Row k={tr('Fix')} v={gps.fix_label ? tr(gps.fix_label) : '—'} mono={false} />
          <Row k={tr('Satellites')} v={gps.satellites ?? '—'} />
          <Row k="HDOP" v={fmt(gps.hdop, 2)} />
          <Row k={tr('Position')} v={gps.lat != null ? `${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}` : '—'} />
        </Group>

        <Group icon="altitude" title={tr('Flight')}>
          <Row k={tr('Height')} v={`${fmt(alt.rangefinder_m ?? alt.relative_m, 2, ' m')}`} />
          <Row k={tr('EKF altitude')} v={fmt(alt.relative_m, 2, ' m')} />
          <Row k={tr('Ground speed')} v={fmt(t?.speed?.ground_mps, 2, ' m/s')} />
          <Row k={tr('Climb')} v={fmt(t?.speed?.vertical_mps, 2, ' m/s')} />
        </Group>

        <Group icon="wrench" title={tr('Flight controller')} tone={t?.armed ? 'armed' : null}>
          <Row k={tr('Board')} v={fc.board || '—'} />
          <Row k={tr('Firmware')} v={fc.version ? `${fc.vehicle || 'ArduPilot'} ${fc.version}` : '—'} mono={false} />
          <Row k={tr('Mode')} v={t?.mode || '—'} />
          <Row k={tr('State')} v={t?.connected ? (t.armed ? tr('ARMED') : tr('disarmed')) : '—'} mono={false} />
        </Group>
      </div>
    </Panel>
  )
}
