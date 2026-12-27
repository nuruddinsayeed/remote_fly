import { useLayoutEffect, useRef, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import styles from './ParamsLine.module.css'
import { tr } from '../../i18n'

// The line below the top bar while the parameters are being loaded. That
// starts by itself when a drone connects, takes seconds over USB and longer
// over the radio, and goes on while you are on another tab, so it is shown on
// all of them.
//
// Its length is the share of parameters that have really arrived. Before the
// flight controller has said how many there are, a short piece travels across
// instead. It is a line and nothing more: only when it has ended does it say
// for a moment how many were loaded. The Params page has the running count.
const FADE_MS = 350        // matches the fade in the stylesheet
const ENDS = {
  ready: { ms: 2500, text: (p) => tr('{n} parameters loaded', { n: p.count }) },
  partial: { ms: 5000, warn: true,
    text: (p) => tr('{have} of {n} parameters loaded', { have: p.received, n: p.count }) },
  failed: { ms: 5000, warn: true, text: () => tr('The parameters could not be loaded') },
}

export default function ParamsLine () {
  const { paramRead, wsUp } = useDrone()
  // with the backend gone nothing more is heard, and the last word would be
  // "reading" for ever
  const reading = wsUp && paramRead?.status === 'reading'
  const was = useRef(false)
  const [ended, setEnded] = useState(null)      // how the last one went, while that is shown
  const [leaving, setLeaving] = useState(false)

  useLayoutEffect(() => {
    if (reading) {
      was.current = true
      setEnded(null)
      setLeaving(false)
      return undefined
    }
    if (!was.current) return undefined
    was.current = false
    const ms = ENDS[paramRead?.status]?.ms || 0
    setEnded(paramRead)
    const fade = setTimeout(() => setLeaving(true), ms)
    const gone = setTimeout(() => setEnded(null), ms + FADE_MS)
    return () => { clearTimeout(fade); clearTimeout(gone) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading])

  const p = reading || was.current ? paramRead : ended
  if (!p) return null
  const end = ENDS[p.status]
  const waiting = !end && !p.count
  const pct = p.status === 'ready' ? 100 : p.pct || 0

  return (
    <div className={`${styles.anchor} ${end?.warn ? styles.warn : ''} ${leaving ? styles.leaving : ''}`}>
      {/* keyed by the read, so a second one starts from the left rather than
          running backwards from where the first one ended */}
      <div key={p.started || 0} role="progressbar" aria-label={tr('Loading parameters')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={waiting ? undefined : Math.round(pct)}
        className={`${styles.line} ${end ? styles.still : ''}`}>
        {waiting ? <span className={styles.search} />
          : <span className={styles.fill} style={{ transform: `scaleX(${pct / 100})` }} />}
      </div>
      {end && <span role="status" className={styles.end}>{end.text(p)}</span>}
    </div>
  )
}
