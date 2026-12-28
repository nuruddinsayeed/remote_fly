// ArduPilot's firmware list: for which boards there is firmware, and where.
//
// The list names every file on firmware.ardupilot.org, more than a hundred
// thousand of them in 90 MB of JSON. It is read piece by piece, and only what
// the Firmware page needs is kept: boards, and for each vehicle its versions.

// The same files as on firmware.ardupilot.org, on another server of ArduPilot
// that lets web pages have them. That one does not.
export const FILES = 'https://autotest.ardupilot.org/binaries/'
export const LIST = `${FILES}manifest.json.gz`

// ArduPilot's name for a vehicle in the list, and ours
const VEHICLES = { Copter: 'Copter', HELICOPTER: 'Helicopter', FIXED_WING: 'Plane', GROUND_ROVER: 'Rover',
  SUBMARINE: 'Sub', ANTENNA_TRACKER: 'Antenna Tracker', Blimp: 'Blimp' }

const FORMAT = /"format":\s*"(apj|hex)"/
const HEX = /"url":\s*"([^"]+)_with_bl\.hex"/

/** The files of an .apj or a .hex, from the address in the list. */
const path = (url) => url.replace(/^https?:\/\/[^/]+\//, '').replace(/\.apj$/, '')

/** '4.7.3' before '4.7.2', and each before its beta. */
export function newerFirst (a, b) {
  const parts = (v) => v.split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x))
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0)
  return a.length - b.length || a.localeCompare(b)
}

/**
 * Read the unpacked list from a stream of bytes. Returns the boards by name:
 *
 *   { name, brand, vehicles: { Copter: [{ version, stable, id, at, hex }] } }
 *
 * with the versions newest first. `at` is where its files are: FILES + at +
 * '.apj', and '_with_bl.hex' if `hex` is set. `id` is the number that the
 * board's bootloader knows itself by; a board can have had another one in old
 * versions.
 */
export async function readList (bytes) {
  const boards = new Map()
  const withBootloader = new Set()
  const take = (text) => {
    const format = FORMAT.exec(text)?.[1]
    if (format === 'hex') {
      const at = HEX.exec(text)?.[1]
      if (at) withBootloader.add(path(at))
    } else if (format === 'apj') {
      addTo(boards, JSON.parse(`${text.slice(text.lastIndexOf('{'))}}`))
    }
  }
  // the entries have nothing in braces inside them
  let rest = ''
  const reader = bytes.pipeThrough(new TextDecoderStream()).getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const entries = (rest + value).split('}')
    rest = entries.pop()
    entries.forEach(take)
  }
  return [...boards.values()].map((board) => finish(board, withBootloader))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }))
}

function addTo (boards, e) {
  const vehicle = VEHICLES[e['mav-type']]
  // firmware for a CAN device or for a simulation on the board is not for flying
  if (!vehicle || !e.board_id || /SimOnHardWare/i.test(e.platform)) return
  let board = boards.get(e.platform)
  if (!board) boards.set(e.platform, board = { name: e.platform, brand: null, vehicles: {} })
  board.brand ||= e.brand_name || null
  const [kind, release] = e['mav-firmware-version-type'].split('-')      // 'STABLE-4.7.3', 'OFFICIAL', 'BETA', 'DEV'
  const version = release || (e['mav-firmware-version-str'] || e['mav-firmware-version']).replace(/^V/, '')
  const all = board.vehicles[vehicle] ??= new Map()
  // the newest stable version is there twice: under its number, where it stays, and as OFFICIAL
  if (kind === 'OFFICIAL' && all.has(version)) return
  all.set(version, { version, stable: kind === 'STABLE' || kind === 'OFFICIAL', id: e.board_id, at: path(e.url) })
}

function finish (board, withBootloader) {
  const vehicles = {}
  for (const name of Object.values(VEHICLES)) {
    const all = board.vehicles[name]
    if (!all) continue
    vehicles[name] = [...all.values()].sort((a, b) => newerFirst(a.version, b.version))
      .map((f) => ({ ...f, hex: withBootloader.has(f.at) }))
  }
  // a brand that is the same name with a space in it says nothing new
  return { ...board, brand: plain(board.brand) === plain(board.name) ? null : board.brand, vehicles }
}

// ───────────── finding a board
const plain = (text) => (text ?? '').toLowerCase().replace(/[\s_-]/g, '')

/** The boards that fit what was typed, those that begin with it first. */
export function search (boards, typed) {
  const words = typed.split(/[\s_-]+/).map(plain).filter(Boolean)
  const all = plain(typed)
  const place = (b) => (plain(b.name).startsWith(all) ? 0 : plain(b.brand).startsWith(all) ? 1 : 2)
  return boards.filter((b) => words.every((w) => plain(b.name).includes(w) || plain(b.brand).includes(w)))
    .map((b) => [place(b), b]).sort((a, b) => a[0] - b[0]).map(([, b]) => b)
}

// ArduPilot calls some boards after the family of their processor, where others
// name the processor itself: its speedybeef4v3 is Betaflight's SPEEDYBEEF405V3
const family = (text) => plain(text).replace(/f405/, 'f4').replace(/f7(22|45|65)/, 'f7').replace(/h7(43|50)/, 'h7')

const CUT = [13, 23]             // where ArduPilot cuts off a long name, depending on its version

/**
 * The boards that can be the one that says this about itself: `id` as its
 * bootloader and ArduPilot know it, `name` as ArduPilot, Betaflight or iNav
 * call it. Mostly that is one. Some boards share an id, and none may be known.
 */
export function find (boards, { id = null, name = null }) {
  const same = id === null ? boards
    : boards.filter((b) => Object.values(b.vehicles).some((all) => all.some((f) => f.id === id)))
  const by = (fits) => { const found = name ? same.filter(fits) : []; return found.length ? found : null }
  return by((b) => plain(b.name) === plain(name))
    ?? by((b) => CUT.includes(name.length) && b.name.startsWith(name))
    ?? (id === null ? by((b) => plain(b.name) === family(name)) ?? [] : same)
}
