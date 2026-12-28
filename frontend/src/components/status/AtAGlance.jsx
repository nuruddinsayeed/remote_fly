import Icon from '../common/Icon'
import s from './Status.module.css'
import { tr } from '../../i18n'

// What a pilot looks for first, right below the drone: flight mode, battery,
// satellites, and whether the EKF believes its sensors. Icons and numbers only,
// on purpose; the Vehicle panel has the rest, and a tooltip the words.

const BARS = [['velocity', 'VEL', 'Velocity'], ['position', 'POS', 'Position'], ['height', 'HGT', 'Altitude'],
  ['compass', 'MAG', 'Compass'], ['terrain', 'TER', 'Terrain']]
// EKF_STATUS_FLAGS
const ATTITUDE = 0x01, POSITION = 0x18, EXPECTED = 0x300, NO_AIDING = 0x80, NOT_STARTED = 0x400

// ArduPilot's EKF failsafe counts a measurement as bad from 0.8 on
const toneOf = (v) => (v >= 0.8 ? 'bad' : v >= 0.5 ? 'warn' : 'ok')

function ekfState (ekf, armed) {
  const f = ekf.flags
  if (f == null) return [null, tr('No data')]
  if (!(f & ATTITUDE) || f & NOT_STARTED) return ['warn', tr('not ready')]
  const worst = toneOf(Math.max(...BARS.map(([k]) => ekf[k])))
  if (worst === 'bad') return ['bad', tr('Unhealthy')]
  // the same rule as ArduPilot's: until it is armed, a position that is
  // expected once it flies is good enough
  if (!(armed ? f & POSITION && !(f & NO_AIDING) : f & (POSITION | EXPECTED))) return ['warn', tr('no position')]
  return worst === 'ok' ? ['ok', tr('Healthy')] : ['warn', tr('doubtful')]
}

export default function AtAGlance ({ t, dim }) {
  const { voltage, remaining_pct: pct } = t?.battery || {}
  const gps = t?.gps || {}
  const ekf = t?.ekf || {}
  const [ekfTone, ekfWord] = ekfState(ekf, t?.armed)

  // a value that no longer arrives fades, and its tooltip says for how long
  const cls = (tone, age) => `${tone ? s['r_' + tone] : ''} ${age > 5 ? s.dim : ''}`
  const words = (name, value, age) => `${name}: ${value}${age > 5 ? ` · ${tr('{s} s old', { s: Math.round(age) })}` : ''}`
  const { battery: bAge, gps: gAge, ekf: eAge } = t?.ages || {}

  return (
    <div className={`${s.glance} ${dim ? s.dim : ''}`}>
      <div className={s.readings}>
        <span className={s.mode} title={words(tr('Mode'), t?.mode || '—')}>
          <Icon name="send" size={16} /><b className="mono">{t?.mode || '—'}</b>
        </span>
        <span className={cls(pct == null ? null : pct < 20 ? 'bad' : pct < 35 ? 'warn' : 'ok', bAge)}
          title={words(tr('Battery'), `${pct ?? '—'}%`, bAge)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 8h15v8H3zM20.5 11v2" />
            {pct > 0 && <path d={`M5.4 12h${(10.2 * Math.min(pct, 100)) / 100}`} strokeWidth="3.6" strokeLinecap="butt" />}
          </svg>
          <b className="mono">{voltage == null ? '—' : voltage.toFixed(1)}</b><small>V</small>
        </span>
        <span className={cls(gps.fix_type >= 3 ? 'ok' : gps.fix_type > 0 ? 'warn' : null, gAge)}
          title={words('GPS', gps.fix_label ? tr(gps.fix_label) : '—', gAge)}>
          <Icon name="gps" size={16} /><b className="mono">{gps.satellites ?? '—'}</b>
        </span>
      </div>
      <div className={`${s.ekf} ${cls(ekfTone, eAge)}`} role="img" title={words('EKF', ekfWord, eAge)}
        aria-label={words('EKF', ekf.flags == null ? ekfWord : [ekfWord, ...BARS.map(([k, , name]) => `${tr(name)} ${ekf[k].toFixed(2)}`)].join(', '), eAge)}>
        <b>EKF</b>
        {BARS.map(([k, short]) => (
          <span key={k} className={ekf[k] == null ? '' : s['r_' + toneOf(ekf[k])]}>
            <i><i style={{ width: `${Math.min(1, ekf[k] ?? 0) * 100}%` }} /></i>{short}
          </span>
        ))}
      </div>
    </div>
  )
}
