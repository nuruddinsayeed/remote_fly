import { useEffect, useRef } from 'react'

// The drone's attitude, the moment it arrives: about 50 times a second over
// USB, 4 over the radio. It is kept here rather than in React state because
// everything that reads telemetry would re-render with it; only the pictures
// that move with the drone look here, once per frame.

const FRESH_MS = 1500          // older than this and the regular telemetry is as good
const SLOW_MS = 250            // the radio's pace, assumed until measured
const TAU = 0.12               // seconds: how slowly a picture may catch up with a new value
const TAU_MIN = 0.01           // and how quickly: enough to take the edge off the jitter
const THERE = 0.005            // closer than this, a value has arrived

let last = null                // {roll_deg, pitch_deg, yaw_deg}
let at = -Infinity             // when it arrived
let gap = SLOW_MS              // the usual time between two, in ms

export function pushAttitude(d) {
  const now = performance.now()
  const dt = now - at
  gap = dt > FRESH_MS ? SLOW_MS : gap + (dt - gap) * 0.15
  last = d
  at = now
}

/** The newest attitude, or null when none has come for a while. */
export function liveAttitude() {
  return last?.roll_deg != null && performance.now() - at < FRESH_MS ? last : null
}

const ANGLES = ['roll', 'pitch', 'yaw']
const ROUND = ['roll', 'yaw', 'view']          // these go all the way round: the short way, then
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180

/**
 * For the pictures that move with the drone: calls `draw(now, {goal, moved, dt})`
 * once per frame, where `now` holds roll, pitch and yaw on their way to the
 * newest attitude, and whatever is in `others` on its way as well.
 *
 * attitude: telemetry's {roll_deg, pitch_deg, yaw_deg}, or null. The live
 * stream takes its place while there is one. The picture eases toward each
 * attitude over about half the time between two of them: at USB's 50 a second
 * that is next to nothing and it keeps up with the hand holding the drone; at
 * the radio's 4 it moves rather than jumps.
 *
 * others: numbers move in the same way, slowly; anything else just changes.
 * `goal` has the values as they arrived, and `moved` says whether `now` is
 * any different from the frame before.
 */
export function useFollow(attitude, others, draw) {
  const latest = useRef()
  latest.current = { attitude, others, draw }
  useEffect(() => {
    const now = {}
    let before = performance.now()
    let raf = requestAnimationFrame(function frame(time) {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.2, Math.max(0, time - before) / 1000)
      before = time
      const { attitude: told, others: rest, draw: show } = latest.current
      const live = told && liveAttitude()
      const a = live || told
      const goal = { roll: a?.roll_deg ?? null, pitch: a?.pitch_deg ?? null, yaw: a?.yaw_deg ?? null, ...rest }
      const slow = 1 - Math.exp(-dt / TAU)
      const fast = live ? 1 - Math.exp(-dt / Math.min(TAU, Math.max(TAU_MIN, gap / 2000))) : slow
      let moved = false
      for (const k of Object.keys(goal)) {
        if (typeof goal[k] === 'number' && !(Math.abs(goal[k]) < 1e6)) goal[k] = null        // no number, or nonsense
        if (typeof now[k] !== 'number' || typeof goal[k] !== 'number') {
          if (now[k] === goal[k]) continue
          now[k] = goal[k]
        } else {
          const d = ROUND.includes(k) ? wrap(goal[k] - now[k]) : goal[k] - now[k]
          if (Math.abs(d) < THERE) continue
          now[k] += d * (ANGLES.includes(k) ? fast : slow)
        }
        moved = true
      }
      show(now, { goal, moved, dt })
    })
    return () => cancelAnimationFrame(raf)
  }, [])
}
