// The USB cable of the version without a backend (frontend/src/engine/usbPort.js)
// against a pretend Web Serial: what happens when a board restarts, is
// unplugged, sends rubbish, or has another drone lying next to it.
//
//   node testtools/test_usb_port.mjs        about ten seconds
import { UsbPort, usbIds } from '../frontend/src/engine/usbPort.js'
import { FakeSerial } from './fake_serial.mjs'

const BOARD = { vendor: 0x1209, product: 0x5740 }
const HELLO = [1, 2, 3]
let ok = 0
const failed = []
const check = (name, cond, detail = '') => {
  if (cond) { ok++; console.log(`  ok   ${name}`) } else { failed.push(name); console.log(`  FAIL ${name}  ${detail}`) }
}
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const until = async (cond, ms = 3000) => {
  for (let t = 0; t < ms; t += 10) { if (cond()) return true; await sleep(10) }
  return !!cond()
}
process.on('unhandledRejection', (e) => check('no error left unhandled', false, e?.stack))

/** A UsbPort on a pretend one, with everything that happened to it. */
async function connect (serial, port) {
  const seen = { bytes: 0, states: [] }
  const usb = new UsbPort({ serial, baud: 115200, onBytes: (b) => { seen.bytes += b.length }, onState: (s) => seen.states.push(s) })
  await usb.open(port)
  return { usb, seen }
}

const TESTS = {
  async 'open, read, write, close' () {
    const serial = new FakeSerial()
    const port = serial.plug(BOARD)
    const { usb, seen } = await connect(serial, port)
    check('the numbers are read', usbIds(port) === '1209:5740')
    port.say(HELLO)
    check('bytes arrive', await until(() => seen.bytes === 3))
    check('bytes are written', usb.write(new Uint8Array([9])) && await until(() => port.written.length === 1))
    check('it was opened with room for a long log', port.baudRate === 115200 && port.bufferSize >= 65536)
    await usb.close()
    check('closing frees the port', !port.isOpen && !usb.isOpen && !usb.write(new Uint8Array([1])))
    await sleep(500)
    check('and it stays closed', port.opened === 1 && seen.states.length === 0)
  },

  async 'a port in use' () {
    const serial = new FakeSerial()
    const port = serial.plug({ ...BOARD, busy: 1 })
    let said = ''
    await connect(serial, port).catch((e) => { said = e.message })
    check('is refused with the reason', /Failed to open/.test(said), said)
    await sleep(400)
    check('and is not tried again behind the back', port.opened === 0)
  },

  async 'damaged bytes' () {
    const serial = new FakeSerial()
    const port = serial.plug(BOARD)
    const { usb, seen } = await connect(serial, port)
    port.say(HELLO)
    await until(() => seen.bytes === 3)
    for (let i = 0; i < 5; i++) { port.damage(); await sleep(10); port.say(HELLO); await sleep(10) }
    check('do not end the connection', seen.bytes === 18 && seen.states.length === 0 && port.opened === 1, `${seen.bytes}`)
    await usb.close()
  },

  async 'a restart with the bootloader in between' () {
    const serial = new FakeSerial()
    const port = serial.plug({ ...BOARD, speaks: HELLO })
    const { usb, seen } = await connect(serial, port)
    await until(() => seen.bytes > 0)
    port.unplug()
    check('is noticed at once', await until(() => seen.states[0] === 'gone', 300) && !usb.isOpen)
    const boot = serial.plug({ vendor: 0x1209, product: 0x5741, speaks: HELLO })
    await sleep(1200)
    check('the bootloader is left alone', boot.opened === 0)
    boot.unplug()
    const back = serial.plug({ ...BOARD, speaks: HELLO, busy: 2 })       // the system is still busy with it
    check('the board is opened when it is back', await until(() => seen.states[1] === 'back') && back.isOpen && usb.isOpen, seen.states.join())
    back.unplug()
    const again = serial.plug({ ...BOARD, speaks: HELLO })
    check('and again', await until(() => seen.states.length === 4) && again.isOpen)
    await usb.close()
  },

  async 'a restart so fast it is back in 0.2 s' () {
    const serial = new FakeSerial()
    const port = serial.plug({ ...BOARD, speaks: HELLO })
    const { usb, seen } = await connect(serial, port)
    await sleep(100)
    port.unplug()
    await sleep(200)
    const back = serial.plug({ ...BOARD, speaks: HELLO })
    check('is still recognised', await until(() => seen.states.join() === 'gone,back') && back.isOpen, seen.states.join())
    await usb.close()
  },

  async 'two ports on one board' () {
    const serial = new FakeSerial()
    const can = serial.plug(BOARD)
    const mav = serial.plug({ ...BOARD, speaks: HELLO })
    const { usb, seen } = await connect(serial, mav)
    await sleep(100)
    mav.unplug()
    can.unplug()
    await sleep(100)
    const can2 = serial.plug({ ...BOARD, first: true })       // the silent one is first now, and alone for a moment
    await sleep(500)
    const mav2 = serial.plug({ ...BOARD, speaks: HELLO })
    check('the one that speaks is found', await until(() => seen.states[1] === 'back', 7000) && mav2.isOpen && !can2.isOpen, seen.states.join())
    await usb.close()
  },

  async 'another drone on the same computer' () {
    const serial = new FakeSerial()
    const other = serial.plug({ ...BOARD, speaks: HELLO })
    const port = serial.plug({ ...BOARD, speaks: HELLO })
    const { usb, seen } = await connect(serial, port)
    await sleep(100)
    const third = serial.plug({ ...BOARD, speaks: HELLO })     // plugged in while connected
    await sleep(2300)
    port.unplug()
    await sleep(1500)
    check('is never taken for the board that went away', other.opened === 0 && third.opened === 0 && seen.states.join() === 'gone')
    const back = serial.plug({ ...BOARD, speaks: HELLO, first: true })
    check('which is opened when it is back', await until(() => seen.states[1] === 'back') && back.isOpen && other.opened === 0)
    await usb.close()
  },

  async 'closing while the board is away' () {
    const serial = new FakeSerial()
    const port = serial.plug({ ...BOARD, speaks: HELLO })
    const { usb, seen } = await connect(serial, port)
    await sleep(100)
    port.unplug()
    await sleep(100)
    await usb.close()
    const back = serial.plug({ ...BOARD, speaks: HELLO })
    await sleep(900)
    check('ends the waiting', back.opened === 0 && seen.states.join() === 'gone')
  },

  async 'an adapter that is no USB device' () {
    const serial = new FakeSerial()
    const other = serial.plug({})
    const port = serial.plug({ speaks: HELLO })
    const { usb } = await connect(serial, port)
    check('has no numbers', usbIds(port) === null)
    await sleep(100)
    port.unplug()
    await sleep(700)
    check('and nothing else is taken for it', other.opened === 0)
    await usb.close()
  },
}

await Promise.all(Object.entries(TESTS).map(async ([name, fn]) => {
  try { await fn() } catch (e) { check(name, false, e.stack) }
}))
console.log(`\n${ok} ok, ${failed.length} failed${failed.length ? `: ${failed.join('; ')}` : ''}`)
process.exit(failed.length ? 1 : 0)
