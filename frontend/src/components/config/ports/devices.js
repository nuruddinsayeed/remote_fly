// What can be plugged into a serial port, how to tell what is plugged in, and
// which parameters make it work.
//
// No React in here. Everything takes `form` (useParamForm), reads the staged
// values through it, and returns a list of parameter changes for the page to
// stage. Nothing in this file writes to the drone.
import { tr } from '../../../i18n'

// ── protocols and speeds ────────────────────────────────────────────────────

// SERIALn_PROTOCOL, from the firmware's own documentation.
export const PROTOCOL_NAMES = {
  '-1': 'None', 1: 'MAVLink1', 2: 'MAVLink2', 3: 'Frsky D', 4: 'Frsky SPort',
  5: 'GPS', 7: 'Alexmos gimbal', 8: 'Gimbal', 9: 'Rangefinder',
  10: 'FrSky SPort Passthrough', 11: 'Lidar360', 13: 'Beacon',
  14: 'Volz servo', 15: 'SBus servo', 16: 'ESC telemetry',
  17: 'Devo telemetry', 18: 'OpticalFlow', 19: 'RobotisServo',
  20: 'NMEA output', 21: 'WindVane', 22: 'SLCAN', 23: 'RCIN',
  24: 'MegaSquirt EFI', 25: 'LTM', 26: 'RunCam', 27: 'HottTelem',
  28: 'Scripting', 29: 'Crossfire VTX', 30: 'Generator', 31: 'Winch',
  32: 'MSP', 33: 'DJI FPV', 34: 'AirSpeed', 35: 'ADSB', 36: 'AHRS',
  37: 'SmartAudio', 38: 'FETtecOneWire', 39: 'Torqeedo', 40: 'AIS',
  41: 'CoDevESC', 42: 'DisplayPort', 43: 'MAVLink High Latency',
  44: 'IRC Tramp', 45: 'DDS XRCE', 46: 'IMU data', 48: 'PPP',
  49: 'i-BUS telemetry', 50: 'IOMCU',
}
export const protocolName = (p) => tr(PROTOCOL_NAMES[p]) || tr('Protocol {p}', { p })

// SERIALn_BAUD is a short code, not the speed divided by a thousand: 57 is
// 57600 and 1 is 1200. The codes the firmware does not list are thousands.
const BAUD_CODES = {
  1: 1200, 2: 2400, 4: 4800, 9: 9600, 19: 19200, 38: 38400, 57: 57600,
  100: 100000, 111: 111100, 115: 115200, 230: 230400, 256: 256000,
  460: 460800, 500: 500000, 921: 921600, 1500: 1500000, 2000: 2000000,
}
export const baudRate = (code) => BAUD_CODES[code]
  || (code > 2000 ? code : code * 1000)

const BAUD_LIST = [1, 2, 4, 9, 19, 38, 57, 111, 115, 230, 256, 460, 500, 921, 1500]

/** Options for a baud dropdown; `also` keeps an unlisted current value in it. */
export function baudOptions (also) {
  const list = BAUD_LIST.slice()
  if (also != null && also > 0 && !list.includes(also)) list.push(also)
  return list.sort((a, b) => a - b)
    .map((v) => ({ value: String(v), label: String(baudRate(v)) }))
}
export function protocolOptions (also) {
  const known = Object.entries(PROTOCOL_NAMES)
    .map(([v, l]) => [Number(v), l])
  if (also != null && !(String(also) in PROTOCOL_NAMES)) known.push([also, tr('unknown')])
  return known.sort((a, b) => a[0] - b[0])
    .map(([v, l]) => ({ value: String(v), label: `${v}: ${tr(l)}` }))
}

// ── ports and MAVLink channels ──────────────────────────────────────────────

/** The protocols that make a port a MAVLink channel. */
export const IS_MAV = (p) => p === 1 || p === 2 || p === 43

// More than any board has. ArduPilot stops at SERIAL9 today.
const LAST_PORT = 24
const portNumbers = Array.from({ length: LAST_PORT + 1 }, (_, i) => i)

export const protocolOf = (form, n) => form.value(`SERIAL${n}_PROTOCOL`, -1)
export const baudOf = (form, n) => form.value(`SERIAL${n}_BAUD`, null)

/** Every serial port this board has, without SERIAL0 (the USB socket). */
export const portsOf = (form) => portNumbers
  .filter((n) => n > 0 && form.has(`SERIAL${n}_PROTOCOL`))

/**
 * The ports that are MAVLink, in the order the firmware numbers them.
 *
 * ArduPilot hands out its MAVLink channels in serial-port order and the count
 * starts at SERIAL0 — the USB console, which is MAVLink by default and is
 * therefore nearly always the first. Leaving it out shifts every other port
 * down one, and the settings shown against a port belong to another one.
 *
 * `change` is a protocol to assume for some ports: {3: 2} asks what the
 * numbering would be with SERIAL3 set to MAVLink2.
 */
export function mavPorts (form, change = {}) {
  return portNumbers.filter((n) => form.has(`SERIAL${n}_PROTOCOL`)
    && IS_MAV(n in change ? change[n] : protocolOf(form, n)))
}

/** Which MAVn_* parameter group belongs to SERIALn, or null. */
export function mavChannel (form, n) {
  const at = mavPorts(form).indexOf(n)
  return at < 0 ? null : at + 1
}

// The stream rates of one channel: MAV3_EXTRA1 on 4.7 and later, SR2_EXTRA1
// before. Both count the MAVLink channels, not the serial ports, and the old
// name counts from zero.
export const RATES = ['RAW_SENS', 'EXT_STAT', 'RC_CHAN', 'RAW_CTRL',
  'POSITION', 'EXTRA1', 'EXTRA2', 'EXTRA3', 'PARAMS', 'ADSB']
// what ExpressLRS asks for on its channel: 1 everywhere but these
const ELRS_OFF = new Set(['ADSB', 'PARAMS', 'RAW_CTRL'])

const rateName = (mavOptions, channel, what) => (mavOptions
  ? `MAV${channel}_${what}` : `SR${channel - 1}_${what}`)

// "Don't forward MAVLink to/from this port": its own parameter from 4.7, a
// port option before.
const MAV_NO_FORWARD = 1
const PORT_NO_FORWARD = 10
const bitOn = (v, n) => Math.floor(Math.max(0, v) / 2 ** n) % 2 === 1
const withBit = (v, n, on) => (bitOn(v, n) === on ? v : v + (on ? 1 : -1) * 2 ** n)

export function noForward (form, n, mavOptions) {
  if (!mavOptions) return bitOn(form.value(`SERIAL${n}_OPTIONS`, 0), PORT_NO_FORWARD)
  const ch = mavChannel(form, n)
  return ch != null && bitOn(form.value(`MAV${ch}_OPTIONS`, 0), MAV_NO_FORWARD)
}

// ── the devices ─────────────────────────────────────────────────────────────

// `protocols` is what the device can speak, its usual one first, each with
// the speed that goes with it. `modes` are the same thing where the choice has
// to be made by a person: an ExpressLRS receiver is set to one or the other on
// the receiver, and the flight controller cannot see which.
export const DEVICES = [
  {
    id: 'elrs', name: 'ExpressLRS receiver', art: 'receiver',
    modes: [
      { id: 'mavlink', label: 'MAVLink', protocol: 2, baud: 460,
        hint: 'Control and telemetry on one link.' },
      { id: 'crsf', label: 'CRSF', protocol: 23, baud: 115,
        hint: 'Stick control, the usual setup.' },
    ],
  },
  { id: 'tramp', name: 'IRC Tramp VTX', art: 'vtx', protocols: [[44, 9]] },
  { id: 'djivtx', name: 'DJI VTX', sub: 'DisplayPort', art: 'digital',
    protocols: [[42, 115]] },
  { id: 'flowrange', name: 'Optical flow + rangefinder', art: 'flowrange',
    sensor: true, flow: true, range: true,
    protocols: [[1, 115], [2, 115], [32, 115]] },
  { id: 'range', name: 'Rangefinder', art: 'range', sensor: true, range: true,
    protocols: [[9, 115], [1, 115], [2, 115], [32, 115]] },
  { id: 'flow', name: 'Optical flow', art: 'flow', sensor: true, flow: true,
    protocols: [[18, 19], [1, 115], [2, 115], [32, 115]] },
  { id: 'gps', name: 'GPS', art: 'gps', protocols: [[5, 57]] },
  { id: 'vio', name: 'External VIO', art: 'vio', protocols: [[2, 921]] },
  { id: 'bluetooth', name: 'Bluetooth module', art: 'bluetooth', protocols: [[2, 115]] },
]
const BY_ID = new Map(DEVICES.map((d) => [d.id, d]))
export const deviceById = (id) => BY_ID.get(id) || null

// Some boards have a Bluetooth module on them, wired to one of the ports.
const BLUETOOTH_ON = { MicoAir743v2: 8, 'MicoAir743-Lite': 8, BlueBerryH743: 1 }
export const hasBluetooth = (board, n) => BLUETOOTH_ON[board] === n

const speaks = (d, protocol) => (d.modes
  ? d.modes.some((m) => m.protocol === protocol)
  : d.protocols.some(([p]) => p === protocol))

/** The usual speed of a device on a protocol. */
export function defaultBaud (d, protocol) {
  if (d.modes) return d.modes.find((m) => m.protocol === protocol)?.baud ?? null
  return d.protocols.find(([p]) => p === protocol)?.[1] ?? null
}

const RANGEFINDERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'A']
const rangeTypes = (form) => RANGEFINDERS
  .map((i) => form.value(`RNGFND${i}_TYPE`, 0)).filter((v) => v > 0)

// The driver each kind of sensor needs, by the protocol it arrives on.
const FLOW_DRIVER = { 1: 5, 2: 5, 32: 7 }
const RANGE_DRIVER = { 1: 10, 2: 10, 32: 32 }

// A flow or range sensor on MAVLink or MSP, by which drivers are switched on.
function sensorFor (form, protocol) {
  const flow = form.value('FLOW_TYPE', 0) === FLOW_DRIVER[protocol]
  const range = rangeTypes(form).includes(RANGE_DRIVER[protocol])
  return flow && range ? 'flowrange' : flow ? 'flow' : range ? 'range' : null
}

// MAVLink says nothing about what is at the other end, so this goes by how the
// port is set up. The order matters: the receiver and the sensor have marks of
// their own, and what is left over is judged last.
function mavDevice (form, n, mavOptions) {
  const all = mavPorts(form).filter((p) => p > 0)
  const receiver = form.value('RSSI_TYPE', 0) === 5
    ? all.find((p) => baudOf(form, p) === 460 && !noForward(form, p, mavOptions))
    : undefined
  if (n === receiver) return 'elrs'

  const rest = all.filter((p) => p !== receiver)
  const sensor = sensorFor(form, 2)
  if (sensor) {
    const old = rest.filter((p) => protocolOf(form, p) === 1)
    const port = rest.find((p) => noForward(form, p, mavOptions))
      ?? (old.length === 1 ? old[0] : undefined)
    if (n === port) return sensor
  }
  if (form.value('VISO_TYPE', 0) === 1 && baudOf(form, n) >= 921) return 'vio'
  return null
}

/**
 * What is on a port, or null when the port is not used.
 *
 * `chosen` is what somebody picked for this port in this browser. It wins as
 * long as the port still says the same thing, because a person knows what they
 * plugged in and the parameters often do not.
 */
export function deviceOn (form, n, mavOptions, chosen, board) {
  const protocol = protocolOf(form, n)
  if (protocol === -1) return null
  const baud = baudOf(form, n)
  const on = { port: n, protocol, baud, id: null, sure: true, staged:
    form.changed(`SERIAL${n}_PROTOCOL`) || form.changed(`SERIAL${n}_BAUD`) }
  const as = (id, sure = true) => {
    const d = BY_ID.get(id)
    return { ...on, id, sure, name: tr(d.name), art: d.art }
  }
  const other = (name, art = 'sensor') => ({ ...on, name, art })

  if (chosen && chosen.protocol === protocol && BY_ID.has(chosen.id)
    && (chosen.baud === baud
      || chosen.baud === form.onDrone(`SERIAL${n}_BAUD`))) return as(chosen.id)

  if (IS_MAV(protocol)) {
    if (hasBluetooth(board, n)) return as('bluetooth')
    const id = mavDevice(form, n, mavOptions)
    return id ? as(id, false) : { ...other(tr('MAVLink device')), sure: false }
  }
  switch (protocol) {
    case 5: return as('gps')
    case 9: return as('range')
    case 18: return as('flow')
    case 42: return as('djivtx')
    case 44: return as('tramp')
    case 23: return other(tr('RC receiver'), 'receiver')
    case 29: case 37: return other(`${protocolName(protocol)}${protocol === 37 ? ' VTX' : ''}`, 'vtx')
    case 33: return other('DJI FPV', 'digital')
    case 32: {
      const id = sensorFor(form, 32)
      return id ? as(id, false) : other(tr('MSP device'))
    }
    default: return other(protocolName(protocol))
  }
}

// ── what a choice changes ───────────────────────────────────────────────────

// Changing one port in or out of MAVLink renumbers every MAVLink port after
// it, and the per-channel settings stay behind under the old number. Left
// alone, a flow sensor's "don't forward" ends up on the radio. So each
// channel's settings move along with the port they belong to.
function moveChannels (form, n, protocol, mavOptions, want) {
  const before = mavPorts(form)
  const after = mavPorts(form, { [n]: protocol })
  const group = mavOptions ? ['OPTIONS', ...RATES] : RATES
  // A port can sit on a channel that has no parameters until the next reboot.
  // Its settings are then the ones it has on the drone, under the number the
  // drone knows it by -- so adding a device and taking it off again, without
  // writing, leaves the other ports exactly as they were.
  const asFlown = portNumbers.filter((p) => IS_MAV(form.onDrone(`SERIAL${p}_PROTOCOL`, -1)))
  const flown = (p, g) => {
    const at = asFlown.indexOf(p)
    return at < 0 ? 0 : form.onDrone(rateName(mavOptions, at + 1, g), 0)
  }
  const moved = []
  after.forEach((p, i) => {
    const was = before.indexOf(p)
    if (p === n || was < 0 || was === i) return
    moved.push({ port: p, from: was + 1, to: i + 1 })
    for (const g of group) {
      want[rateName(mavOptions, i + 1, g)] =
        form.value(rateName(mavOptions, was + 1, g), null) ?? flown(p, g)
    }
  })
  // a channel number nobody has any more: cleared, so that the next MAVLink
  // port added does not inherit a stranger's settings from it
  for (let k = after.length; k < before.length; k++) {
    for (const g of group) want[rateName(mavOptions, k + 1, g)] = 0
  }
  return { channel: after.indexOf(n) + 1 || null, moved }
}

// Split what is wanted into what can be staged now and what has no parameter
// yet: a new MAVLink channel's settings only exist after the reboot that
// creates the channel. A zero is not worth mentioning, it starts as zero.
function settle (form, want, moved, extra = {}) {
  const changes = []
  const later = []
  for (const [name, value] of Object.entries(want)) {
    if (form.has(name)) {
      const from = form.value(name, null)
      if (from !== value) changes.push({ name: form.resolve(name), from, value })
    } else if (value !== 0) {
      later.push({ name, value })
    }
  }
  return { changes, later, moved, ...extra }
}

/** Everything needed to put a device on a port. */
export function planDevice (form, n, { id, protocol, baud }, mavOptions, now = null) {
  const d = BY_ID.get(id)
  const had = protocolOf(form, n)
  const want = {
    [`SERIAL${n}_PROTOCOL`]: protocol,
    [`SERIAL${n}_BAUD`]: baud,
  }
  const { channel, moved } = moveChannels(form, n, protocol, mavOptions, want)
  const isMav = IS_MAV(protocol)
  // An option set for this wiring (half duplex, inverted) survives choosing
  // the same thing again. A different protocol is a different plug.
  const same = had === protocol || (IS_MAV(had) && isMav)
  const wasSensor = !!BY_ID.get(now?.id)?.sensor
  const quiet = (v, bit) => (d.sensor ? withBit(v, bit, true)
    : wasSensor ? withBit(v, bit, false) : v)

  let port = same ? form.value(`SERIAL${n}_OPTIONS`, 0) : 0
  if (isMav && !mavOptions) port = quiet(port, PORT_NO_FORWARD)
  want[`SERIAL${n}_OPTIONS`] = port

  if (isMav) {
    const at = mavChannel(form, n)      // its number until now, if it had one
    if (mavOptions) {
      const opts = at ? form.value(`MAV${at}_OPTIONS`, 0) : 0
      want[`MAV${channel}_OPTIONS`] = quiet(opts, MAV_NO_FORWARD)
    }
    for (const r of RATES) {
      const name = rateName(mavOptions, channel, r)
      if (id === 'elrs') want[name] = ELRS_OFF.has(r) ? 0 : 1
      else if (!at || now?.id === 'elrs') want[name] = 0
    }
    if (id === 'elrs') want.RSSI_TYPE = 5
  }
  return settle(form, want, moved, { channel })
}

/** Unplugging: protocol None, options 0, the baud rate left as it is. */
export function planRemove (form, n, mavOptions) {
  const want = { [`SERIAL${n}_PROTOCOL`]: -1, [`SERIAL${n}_OPTIONS`]: 0 }
  const { moved } = moveChannels(form, n, -1, mavOptions, want)
  return settle(form, want, moved)
}

/** What is still missing on a device that is already there. */
export function unfinished (form, on, mavOptions) {
  if (!on?.id) return { changes: [], later: [], moved: [] }
  return planDevice(form, on.port, on, mavOptions, on)
}

/**
 * Things the port alone does not do. A sensor with no driver selected is
 * wired, configured and silent, and nothing on the ports page would say why.
 * `set` is the change that fixes it, where there is one obvious change.
 */
export function notesFor (form, n, { id, protocol }) {
  const d = BY_ID.get(id)
  const out = []
  if (!d) return out
  const note = (text, set) => out.push({ text, set:
    set && Object.keys(set).every((k) => form.has(k)) ? set : null })

  if (id === 'elrs' && protocol === 23) {
    const twin = portsOf(form).find((p) => p !== n && protocolOf(form, p) === 23)
    if (twin) {
      note(tr('SERIAL{twin} is RCIN already, and the firmware accepts only one. Remove the device on SERIAL{twin}, or this receiver is ignored.', { twin }))
    }
    note(tr('The firmware sets the speed itself for CRSF, whatever the baud rate says.'))
  }
  if (id === 'elrs' && protocol === 2) {
    note(tr('The receiver and the transmitter have to be set to MAVLink as well, in the ExpressLRS Lua script.'))
  }
  if (id === 'bluetooth') {
    note(tr('The module needs the same baud rate. A new HC-05 or HC-06 has 9600, one that is built into the board 115200.'))
  }
  if (id === 'tramp') {
    if (form.has('VTX_ENABLE') && form.value('VTX_ENABLE', 0) !== 1) {
      note(tr('VTX_ENABLE is 0, so the flight controller does not talk to the VTX.'),
        { VTX_ENABLE: 1 })
    }
    note(tr('The firmware always talks to Tramp at 9600, whatever the baud rate says.'))
  }
  if (id === 'djivtx' && form.value('OSD_TYPE', 0) !== 5 && form.value('OSD_TYPE2', 0) !== 5) {
    // the second slot when the first is busy drawing on an analogue camera
    const slot = form.value('OSD_TYPE', 0) > 0 && form.has('OSD_TYPE2')
      ? 'OSD_TYPE2' : 'OSD_TYPE'
    note(tr('No OSD is set to DisplayPort, so the goggles show no flight data.'),
      { [slot]: 5 })
  }
  if (d.flow) {
    const type = form.value('FLOW_TYPE', null)
    const need = FLOW_DRIVER[protocol]
    // two drivers use the plain serial protocol, and only the maker's name on
    // the sensor says which one it is
    if (type != null && (need ? type !== need : type !== 4 && type !== 8)) {
      note(need
        ? tr('FLOW_TYPE is {type}. It has to be {need} for a flow sensor on {v}.', { type, need, v: protocolName(protocol) })
        : tr('FLOW_TYPE is {type}. On this protocol it has to be 4 (CXOF) or 8 (UPFLOW), whichever the sensor is. Set it in Params.', { type }),
      need ? { FLOW_TYPE: need } : null)
    }
  }
  if (d.range) {
    const types = rangeTypes(form)
    const need = RANGE_DRIVER[protocol]
    if (need ? !types.includes(need) : !types.some((t) => t !== 10 && t !== 32)) {
      note(need
        ? tr('No rangefinder has type {need}, which is the one for {v}.', { need, v: protocolName(protocol) })
        : tr('RNGFND1_TYPE has to match the sensor (20 for a TFmini, for example). Set it in Params.'),
      need && !types.length ? { RNGFND1_TYPE: need } : null)
    }
  }
  if (id === 'gps') {
    const twin = portsOf(form).filter((p) => p !== n && protocolOf(form, p) === 5)
    if (!twin.length && form.value('GPS1_TYPE', 1) === 0) {
      note(tr('GPS1_TYPE is 0, so the GPS is not read.'), { GPS1_TYPE: 1 })
    } else if (twin.length && form.value('GPS2_TYPE', 1) === 0) {
      note(tr('SERIAL{v} is a GPS already, and GPS2_TYPE is 0, so only one of them is read.', { v: twin[0] }),
        { GPS2_TYPE: 1 })
    }
  }
  if (id === 'vio') {
    if (!form.has('VISO_TYPE')) {
      note(tr('There is no VISO_TYPE on this drone: its firmware was built without external vision, so positions sent to this port are ignored.'))
    } else if (form.value('VISO_TYPE', 0) !== 1) {
      note(tr('VISO_TYPE has to be 1 (MAVLink) before external vision is used.'),
        { VISO_TYPE: 1 })
    }
  }
  return out
}

/** The choice to start from when a device is picked for a port. */
export function startChoice (form, n, id, on) {
  const d = BY_ID.get(id)
  if (on?.id === id) return { id, protocol: on.protocol, baud: on.baud }
  if (d.modes) return { id, protocol: null, baud: null }
  // a port already talking a protocol this device can use keeps it, since
  // that is most likely the device that has been there all along
  const protocol = on && speaks(d, on.protocol) ? on.protocol : d.protocols[0][0]
  return { id, protocol, baud: on && on.protocol === protocol
    ? on.baud : defaultBaud(d, protocol) }
}

// ── remembering what somebody picked ────────────────────────────────────────

// Kept in this browser, per board. It is a name for a port and nothing else:
// the settings themselves are on the flight controller.
const KEY = 'remotefly.ports'
const store = () => {
  try { return JSON.parse(window.localStorage.getItem(KEY)) || {} } catch { return {} }
}
export const chosenFor = (board) => store()[board || '-'] || {}
export function remember (board, n, choice) {
  const all = store()
  const mine = { ...(all[board || '-'] || {}) }
  if (choice) mine[n] = choice
  else delete mine[n]
  all[board || '-'] = mine
  try { window.localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* not fatal */ }
  return mine
}
