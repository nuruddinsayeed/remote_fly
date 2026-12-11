import Icon from '../common/Icon'
import Panel from '../common/Panel'
import s from './Status.module.css'

// What the drone reports about itself, grouped the way you check it before a
// flight: power, the radio link, position, and the board.

const fmt = (v, d = 1, unit = '') => (v == null || Number.isNaN(v) ? '—' : `${Number(v).toFixed(d)}${unit}`)
// "· 14 s old" once a value stops arriving (a mission mutes some messages)
const old = (age) => (age != null && age > 3 ? `${Math.round(age)} s old` : null)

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
    <Panel title="Vehicle" icon="drone" className={s.info}
      actions={<span className={`${s.src} mono`}>{t?.source === 'sim' ? 'SIMULATOR' : 'MAVLINK'}</span>}>
      <div className={s.groups}>
        <Group icon="battery" title="Battery" tone={battTone} aside={old(t?.ages?.battery)} top={(
          <>
            <div className={s.big}>
              <span className="mono">{fmt(b.voltage, 2)}</span><small>V</small>
              <span className={s.bigSide}>{pct ?? '—'}%</span>
            </div>
            <div className={s.bar}><span style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} /></div>
          </>
        )}>
          <Row k="Current" v={fmt(b.current, 1, ' A')} />
        </Group>

        <Group icon="link" title="Radio link" tone={linkTone}>
          <Row k="RSSI" v={rssiPct == null ? '—' : <>{rssiPct}%<small className={s.raw}> {link.rssi}/255</small></>} />
          {link.remrssi != null && <Row k="Remote RSSI" v={`${Math.round((link.remrssi / 255) * 100)}%`} />}
          {t?.rc?.rssi != null && <Row k="Receiver RSSI" v={`${t.rc.rssi}%`} />}
          <Row k="Packets" v={`${fmt(link.rx_packets_s, 1)}/s`} />
          <Row k="Heartbeat" v={!wsUp ? 'backend off' : hb != null ? `${fmt(hb, 1)} s ago` : t?.connected ? 'live' : 'none yet'} />
          <Row k="Via" v={link.transport === 'serial' ? `wire ${link.device || ''}` : link.drone_addr || link.transport || '—'} />
        </Group>

        <Group icon="gps" title="GPS" tone={gps.fix_type >= 3 ? 'ok' : gps.fix_type != null ? 'warn' : null} aside={old(t?.ages?.gps)}>
          <Row k="Fix" v={gps.fix_label || '—'} mono={false} />
          <Row k="Satellites" v={gps.satellites ?? '—'} />
          <Row k="HDOP" v={fmt(gps.hdop, 2)} />
          <Row k="Position" v={gps.lat != null ? `${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}` : '—'} />
        </Group>

        <Group icon="altitude" title="Flight">
          <Row k="Height" v={`${fmt(alt.rangefinder_m ?? alt.relative_m, 2, ' m')}`} />
          <Row k="EKF altitude" v={fmt(alt.relative_m, 2, ' m')} />
          <Row k="Ground speed" v={fmt(t?.speed?.ground_mps, 2, ' m/s')} />
          <Row k="Climb" v={fmt(t?.speed?.vertical_mps, 2, ' m/s')} />
        </Group>

        <Group icon="wrench" title="Flight controller" tone={t?.armed ? 'armed' : null}>
          <Row k="Board" v={fc.board || '—'} />
          <Row k="Firmware" v={fc.version ? `${fc.vehicle || 'ArduPilot'} ${fc.version}` : '—'} mono={false} />
          <Row k="Mode" v={t?.mode || '—'} />
          <Row k="State" v={t?.connected ? (t.armed ? 'ARMED' : 'disarmed') : '—'} mono={false} />
        </Group>
      </div>
    </Panel>
  )
}
