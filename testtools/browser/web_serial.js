// Web Serial as Chrome has it, except that the ports are those of
// web_server.mjs, which puts this file in front of the page and of its worker.
//
//   window.__pick = 1        what the operator chooses in the browser's list
//   window.__pick = -1       the list is closed without choosing
//   window.__busy = true     the page cannot open a port: another program has it
(() => {
  const inWorker = !('document' in self)
  const server = self.location.origin
  const socket = (path) => {
    const ws = new WebSocket(server.replace(/^http/, 'ws') + path)
    ws.binaryType = 'arraybuffer'
    return ws
  }
  const lost = (why) => new DOMException(why, 'NetworkError')

  class Port {
    constructor (about) {
      this.about = about
      this.ws = this.readable = this.writable = null
    }

    getInfo () { return { usbVendorId: this.about.vendor, usbProductId: this.about.product } }

    open () {
      if (this.ws) return Promise.reject(new DOMException('The port is already open.', 'InvalidStateError'))
      if (self.__busy) return Promise.reject(lost('Failed to open serial port.'))
      return new Promise((resolve, reject) => {
        const ws = socket(`/test/usb/${this.about.id}`)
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

  const known = new Map()              // a port is the same object every time
  const serial = {
    async getPorts () {
      const list = await (await fetch(`${server}/test/ports`)).json()
      return list.map((about) => {
        if (!known.has(about.id)) known.set(about.id, new Port(about))
        return known.get(about.id)
      })
    },
    async requestPort () {
      const port = (await serial.getPorts())[self.__pick ?? 0]
      if (!port) throw new DOMException('No port selected by the user.', 'NotFoundError')
      return port
    },
  }
  const missing = inWorker && self.__relay
  Object.defineProperty(navigator, 'serial', { configurable: true, value: missing ? undefined : serial })

  if (!inWorker) return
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
