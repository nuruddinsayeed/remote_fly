// Web Serial and Web Bluetooth as Chrome has them, except that the ports and
// the Bluetooth module are those of web_server.mjs, which puts this file in
// front of the page and of its worker, after ../fake_bluetooth.mjs.
//
//   window.__pick = 1        what the operator chooses in the browser's list:
//                            the USB ports come first, then the paired module
//   window.__pick = -1       the list is closed without choosing
//   window.__busy = true     the page cannot open a port: another program has it
//   window.__kind = 'hm10'   what kind of Bluetooth Low Energy module there is
//   window.__off = true      Bluetooth is switched off
//   window.__old = true      a browser that knows nothing of paired modules
(() => {
  const inWorker = !('document' in self)
  const server = self.location.origin
  const socket = (path) => {
    const ws = new WebSocket(server.replace(/^http/, 'ws') + path)
    ws.binaryType = 'arraybuffer'
    return ws
  }
  const lost = (why) => new DOMException(why, 'NetworkError')

  const SERIAL_PORT = '00001101-0000-1000-8000-00805f9b34fb'
  class Port {
    constructor (about) {
      this.about = about
      this.ws = this.readable = this.writable = null
    }

    getInfo () {
      return this.about.module ? { bluetoothServiceClassId: SERIAL_PORT } : { usbVendorId: this.about.vendor, usbProductId: this.about.product }
    }

    open () {
      if (this.ws) return Promise.reject(new DOMException('The port is already open.', 'InvalidStateError'))
      if (self.__busy) return Promise.reject(lost('Failed to open serial port.'))
      return new Promise((resolve, reject) => {
        const ws = socket(this.about.module ? '/test/module' : `/test/usb/${this.about.id}`)
        let out = null
        ws.onopen = () => {
          this.ws = ws
          this.readable = new ReadableStream({ start: (c) => { out = c } })
          this.writable = new WritableStream({ write: (chunk) => ws.send(chunk) })
          resolve()
        }
        ws.onmessage = ({ data }) => { try { out.enqueue(new Uint8Array(data)) } catch { /* nobody reads it */ } }
        ws.onclose = () => {
          if (this.ws !== ws) { reject(lost('Failed to open serial port.')); return }
          this.ws = this.readable = this.writable = null
          try { out.error(lost('The device has been lost.')) } catch { /* the same */ }
        }
      })
    }

    async close () {
      if (!this.ws) throw new DOMException('The port is already closed.', 'InvalidStateError')
      if (this.readable?.locked || this.writable?.locked) throw new TypeError('Cannot cancel a locked stream')
      const ws = this.ws
      this.ws = this.readable = this.writable = null
      await new Promise((resolve) => { ws.addEventListener('close', resolve); ws.close() })
    }
  }

  const paired = new Port({ module: true })
  const known = new Map()              // a port is the same object every time
  const serial = {
    async getPorts () {
      const list = await (await fetch(`${server}/test/ports`)).json()
      return list.map((about) => {
        if (!known.has(about.id)) known.set(about.id, new Port(about))
        return known.get(about.id)
      })
    },
    async requestPort ({ filters, allowedBluetoothServiceClassIds: allowed } = {}) {
      if (filters && self.__old) throw new TypeError('A filter must provide a property to filter by.')
      if (filters && (filters[0].bluetoothServiceClassId !== 0x1101 || allowed[0] !== 0x1101)) throw new Error('this is not how to ask for paired modules')
      const port = [...filters ? [] : await serial.getPorts(), paired][self.__pick ?? 0]
      if (!port) throw new DOMException('No port selected by the user.', 'NotFoundError')
      return port
    },
  }
  const missing = inWorker && self.__relay
  Object.defineProperty(navigator, 'serial', { configurable: true, value: missing ? undefined : serial })

  if (!inWorker) {
    const bluetooth = {
      getAvailability: async () => !self.__off,
      async requestDevice ({ acceptAllDevices, optionalServices }) {
        if (self.__off) throw new DOMException('Bluetooth adapter not available.', 'NotFoundError')
        if (self.__pick === -1) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError')
        if (!acceptAllDevices || !optionalServices.every((s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s))) throw new TypeError('this is not how to ask for a module')
        // It is in reach for as long as the server takes the connection.
        const it = new FakeModule({ kind: self.__kind ?? 'hm10', near: false, heard: (bytes) => ws.send(bytes) })
        let ws = null, wanted = false
        const reach = () => {
          if (!wanted || ws) return
          ws = socket('/test/module')
          ws.onopen = () => it.comeBack()
          ws.onmessage = ({ data }) => it.say(new Uint8Array(data))
          ws.onclose = () => { ws = null; it.leave(); setTimeout(reach, 200) }
        }
        const { gatt } = it.device
        const { connect, disconnect } = gatt
        gatt.connect = () => { wanted = true; reach(); return connect.call(gatt) }
        gatt.disconnect = () => { wanted = false; ws?.close(); disconnect.call(gatt) }
        return it.device
      },
    }
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: bluetooth })
    return
  }
  // The server can call the drone code in here as the page does, which is how
  // it answers the backend's addresses. Its calls are numbered with text.
  const post = self.postMessage.bind(self)
  const ws = socket('/test/worker')
  self.postMessage = (msg, move) => {
    if (typeof msg.id === 'string') ws.send(JSON.stringify(msg, (k, v) => (v instanceof Uint8Array ? { base64: v.toBase64() } : v)))
    else post(msg, move)
  }
  ws.onmessage = ({ data }) => self.onmessage({ data: JSON.parse(data) })
})()
