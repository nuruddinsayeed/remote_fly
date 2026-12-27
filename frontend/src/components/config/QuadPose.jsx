import { useEffect, useRef } from 'react'
import { watchPixels } from '../../lib/pixels'
import { ATTITUDES } from '../../lib/rotations'
import { useTheme } from '../../lib/theme'
import PlainDrone from '../drone/PlainDrone'
import { useStage } from '../drone/useStage'
import s from './Sensors.module.css'
import { tr } from '../../i18n'

// The drone on the bench, in one of the attitudes a calibration asks for. It is
// seen from behind, as the texts have it: the camera faces away from you, and
// its left side is on your left. When the next attitude is asked for it turns
// there, which shows how to turn the real one.
//
// The pose *is* the rotation in ATTITUDES (lib/rotations.js), the table the
// orientation detector reads too, so that the picture cannot disagree with what
// the flight controller waits for. The first build of this page kept its own
// copy, got the sign of the pitch backwards, and drew nose up for nose down and
// the other way round. test_rotations.mjs checks each rotation against its own
// `down` vector.

export const POSE_TITLE = {
  level: 'Level, right way up',
  left: 'On its left side',
  right: 'On its right side',
  nose_down: 'Nose down',
  nose_up: 'Nose up',
  back: 'Upside down, on its back',
}

export const POSE_HOW = {
  level: 'Flat on the bench, camera facing away from you, props clear of the edge.',
  left: 'Lay it on its left-hand arms, nose still pointing the same way.',
  right: 'Lay it on its right-hand arms, nose still pointing the same way.',
  nose_down: 'Stand it on the camera end, tail straight up.',
  nose_up: 'Stand it on the tail end, camera straight up.',
  back: 'Turn it fully over so it rests on the tops of its motors.',
}

const VIEW = 35                // the heading the viewer faces: the nose, at 0, points away and a little to the left
const TURN = 1.2               // seconds from one attitude to the next

function PoseIn3D ({ stage, roll, pitch }) {
  const canvas = useRef()
  const at = useRef({ roll, pitch })                         // how it is drawn at the moment
  const theme = useTheme()
  const draw = useRef()
  draw.current = () => { if (canvas.current.width) stage.lay(canvas.current, theme, { ...at.current, view: VIEW }) }

  useEffect(() => {
    const from = at.current
    const there = from.roll === roll && from.pitch === pitch
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let begin
    let raf = requestAnimationFrame(function step (now) {
      begin ??= now
      const x = there || still ? 1 : Math.min(1, (now - begin) / 1000 / TURN)
      const k = x * x * (3 - 2 * x)                          // it starts and stops gently
      at.current = { roll: from.roll + (roll - from.roll) * k, pitch: from.pitch + (pitch - from.pitch) * k }
      draw.current()
      if (x < 1) raf = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(raf)
  }, [roll, pitch, theme])

  useEffect(() => {
    const again = () => draw.current()
    const stop = watchPixels(canvas.current, (w, h, ratio) => {
      const k = Math.min(1, 2 / ratio)                       // finer than this nobody sees
      Object.assign(canvas.current, { width: Math.round(w * k), height: Math.round(h * k) })
      again()
    })
    stage.canvas.addEventListener('webglcontextrestored', again)
    return () => { stop(); stage.canvas.removeEventListener('webglcontextrestored', again) }
  }, [])

  return <canvas ref={canvas} width={0} height={0} />
}

/** `pose` is the position's name as ArduPilot asks for it: level, left, right,
    nose_down, nose_up, back. */
export default function QuadPose ({ pose, dim = false }) {
  const stage = useStage()
  const [roll, pitch] = (ATTITUDES[pose] || ATTITUDES.level).rot
  return (
    <div className={`${s.pose} ${dim ? s.poseDim : ''}`} role="img" aria-label={tr(POSE_TITLE[pose])}>
      {stage ? <PoseIn3D stage={stage} roll={roll} pitch={pitch} />
        : stage === null && <PlainDrone roll={roll} pitch={pitch} view={VIEW} lying />}
    </div>
  )
}
