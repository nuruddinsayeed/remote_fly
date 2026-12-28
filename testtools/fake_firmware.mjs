// Made-up firmware for the tests: files like ArduPilot's, and a list of them
// like the one on its server.
import { deflateSync } from 'node:zlib'

const text = (s) => new TextEncoder().encode(s)

/** Firmware that looks like some, with an empty part in it. */
export function made (length, empty = [0, 0]) {
  let x = length
  return Uint8Array.from({ length }, (_, i) => {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    return i >= empty[0] && i < empty[1] ? 0xff : x >> 16
  })
}

export const apj = (image, more = {}) => text(JSON.stringify({ board_id: 1179, magic: 'APJFWv1', summary: 'MicoAir743v2', image_size: image.length,
  image: deflateSync(image).toString('base64'), extf_image: '', extf_image_size: 0, ...more }))

/** The lines of a .hex. `base` is where it begins. */
export function hex (image, { base = 0x08000000, end = '\r\n' } = {}) {
  const line = (bytes) => `:${Buffer.from([...bytes, -bytes.reduce((a, b) => a + b, 0) & 0xff]).toString('hex').toUpperCase()}`
  const all = []
  for (let i = 0; i < image.length; i += 16) {
    const at = base + i
    if (i === 0 || at % 65536 === 0) all.push(line([2, 0, 0, 4, (at >>> 24) & 0xff, (at >>> 16) & 0xff]))
    const data = image.subarray(i, i + 16)
    all.push(line([data.length, (at >> 8) & 0xff, at & 0xff, 0, ...data]))
  }
  return text([...all, line([4, 0, 0, 5, 8, 0, 2, 0x99]), line([0, 0, 0, 1]), ''].join(end))
}

/** One file in the list. */
export function entry (platform, id, version, { vehicle = 'Copter', mav = vehicle, kind = 'STABLE', format = 'apj', heli = '', ...more } = {}) {
  const [type, dir, name] = { STABLE: [`STABLE-${version}`, `stable-${version}`, version], OFFICIAL: ['OFFICIAL', 'stable', version],
    BETA: ['BETA', 'beta', `${version}-beta1`], DEV: ['DEV', 'latest', `${version}-dev`] }[kind]
  const url = `https://firmware.ardupilot.org/${vehicle}/${dir}/${platform}${heli}/ardu${vehicle.toLowerCase()}${heli}${format === 'hex' ? '_with_bl.hex' : '.apj'}`
  return { vehicletype: vehicle, platform, url, 'mav-type': mav, 'mav-firmware-version-type': type, 'mav-firmware-version-str': `V${name}`,
    latest: 0, format, 'mav-firmware-version': version, ...(format === 'apj' ? { board_id: id, bootloader_str: [`${platform}-BL`], USBID: ['0x1209/0x5741'], ...more } : {}) }
}
/** The .apj, and the .hex with a bootloader beside it. */
const both = (...args) => [entry(...args), entry(args[0], args[1], args[2], { ...args[3], format: 'hex' })]

export const LIST = [
  ...both('MatekH743-bdshot', 1013, '4.7.3'), ...both('MatekH743', 1013, '4.7.3'),
  ...both('MicoAir743v2', 1179, '4.7.3', { kind: 'OFFICIAL' }), ...both('MicoAir743v2', 1179, '4.7.3', { brand_name: 'MicoAir H743 v2.0' }),
  ...both('MicoAir743v2', 1179, '4.6.3'), ...both('MicoAir743v2', 1179, '4.10.0', { kind: 'DEV' }), entry('MicoAir743v2', 1179, '4.7.4', { kind: 'BETA' }),
  ...both('MicoAir743v2', 1179, '4.7.3', { mav: 'HELICOPTER', heli: '-heli' }), ...both('MicoAir743v2', 1179, '4.7.3', { vehicle: 'Plane', mav: 'FIXED_WING' }),
  entry('KakuteF4', 70, '3.6.0'), entry('KakuteF4', 122, '4.6.3'), entry('omnibusf4pro', 70, '3.6.0'),
  entry('speedybeef4v3', 1082, '4.7.3'), entry('FlyingMoonF407', 1067, '4.7.3'), entry('FlyingMoonF427', 1068, '4.7.3'),
  entry('MatekL431-GPS', 1062, '1.8.0', { vehicle: 'AP_Periph', mav: 'CAN_PERIPHERAL' }), entry('CubeOrange-SimOnHardWare', 140, '4.7.3'),
  { ...entry('MicoAir743v2', 1179, '4.7.3'), format: 'elf', url: 'https://firmware.ardupilot.org/Copter/stable-4.7.3/MicoAir743v2/arducopter.elf' },
]
