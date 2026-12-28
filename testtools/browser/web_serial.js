// Web Serial, Web Bluetooth and WebUSB as Chrome has them, except that the
// ports and the Bluetooth module are those of web_server.mjs, which puts this
// file in front of the page and of its worker, after ../fake_bluetooth.mjs,
// ../fake_flash.mjs and ../serial_options.mjs.
//
//   window.__pick = 1        what the operator chooses in the browser's list:
//                            the USB ports come first, then the paired module
//   window.__pick = -1       the list is closed without choosing
//   window.__busy = true     the page cannot open a port: another program has it
//   window.__kind = 'hm10'   what kind of Bluetooth Low Energy module there is
//   window.__off = true      Bluetooth is switched off
//   window.__old = true      a browser that knows nothing of paired modules
//   window.__mac = 1         the first attempt at a paired module connects it
//                            and hears nothing, as on a Mac; 2: nor does the
//                            next one
//   window.__chip = new FakeChip()   a board in DFU mode is plugged in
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
  let connected = false                // the paired module
  class Port {
    constructor (about) {
      this.about = about
      this.ws = this.readable = this.writable = null
      this.trying = false
    }

    get connected () { return !this.about.module || connected }

    async _unheard () {
      this.trying = connected = true
      await new Promise((resolve) => { setTimeout(resolve, 4000) })
      this.trying = false
      throw lost('Failed to open serial port.')
    }

    getInfo () {
      return this.about.module ? { bluetoothServiceClassId: SERIAL_PORT } : { usbVendorId: this.about.vendor, usbProductId: this.about.product }
    }

    open (options) {
      try { checkOptions(options) } catch (e) { return Promise.reject(e) }
      if (this.ws) return Promise.reject(new DOMException('The port is already open.', 'InvalidStateError'))
      if (this.trying) return Promise.reject(new DOMException('A call to open() is already in progress.', 'InvalidStateError'))
      if (self.__busy) return Promise.reject(lost('Failed to open serial port.'))
      if (this.about.module && self.__mac && (!connected || self.__mac === 2)) return this._unheard()
      return new Promise((resolve, reject) => {
        const ws = socket(this.about.module ? '/test/module' : `/test/usb/${this.about.id}`)
        let out = null
        ws.onopen = () => {
          this.ws = ws
          if (this.about.module) connected = true
          this.readable = new ReadableStream({ start: (c) => { out = c } })
          this.writable = new WritableStream({ write: (chunk) => ws.send(chunk) })
          resolve()
        }
        ws.onmessage = ({ data }) => { try { out.enqueue(new Uint8Array(data)) } catch { /* nobody reads it */ } }
        ws.onclose = () => {
          if (this.ws !== ws) { reject(lost('Failed to open serial port.')); return }
          this.ws = this.readable = this.writable = null
          if (this.about.module) connected = false
          try { out.error(lost('The device has been lost.')) } catch { /* the same */ }
        }
      })
    }

    async close () {
      if (!this.ws) throw new DOMException('The port is already closed.', 'InvalidStateError')
      if (this.readable?.locked || this.writable?.locked) throw new TypeError('Cannot cancel a locked stream')
      const ws = this.ws
      this.ws = this.readable = this.writable = null
      if (this.about.module) connected = false
      await new Promise((resolve) => { ws.addEventListener('close', resolve); ws.close() })
    }
  }

  /** The browser shows its lists only right after a click. */
  const clicked = () => {
    if (!navigator.userActivation.isActive) throw new DOMException('Must be handling a user gesture to show a permission request.', 'SecurityError')
  }

  let allowed = false                  // the operator has chosen the paired module
  /** The page, its frames and its worker each have objects of their own. */
  const makeSerial = () => {
    const paired = new Port({ module: true })
    const known = new Map()              // a port is the same object every time
    const plugged = async () => (await (await fetch(`${server}/test/ports`)).json()).map((about) => {
      if (!known.has(about.id)) known.set(about.id, new Port(about))
      return Object.assign(known.get(about.id), { about })
    })
    const serial = {
      async getPorts () {
        const ports = (await plugged()).filter((p) => p.about.allowed)
        return allowed ? [...ports, paired] : ports
      },
      async requestPort ({ filters, allowedBluetoothServiceClassIds: ids } = {}) {
        clicked()
        if (filters && self.__old) throw new TypeError('A filter must provide a property to filter by.')
        if (filters && (filters[0].bluetoothServiceClassId !== 0x1101 || ids[0] !== 0x1101)) throw new Error('this is not how to ask for paired modules')
        const port = [...filters ? [] : await plugged(), paired][self.__pick ?? 0]
        if (!port) throw new DOMException('No port selected by the user.', 'NotFoundError')
        if (port === paired) allowed = true
        else await fetch(`${server}/test/allow?product=${port.about.product}`)
        return port
      },
    }
    return serial
  }
  const missing = inWorker && self.__relay
  Object.defineProperty(navigator, 'serial', { configurable: true, value: missing ? undefined : makeSerial() })

  if (!inWorker) {
    const { get } = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')
    const has = new WeakSet()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get () {
      const w = get.call(this)
      if (w && !has.has(w)) {
        has.add(w)
        Object.defineProperty(w.navigator, 'serial', { configurable: true, value: makeSerial() })
      }
      return w
    } })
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

    self.FakeChip = FakeChip
    let mine = null                      // the operator has chosen it
    const chip = () => (self.__chip?.plugged ? self.__chip : null)
    Object.defineProperty(navigator, 'usb', { configurable: true, value: {
      getDevices: async () => (chip() && chip() === mine ? [mine] : []),
      async requestDevice ({ filters: [only] }) {
        clicked()
        if (!chip() || only.vendorId !== chip().vendorId || only.productId !== chip().productId) throw new DOMException('No device selected.', 'NotFoundError')
        mine = chip()
        return mine
      },
    } })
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
