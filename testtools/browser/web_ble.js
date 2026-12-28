// Bluetooth in the version without a backend, with Chromium's own Web Bluetooth
// and Web Serial, their choosers and their rules. Only the module is pretended,
// by Chromium itself: no device near this computer is looked for.
//
//   node web_ble.js                 run_web.sh runs it beside the others
//
// The module in web.js is quicker and does more, but it is one we made up.
const { existsSync, readFileSync } = require('fs')
const { createServer } = require('http')
const { extname, join } = require('path')
const { chromium } = require('playwright')
const { OUT, finish, ok, until, visit, wait } = require('./bench')
const DIST = process.env.RF_DIST || join(__dirname, '../../frontend/dist-web')
const PORT = 8073
const AT = `http://127.0.0.1:${PORT}`

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  const file = join(DIST, req.url === '/' ? 'index.html' : req.url)
  if (!existsSync(file)) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] }).end(readFileSync(file))
})

async function run (context) {
  const { KINDS } = await import('../fake_bluetooth.mjs')
  const { Parser, encode } = await import('../../frontend/src/engine/mavlink.js')
  const long = (n) => (n.length > 4 ? n : `0000${n}-0000-1000-8000-00805f9b34fb`)
  // the operator's device stays within reach of this test, to have it say something
  const v = await visit(context, AT, { expected: /127\.0\.0\.1:14559|404/, before: (page) => page.addInitScript(() => {
    const { bluetooth } = navigator
    const ask = bluetooth.requestDevice.bind(bluetooth)
    bluetooth.requestDevice = async (how) => (window.__device = await ask(how))
  }) })
  const air = await context.browser().newBrowserCDPSession()
  await air.send('BluetoothEmulation.enable', { state: 'powered-on', leSupported: true })
  const cdp = await context.newCDPSession(v.page)
  await cdp.send('DeviceAccess.enable')

  // ── the modules: all of them are there from the beginning
  const modules = new Map()
  const reply = (what, args) => air.send(`BluetoothEmulation.simulate${what}OperationResponse`, { code: 0, ...args }).catch(() => {})
  async function add (kind, about) {
    const address = `09:09:09:09:09:0${modules.size}`
    const it = { address, kind, answers: true, refuses: false, connects: 0, writes: [], listening: false, to: null, from: null, ...about }
    modules.set(address, it)
    await air.send('BluetoothEmulation.simulatePreconnectedPeripheral', { address, name: 'HMSoft', manufacturerData: [], knownServiceUuids: [] })
    return it
  }
  /** Its services, which are gone whenever it has been disconnected. */
  async function build (it) {
    const [service, characteristics] = KINDS[it.kind]
    const { serviceId } = await air.send('BluetoothEmulation.addService', { address: it.address, serviceUuid: long(service) })
    for (const [c, can] of Object.entries(characteristics)) {
      const properties = Object.fromEntries(can.split(' ').filter((p) => !/[<>]/.test(p)).map((p) => [p, true]))
      const { characteristicId } = await air.send('BluetoothEmulation.addCharacteristic', { serviceId, characteristicUuid: long(c), properties: { ...properties, read: true } })
      await air.send('BluetoothEmulation.addDescriptor', { characteristicId, descriptorUuid: long('2902') })
      if (can.includes('>')) it.to = characteristicId
      if (can.includes('<')) Object.assign(it, { from: characteristicId, speaks: long(c) })
    }
  }
  const whose = (characteristicId) => [...modules.values()].find((it) => characteristicId.includes(it.address)) ?? {}
  air.on('BluetoothEmulation.gattOperationReceived', async ({ address, type }) => {
    const it = modules.get(address)
    if (type === 'connection') {
      it.connects++
      if (!it.answers) return
      if (!it.refuses) await build(it)
    }
    await reply('GATT', { address, type, ...(it.refuses && { code: 0x3e }) })
  })
  air.on('BluetoothEmulation.descriptorOperationReceived', ({ descriptorId, type }) => reply('Descriptor', { descriptorId, type }))
  let said = null
  air.on('BluetoothEmulation.characteristicOperationReceived', ({ characteristicId, type, data, writeType }) => {
    const it = whose(characteristicId)
    if (type === 'write') it.writes.push({ data: Buffer.from(data, 'base64'), writeType, right: characteristicId === it.to })
    if (type === 'subscribe-to-notifications') it.listening = characteristicId === it.from
    reply('Characteristic', { characteristicId, type, ...(type === 'read' && { data: Buffer.from(said).toString('base64') }) })
  })
  /** The board says something. What was read arrives like what comes by itself. */
  let seq = 0
  const heartbeat = async (it) => {
    said = encode('HEARTBEAT', { type: 2, autopilot: 3, base_mode: 81, custom_mode: 0, system_status: 3, mavlink_version: 3 }, { sysid: 1, compid: 1, seq: seq++ })
    await v.page.evaluate(async (uuid) => {
      for (const s of await window.__device.gatt.getPrimaryServices()) {
        for (const c of await s.getCharacteristics()) if (c.uuid === uuid) await c.readValue()
      }
    }, it.speaks)
  }
  const works = (it, secs) => until(async () => { await heartbeat(it); return /BLUETOOTH\s+connected/.test(await v.bar()) }, secs)
  const received = (it) => {
    const parser = new Parser()
    return it.writes.flatMap(({ data }) => parser.push(new Uint8Array(data))).map((m) => m.name)
  }

  // ── the operator
  const press = async (how) => {
    if (!await v.pop().count()) await v.connect().click()
    await v.pop().getByRole('button', { name: how, exact: true }).click()
  }
  const search = async (it) => {
    const chosen = new Promise((resolve) => {
      const seen = async ({ id, devices }) => {
        if (it && !devices.some((d) => d.id === it.address)) return
        cdp.off('DeviceAccess.deviceRequestPrompted', seen)
        await cdp.send(it ? 'DeviceAccess.selectPrompt' : 'DeviceAccess.cancelPrompt', { id, deviceId: it?.address }).catch(() => {})
        resolve()
      }
      cdp.on('DeviceAccess.deviceRequestPrompted', seen)
    })
    await press('Search')
    await chosen
  }

  const usual = [await add('hm10'), await add('nordic'), await add('hm19')]
  const [shy, other, deaf] = [await add('hm10', { refuses: true }), await add('loudspeaker'), await add('micoair', { answers: false })]
  await search(null)
  ok(await v.says('Was the board not in the list?'), 'the chooser opens, and closing it is no error', await v.pop().innerText())
  await press('Paired device')
  ok(await v.says('Only paired devices are listed', 4), 'the browser knows how to ask for paired ones', await v.pop().innerText())

  for (const it of usual) {
    await search(it)
    ok(await until(() => it.listening, 5) && await works(it, 5), `connected: ${it.kind}`, await v.bar())
    ok(await until(() => received(it).includes('HEARTBEAT') && received(it).includes('COMMAND_LONG'), 4), 'what the app says arrives in one piece', received(it).join(' '))
    ok(it.writes.every((w) => w.right && w.data.length <= 20 && w.writeType === (it.kind === 'hm19' ? 'write-with-response' : 'write-without-response')),
      'where and how the module wants it', JSON.stringify(it.writes.slice(0, 3)))
  }
  const last = usual[2]
  await search(last)
  await wait(300)                // Chromium's module does not notice that it was let go
  last.writes = []
  ok(await until(() => received(last).includes('HEARTBEAT'), 5) && await works(last, 5), 'the same one can be chosen again', await v.bar())
  const before = last.connects
  await air.send('BluetoothEmulation.simulateGATTDisconnection', { address: last.address })
  ok(await v.toast('Bluetooth has lost the board'), 'a module that goes away')
  ok(await until(() => last.connects > before, 6) && await works(last, 8), 'is connected again by itself', await v.bar())

  await search(shy)
  ok(await v.says('Could not connect:', 6), 'one that refuses is reported', await v.pop().innerText())
  await search(other)
  ok(await v.says('Could not connect: it has no serial port that RemoteFly knows', 8), 'and so is one that is something else', await v.pop().innerText())
  await search(deaf)
  ok(await v.says('Could not connect: it does not answer', 18), 'and one that does not answer', await v.pop().innerText())
  deaf.answers = true
  await search(deaf)
  ok(await until(() => deaf.listening, 5) && await works(deaf, 6), 'after that it can be tried again', await v.bar())

  // that it is only switched off is said by the chooser itself
  await air.send('BluetoothEmulation.setSimulatedCentralState', { state: 'absent' })
  await press('Search')
  ok(await v.says('Bluetooth is switched off, or this device has none.', 4), 'a computer without Bluetooth', await v.pop().innerText())
  await wait(100)
}

;(async () => {
  await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve))
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } })
  try {
    await Promise.race([run(context), wait(70000).then(() => { throw new Error('it took too long') })])
  } catch (e) {
    ok(false, 'it ran to its end', e.message)
    await context.pages()[0]?.screenshot({ path: `${OUT}/79-web-ble.png` }).catch(() => {})
  }
  await browser.close()
  server.close()
  finish('Bluetooth')
})()
