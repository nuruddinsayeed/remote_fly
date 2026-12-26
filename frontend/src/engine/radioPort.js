// The drone's radio, through the helper on the operator's computer.
//
// An ELRS backpack sends MAVLink as UDP, which a web page cannot receive. The
// helper (radio/remotefly_radio.py) can: it passes every datagram on as one
// binary WebSocket message, in both directions, and takes the radio's port
// only while it is asked to. What it has to say itself is JSON text:
//
//   { helper: 1, port: 14550 }      first of all: what it speaks, where it listens
//   { radio: '10.0.0.1:14555' }     whom it listens to, once somebody has sent something
//
// and it closes the connection with a code when there is a reason to.
import { sleep } from './bus.js'

export const HELPER = '127.0.0.1:14559'
const SPEAKS = 1              // the helper's VERSION this is written for
const OPEN_S = 5
const AGAIN_S = 1

export const NO_HELPER = 'The radio helper is not running on this computer.'
export const TOO_OLD = 'The helper that is running is too old. Close and delete it, then download it here again and start that one.'
export const OTHER_SITE = 'The helper that is running was downloaded from another website. Close and delete it, then download it here again and start that one.'
const REFUSED = {
  4000: 'Another page on this computer is using the radio. Close it, or disconnect it there.',
  4001: 'Another program on this computer is using the radio: QGroundControl, Mission Planner, or RemoteFly with Auto-Flight. Close it.',
  4003: OTHER_SITE,
}

export class RadioPort {
  /** onBytes(bytes) for every datagram; onRadio(address) when the helper has
      found the radio, or another one; onState('gone') when the helper went
      away by itself, onState('back') when it is there again. */
  constructor ({ onBytes, onRadio = () => {}, onState = () => {} }) {
    Object.assign(this, { onBytes, onRadio, onState })
    this.ws = null
    this.port = null            // the UDP port the helper listens on
    this.radio = null           // the address the radio's messages come from
    this.closed = false
  }

  /** Reach the helper, and keep the connection. Throws if there is none, or
      if it says no. */
  async open () {
    const { end } = await this._open()
    this._keep(end)
  }

  write (bytes) {
    this.ws?.send(bytes)
    return !!this.ws
  }

  /** Let go of the radio for good. */
  close () {
    this.closed = true
    this.ws?.close()
    this.ws = this.radio = null
  }

  /** Connect once. Gives { end }, a promise that ends with the connection. */
  _open () {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${HELPER}`)
      ws.binaryType = 'arraybuffer'
      const late = setTimeout(() => ws.close(), OPEN_S * 1000)
      let ended
      const end = new Promise((r) => { ended = r })
      const hello = ({ helper, port }) => {
        clearTimeout(late)
        if (this.closed || helper < SPEAKS) {
          reject(new Error(TOO_OLD))
          ws.close()
          return
        }
        this.ws = ws
        this.port = port
        resolve({ end })
      }
      ws.onmessage = ({ data }) => {
        if (typeof data === 'string') {
          const said = JSON.parse(data)
          if (said.helper) hello(said)
          else if (said.radio && this.ws === ws) {
            this.radio = said.radio
            this.onRadio(said.radio)
          }
        } else if (this.ws === ws) this.onBytes(new Uint8Array(data))
      }
      ws.onclose = ({ code }) => {
        clearTimeout(late)
        if (this.ws === ws) this.ws = this.radio = null
        reject(new Error(REFUSED[code] ?? NO_HELPER))      // means nothing once it was open
        ended()
      }
    })
  }

  /** Connect again whenever it ends, for as long as nobody closes it. */
  async _keep (end) {
    await end
    while (!this.closed) {
      this.onState('gone')
      let again = null
      while (!again && !this.closed) {
        await sleep(AGAIN_S)
        again = await this._open().catch(() => null)
      }
      if (this.closed) return
      this.onState('back')
      await again.end
    }
  }
}
