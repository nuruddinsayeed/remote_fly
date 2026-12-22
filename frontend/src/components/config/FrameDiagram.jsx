import { layoutFor, withRings } from './frames'
import styles from './Config.module.css'
import { tr } from '../../i18n'

// The frame, drawn from ArduPilot's own motor table: each motor at its real
// angle from the nose, numbered as the firmware numbers it, with an arrow
// showing which way its propeller turns.
//
// Nothing here is traced from a picture. The geometry comes from the angles
// in AP_MotorsMatrix, so a frame nobody has drawn still comes out right.
export default function FrameDiagram({
  frameClass, frameType, size = 150, spinning = null, onPick = null,
  highlight = null, labels = true,
  // motors whose ESC has been told to run backwards (SERVO_BLH_RVMASK): the
  // arrow then shows the direction the propeller really turns, not the one
  // the frame table asks for
  reversed = null,
}) {
  const motors = withRings(layoutFor(frameClass, frameType))
  if (!motors) {
    return <div className={styles.noFrame} style={{ width: size, height: size }}>{tr('no layout')}</div>
  }
  const c = size / 2
  const rings = Math.max(...motors.map((m) => m.ring)) + 1
  const arm = size * (rings > 1 ? 0.30 : 0.34)
  const hub = size * 0.085
  const rotor = size * (rings > 1 ? 0.085 : 0.1)

  // ArduPilot measures the angle clockwise from the nose; on screen the nose
  // is up and x grows to the right, so this is the conversion.
  const pos = (deg, ring) => {
    const r = arm * (1 + ring * 0.46)
    const a = (deg - 90) * Math.PI / 180
    return [c + r * Math.cos(a), c + r * Math.sin(a)]
  }

  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}
      className={styles.frameSvg} role="img"
      aria-label={tr('frame class {frameClass} type {frameType}', { frameClass, frameType })}>
      <defs>
        <marker id={`ah${size}`} markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto">
          <path d="M0,0 L4,2 L0,4 z" fill="currentColor" />
        </marker>
      </defs>

      {/* Which way is forward. Kept inside the viewBox: at the old radius it
          fell off the top of small cards and vanished. */}
      <path d={`M${c} ${c - size * 0.47} l${size * 0.038} ${size * 0.062} l${-size * 0.076} 0 z`}
        className={styles.nose} />

      {/* arms */}
      {motors.map((m) => {
        const [x, y] = pos(m.deg, m.ring)
        return <line key={`a${m.m}-${m.ring}`} x1={c} y1={c} x2={x} y2={y} className={styles.arm} />
      })}

      <rect x={c - hub} y={c - hub * 1.25} width={hub * 2} height={hub * 2.5}
        rx={hub * 0.45} className={styles.hub} />

      {motors.map((m) => {
        const [x, y] = pos(m.deg, m.ring)
        const rev = !!reversed && (reversed.has ? reversed.has(m.m) : reversed.includes(m.m))
        const cw = (m.dir === 'CW') !== rev
        const on = spinning === m.m
        const hi = highlight === m.m
        const sweep = cw ? 1 : 0
        // a three-quarter arc with a head, so the turn direction reads at a
        // glance rather than needing the CW/CCW label
        const r = rotor * 1.42
        const a0 = cw ? -120 : -60
        const a1 = cw ? 150 : -330
        const p0 = [x + r * Math.cos(a0 * Math.PI / 180), y + r * Math.sin(a0 * Math.PI / 180)]
        const p1 = [x + r * Math.cos(a1 * Math.PI / 180), y + r * Math.sin(a1 * Math.PI / 180)]
        return (
          <g key={`m${m.m}-${m.ring}`}
            className={`${styles.motor} ${cw ? styles.cw : styles.ccw} ${on ? styles.spinning : ''} ${hi ? styles.hi : ''} ${rev ? styles.reversed : ''} ${onPick ? styles.pickable : ''}`}
            onClick={onPick ? (e) => { e.preventDefault(); onPick(m.m) } : undefined}
            role={onPick ? 'button' : undefined}
            tabIndex={onPick ? 0 : undefined}
            onKeyDown={onPick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(m.m) } } : undefined}
            aria-label={onPick ? tr('motor {m}', { m: m.m }) : undefined}>
            <circle cx={x} cy={y} r={rotor} className={styles.rotor} />
            {m.dir !== 'NONE' && (
              <path d={`M${p0[0]} ${p0[1]} A ${r} ${r} 0 1 ${sweep} ${p1[0]} ${p1[1]}`}
                className={styles.spin} markerEnd={`url(#ah${size})`} fill="none" />
            )}
            <text x={x} y={y} className={styles.mnum}
              style={{ fontSize: rotor * 1.05 }}>{m.m}</text>
            {labels && rings === 1 && (
              <text x={x} y={y + rotor * 2.3} className={styles.mdir}
                style={{ fontSize: rotor * 0.72 }}>
                {m.dir === 'NONE' ? '' : (cw ? tr('CW') : tr('CCW'))}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
