import { useEffect, useState } from 'react'

// The drone's attitude, the moment it arrives: about 50 times a second over
// USB, 4 over the radio. It is kept here rather than in React state because
// everything that reads telemetry would re-render with it; only the pictures
// that move with the drone look here, once per frame.

const FRESH_MS = 1500          // older than this and the regular telemetry is as good
const SLOW_MS = 250            // the radio's pace, assumed until measured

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

/** The usual time between two attitudes, in seconds. */
export function attitudeGap() {
  return gap / 1000
}

/** The live attitude for text and dials, read `hz` times a second; `fallback`
    (telemetry's own) when there is no live one. */
export function useLiveAttitude(fallback, hz) {
  const [live, setLive] = useState(liveAttitude)
  useEffect(() => {
    const id = setInterval(() => setLive(liveAttitude()), 1000 / hz)
    return () => clearInterval(id)
  }, [hz])
  return fallback ? live || fallback : null
}
