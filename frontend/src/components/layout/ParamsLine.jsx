import { useEffect, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import styles from './ParamsLine.module.css'
import { tr } from '../../i18n'

// The line along the top of the window while parameters are being read. Over
// the radio that takes minutes, and it carries on while you are on another
// tab, so it is shown on all of them.
//
// Its length is the share of parameters that have really arrived. Before the
// flight controller has said how many there are, a short piece travels across
// instead. A finished read runs to the right-hand edge and then fades; one
// that failed or was cancelled fades where it stopped.
const FADE_MS = 700        // matches the fade in the stylesheet

export default function ParamsLine () {
  const { paramRead, wsUp } = useDrone()
  // with the backend gone nothing more is heard, and the last word would be
  // "reading" for ever
  const reading = wsUp && paramRead?.status === 'reading'
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (reading) { setShown(true); return undefined }
    const t = setTimeout(() => setShown(false), FADE_MS)
    return () => clearTimeout(t)
  }, [reading])

  if (!reading && !shown) return null
  const pct = paramRead?.status === 'ready' ? 100 : paramRead?.pct || 0
  const waiting = reading && !paramRead.count

  return (
    // keyed by the read, so a second one starts from the left rather than
    // running backwards from where the first one ended
    <div key={paramRead?.started || 0} role="progressbar" aria-label={tr('Reading parameters')}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={waiting ? undefined : Math.round(pct)}
      className={`${styles.line} ${reading ? '' : styles.leaving}`}>
      {waiting ? <span className={styles.search} />
        : <span className={styles.fill} style={{ transform: `scaleX(${pct / 100})` }} />}
    </div>
  )
}
