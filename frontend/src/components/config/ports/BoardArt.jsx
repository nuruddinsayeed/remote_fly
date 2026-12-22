import { useId } from 'react'
import { tr } from '../../../i18n'
import styles from './Ports.module.css'

// The flight controller, drawn from above with a little depth: a board with an
// edge, chips that stand off it, and one connector per serial port along its
// sides. It is a sample board, not the pilot's own -- where the connectors sit
// on a real one is different on every model -- so the ports are in number
// order and each one says which it is.

const CREAM = '#e9e2cf'
const CREAM_DARK = '#b9b09a'
const STRANDS = ['#e2574c', '#5b6b7d', '#e8c33f', '#4aa3df']   // 5V, ground, TX, RX

/** The part of a plug you can see once it is in: a cream block with ribs. */
export function Plug ({ x, y, dir, open = false }) {
  // x is the edge the wire comes out of, and dir is the way the wire leaves
  const w = 13
  const left = dir > 0 ? x - w : x
  return (
    <g>
      <rect x={left} y={y - 11} width={w} height={22} rx="2.4" fill={CREAM}
        stroke={CREAM_DARK} strokeWidth="1" />
      <rect x={left} y={y + 6.5} width={w} height={4.5} rx="2" fill={CREAM_DARK} opacity="0.6" />
      {[-7.5, -2.5, 2.5, 7.5].map((d) => (open
        ? <rect key={d} x={dir > 0 ? left : left + w - 4.5} y={y + d - 1.3} width="4.5"
            height="2.6" rx="0.6" fill="#4b4637" />
        : <path key={d} d={`M${left + 3.5} ${y + d}h${w - 7}`} stroke={CREAM_DARK}
            strokeWidth="1.4" strokeLinecap="round" />))}
    </g>
  )
}

/** Four wires side by side, following one curve. */
export function Cable ({ from, to }) {
  const [x1, y1] = from
  const [x2, y2] = to
  const bend = Math.max(18, Math.abs(x2 - x1) * 0.5) * Math.sign(x2 - x1)
  const d = (o) => `M${x1} ${y1 + o}C${x1 + bend} ${y1 + o} ${x2 - bend} ${y2 + o} ${x2} ${y2 + o}`
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d(5)} stroke="#000" strokeWidth="13" opacity="0.1" />
      {STRANDS.map((c, i) => {
        const o = (i - 1.5) * 3.9
        return (
          <g key={c}>
            <path d={d(o)} stroke={c} strokeWidth="3.1" />
            <path d={d(o - 0.8)} stroke="#fff" strokeWidth="0.8" opacity="0.35" />
          </g>
        )
      })}
    </g>
  )
}

// the socket on the board; every port has a wire in it, so only its rim shows
function Socket ({ x, y, dir }) {
  const w = 24
  const left = dir > 0 ? x - w : x
  return (
    <g>
      <rect x={left} y={y - 13} width={w} height={29} rx="2.6" fill="#000" opacity="0.32" />
      <rect x={left} y={y - 15} width={w} height={29} rx="2.6" fill={CREAM}
        stroke={CREAM_DARK} strokeWidth="1" />
      <rect x={dir > 0 ? left + 6 : left} y={y - 11.5} width={w - 6} height={22} rx="1.6"
        fill="#8d856f" />
      {/* the solder feet */}
      {[-9, -3, 3, 9].map((d) => (
        <rect key={d} x={dir > 0 ? left - 5 : left + w} y={y + d - 1.5} width="5" height="2.4"
          rx="0.6" fill="#c9d2db" />
      ))}
    </g>
  )
}

function ChipBlock ({ cx, cy, size, lines }) {
  const h = size / 2
  const pins = Array.from({ length: 9 }, (_, i) => -h + 7 + i * ((size - 14) / 8))
  return (
    <g>
      {pins.map((p) => (
        <g key={p} fill="#aab6c2">
          <rect x={cx + p - 1.1} y={cy - h - 4} width="2.2" height={size + 8} />
          <rect x={cx - h - 4} y={cy + p - 1.1} width={size + 8} height="2.2" />
        </g>
      ))}
      <rect x={cx - h} y={cy - h + 4} width={size} height={size} rx="4" fill="#000" opacity="0.45" />
      <rect x={cx - h} y={cy - h} width={size} height={size} rx="4" fill="#10161d"
        stroke="#3b4a5a" strokeWidth="1.2" />
      <path d={`M${cx - h + 3} ${cy - h + 1.2}h${size - 6}`} stroke="#74889d" strokeWidth="1" opacity="0.6" />
      <circle cx={cx - h + 9} cy={cy - h + 9} r="2.4" fill="#05080b" stroke="#3b4a5a" strokeWidth="0.8" />
      {lines.map((t, i) => (
        <text key={t} x={cx} y={cy + (i - (lines.length - 1) / 2) * 13 + 4}
          className={i ? styles.chipSub : styles.chipName}
          // a long board name is squeezed to the chip rather than off it
          {...(t.length * 6.4 > size - 10 ? { textLength: size - 10, lengthAdjust: 'spacingAndGlyphs' } : {})}>
          {t}
        </text>
      ))}
    </g>
  )
}

const Part = ({ x, y, w, h, fill = '#c2a56b' }) => (
  <g>
    <rect x={x} y={y + 1.5} width={w} height={h} rx="1" fill="#000" opacity="0.35" />
    <rect x={x} y={y} width={w} height={h} rx="1" fill={fill} />
    <path d={`M${x + 0.8} ${y + h / 2}h${w - 1.6}`} stroke="#fff" strokeWidth="0.6" opacity="0.25" />
  </g>
)

export default function BoardArt ({ box, chip, sockets, holes, name }) {
  const id = useId().replace(/:/g, '')
  const { x, y, w, h } = box
  const right = x + w
  const bottom = y + h
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-pcb`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#24425c" /><stop offset="0.5" stopColor="#182e42" />
          <stop offset="1" stopColor="#0f1f2f" />
        </linearGradient>
        <linearGradient id={`${id}-usb`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8e9aa6" /><stop offset="0.5" stopColor="#e7edf2" />
          <stop offset="1" stopColor="#8e9aa6" />
        </linearGradient>
        <clipPath id={`${id}-clip`}><rect x={x} y={y} width={w} height={h} rx="16" /></clipPath>
      </defs>

      {/* shadow on the table, then the edge of the board, then its face */}
      <rect x={x + 3} y={y + 12} width={w - 6} height={h} rx="18" fill="#000" opacity="0.2" />
      <rect x={x} y={y + 6} width={w} height={h} rx="16" fill="#08121c" />
      <rect x={x} y={y} width={w} height={h} rx="16" fill={`url(#${id}-pcb)`}
        stroke="#4c6f8d" strokeWidth="1.2" />

      {/* copper under the solder mask: from every socket towards the chip */}
      <g clipPath={`url(#${id}-clip)`} fill="none" stroke="#3c617f" strokeWidth="1.4" opacity="0.75">
        {sockets.map((s) => {
          const sx = s.x - s.dir * 24
          // with the chip out of view the copper just runs off towards it
          if (chip.hidden) {
            return [-3, 0, 3].map((o) => (
              <path key={`${s.n}${o}`} d={`M${sx} ${s.y + 24 + o}H${x}M${sx} ${s.y + o}v24`} />
            ))
          }
          const kx = chip.cx + s.dir * (chip.size / 2 + 8)
          const ky = chip.cy + Math.max(-1, Math.min(1, (s.y - chip.cy) / (h / 2))) * chip.size * 0.4
          const run = Math.min(Math.abs(s.y - ky), Math.abs(sx - kx))
          const mx = sx - s.dir * (Math.abs(sx - kx) - run)
          return [-3, 0, 3].map((o) => (
            <path key={`${s.n}${o}`} d={`M${sx} ${s.y + o}H${mx}L${mx - s.dir * run} ${s.y + o + Math.sign(ky - s.y) * run}V${ky + o}`} />
          ))
        })}
      </g>

      {holes.map(([hx, hy]) => (
        <g key={`${hx}-${hy}`}>
          <circle cx={hx} cy={hy} r="9.5" fill="#d3a94f" />
          <circle cx={hx} cy={hy} r="6.4" fill="var(--panel)" stroke="#6c5523" strokeWidth="1" />
        </g>
      ))}

      {/* the arrow that says which way is forward */}
      <path d={`M${chip.cx} ${y + 16}l9 14h-6v10h-6v-10h-6z`} fill="#dfe8f1" opacity="0.85" />

      {!chip.hidden && (
        <ChipBlock cx={chip.cx} cy={chip.cy} size={chip.size}
          lines={name ? [name, tr('flight controller')] : [tr('Flight|chip'), 'controller']} />
      )}

      {/* the small parts: gyro, barometer, crystal, capacitors, lights */}
      {!chip.hidden && (<g>
        <rect x={chip.cx - 34} y={chip.cy + chip.size / 2 + 22} width="18" height="18" rx="2"
          fill="#0f151c" stroke="#5b6f84" strokeWidth="0.9" />
        <circle cx={chip.cx - 30} cy={chip.cy + chip.size / 2 + 26} r="1.2" fill="#90a4b8" />
        <rect x={chip.cx - 6} y={chip.cy + chip.size / 2 + 23} width="15" height="15" rx="2"
          fill="#c3ccd5" stroke="#7f8d9b" strokeWidth="0.8" />
        <circle cx={chip.cx + 1.5} cy={chip.cy + chip.size / 2 + 30.5} r="2" fill="#2b3641" />
        <rect x={chip.cx + 18} y={chip.cy + chip.size / 2 + 25} width="20" height="10" rx="5"
          fill="#d6dde4" stroke="#8795a3" strokeWidth="0.8" />
        <Part x={chip.cx - 32} y={chip.cy - chip.size / 2 - 20} w={10} h={5.5} />
        <Part x={chip.cx - 32} y={chip.cy - chip.size / 2 - 30} w={10} h={5.5} />
        <Part x={chip.cx + 21} y={chip.cy - chip.size / 2 - 20} w={10} h={5.5} />
        <Part x={chip.cx + 21} y={chip.cy - chip.size / 2 - 30} w={10} h={5.5} fill="#39424c" />
        <circle cx={chip.cx - 8} cy={chip.cy + chip.size / 2 + 52} r="2.8" fill="#4ade80" />
        <circle cx={chip.cx + 3} cy={chip.cy + chip.size / 2 + 52} r="2.8" fill="#60a5fa" />
      </g>)}

      {/* USB, on the edge nearest the pilot */}
      <g>
        <rect x={chip.cx - 19} y={bottom - 20} width="38" height="26" rx="5" fill="#000" opacity="0.35" />
        <rect x={chip.cx - 19} y={bottom - 23} width="38" height="27" rx="5" fill={`url(#${id}-usb)`}
          stroke="#6f7c89" strokeWidth="1" />
      </g>

      {sockets.map((s) => <Socket key={s.n} y={s.y} dir={s.dir} x={s.dir > 0 ? right + 3 : x - 3} />)}
    </g>
  )
}
