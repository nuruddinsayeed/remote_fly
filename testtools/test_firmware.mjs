// The Firmware page's work without the page (frontend/src/flash): ArduPilot's
// list, its files, what a board says about itself, and both ways to put
// firmware on it, against pretend boards (fake_flash.mjs).
//
//   node testtools/test_firmware.mjs        about ten seconds
import { deflateSync } from 'node:zlib'
import { encode, Parser } from '../frontend/src/engine/mavlink.js'
import { identify, Line, restart } from '../frontend/src/flash/board.js'
import { Bootloader, checksum } from '../frontend/src/flash/bootloader.js'
import { Dfu, sectors } from '../frontend/src/flash/dfu.js'
import { readApj, readHex } from '../frontend/src/flash/files.js'
import { find, newerFirst, readList, search } from '../frontend/src/flash/list.js'
import { apj, hex, LIST, made } from './fake_firmware.mjs'
import { FakeChip, FakeLoader, slowChecksum } from './fake_flash.mjs'
import { FakeSerial } from './fake_serial.mjs'

let ok = 0
const failed = []
const check = (name, cond, detail = '') => {
  if (cond) { ok++; console.log(`  ok   ${name}`) } else { failed.push(name); console.log(`  FAIL ${name}  ${detail}`) }
}
const error = async (fn) => { try { await fn(); return 'no error' } catch (e) { return e.message } }
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
process.on('unhandledRejection', (e) => check('no error left unhandled', false, e?.stack))

const text = (s) => new TextEncoder().encode(s)

// ───────────── the list
/** Read a list that comes in pieces of this size, as the network brings it. */
const listOf = (all, piece, spaces) => {
  const bytes = text(JSON.stringify({ 'format-version': '1.0.0', firmware: all }, null, spaces))
  return readList(new ReadableStream({ start (c) {
    for (let i = 0; i < bytes.length; i += piece) c.enqueue(bytes.slice(i, i + piece))
    c.close()
  } }))
}

// ───────────── a board on a pretend port
async function connect (what) {
  const serial = new FakeSerial()
  const port = serial.plug({ vendor: 0x1209, product: 0x5741 })
  what?.(port, serial)
  const line = new Line()
  await line.open(port)
  return { line, port, serial }
}

/** A bootloader on a port: what it says comes in pieces, as USB brings it. */
const loaderOn = async (about = {}) => {
  let loader
  const it = await connect((port) => {
    loader = new FakeLoader({ size: 300_000, say: (bytes) => { for (let i = 0; i < bytes.length; i += 3) port.say(bytes.slice(i, i + 3)) }, onStart: () => setTimeout(() => port.unplug(), 20), ...about })
    port.onwrite = (bytes) => loader.hear(bytes)
  })
  return { ...it, loader, boot: new Bootloader(it.line) }
}

/** ArduPilot on a port. */
const flightOn = (about = {}) => connect((port, serial) => {
  const { armed = false, id = 1179, banner = ['ArduCopter V4.7.3 (d9c5097c)', 'ChibiOS: 88b84600', 'MicoAir743v2 003A0038 33333530'], refuses = 0, others = [] } = about
  const say = (name, f, compid = 1) => port.say(encode(name, f, { sysid: 7, compid }))
  const parser = new Parser()
  port.sent = []
  port.onwrite = (bytes) => {
    for (const { name, f } of parser.push(bytes)) {
      port.sent.push(name)
      if (name !== 'COMMAND_LONG' || f.target_system !== 7 || f.target_component !== 1) continue
      if (f.command === 512 && f.param1 === 148 && id) say('AUTOPILOT_VERSION', { board_version: id * 65536, flight_sw_version: 1 })
      if (f.command === 42428) banner.forEach((line) => say('STATUSTEXT', { severity: 6, text: line }))
      if (f.command !== 246) continue
      port.asked = f.param1
      say('COMMAND_ACK', { command: 246, result: refuses })
      if (!refuses) setTimeout(() => port.unplug(), 30)
    }
  }
  const heart = () => {
    others.forEach((compid) => say('HEARTBEAT', { type: 26, autopilot: 8, base_mode: 128 }, compid))
    say('HEARTBEAT', { type: 2, autopilot: 3, base_mode: 81 + (armed ? 128 : 0) })
  }
  const id2 = setInterval(() => (serial.ports.includes(port) ? heart() : clearInterval(id2)), 300)
  setTimeout(() => clearInterval(id2), 8000)
})

/** Betaflight or iNav on a port. */
const otherOn = (variant, info) => connect((port) => {
  port.onwrite = (bytes) => {
    if (bytes.includes(0x52) || bytes.includes(0x23)) port.disturbed = true               // 'R' and '#'
    for (let i = 0; i + 5 < bytes.length + 0 || i === 0; i += 6) {
      const what = bytes[i + 4]
      const body = { 2: text(variant), 4: info }[bytes[i] === 0x24 && what]
      if (!body) continue
      const all = [body.length, what, ...body]
      port.say([0x24, 0x4d, 0x3e, ...all, all.reduce((a, b) => a ^ b)])
    }
  }
})
const counted = (s) => [s.length, ...text(s)]

const TESTS = {
  async 'the list' () {
    for (const [piece, spaces] of [[7, 1], [1000, 0], [1e9, 4]]) {
      const boards = await listOf(LIST, piece, spaces)
      check(`has the boards by name, in pieces of ${piece}`, boards.map((b) => b.name).join() === 'FlyingMoonF407,FlyingMoonF427,KakuteF4,MatekH743,MatekH743-bdshot,MicoAir743v2,omnibusf4pro,speedybeef4v3', boards.map((b) => b.name).join())
    }
    const boards = await listOf(LIST, 5000, 1)
    const mico = boards.find((b) => b.name === 'MicoAir743v2')
    check('with its brand and its vehicles', mico.brand === 'MicoAir H743 v2.0' && Object.keys(mico.vehicles).join() === 'Copter,Helicopter,Plane', Object.keys(mico.vehicles).join())
    const { Copter, Helicopter } = mico.vehicles
    check('the newest version first, each once', Copter.map((v) => v.version).join() === '4.10.0-dev,4.7.4-beta1,4.7.3,4.6.3', Copter.map((v) => v.version).join())
    check('and which of them are stable', Copter.map((v) => v.stable).join() === 'false,false,true,true')
    check('where the files are, under the number that stays', Copter[2].at === 'Copter/stable-4.7.3/MicoAir743v2/arducopter' && Helicopter[0].at === 'Copter/stable-4.7.3/MicoAir743v2-heli/arducopter-heli', Copter[2].at)
    check('and whether there is one with a bootloader', Copter.map((v) => v.hex).join() === 'true,false,true,true', Copter.map((v) => v.hex).join())
    check('the id it had with each version', boards.find((b) => b.name === 'KakuteF4').vehicles.Copter.map((v) => v.id).join() === '122,70')
    check('versions are numbers', ['4.7.3', '4.10.0', '4.7.4-beta1', '4.7.4', '4.8.0-dev'].sort(newerFirst).join() === '4.10.0,4.8.0-dev,4.7.4,4.7.4-beta1,4.7.3')
    check('an empty one is no accident', (await listOf([], 100, 1)).length === 0)

    const names = (all) => all.map((b) => b.name).join()
    check('typing finds a board', names(search(boards, 'mico')) === 'MicoAir743v2' && names(search(boards, 'matek h743')) === 'MatekH743,MatekH743-bdshot')
    check('also by its brand, and wherever it is in the name', names(search(boards, 'h743 v2.0')) === 'MicoAir743v2' && names(search(boards, 'beef4')) === 'speedybeef4v3')
    check('those that begin with it come first', names(search(boards, 'f4')) !== '' && names(search(boards, 'ma')).startsWith('MatekH743'))
    check('nothing typed is all of them, nonsense none', search(boards, '').length === 8 && search(boards, 'zzz').length === 0)

    const found = (who) => names(find(boards, who))
    check('a board is found by its id', found({ id: 1179 }) === 'MicoAir743v2' && found({ id: 4711 }) === '')
    check('those that share one are told apart by name', found({ id: 1013, name: 'MatekH743' }) === 'MatekH743' && found({ id: 1013, name: 'MatekH743-bds' }) === 'MatekH743-bdshot')
    check('or all offered', found({ id: 1013 }) === 'MatekH743,MatekH743-bdshot')
    check('an old id finds the boards that had it', found({ id: 70, name: 'KakuteF4' }) === 'KakuteF4' && found({ id: 70 }) === 'KakuteF4,omnibusf4pro')
    check('a name that was cut off is found', found({ name: 'MatekH743-bds' }) === 'MatekH743-bdshot')
    check('but no other beginning of one', found({ name: 'MatekH7' }) === '' && found({ name: 'Mico' }) === '')
    check('Betaflight\'s names are understood', found({ name: 'MICOAIR743V2' }) === 'MicoAir743v2' && found({ name: 'SPEEDYBEEF405V3' }) === 'speedybeef4v3')
    check('without guessing', found({ name: 'SPEEDYBEEF405MINI' }) === '' && found({ name: 'STM32H743' }) === '' && found({ name: 'FLYINGMOONF4' }) === '' && found({}) === '')
  },

  async 'the files' () {
    const image = made(10_003)
    const a = await readApj(apj(image))
    check('an .apj is read', a.kind === 'apj' && a.id === 1179 && a.name === 'MicoAir743v2' && a.extra.length === 0)
    check('and filled up to whole words', a.image.length === 10_004 && same(a.image.subarray(0, 10_003), image) && a.image[10_003] === 0xff)
    const extra = made(5000)
    const two = await readApj(apj(new Uint8Array(0), { image: '', extf_image: deflateSync(extra).toString('base64'), extf_image_size: 5000 }))
    check('also one for a memory chip only', two.image.length === 0 && same(two.extra, extra))
    check('something else is refused', await error(() => readApj(text('{"a":1}'))) === 'This is not a firmware file for ArduPilot.')
    const whole = apj(image)
    check('half a one is damaged', await error(() => readApj(whole.subarray(0, 5000))) === 'This file is damaged.')
    check('so is one that is packed badly', await error(() => readApj(apj(image, { image: deflateSync(image).subarray(0, 500).toString('base64') }))) === 'This file is damaged.')
    check('or is not as long as it says', await error(() => readApj(apj(image, { image_size: 9999 }))) === 'This file is damaged.')

    const full = made(150_001, [70_000, 90_000])
    for (const end of ['\r\n', '\n']) check('a .hex is read', same(readHex(hex(full, { end })).image, full))
    const lines = new TextDecoder().decode(hex(full)).split('\r\n')
    const without = text(lines.filter((l) => !/^:10[0-9A-F]{4}00F{32}/.test(l)).join('\n').toLowerCase())
    check('what is left out in it is empty', without.length < 400_000 && same(readHex(without).image, full), `${without.length}`)
    check('one without a bootloader is refused', await error(() => readHex(hex(full, { base: 0x08020000 }))) === 'There is no bootloader in this file. Use one that ends in _with_bl.hex.')
    check('and one for another memory', await error(() => readHex(hex(full, { base: 0x90000000 }))) === 'This file is not for the flash of an STM32 chip.')
    const wrong = hex(full); wrong[2000] = wrong[2000] === 48 ? 49 : 48
    check('a wrong digit is noticed', await error(() => readHex(wrong)) === 'This file is damaged.')
    check('and that the end is missing', await error(() => readHex(hex(full).subarray(0, 100_000 - 1))) === 'This file is damaged.')
    check('or that it is no .hex at all', await error(() => readHex(text('hello'))) === 'This file is damaged.' && await error(() => readHex(text(''))) === 'This file is damaged.')
  },

  async 'ArduPilot\'s bootloader' () {
    const image = made(100_000)
    check('its checksum', checksum(image, 120_000) === slowChecksum([...image, ...new Uint8Array(20_000).fill(0xff)]) && checksum(text('123456789')) === 0x2dfd2d88, checksum(text('123456789')).toString(16))
    const { boot, loader, line, port } = await loaderOn()
    check('is recognised', await boot.isThere())
    check('and says which board it is on', await boot.board() === 1179)
    const steps = []
    await boot.flash({ id: 1179, image, extra: new Uint8Array(0) }, (step, part) => steps.push([step, part]))
    check('nothing can run before all of it has been checked', loader.flash.subarray(0, 32).every((b) => b === 0xff))
    await boot.start()
    check('it writes the firmware', same(loader.flash.subarray(0, 100_000), image) && loader.flash.subarray(100_000).every((b) => b === 0xff) && loader.erased === 1)
    check('and tells how far it is', steps[0].join() === 'erase,' && steps.at(-1).join() === 'verify,' && steps.at(-2).join() === 'write,1'
      && steps.every(([, part], i) => !i || part === null || steps[i - 1][1] === null || part >= steps[i - 1][1]), JSON.stringify(steps.slice(0, 4)))
    await new Promise((resolve) => { setTimeout(resolve, 60) })
    check('then the board leaves', !port.plugged && line.ended)
    await line.close()
  },

  async 'what a bootloader refuses' () {
    const image = made(100_000)
    const extra = new Uint8Array(0)
    const attempt = async (about, firmware = {}) => {
      const it = await loaderOn(about)
      await it.boot.isThere()
      const why = await error(async () => { await it.boot.board(); await it.boot.flash({ id: 1179, image, extra, ...firmware }, () => {}) })
      await it.line.close()
      return [why, it.loader]
    }
    let [why, loader] = await attempt({ id: 9 })
    check('firmware for another board, before anything is erased', why === 'This firmware is for another board.' && loader.erased === 0, why)
    check('but not the one with two numbers', (await attempt({ id: 33 }, { id: 9 }))[0] === 'no error')
    ;[why, loader] = await attempt({ size: 90_000 })
    check('firmware that is too large, as well', why === 'This firmware is too large for the board.' && loader.erased === 0, why)
    for (const fail of ['erase', 'write']) check(`an error is passed on: ${fail}`, /^The board reported an error/.test((await attempt({ fail }))[0]))
    check('a bit that fell over is found', /^What is on the board is not what was written/.test((await attempt({ fail: 'keep' }))[0]))

    const it = await loaderOn()
    await it.boot.isThere(); await it.boot.board()
    const flashing = error(() => it.boot.flash({ id: 1179, image, extra }, (step, part) => { if (step === 'write' && part > 0.5) it.port.unplug() }))
    check('a cable that is pulled', await flashing === 'The connection to the board was lost. Is the cable plugged in?', await flashing)
    check('leaves nothing that could run', it.loader.first && it.loader.flash.subarray(0, 32).every((b) => b === 0xff))
  },

  async 'the port as the app opens it' () {
    let asked
    await connect((port) => { const { open } = port; port.open = (options) => { asked = options; return open.call(port, options) } })
    check('is told to pass everything on at once', asked.prompt === true && asked.baudRate === 115200, JSON.stringify(asked))
  },

  async 'a memory chip beside the processor' () {
    const [image, extra] = [made(50_000), made(20_000)]
    const attempt = async (about, firmware) => {
      const it = await loaderOn(about)
      await it.boot.isThere(); await it.boot.board()
      const steps = []
      const why = await error(async () => { await it.boot.flash({ id: 1179, image, extra, ...firmware }, (step, part) => steps.push([step, part])); await it.boot.start() })
      await it.line.close()
      return { why, steps, loader: it.loader }
    }
    const { why, steps, loader } = await attempt({ extra: 60_000 })
    check('is written first', why === 'no error' && same(loader.extra.subarray(0, 20_000), extra) && same(loader.flash.subarray(0, 50_000), image), why)
    check('and says how far it is with erasing', steps.some(([step, part]) => step === 'erase' && part > 0.3 && part < 0.9))
    check('or alone', (await attempt({ extra: 60_000 }, { image: new Uint8Array(0) })).why === 'no error')
    check('an error in between is noticed', /^The board reported an error/.test((await attempt({ extra: 60_000, fail: 'extra' })).why))
    check('a board without one', (await attempt({})).why === 'This firmware is too large for the board.')
    check('or that has not heard of them', (await attempt({ old: true })).why === 'This firmware is too large for the board.')
  },

  async 'what a board says about itself' () {
    const who = async (it) => { const { line, port } = await it; const is = await identify(line); await line.close(); return [is, port] }
    const [[ardu, port], [loader], [armed], [busy], [old], [quiet]] = await Promise.all([who(flightOn()), who(loaderOn({ id: 1013 })), who(flightOn({ armed: true })),
      who(flightOn({ others: [154, 191] })), who(flightOn({ id: 0 })), who(connect())])
    check('ArduPilot: its id and its name', ardu?.in === 'flight' && ardu.id === 1179 && ardu.name === 'MicoAir743v2' && ardu.target.join() === '7,1' && !ardu.armed, JSON.stringify(ardu))
    check('its vehicle', ardu?.vehicle === 'Copter', ardu?.vehicle)
    check('and is asked for nothing else', port.sent.every((name) => name === 'COMMAND_LONG') && port.asked === undefined)
    check('that it is armed', armed?.armed === true)
    check('a camera on the same cable is not it', busy?.id === 1179 && !busy.armed)
    check('an old one has at least a name', old?.id === null && old.name === 'MicoAir743v2', JSON.stringify(old))
    check('its bootloader: the id', loader?.in === 'bootloader' && loader.id === 1013, JSON.stringify(loader))
    check('a port that is silent: nothing', quiet === null)

    const beta = Uint8Array.from([...text('S743'), 0, 0, 2, 0x37, ...counted('STM32H743'), ...counted('MICOAIR743V2'), ...counted('MICO'), ...new Uint8Array(40)])
    const inav = Uint8Array.from([...text('M743'), 0, 0, 2, 1, ...counted('MATEKH743')])
    const [[b, bPort], [i]] = await Promise.all([who(otherOn('BTFL', beta)), who(otherOn('INAV', inav))])
    check('Betaflight: the board\'s name', b?.in === 'other' && b.name === 'MICOAIR743V2', JSON.stringify(b))
    check('without a letter that would restart it', !bPort.disturbed)
    check('iNav: the same', i?.in === 'other' && i.name === 'MATEKH743', JSON.stringify(i))
  },

  async 'into the bootloader' () {
    const { line, port } = await flightOn()
    await restart(line, [7, 1])
    check('ArduPilot is told to restart and stay there', port.asked === 3 && line.ended)
    const armed = await flightOn({ refuses: 4 })
    check('which it refuses while it is armed', await error(() => restart(armed.line, [7, 1])) === 'The board refused to restart. Is it armed?' && armed.port.plugged)
    await armed.line.close()
  },

  async 'the parts of a flash' () {
    const parts = (name) => sectors(name).map((s) => s.bytes / 1024)
    check('H743', same(parts('@Internal Flash   /0x08000000/16*128Kg'), Array(16).fill(128)))
    const f405 = sectors('@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg')
    check('F405', same(f405.map((s) => s.bytes / 1024), [16, 16, 16, 16, 64, ...Array(7).fill(128)]) && f405[5].at === 0x08020000 && f405.at(-1).at === 0x080e0000)
    check('F722', parts('@Internal Flash  /0x08000000/04*016Kg,01*64Kg,03*128Kg').reduce((a, b) => a + b) === 512)
    check('in two banks with a gap', sectors('@Internal Flash /0x08000000/2*2Kg/0x08040000/2*2Kg').map((s) => s.at.toString(16)).join() === '8000000,8000800,8040000,8040800')
    check('what can only be read is left out', parts('@Internal Flash /0x08000000/8*04Ka,2*04Kg').length === 2)
  },

  async 'a chip in DFU mode' () {
    const F4 = { map: '@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg', size: 1 << 20, piece: 2048 }
    for (const [name, about] of [['H743', { once: true }], ['F405', F4], ['an H743 that hangs', { once: true, hangs: 0x08100000 }]]) {
      let started = false
      const chip = new FakeChip({ ...about, onStart: () => { started = true } })
      const image = made(200_010, [30_000, 60_000])
      const dfu = new Dfu(chip)
      const steps = []
      const why = await error(async () => {
        await dfu.open()
        await dfu.erase((...step) => steps.push(step))
        await dfu.write(image, (...step) => steps.push(step))
        await dfu.start()
      })
      check(`${name}: erased and written`, why === 'no error' && same(chip.flash.subarray(0, image.length), image) && chip.flash.subarray(image.length).every((b) => b === 0xff), `${why} ${chip.complaints}`)
      check('all of it, part by part', chip.erased.length === chip._sectors().length)
      check('by the rules', !chip.complaints.length, chip.complaints.join())
      check('and started', started)
      const order = [...new Set(steps.map(([step]) => step))].join()
      check('it says how far it is', order === 'erase,write,verify' && steps.at(-1)[1] === 1 && steps.filter(([s]) => s === 'erase').length > 10, order)
      if (about.once) check('the empty part was never written', ![...chip.written].some((at) => at >= 30_720 && at < 59_392))
      await dfu.close()
      check('and let go', !chip.opened)
    }
  },

  // on a phone the app does the transfers (DronePlugin.java)
  async 'a chip on a phone' () {
    const chip = new FakeChip({ once: true })
    const text = (bytes) => Buffer.from(bytes).toString('base64')
    const native = {
      start: () => {},
      usbDevices: () => ({ devices: [{ device: '/dev/bus/usb/001/002', vendor: 0x0483, product: 0xdf11, name: 'STM32  BOOTLOADER', allowed: false }] }),
      allowUsb: ({ device }) => ({ allowed: device === '/dev/bus/usb/001/002' }),
      openChip: async () => { await chip.open(); await chip.selectConfiguration(1) },
      useInterface: async ({ number, alternate }) => { await chip.claimInterface(number); await chip.selectAlternateInterface(number, alternate) },
      closeChip: () => chip.close(),
      async control ({ type, request, value, index, data, length }) {
        const setup = { requestType: ['standard', 'class', 'vendor'][(type >> 5) & 3], recipient: ['device', 'interface'][type & 31], request, value, index }
        if ((type & 0x80) !== (data === undefined ? 0x80 : 0)) throw new Error('the wrong way')
        const it = await (data === undefined ? chip.controlTransferIn(setup, length) : chip.controlTransferOut(setup, new Uint8Array(Buffer.from(data, 'base64'))))
        return { stall: it.status !== 'ok', ...(it.data ? { data: text(new Uint8Array(it.data.buffer)) } : {}) }
      },
    }
    globalThis.Capacitor = { isNativePlatform: () => true, nativePromise: async (plugin, name, args) => native[name](args), addListener: () => ({}) }
    const { shell } = await import('../frontend/src/lib/shell.web.js')
    delete globalThis.Capacitor
    const [device] = await shell.usbDevices()
    check('is known by its numbers', device.vendorId === 0x0483 && device.productId === 0xdf11 && await shell.allow(device))
    const image = made(100_000)
    const dfu = new Dfu(device)
    const why = await error(async () => { await dfu.open(); await dfu.erase(() => {}); await dfu.write(image, () => {}) })
    check('it is erased and written', why === 'no error' && same(chip.flash.subarray(0, image.length), image) && !chip.complaints.length, `${why} ${chip.complaints}`)
    chip.unplug()
    const lost = await dfu.start().catch((e) => e)
    check('and gone when it is gone', lost instanceof DOMException && lost.message === 'The device was disconnected.', lost)
  },

  async 'a chip that does not want' () {
    const attempt = async (about, during = () => {}) => {
      const chip = new FakeChip(about)
      const dfu = new Dfu(chip)
      const why = await error(async () => {
        await dfu.open()
        await dfu.erase((...step) => during(chip, ...step))
        await dfu.write(made(100_000), (...step) => during(chip, ...step))
      })
      await dfu.close()
      return [why, chip]
    }
    const [why, chip] = await attempt({ locked: true })
    check('a locked one is unlocked, which erases it', /^The chip was locked\. It is unlocked now/.test(why) && !chip.locked && chip.flash[0] === 0xff, why)
    check('a sector that is not empty afterwards', /^The board reported an error/.test((await attempt({ fail: 'erase' }))[0]))
    check('a bit that fell over', /^What is on the board is not what was written/.test((await attempt({ fail: 'keep' }))[0]))
    check('one with too little room', (await attempt({ map: '@Internal Flash /0x08000000/1*64Kg', size: 65536 }))[0] === 'This firmware is too large for the board.')
    check('one that keeps its flash elsewhere', (await attempt({ map: '@External Flash /0x90000000/16*128Kg' }))[0] === 'RemoteFly does not know this chip.')
    for (const step of ['erase', 'write', 'verify']) {
      const [lost] = await attempt({}, (it, now, part) => { if (now === step && part > 0.4) it.unplug() })
      check(`a cable pulled while it is to ${step}`, lost === 'The device was disconnected.', lost)
    }
    const again = new FakeChip()
    const first = new Dfu(again)
    await first.open()
    await first.erase(() => {})
    await error(() => first.write(made(100_000), (step, part) => { if (part > 0.5) throw new Error('the page was closed') }))
    await first.close()
    const second = new Dfu(again)
    check('one that was left in the middle can be taken up again', await error(async () => { await second.open(); await second.erase(() => {}); await second.write(made(5000), () => {}) }) === 'no error'
      && same(again.flash.subarray(0, 5000), made(5000)) && !again.complaints.length, again.complaints.join())
  },
}

await Promise.all(Object.entries(TESTS).map(async ([name, fn]) => {
  try { await fn() } catch (e) { check(name, false, e.stack) }
}))
console.log(`\n${ok} ok, ${failed.length} failed${failed.length ? `: ${failed.join('; ')}` : ''}`)
process.exit(failed.length ? 1 : 0)
