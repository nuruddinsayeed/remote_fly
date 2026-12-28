import { useId } from 'react'

// Small pictures of the things that plug into a flight controller. Drawn here
// rather than photographed: they are the kind of device, not a brand, and they
// stay sharp at any size.
//
// Hardware does not change colour with the theme, so the colours are fixed and
// every drawing carries an edge light enough to read on the dark panel and
// dark enough to read on the white one.

const PCB = ['#2c3b4d', '#16202c']
const GOLD = '#d9ab4b'

// a circuit board seen a little from above: the dark strip is its edge
function Board ({ x, y, w, h, r = 4, fill, edge = '#0b1118' }) {
  return (
    <>
      <rect x={x} y={y + 3} width={w} height={h} rx={r} fill={edge} />
      <rect x={x} y={y} width={w} height={h} rx={r} fill={fill}
        stroke="#5f7690" strokeWidth="0.8" />
    </>
  )
}
const Pads = ({ x, y, n = 4, step = 4.4 }) => Array.from({ length: n }, (_, i) => (
  <rect key={i} x={x} y={y + i * step} width="4" height="2.6" rx="0.8" fill={GOLD} />
))
const Chip = ({ x, y, w, h = w }) => (
  <>
    <rect x={x} y={y} width={w} height={h} rx="1.2" fill="#0c1219" stroke="#46586c" strokeWidth="0.7" />
    <circle cx={x + 2.2} cy={y + 2.2} r="0.7" fill="#7c90a6" />
  </>
)
function Lens ({ cx, cy, r, id }) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r + 2.6} fill="#1a232e" stroke="#7a8fa6" strokeWidth="0.9" />
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-lens)`} />
      <circle cx={cx - r * 0.32} cy={cy - r * 0.36} r={r * 0.24} fill="#fff" opacity="0.75" />
    </>
  )
}

const DRAW = {
  // an ExpressLRS receiver: a thumbnail of a board with a wire antenna
  receiver: (id) => (
    <>
      <path d="M32 27V9" stroke="#1a222c" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M32 27V9" stroke="#8296ab" strokeWidth="1" strokeLinecap="round" />
      <path d="M17 8.5h30" stroke="#141b24" strokeWidth="5" strokeLinecap="round" />
      <path d="M17 8h30" stroke="#93a6ba" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
      <Board x={15} y={26} w={34} h={26} fill={`url(#${id}-pcb)`} />
      <Pads x={16.5} y={30.5} />
      <Chip x={24} y={32} w={12} />
      <rect x="39" y="31" width="6.5" height="4.4" rx="1" fill="#c5d0db" />
      <circle cx="42.3" cy="45" r="1.9" fill="#4ade80" />
      <path d="M24 47.5h11" stroke="#93a6ba" strokeWidth="1" opacity="0.6" />
    </>
  ),
  // an analogue video transmitter: a heat-sink block and a stubby antenna
  vtx: (id) => (
    <>
      <path d="M46 25V13" stroke="#8d9cab" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M46 4c4.6 0 7 2.6 7 5.2S50.6 14.5 46 14.5s-7-2.7-7-5.3S41.4 4 46 4z"
        fill="#b3372f" stroke="#e0786f" strokeWidth="0.8" />
      <rect x="43.6" y="20" width="4.8" height="6" rx="0.8" fill={GOLD} />
      <Board x={11} y={25} w={42} h={27} r={3} fill={`url(#${id}-metal)`} edge="#2c3743" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M${18 + i * 4.6} 29v19`} stroke="#3c4a59" strokeWidth="1.7" strokeLinecap="round" />
      ))}
      <circle cx="47.5" cy="33" r="1.7" fill="#f87171" />
      <circle cx="47.5" cy="39" r="1.7" fill="#60a5fa" />
    </>
  ),
  // a digital air unit: a black finned box with two flat antennas
  digital: (id) => (
    <>
      <path d="M20 27L11 8M44 27l9-19" stroke="#10161e" strokeWidth="5.4" strokeLinecap="round" />
      <path d="M19.6 26L11.2 8.5M44.4 26l8.4-17.5" stroke="#7d92a8" strokeWidth="1" strokeLinecap="round" />
      <Board x={12} y={25} w={40} h={28} r={5} fill={`url(#${id}-dark)`} edge="#05080c" />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M17 ${31 + i * 5}h17`} stroke="#4d6077" strokeWidth="1.5" strokeLinecap="round" />
      ))}
      <Lens cx={43} cy={38} r={3.4} id={id} />
      <circle cx="18" cy="48" r="1.5" fill="#4ade80" />
    </>
  ),
  // a flow camera and a time-of-flight window on one board
  flowrange: (id) => (
    <>
      <Board x={9} y={16} w={46} h={33} fill={`url(#${id}-pcb)`} />
      <Pads x={10.5} y={24} />
      <Lens cx={27} cy={32.5} r={7} id={id} />
      <rect x="40" y="23" width="10" height="19" rx="2.4" fill="#0b1016" stroke="#7a8fa6" strokeWidth="0.9" />
      <circle cx="45" cy="28.4" r="2.5" fill={`url(#${id}-red)`} />
      <circle cx="45" cy="36.6" r="2.5" fill={`url(#${id}-red)`} />
    </>
  ),
  // a small lidar: transmitter and receiver side by side
  range: (id) => (
    <>
      <Board x={9} y={19} w={46} h={27} r={5} fill={`url(#${id}-dark)`} edge="#05080c" />
      <circle cx="22" cy="32.5" r="8.6" fill="#1a232e" stroke="#7a8fa6" strokeWidth="0.9" />
      <circle cx="22" cy="32.5" r="6" fill={`url(#${id}-red)`} />
      <circle cx="42" cy="32.5" r="8.6" fill="#1a232e" stroke="#7a8fa6" strokeWidth="0.9" />
      <circle cx="42" cy="32.5" r="6" fill={`url(#${id}-lens)`} />
      <circle cx="20" cy="30.2" r="1.5" fill="#fff" opacity="0.7" />
      <circle cx="40" cy="30.2" r="1.5" fill="#fff" opacity="0.7" />
    </>
  ),
  // a flow camera alone
  flow: (id) => (
    <>
      <Board x={13} y={14} w={38} h={36} fill={`url(#${id}-pcb)`} />
      <Pads x={14.5} y={24} />
      <Lens cx={34} cy={32} r={9} id={id} />
      <circle cx="46.5" cy="18.6" r="1.5" fill="#4ade80" />
    </>
  ),
  // a GPS puck: a ceramic patch antenna on its board
  gps: (id) => (
    <>
      <Board x={11} y={11} w={42} h={40} r={6} fill={`url(#${id}-pcb)`} />
      <rect x="17" y="17.5" width="30" height="30" rx="2.6" fill="#8f7c5d" />
      <rect x="17" y="15.5" width="30" height="30" rx="2.6" fill={`url(#${id}-patch)`} stroke="#f4ead6" strokeWidth="0.7" />
      <rect x="21.5" y="20" width="21" height="21" rx="1.6" fill="#cfd7df" stroke="#fff" strokeWidth="0.7" />
      <circle cx="34.5" cy="28.5" r="1.9" fill="#5d6c7c" />
      <path d="M43 20v-.1" stroke="#7a8794" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  // a stereo camera: what external vision usually looks like from the front
  vio: (id) => (
    <>
      <Board x={6} y={20} w={52} h={24} r={11} fill={`url(#${id}-metal)`} edge="#2c3743" />
      <rect x="9" y="23" width="46" height="18" rx="8" fill="#0d131a" />
      <Lens cx={19} cy={32} r={4.8} id={id} />
      <Lens cx={45} cy={32} r={4.8} id={id} />
      <circle cx="32" cy="32" r="2.6" fill={`url(#${id}-red)`} />
    </>
  ),
  // a Bluetooth module: a narrow board with its antenna printed on one end
  bluetooth: (id) => (
    <>
      <Board x={17} y={8} w={30} h={44} r={3} fill={`url(#${id}-blue)`} edge="#0b1a33" />
      <path d="M22 20.5v-7h4v5.5h4v-5.5h4v5.5h4v-5.5h4v7" fill="none" stroke={GOLD} strokeWidth="1.5" strokeLinejoin="round" />
      <Pads x={18.5} y={27} n={5} />
      <Chip x={26} y={26.5} w={16} />
      <circle cx="41" cy="47.6" r="1.7" fill="#7cc0ff" />
      <path d="M26 47.6h9" stroke="#9fc0ea" strokeWidth="1" opacity="0.6" />
    </>
  ),
  // anything else: a plain board with a chip
  sensor: (id) => (
    <>
      <Board x={12} y={14} w={40} h={36} fill={`url(#${id}-green)`} edge="#0b2a1d" />
      <Pads x={13.5} y={23} />
      <Chip x={25} y={23} w={18} />
      <path d="M34 23v-5M34 41v5M43 32h5" stroke="#8fd3b0" strokeWidth="1" opacity="0.6" />
      <rect x="44" y="18" width="4.6" height="3" rx="0.7" fill="#c9b27a" />
      <rect x="26" y="44" width="4.6" height="3" rx="0.7" fill="#c9b27a" />
    </>
  ),
}

export default function DeviceArt ({ art = 'sensor', size = 56, className }) {
  const id = useId().replace(/:/g, '')
  const grad = (name, [a, b]) => (
    <linearGradient id={`${id}-${name}`} x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} />
    </linearGradient>
  )
  return (
    <svg className={className} viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <defs>
        {grad('pcb', PCB)}
        {grad('green', ['#23805a', '#0f4a33'])}
        {grad('blue', ['#2f64ad', '#16386a'])}
        {grad('metal', ['#aab8c6', '#5c6b7a'])}
        {grad('dark', ['#3a4858', '#131a23'])}
        {grad('patch', ['#eadcc0', '#bfa981'])}
        <radialGradient id={`${id}-lens`} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#7fb4e6" /><stop offset="0.45" stopColor="#28508a" />
          <stop offset="1" stopColor="#070c16" />
        </radialGradient>
        <radialGradient id={`${id}-red`} cx="0.4" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#d97a72" /><stop offset="0.5" stopColor="#6e1f1f" />
          <stop offset="1" stopColor="#1b0708" />
        </radialGradient>
      </defs>
      <ellipse cx="32" cy="57" rx="21" ry="2.8" fill="#000" opacity="0.16" />
      {(DRAW[art] || DRAW.sensor)(id)}
    </svg>
  )
}
