import { useEffect, useState } from 'react'

// What draws the drone in 3D (three.js) is loaded when it is first needed, and
// there is one stage for as long as the page is open, since browsers allow
// only a few.

let stage                      // undefined until it is known, null where there is none
let coming

const getStage = () => (coming ??= import('./stage')
  .then((m) => m.createStage())
  .catch((e) => { console.warn('no 3D drone:', e); coming = null; return null })      // the next visit tries again
  .then((made) => (stage = made)))

/** The stage: undefined until it is there, null without a graphics card. */
export function useStage () {
  const [on, setOn] = useState(stage)
  useEffect(() => {
    let gone = false
    if (!on) getStage().then((made) => { if (!gone) setOn(made) })
    return () => { gone = true }
  }, [])
  return on
}
