import { useEffect, useMemo, useRef } from 'react'
import { useFollow } from '../../lib/liveAttitude'
import { watchPixels } from '../../lib/pixels'
import { useTheme } from '../../lib/theme'
import { drawHorizon, heading, number } from './horizon'
import s from './Status.module.css'
import { lang, tr } from '../../i18n'

const READ_MS = 100            // the numbers change at a pace that can be read

/**
 * The flight display; how it is drawn is in horizon.js.
 *
 * attitude: telemetry's {roll_deg, pitch_deg, yaw_deg}, or null.
 * speed and climb in m/s, height in m; null for what is not known.
 */
export default function FlightDisplay ({ attitude, speed = null, height = null, climb = null, dim = false }) {
  const canvas = useRef()
  const size = useRef(null)
  const at = useRef(null)      // what it shows at the moment,
  const read = useRef(null)    // and its numbers
  const theme = useTheme()
  const words = useMemo(() => [tr('Roll'), tr('Pitch'), tr('E')], [lang()])

  const draw = () => {
    if (!size.current || !at.current) return
    const { w, h, ratio, font } = size.current
    const { theme: look, words: named } = at.current
    const g = canvas.current.getContext('2d')
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    drawHorizon(g, w, h, at.current, { read: read.current, theme: look, words: named, font })
  }

  useEffect(() => watchPixels(canvas.current, (w, h, ratio) => {
    Object.assign(canvas.current, { width: w, height: h })
    size.current = { w: w / ratio, h: h / ratio, ratio, font: getComputedStyle(canvas.current).fontFamily }
    draw()                                                   // at once: a new size empties the picture
  }), [])

  useFollow(attitude, { speed, height, climb, theme, words }, (now, { goal, moved }) => {
    at.current = now
    const time = performance.now()
    const old = read.current
    const due = !old || (time - old.time >= READ_MS && Object.keys(goal).some((k) => goal[k] !== old[k]))
    if (due) read.current = { ...goal, time }
    if (moved || due) draw()
  })

  return (
    <div className={`${s.display} ${dim ? s.dim : ''}`}>
      <canvas ref={canvas} className="mono" role="img" aria-label={!attitude ? tr('No attitude from the drone yet')
        : tr('Flight display: roll {r}°, pitch {p}°, heading {h}°, speed {v} m/s, height {a} m, climb {c} m/s', {
          r: number(attitude.roll_deg, 1),
          p: number(attitude.pitch_deg, 1),
          h: heading(attitude.yaw_deg),
          v: number(speed, 1),
          a: number(height, 1),
          c: number(climb, 1),
        })} />
    </div>
  )
}
