// What Chrome checks before it opens a port of Web Serial, with its words, so
// that a pretend port refuses what the real one does. web_server.mjs puts this
// into the page as well.
const MOST = 16 * 1024 * 1024

/** Throws like SerialPort.open(options). */
export function checkOptions (options = {}) {
  const wrong = (why) => new TypeError(`Failed to execute 'open' on 'SerialPort': ${why}`)
  const number = (name, usual) => {
    const value = options[name] ?? (options[name] === null ? 0 : usual)
    if (value === undefined) throw wrong(`Failed to read the '${name}' property from 'SerialOptions': Required member is undefined.`)
    const n = Math.trunc(Number(value))
    if (!(n >= 0 && n <= 0xffffffff)) throw wrong(`Failed to read the '${name}' property from 'SerialOptions': Value is outside the 'unsigned long' value range.`)
    return n
  }
  if (!number('baudRate')) throw wrong('Requested baud rate must be greater than zero.')
  const size = number('bufferSize', 255)
  if (!size || size > MOST) throw wrong(`Requested buffer size (${size} bytes) must be between one and ${MOST} bytes.`)
}
