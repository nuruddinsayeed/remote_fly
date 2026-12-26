// What the engine has to say: events for the page ('telemetry', 'attitude',
// 'params', 'logs', 'log') and the log lines, of which the newest are kept.

const KEEP = 600

// Seconds on a clock that never jumps. It starts far from zero so that 0 can
// mean "long ago" for a time that has not happened yet, as in the backend.
export const mono = () => 1e6 + performance.now() / 1000
/** Seconds since 1970, for anything shown to a person. */
export const wall = () => Date.now() / 1000
export const sleep = (s) => new Promise((resolve) => { setTimeout(resolve, s * 1000) })

export class Bus {
  constructor () {
    this.log = []
    this.listeners = new Set()
  }

  /** fn(type, data) for every event; returns how to stop listening. */
  on (fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  publish (type, data) {
    for (const fn of this.listeners) fn(type, data)
  }

  logline (source, text, level = 'info') {
    const entry = { t: wall(), source, level, text: text.trimEnd() }
    this.log.push(entry)
    if (this.log.length > KEEP) this.log.splice(0, this.log.length - KEEP)
    this.publish('log', entry)
  }

  recent (n = 300) {
    return this.log.slice(-n)
  }
}
