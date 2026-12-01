import styles from './StatusPill.module.css'

// tone: ok | warn | danger | idle | live | accent
export default function StatusPill({ tone = 'idle', label, value, pulse, title }) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`} title={title}>
      <span className={`${styles.dot} ${pulse ? styles.pulse : ''}`} />
      {label && <span className={styles.label}>{label}</span>}
      {value != null && <span className={styles.value}>{value}</span>}
    </span>
  )
}
