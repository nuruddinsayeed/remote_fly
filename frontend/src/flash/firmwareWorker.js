// What the Firmware page has done beside it: reading ArduPilot's list, which
// would hold the page up, and a timer. A browser wakes a page that nobody looks
// at only once a second, and flashing goes on in one.
//
//   { id, list }    answered with { id, result }, the boards of list.js, or { id, error }
//   { id, wait }    answered with { id } after so many milliseconds
import { readList } from './list.js'

const LIST_MS = 60_000

async function boards (url) {
  const controller = new AbortController()
  const late = setTimeout(() => controller.abort(), LIST_MS)
  try {
    const res = await fetch(url, { cache: 'no-cache', signal: controller.signal })       // asks whether it has changed
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await readList(res.body.pipeThrough(new DecompressionStream('gzip')))
  } finally {
    clearTimeout(late)
  }
}

self.onmessage = ({ data: { id, list, wait } }) => {
  if (list) boards(list).then((result) => postMessage({ id, result }), (e) => postMessage({ id, error: e.message }))
  else setTimeout(() => postMessage({ id }), wait)
}
