import styles from './Compass.module.css'
import { tr } from '../../i18n'

// Heading dial: the card turns, the lubber line stays at the top.
// live: the heading comes fast enough to need no easing of its own.
export default function Compass({ heading, size = 132, live = false }) {
  const h = heading ?? 0
  const marks = []
  for (let a = 0; a < 360; a += 10) {
    const major = a % 30 === 0
    marks.push(<line key={a} x1="50" y1={major ? 6 : 8} x2="50" y2="12" transform={`rotate(${a} 50 50)`}
      className={major ? styles.major : styles.minor} />)
  }
  const cardinals = [['N', 0], [tr('E'), 90], ['S', 180], ['W', 270]]
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={styles.dial} role="img"
      aria-label={tr('Heading {deg} degrees', { deg: heading == null ? tr('unknown') : Math.round(h) })}>
      <circle cx="50" cy="50" r="46" className={styles.ring} />
      <g transform={`rotate(${-h} 50 50)`} className={live ? undefined : styles.card}>
        {marks}
        {cardinals.map(([c, a]) => (
          <text key={c} x="50" y="22" transform={`rotate(${a} 50 50)`} className={c === 'N' ? styles.north : styles.cardinal}>{c}</text>
        ))}
      </g>
      <path d="M50 3 L54 10 L46 10 Z" className={styles.lubber} />
      <path d="M50 34 L56 58 L50 54 L44 58 Z" className={styles.plane} />
    </svg>
  )
}
