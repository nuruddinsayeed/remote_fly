// The Bluetooth modules of the version without a backend (frontend/src/engine/
// bluetoothPort.js) against pretend ones: how the two ends of the serial port
// are found, how a message is taken apart, and what happens when a module goes
// out of reach.
//
//   node testtools/test_bluetooth_port.mjs        a quarter of a minute
import { BluetoothPort, GattPort, PairedPort, SERVICES } from '../frontend/src/engine/bluetoothPort.js'
import { FakeModule, KINDS } from './fake_bluetooth.mjs'
import { FakeSerial } from './fake_serial.mjs'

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

/** A paired module as Chrome has it on a Mac: an attempt connects the module,
    and only one that is made while it is connected hears of it. The page and a
    frame each have the port as an object of their own. */
function onMac ({ near = true, misses = 0, tells = false } = {}) {
  const it = { near, connected: false, user: null, asked: [], opened: 0, deaf: false }
  const lost = () => new DOMException('Failed to open serial port.', 'NetworkError')
  const make = (name) => {
    const port = new FakeSerial().plug({ busy: 0 })
    const real = { open: port.open.bind(port), close: port.close.bind(port), unplug: port.unplug.bind(port) }
    let trying = false
    return Object.defineProperty(Object.assign(port, {
      async open (options) {
        if (trying) throw new DOMException('A call to open() is already in progress.', 'InvalidStateError')
        trying = true
        it.asked.push(name)
        try {
          if (!it.connected) {
            const hears = it.near && misses-- <= 0
            await sleep(200)
            it.connected = hears
            if (!hears || !tells) { await sleep(GIVES_UP - 200); throw lost() }
          }
          await sleep(100)
          if (it.deaf) { await sleep(GIVES_UP - 100); throw lost() }
          if (it.user) throw lost()
          await real.open(options)
          it.user = port
          it.opened++
        } finally { trying = false }
      },
      async close () { await real.close(); if (it.user === port) it.user = null },
    }), 'connected', { get: () => it.connected })
  }
  const [page, frame] = [make('page'), make('frame')]
  return Object.assign(it, {
    paired: new PairedPort(page, async () => frame),
    leave () {
      const { user } = it
      Object.assign(it, { near: false, connected: false, user: null })
      user?.unplug()
      if (user) user.plugged = true          // paired it stays, reachable or not
    },
  })
}
const GIVES_UP = 3000                        // Chrome waits for ten seconds
const keep = (it) => {
  const seen = { from: [], states: [] }
  const port = new BluetoothPort({ onBytes: (b) => seen.from.push(...b), onState: (s) => seen.states.push(s) })
  const since = Date.now()
  const opened = port.open(it.paired).then(() => '', (e) => e.message).then((said) => ({ said, ms: Date.now() - since }))
  return { port, seen, opened }
}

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

  async 'a paired one, which is a port of Web Serial' () {
    const from = [], states = []
    const it = new FakeSerial().plug({ busy: 0 })
    const port = new BluetoothPort({ onBytes: (b) => from.push(...b), onState: (s) => states.push(s) })
    let said = ''
    await port.open(it).catch((e) => { said = e.message })
    check('is opened the way the browser wants it', port.isOpen && !said, said)
    if (said) return
    it.say(message(45))
    port.write(message(45, 100))
    check('both directions', await until(() => from.length === 45 && it.written.length === 1) && same(it.written[0], message(45, 100)) && same(from, message(45)))
    await port.close()
    check('closing lets go of it', !it.isOpen && !port.isOpen && !states.length, states.join())
  },

  async 'a paired one on a Mac' () {
    const it = onMac()
    const { port, seen, opened } = keep(it)
    const { said, ms } = await opened
    check('is asked again as soon as it is connected', !said && ms < 2200 && it.asked.join() === 'page,frame', `${said} ${ms} ${it.asked}`)
    it.user.say(message(45))
    port.write(message(45, 100))
    check('both directions', await until(() => seen.from.length === 45 && it.user.written.length === 1) && same(it.user.written[0], message(45, 100)))
    await sleep(GIVES_UP - ms + 300)
    it.user.say(message(5))
    check('the end of the first attempt does no harm', await until(() => seen.from.length === 50) && port.isOpen && it.opened === 1)
    await port.close()
    check('closing lets go of it', !it.user && !port.isOpen && !seen.states.length)
  },

  async 'a Mac that tells what it found' () {
    const it = onMac({ tells: true })
    const { port, opened } = keep(it)
    const { said, ms } = await opened
    await sleep(1800)
    check('is asked only once', !said && ms < 600 && it.asked.join() === 'page' && port.isOpen, `${said} ${ms} ${it.asked}`)
    await port.close()
  },

  async 'a paired one that misses the first calls' () {
    const it = onMac({ misses: 2 })
    const { port, opened } = keep(it)
    const { said } = await opened
    check('is called again', !said && it.asked.join() === 'page,page,page,frame', `${said} ${it.asked}`)
    await port.close()
    const never = onMac({ near: false })
    const { said: why, ms } = await keep(never).opened
    check('but not for ever', why === 'it does not answer' && never.asked.length === 3 && ms < 3 * GIVES_UP + 500, `${why} ${ms} ${never.asked}`)
  },

  async 'a paired one chosen again while the first attempt goes on' () {
    const it = onMac()
    const first = keep(it)
    await first.opened
    await first.port.close()
    const again = keep(it)
    const { said, ms } = await again.opened
    check('is connected at once', !said && ms < 600 && it.asked.join() === 'page,frame,frame', `${said} ${ms} ${it.asked}`)
    await again.port.close()
    check('and let go of', !it.user)
  },

  async 'a paired one that Chrome cannot open again' () {
    const it = Object.assign(onMac(), { deaf: true })
    const { said, ms } = await keep(it).opened
    check('is given up with what helps', /⌘Q/.test(said) && it.asked.join() === 'page,frame' && ms < GIVES_UP + 2200, `${said} ${ms} ${it.asked}`)
  },

  async 'a paired one given up while it is called' () {
    const it = onMac({ near: false })
    const { port, opened } = keep(it)
    await sleep(500)
    await port.close()
    it.near = true
    await opened
    await sleep(500)
    check('is not called again', it.asked.join() === 'page' && !it.user, it.asked.join())
  },

  async 'a paired one out of reach and back' () {
    const it = onMac()
    const { port, seen, opened } = keep(it)
    await opened
    it.user.say(message(3))
    await until(() => seen.from.length === 3)
    it.leave()
    check('is noticed at once', await until(() => seen.states[0] === 'gone', 300) && !port.isOpen)
    await sleep(1000)
    it.near = true
    check('it is connected again', await until(() => port.isOpen, 9000), it.asked.join())
    it.user?.say(message(5))
    check('and speaks', await until(() => seen.states[1] === 'back') && seen.from.length === 8, seen.states.join())
    await port.close()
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
