// The Bluetooth modules of the version without a backend (frontend/src/engine/
// bluetoothPort.js) against pretend ones: how the two ends of the serial port
// are found, how a message is taken apart, and what happens when a module goes
// out of reach.
//
//   node testtools/test_bluetooth_port.mjs        a quarter of a minute
import { BluetoothPort, GattPort, SERVICES } from '../frontend/src/engine/bluetoothPort.js'
import { FakeModule, KINDS } from './fake_bluetooth.mjs'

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

/** Connect to a pretend module, with everything that happens on the way. */
async function connect (about) {
  const seen = { from: [], to: [], states: [] }
  const it = new FakeModule({ ...about, heard: (b) => seen.to.push(...b) })
  const port = new BluetoothPort({ onBytes: (b) => seen.from.push(...b), onState: (s) => seen.states.push(s) })
  const opened = port.open(new GattPort(it.device))
  if (it.near) await opened
  return { it, port, seen, opened }
}
const message = (n, first = 0) => Uint8Array.from({ length: n }, (_, i) => (first + i) % 256)
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

const TESTS = {
  async 'every kind of module' () {
    for (const kind of Object.keys(KINDS).filter((k) => k !== 'loudspeaker')) {
      const { it, port, seen } = await connect({ kind })
      it.say(message(45))
      port.write(message(45, 100))
      const there = await until(() => seen.to.length === 45, 500)
      check(`${kind}: both directions`, there && same(seen.to, message(45, 100)) && same(seen.from, message(45)), JSON.stringify(seen))
      const uuid = KINDS[kind][0]
      check(`${kind}: the browser is asked for its service`, SERVICES.some((s) => s === uuid || s.startsWith(`0000${uuid}-`)))
      await port.close()
      check(`${kind}: closing lets go of it`, !it.device.gatt.connected && !port.isOpen && !port.write(message(3)))
    }
  },

  async 'messages' () {
    const { it, port, seen } = await connect({ writeMs: 5 })
    for (let i = 0; i < 8; i++) port.write(message(45, i))
    check('are sent one after the other', await until(() => seen.to.length === 360) && same(seen.to, [...Array(8).keys()].flatMap((i) => [...message(45, i)])))
    check('in pieces every module takes', it.pieces.join().startsWith('20,20,5,20,20,5'), it.pieces.join())
    await port.close()
  },

  async 'a command that comes too late' () {
    const { it, port, seen } = await connect({ writeMs: 3400 })
    port.write(message(4, 1))              // this one is slow,
    port.write(message(4, 50))             // so this one would arrive when nobody expects it
    await sleep(20)
    it.writeMs = 1
    await sleep(3500)
    port.write(message(4, 90))
    await sleep(100)
    check('is not sent', same(seen.to, [...message(4, 1), ...message(4, 90)]), seen.to.join())
    await port.close()
  },

  async 'something that is no module' () {
    const it = new FakeModule({ kind: 'loudspeaker' })
    let said = ''
    await new BluetoothPort({ onBytes () {} }).open(new GattPort(it.device)).catch((e) => { said = e.message })
    check('is refused with the reason', said === 'it has no serial port that RemoteFly knows', said)
    check('and let go of', !it.device.gatt.connected)
  },

  async 'a module that refuses at first' () {
    const { it, port, seen } = await connect({ refuses: 2 })
    it.say(message(3))
    check('is tried again', await until(() => seen.from.length === 3) && it.connects === 1)
    await port.close()
    const never = new FakeModule({ refuses: 99 })
    let said = ''
    const since = Date.now()
    await new BluetoothPort({ onBytes () {} }).open(new GattPort(never.device)).catch((e) => { said = e.message })
    check('but not for long', /attempt failed/.test(said) && Date.now() - since < 1500, `${said} ${Date.now() - since}`)
  },

  async 'out of reach and back' () {
    for (const cancels of [false, true]) {
      const { it, port, seen } = await connect({ kind: 'nordic', cancels })
      it.say(message(3))
      await until(() => seen.from.length === 3)
      it.leave()
      check('is noticed at once', await until(() => seen.states[0] === 'gone', 300) && !port.isOpen)
      check('nothing is kept for later', !port.write(message(9)))
      await sleep(2300)                    // it is being looked for by now
      it.comeBack()
      check('it is connected again', await until(() => port.isOpen))
      await sleep(200)
      check('and said to be back when it speaks', seen.states.length === 1)
      it.say(message(5))
      check('which it does', await until(() => seen.states[1] === 'back') && seen.from.length === 8, seen.states.join())
      port.write(message(4))
      check('and it listens', await until(() => same(seen.to, message(4))), seen.to.join())
      await port.close()
    }
  },

  async 'closed while it is out of reach' () {
    for (const cancels of [false, true]) {
      const { it, port, seen } = await connect({ kind: 'nordic', cancels })
      it.leave()
      await until(() => seen.states[0] === 'gone')
      await sleep(2300)
      await port.close()
      it.comeBack()
      await sleep(400)
      check('it is left alone when it comes back', !it.device.gatt.connected, `${it.connects}`)

      const again = new BluetoothPort({ onBytes: (b) => seen.from.push(...b) })
      await again.open(new GattPort(it.device))
      it.say(message(7))
      check('and can be chosen again', await until(() => seen.from.length === 7) && it.device.gatt.connected)
      await again.close()
    }
  },

  async 'chosen again while it is out of reach' () {
    for (const cancels of [false, true]) {
      const { it, port } = await connect({ kind: 'nordic', cancels })
      it.leave()
      await sleep(2300)                    // the first attempt to get it back is under way
      await port.close()
      const from = []
      const again = new BluetoothPort({ onBytes: (b) => from.push(...b) })
      const opened = again.open(new GattPort(it.device))
      await sleep(100)
      it.comeBack()
      await opened
      await sleep(800)
      it.say(message(7))
      check('the attempt before it does no harm', await until(() => from.length === 7) && it.device.gatt.connected && again.isOpen)
      await again.close()
    }
  },

  async 'a module that does not answer' () {
    const { port, opened } = await connect({ near: false })
    let said = ''
    opened.catch((e) => { said = e.message })
    await sleep(300)
    await port.close()
    await sleep(300)
    check('can be given up', !port.isOpen)
    const it = new FakeModule({ near: false })
    const since = Date.now()
    await new BluetoothPort({ onBytes () {} }).open(new GattPort(it.device)).catch((e) => { said = e.message })
    check('is given up after fifteen seconds', said === 'it does not answer' && Math.abs(Date.now() - since - 15000) < 500, `${said} ${Date.now() - since}`)
    it.comeBack()
    await sleep(100)
    check('and not used when it answers after all', !it.device.gatt.connected)
  },
}

await Promise.all(Object.entries(TESTS).map(async ([name, fn]) => {
  try { await fn() } catch (e) { check(name, false, e.stack) }
}))
console.log(`\n${ok} ok, ${failed.length} failed${failed.length ? `: ${failed.join('; ')}` : ''}`)
process.exit(failed.length ? 1 : 0)
