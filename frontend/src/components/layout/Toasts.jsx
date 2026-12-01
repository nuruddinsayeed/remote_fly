import { useDrone } from '../../context/DroneContext'
import styles from './Toasts.module.css'

export default function Toasts() {
  const { toasts } = useDrone()
  return (
    <div className={styles.stack} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`${styles.toast} ${styles[t.level] || ''}`}>{t.text}</div>
      ))}
    </div>
  )
}
