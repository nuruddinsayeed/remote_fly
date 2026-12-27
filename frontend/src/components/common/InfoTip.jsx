import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon'
import styles from './InfoTip.module.css'
import { tr } from '../../i18n'

// An (i) that explains a field: shown on hover or keyboard focus, and pinned
// open by a click or tap (click again, Escape or a click elsewhere closes it).
export default function InfoTip({ children, label }) {
  const [hover, setHover] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [shift, setShift] = useState(0)
  const ref = useRef(null)
  const pop = useRef(null)
  const id = useId()
  const open = hover || pinned

  // a long label puts the (i) far to the right: move the tip back on screen
  useLayoutEffect(() => {
    if (!open) return
    const over = pop.current.getBoundingClientRect().right - shift + 8 - document.documentElement.clientWidth
    setShift(over > 0 ? -Math.ceil(over) : 0)
  }, [open])

  useEffect(() => {
    if (!pinned) return undefined
    const away = (e) => { if (!ref.current?.contains(e.target)) setPinned(false) }
    const esc = (e) => { if (e.key === 'Escape') { setPinned(false); setHover(false); e.preventDefault() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [pinned])

  return (
    <span ref={ref} className={styles.wrap}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" className={`${styles.btn} ${open ? styles.on : ''}`}
        aria-label={tr('About {what}', { what: label || tr('this field') })} aria-expanded={open} aria-describedby={open ? id : undefined}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPinned((p) => !p) }}
        onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
        <Icon name="info" size={14} strokeWidth={2} />
      </button>
      {open && <span ref={pop} id={id} role="tooltip" className={styles.pop}
        style={{ '--shift': `${shift}px` }}>{children}</span>}
    </span>
  )
}
