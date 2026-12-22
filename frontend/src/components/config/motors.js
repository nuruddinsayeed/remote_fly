// Motor outputs: which SERVOn_FUNCTION drives which motor, and how to put
// that right by spinning them one at a time.

export const MAX_OUTPUTS = 16

// SRV_Channel function numbers. Motors 1-8 are 33-40; 9-12 jump to 82-85.
export const motorFunction = (m) => (m <= 8 ? 32 + Number(m) : 73 + Number(m))
export function motorOfFunction(f) {
  const n = Number(f)
  if (n >= 33 && n <= 40) return n - 32
  if (n >= 82 && n <= 85) return n - 73
  return null
}

// Which output channel currently carries each motor, read from the table.
export function currentOutputs(form, max = MAX_OUTPUTS) {
  const byMotor = new Map()
  for (let ch = 1; ch <= max; ch++) {
    const m = motorOfFunction(form.value(`SERVO${ch}_FUNCTION`, 0))
    if (m && !byMotor.has(m)) byMotor.set(m, ch)
  }
  return byMotor
}

/**
 * Work out the SERVOn_FUNCTION changes from a guided mapping run.
 *
 * Each step spins one test-order number. ArduPilot drives whichever motor
 * holds that test order, out of whatever output currently claims to be that
 * motor -- so a step tells us which physical propeller that output really
 * turns. The operator says which one by clicking it on the diagram, naming it
 * by the motor that belongs in that position.
 *
 * So: spinning order k drove motor `spun`, through output `out`. That output
 * physically turns the propeller at position `clicked`. The motor in position
 * `clicked` should be motor `clicked` -- therefore `out` should be assigned
 * Motor `clicked`.
 *
 * Doing that for every motor rewrites the mapping to match the wiring,
 * without anyone tracing a single wire.
 *
 * `problems` holds the texts for tr(), as [text, vars]: this file stays free
 * of the interface, so testtools/ can load it in plain Node.
 */
export function mappingFromRun(layout, outputs, observations) {
  const motorOfOrder = new Map((layout || []).map((m) => [m.order, m.m]))
  const changes = {}
  const used = new Map()
  const problems = []
  for (const { seq, clicked } of observations || []) {
    const spun = motorOfOrder.get(Number(seq))
    const out = outputs.get(spun)
    if (!spun || !out || !clicked) {
      problems.push(['step {seq} could not be used', { seq }])
      continue
    }
    if (used.has(clicked)) {
      problems.push(['motor {clicked} was picked twice', { clicked }])
      continue
    }
    used.set(clicked, out)
    changes[`SERVO${out}_FUNCTION`] = motorFunction(clicked)
  }
  // Every motor exactly once, or the aircraft ends up with two outputs
  // claiming the same motor and one claiming none.
  const want = (layout || []).map((m) => m.m)
  const missing = want.filter((m) => !used.has(m))
  if (missing.length) problems.push(['no output found for motor {v}', { v: missing.join(', ') }])
  return { changes, problems, complete: problems.length === 0 }
}

// What the operator would see if the wiring already matched: spinning this
// test order should turn the propeller at this motor's position.
export function expectedMotor(layout, seq) {
  const m = (layout || []).find((x) => x.order === Number(seq))
  return m ? m.m : null
}

export const testOrder = (layout) =>
  [...(layout || [])].sort((a, b) => a.order - b.order).map((m) => m.order)
