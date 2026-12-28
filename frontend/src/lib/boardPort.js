// The browser's port that a board was last reached through. The Firmware page
// goes on with the one that the drone is connected over, instead of asking the
// operator for it again.
import { usbIds } from '../engine/usbPort'

let last = null
let ids = null

export function usedPort (port) {
  last = port
  ids = port && usbIds(port)
}

/** That port if it is plugged in, or the one that has taken its place: a board
    that has restarted has a new one. Null when that is not certain. */
export async function boardPort () {
  const all = await navigator.serial.getPorts()
  if (all.includes(last)) return last
  const alike = all.filter((p) => ids && usbIds(p) === ids)
  return alike.length === 1 ? alike[0] : null
}
