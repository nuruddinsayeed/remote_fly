import { useEffect, useRef, useState } from 'react'
import { useFollow } from '../../lib/liveAttitude'
import { watchPixels } from '../../lib/pixels'
import { useTheme } from '../../lib/theme'
import PlainDrone from '../drone/PlainDrone'
import { useStage } from '../drone/useStage'
import s from './Status.module.css'
import { tr } from '../../i18n'

// The drone as the flight controller says it is right now, turned by the
// reported roll, pitch and yaw over a compass rose on the floor. The view is
// from behind and above, so with the front reset the nose points away from
// you, as when you fly it. Without a graphics card a simpler drawing takes the
// place of the 3D one.

function LiveIn3D ({ stage, attitude, view, armed }) {
  const box = useRef()
  const at = useRef(null)                                    // how the drone is drawn at the moment
  const theme = useTheme()
  const east = tr('E')

  const draw = (dt) => {
    const { roll, pitch, yaw, view: front, armed: turning } = at.current
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    stage.draw({ roll: roll ?? 0, pitch: pitch ?? 0, yaw: yaw ?? front, view: front }, { armed: turning, still, dt })
  }

  useEffect(() => { stage.dress(theme, ['N', east, 'S', 'W']) }, [theme, east])

  useEffect(() => {
    box.current.append(stage.canvas)
    const stop = watchPixels(stage.canvas, (w, h, ratio) => {
      const k = Math.min(1, 2 / ratio)                       // finer than this nobody sees
      stage.resize(Math.round(w * k), Math.round(h * k))
      if (at.current) draw(0)                                // at once: a new size empties the picture
    })
    return () => { stop(); stage.canvas.remove() }
  }, [])

  useFollow(attitude, { view, armed }, (now, { moved, dt }) => {
    at.current = now
    if (moved || stage.dirty) draw(dt)
  })
  return <div ref={box} />
}

function LivePlain ({ attitude, view, armed }) {
  const [at, setAt] = useState({ view })
  useFollow(attitude, { view }, (now, { moved }) => { if (moved) setAt({ ...now }) })
  return <PlainDrone roll={at.roll ?? 0} pitch={at.pitch ?? 0} yaw={at.yaw ?? at.view} view={at.view} armed={armed} />
}

/**
 * attitude: telemetry's {roll_deg, pitch_deg, yaw_deg}, or null.
 * view: the heading the viewer faces (the "front" offset), in degrees.
 */
export default function LiveDrone ({ attitude, view = 0, armed = false, dim = false }) {
  const stage = useStage()
  return (
    <div className={`${stage === null ? s.plain : s.drone} ${dim ? s.dim : ''}`} role="img" aria-label={attitude
      ? tr('Drone attitude: roll {r}°, pitch {p}°, heading {h}°', { r: attitude.roll_deg?.toFixed(0), p: attitude.pitch_deg?.toFixed(0), h: Math.round(((attitude.yaw_deg % 360) + 360) % 360) })
      : tr('No attitude from the drone yet')}>
      {stage ? <LiveIn3D stage={stage} attitude={attitude} view={view} armed={armed} />
        : stage === null && <LivePlain attitude={attitude} view={view} armed={armed} />}
    </div>
  )
}
