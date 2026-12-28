import { useEffect, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import MissionLog from './MissionLog'
import styles from './MissionLog.module.css'
import { tr } from '../../i18n'

/** Whether the element can be seen, and more of it than its upper edge. */
function useInView (ref) {
  const [inView, setInView] = useState(true)
  useEffect(() => {
    // a busy page hears of several changes at once, the oldest first
    const watch = new IntersectionObserver((all) => setInView(all.at(-1).isIntersecting), { rootMargin: '0px 0px -180px' })
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [ref])
  return inView
}

/**
 * The newest line of the log, floating at the bottom of the window for as long
 * as the log itself is further down the page; a tap opens the whole log there.
 *
 * of: a ref to the element with the log.
 */
export default function FloatingLog ({ of }) {
  const { logs } = useDrone()
  const [open, setOpen] = useState(false)
  const there = useInView(of)
  const last = logs[logs.length - 1]

  useEffect(() => {
    if (!open || there) return undefined
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); e.preventDefault() } }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open, there])

  if (there || !last) return null
  if (open) return <div className={`${styles.floating} ${styles.whole}`}><MissionLog onClose={() => setOpen(false)} /></div>
  return (
    <button type="button" className={`${styles.floating} ${styles.newest} ${styles[last.level] || ''}`}
      onClick={() => setOpen(true)} title={tr('Show the log')} data-floating-log>
      <Icon name="log" size={16} />
      <span className={`${styles.text} mono`}>{last.text}</span>
      <Icon name="chevron" size={16} className={styles.up} />
    </button>
  )
}
