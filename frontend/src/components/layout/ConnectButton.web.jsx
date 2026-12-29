import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { useFlashing } from '../../flash/flasher'
import { shell } from '../../lib/shell'
import { ON_ANDROID } from '../../lib/system'
import { webSerialUnavailable } from '../../lib/webSerial'
import Icon from '../common/Icon'
import BluetoothList from './BluetoothList'
import styles from './ConnectButton.module.css'
import RadioHelper from './RadioHelper'
import helper from './RadioHelper.module.css'
import { tr } from '../../i18n'

const BAUDS = [57600, 115200, 230400, 460800, 921600]
const LATE_MS = 6000            // the right port has said something long before this
const LOOK_MS = 1000            // how often the app looks for what is plugged in

/**
 * ConnectButton.jsx for the version without a backend. The flight controller
 * is on a USB cable at this computer, or has a Bluetooth module, and the
 * browser reaches it itself, or it is on the radio, whose data a helper program
 * passes on (all in src/api/client.web.js). Whatever goes away by itself, the
 * board, the cable or the helper, is connected again as soon as it is back.
 *
 * On a phone or a tablet the app around the page does all that (src/lib/
 * shell.web.js). There is no helper then, and no browser that asks which port
 * or device: this panel lists what is plugged in, and BluetoothList the rest.
 */
export default function ConnectButton () {
  const { telemetry: t, notify } = useDrone()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [baud, setBaud] = useState(115200)
  const [opened, setOpened] = useState(0)      // counts the connections made so far
  const [late, setLate] = useState(false)      // nothing was heard on this one
  const [page, setPage] = useState(null)       // instead of the ways: 'radio' explains, 'bluetooth' lists
  const [ports, setPorts] = useState([])       // in the app: what is plugged in,
  const [picked, setPicked] = useState(null)   // and which of it was chosen
  const box = useRef(null)
  const flashing = useFlashing()

  const link = t?.link
  const usb = link?.transport === 'browser'
  const radio = link?.transport === 'udp'
  const bluetooth = link?.transport === 'bluetooth'
  const connected = !!t?.connected
  const armed = !!t?.armed
  const away = link?.away ?? null              // null | 'reboot' | 'unplugged' | 'helper'
  const why = shell ? null : webSerialUnavailable()
    ?? (ON_ANDROID ? tr('This browser cannot open USB ports. Use Chrome or Edge on a computer.') : null)
  const port = ports.includes(picked) ? picked : ports[0]

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); e.preventDefault() } }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc) }
  }, [open])

  useEffect(() => {
    if (away === 'unplugged') {
      notify(bluetooth ? tr('Bluetooth has lost the board. The connection comes back by itself.')
        : tr('The USB cable was unplugged. Plug it in again and the connection comes back by itself.'), 'warn', 8000)
    }
    if (away === 'helper') notify(tr('The radio helper has stopped. Start it again and the connection comes back by itself.'), 'error', 12000)
  }, [away, bluetooth, notify])

  // The wrong one of a board's two ports opens like the right one, and stays
  // silent. So does a Bluetooth module whose port on the board is not set up,
  // and the radio of a Wi-Fi this computer is not in. Only the first silence
  // means that: later ones have other reasons.
  const heard = useRef(false)
  useEffect(() => { heard.current = false }, [opened])
  const silent = (usb || radio || bluetooth) && !connected && !away
  useEffect(() => {
    setLate(false)
    if (connected) heard.current = true
    if (!silent || heard.current) return undefined
    const id = setTimeout(() => {
      setLate(true)
      notify(radio ? tr('Nothing arrives from the drone. Click RADIO at the top for help.')
        : bluetooth ? tr('Nothing arrives over Bluetooth. Click BLUETOOTH at the top for help.')
          : tr('Nothing arrives on this USB port. Click USB at the top for help.'), 'warn', 9000)
    }, LATE_MS)
    return () => clearTimeout(id)
  }, [silent, radio, bluetooth, connected, opened, notify])

  const run = async (fn) => {
    setBusy(true); setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const done = useCallback(() => {
    setOpened((n) => n + 1)
    setPage(null)
    setOpen(false)
  }, [])
  const connect = (how) => run(async () => { await how(); done() })
  const choose = () => connect(() => (shell ? api.connectPort(port, baud) : api.connectUsb(baud)))

  useEffect(() => {
    if (!shell || !open) return undefined
    const look = () => shell.ports().then(setPorts, () => {})
    look()
    const id = setInterval(look, LOOK_MS)
    return () => clearInterval(id)
  }, [open])

  // Plugging a board in connects it, unless there is a connection already. Its
  // bootloader, which comes first, is another device and says nothing.
  const plugged = useRef(null)
  plugged.current = (p) => {
    if (usb || radio || bluetooth || busy || flashing || /-BL$/.test(p.at.name)) return
    run(async () => {
      await api.connectPort(p, baud)
      setOpened((n) => n + 1)
    })
  }
  useEffect(() => shell?.onPlugged((p) => plugged.current(p)), [])

  const disconnect = () => run(async () => {
    await api.linkDisconnect()
    setOpen(false)
  })

  const connectRadio = useCallback(async () => {
    await api.connectRadio()
    done()
  }, [done])
  // Without the helper, or before the browser has been asked to let the page
  // reach it, there is something to explain first.
  const chooseRadio = () => run(async () => {
    if (await api.helperAccess() !== 'granted') { setPage('radio'); return }
    try {
      await connectRadio()
    } catch (e) {
      if (!api.aboutHelper(e)) throw e
      setPage('radio')
    }
  })

  const [label, sub, tone] = busy ? [tr('CONNECTING'), tr('please wait'), 'busy']
    : radio ? [tr('RADIO'), away ? tr('helper stopped') : connected ? tr('connected') : tr('waiting for drone'), connected && !away ? 'on' : 'wait']
      : usb || bluetooth ? [usb ? 'USB' : 'BLUETOOTH', connected ? tr('connected') : tr('waiting for board'), connected ? 'on' : 'wait']
        : [tr('CONNECT'), tr('not connected'), 'off']

  const onRadio = () => (away ? tr('The radio helper has stopped. Start it again and the connection comes back by itself.')
    : connected ? tr('ELRS module at {at}.', { at: link.drone_addr })
      : link.drone_addr ? tr('The ELRS module answers, but nothing comes from the drone. Is it switched on?')
        : late ? tr('Nothing arrives from the ELRS module.')
          : tr('Listening for the ELRS module, nothing has arrived yet.'))
  const onUsb = () => (connected ? tr('USB cable on this computer ({device}).', { device: link.device })
    : away === 'reboot' ? tr('The flight controller is restarting. If it does not come back, choose the port again.')
      : away ? tr('The USB cable was unplugged. Plug it in again, or choose another port.')
        : late ? tr('Nothing arrives on this port. Many flight controllers show two: choose the other one. On a USB-to-serial adapter, check the baud rate.')
          : tr('The port is open ({device}), nothing has arrived yet.', { device: link.device }))
  const onBluetooth = () => (connected ? tr('Connected: {device}.', { device: link.device })
    : away === 'reboot' ? tr('The flight controller is restarting.')
      : away ? tr('Bluetooth has lost the board. The connection comes back by itself.')
        : late ? tr('Bluetooth is connected, but the flight controller says nothing over it.')
          : tr('Bluetooth is connected, nothing has arrived yet.'))
  const where = radio ? onRadio() : usb ? onUsb() : bluetooth ? onBluetooth() : tr('Not connected.')

  return (
    <div className={styles.wrap} ref={box}>
      <button type="button" className={`${styles.btn} ${styles[tone]} ${bluetooth ? styles.long : ''}`}
        onClick={() => { setError(null); setPage(null); setOpen((v) => !v) }} disabled={flashing}
        aria-haspopup="dialog" aria-expanded={open} title={tr('Connect the drone by radio, Bluetooth or USB')}>
        <Icon name={usb ? 'usb' : radio ? 'radio' : bluetooth ? 'bluetooth' : 'plug'} size={18} strokeWidth={2.2} />
        <span className={styles.text}>
          <strong>{label}</strong>
          <small>{sub}</small>
        </span>
      </button>

      {open && page && (
        <div className={`${styles.pop} ${helper.pop} ${page === 'radio' ? helper.wide : ''}`} role="dialog" aria-label={tr('Connection')}>
          {page === 'radio' ? <RadioHelper connect={connectRadio} onBack={() => setPage(null)} />
            : <BluetoothList connect={(device) => connect(() => api.connectBluetooth(device))} error={error} onBack={() => setPage(null)} />}
        </div>
      )}
      {open && !page && (
        <div className={`${styles.pop} ${helper.pop}`} role="dialog" aria-label={tr('Connection')}>
          <p className={styles.where}>
            <span className={`${styles.dot} ${connected ? styles.dotOn : ''}`} />{where}
          </p>
          {radio && late && !link.drone_addr && (
            <ul className={helper.checks}>
              <li>{tr('Is this computer in its Wi-Fi? “ExpressLRS TX Backpack …”, password “expresslrs”.')}
                {shell && <button type="button" className={helper.wifi} onClick={shell.wifiSettings}>{tr('Wi-Fi settings')}</button>}</li>
              <li>{tr('Is Link Mode set to MAVLink in the ELRS Lua script, and Backpack → Telemetry to WiFi?')}</li>
              {!shell && <li>{tr('Does the firewall let Python through?')}</li>}
            </ul>
          )}
          {bluetooth && late && (
            <ul className={helper.checks}>
              <li>{tr('Its port on the flight controller must be set to MAVLink 2 and 115200 baud: connect USB, then Configure → Ports → Bluetooth module.')}</li>
              <li>{tr('On a MicoAir743 v2 this is SERIAL8.')}</li>
            </ul>
          )}
          {armed && <p className={styles.note}>{tr('The drone is armed. Disarm before changing the link.')}</p>}

          <button type="button" className={styles.opt} onClick={chooseRadio} disabled={armed || busy || radio}>
            <Icon name="radio" size={18} />
            <span><strong>{tr('Radio (ELRS over Wi-Fi)')}</strong>
              <small>{radio ? tr('In use. ') : ''}{tr('Through a small helper program on this computer.')}</small></span>
          </button>

          {shell ? (
            <button type="button" className={styles.opt} onClick={() => { setError(null); setPage('bluetooth') }} disabled={armed || busy}>
              <Icon name="bluetooth" size={18} />
              <span><strong>Bluetooth</strong>
                <small>{tr('A flight controller with a Bluetooth module.')}</small></span>
            </button>
          ) : (
            <div className={`${styles.opt} ${styles.usb} ${armed || busy || !(api.bluetooth.search || api.bluetooth.paired) ? styles.optOff : ''}`}>
              <Icon name="bluetooth" size={18} />
              <span><strong>Bluetooth</strong>
                <small>{api.bluetooth.search || api.bluetooth.paired
                  ? tr('MicoAir743 v2, HC-05: pair it in the system settings first. Newer modules: search.')
                  : tr('This browser has no Bluetooth for web pages. Use Chrome or Edge.')}</small>
                <span className={styles.usbRow}>
                  {api.bluetooth.search && (
                    <button type="button" className={styles.go} onClick={() => connect(api.searchBluetooth)} disabled={armed || busy}>{tr('Search')}</button>
                  )}
                  {api.bluetooth.paired && (
                    <button type="button" className={styles.go} onClick={() => connect(api.pairedBluetooth)} disabled={armed || busy}>{tr('Paired device')}</button>
                  )}
                </span>
              </span>
            </div>
          )}

          <div className={`${styles.opt} ${styles.usb} ${armed || busy || why ? styles.optOff : ''}`}>
            <Icon name="usb" size={18} />
            <span><strong>{tr('USB cable on this computer')}</strong>
              {ports.length > 1 ? (
                <span className={styles.usbRow}>
                  <select value={ports.indexOf(port)} onChange={(e) => setPicked(ports[e.target.value])} disabled={armed || busy}
                    aria-label={tr('Port')}>
                    {ports.map((p, i) => <option key={i} value={i}>{p.at.name || 'USB'} · {p.at.port + 1}</option>)}
                  </select>
                </span>
              ) : (
                <small>{why || port?.at.name || tr('The flight controller, or an external ELRS module (460800 baud). Your browser asks which port.')}</small>
              )}
              {!why && (!shell || port) && (
                <span className={styles.usbRow}>
                  <select value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={armed || busy}
                    aria-label={tr('Baud rate')} title={tr("Only matters on a USB-to-serial adapter; the flight controller's own USB port ignores it.")}>
                    {BAUDS.map((b) => <option key={b} value={b}>{b} baud</option>)}
                  </select>
                  <button type="button" className={styles.go} onClick={choose} disabled={armed || busy}>
                    {shell ? tr('Connect') : busy ? tr('Choose a port…') : usb ? tr('Change port') : tr('Choose port')}
                  </button>
                </span>
              )}
            </span>
          </div>

          {(usb || radio || bluetooth) && (
            <button type="button" className={`${styles.opt} ${styles.off}`} onClick={disconnect} disabled={armed || busy}>
              <Icon name="x" size={18} />
              <span><strong>{tr('Disconnect')}</strong>
                <small>{tr('Stop talking to the drone until you connect again.')}</small></span>
            </button>
          )}

          {error && <p className={styles.err}>{error}</p>}
        </div>
      )}
    </div>
  )
}
