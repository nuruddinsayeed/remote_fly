import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import { Field, FormGrid, Input, Select } from '../common/Field'
import Icon from '../common/Icon'
import InfoTip from '../common/InfoTip'
import Panel from '../common/Panel'
import styles from './Setup.module.css'

// How the dashboard reaches the flight controller.
//
// Two ways, one at a time. The radio is the one that needs no decision: the
// ELRS backpack sends MAVLink to a UDP port, the backend listens there from
// the moment it starts, and the drone appears on its own. Nothing on this
// panel has to be touched for that, and the backend always comes back up that
// way however it went down.
//
// A wire is the other — the flight controller's USB port, or a USB-to-serial
// adapter on one of its UARTs — and it is always something somebody chose.
// It is worth choosing: a few hundred kilobytes a second against an ELRS
// link's few kilobytes, which is the difference between a parameter table
// that takes twenty seconds and one that takes one.
//
// The ports listed are the ones on the machine running the *backend*, not the
// one the browser is on. Those are often the same laptop, but not always, and
// it is the backend that holds the cable.

const OTHER = '__other__'
const BAUD_NOTE = 'Only matters on a USB-to-serial adapter wired to one of '
  + "the board's own UARTs, where it has to match that port's SERIALn_BAUD. "
  + 'The flight controller’s own USB port ignores it.'

export default function LinkPanel () {
  const { telemetry, notify } = useDrone()
  const [state, setState] = useState(null)
  const [device, setDevice] = useState('')
  // a path typed by hand, for the ports the system does not advertise: the
  // /dev/serial/by-id names that survive a replug, a port behind an unusual
  // driver, anything the scan missed
  const [typed, setTyped] = useState('')
  const [baud, setBaud] = useState('921600')
  const [busy, setBusy] = useState(null)

  const load = useCallback(async (quiet = true) => {
    try {
      const s = await api.linkState()
      setState(s)
      setDevice((d) => {
        if (d && s.ports.some((p) => p.device === d)) return d
        // a flight controller plugged in over USB is the obvious first pick
        return (s.ports.find((p) => p.usb) || s.ports[0] || {}).device || ''
      })
      return s
    } catch (e) {
      if (!quiet) notify(`Link: ${e.message}`, 'error', 8000)
      return null
    }
  }, [notify])

  useEffect(() => { load() }, [load])

  const link = telemetry?.link || state?.link || {}
  // serial: a port on the backend's machine; browser: a USB port on this
  // computer, relayed by the browser (top bar > Connect); null: disconnected
  const browser = link.transport === 'browser'
  const none = link.transport === null
  const wired = link.transport === 'serial' || browser
  const sim = state?.sim

  const target = device === OTHER ? typed.trim() : device

  const connect = async () => {
    setBusy('serial')
    try {
      await api.linkSerial(target, Number(baud))
      await load()
      notify(`Connected over ${target}. The drone will reappear in a second or two.`,
        'ok', 7000)
    } catch (e) {
      notify(`Could not connect: ${e.message}`, 'error', 12000)
    } finally { setBusy(null) }
  }

  const disconnect = async () => {
    setBusy('udp')
    try {
      await api.linkUdp()
      await load()
      notify('Back to the radio.', 'ok', 5000)
    } catch (e) {
      notify(`Could not switch back: ${e.message}`, 'error', 10000)
    } finally { setBusy(null) }
  }

  if (sim) {
    return (
      <Panel title="Connection" icon="link">
        <p className={styles.hint}>
          The backend is running the simulator, so there is no real link to
          choose. Start it without <span className="mono">DRONE_SIM=1</span> to
          talk to an aircraft.
        </p>
      </Panel>
    )
  }

  const ports = state?.ports || []
  const chosen = ports.find((p) => p.device === target)

  return (
    <Panel title="Connection" icon="link"
      actions={(
        <Button size="sm" variant="ghost" icon="refresh" onClick={() => load(false)}>
          Rescan
        </Button>
      )}>
      <div className={`${styles.linkNow} ${wired ? styles.linkWired : ''}`}>
        <Icon name={wired ? 'usb' : 'link'} size={18} />
        <div>
          <strong>
            {none ? 'Not connected'
              : browser ? `USB on this computer — ${link.device}`
                : wired ? `Wired — ${link.device}` : `Radio — listening on ${link.listen || 'UDP'}`}
          </strong>
          <p>
            {none
              ? 'Nothing is listening for the drone. Use Connect in the top bar, '
                + 'or pick a port below.'
              : browser
                ? 'Relayed by this browser. Closing the tab or unplugging the cable '
                  + 'puts the backend back on the radio.'
                : wired
              ? `${link.baud} baud. The radio comes back the moment you disconnect, `
                + 'and whenever the backend restarts.'
              : link.drone_addr
                ? `The drone is sending from ${link.drone_addr}.`
                : 'Nothing has arrived yet. The drone appears here on its own '
                  + 'once it starts sending.'}
          </p>
        </div>
      </div>

      <p className={styles.hint}>
        The radio needs nothing: it is how the backend starts and what it
        returns to. Connect a wire when you want speed — a parameter table
        that takes twenty seconds over ELRS takes about one over USB — or when
        the aircraft is on the bench with no radio link at all.
      </p>

      {wired ? null : (
      <FormGrid>
        <Field label="Serial port"
          hint={ports.length
            ? 'Ports on the machine running the backend, not this browser.'
            : 'No serial ports found. Plug the flight controller in and rescan.'}
          info={[
            <span key="a">The flight controller&apos;s USB port appears here as soon as it is plugged in — on macOS as <code>cu.usbmodem…</code>, on Linux as <code>ttyACM0</code>, on Windows as a <code>COM</code> port.</span>,
            <span key="b">These are the <strong>backend&apos;s</strong> ports. If you are looking at this dashboard from a tablet while the backend runs on a laptop, it is the laptop that needs the cable.</span>,
          ]}>
          <Select value={device} onChange={(e) => setDevice(e.target.value)}
            options={[
              ...ports.map((p) => ({
                value: p.device,
                label: `${p.label}${p.device === p.label ? '' : ` (${p.device})`}`,
              })),
              { value: OTHER, label: 'Other — type the path' },
            ]} />
        </Field>

        {device === OTHER && (
          <Field label="Path" wide
            hint="Anything the backend can open. On Linux prefer a /dev/serial/by-id name: it stays the same when the cable is replugged, where ttyACM0 does not."
            info={[
              <span key="a">The scan above only shows what the system advertises as a serial port, and that is not everything: <code>/dev/serial/by-id/*</code> symlinks, ports behind unusual drivers and virtual ports are all perfectly usable and none of them appear.</span>,
              <span key="b">Whatever is typed here is simply opened. If it is not a serial port, the error says so.</span>,
            ]}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)}
              placeholder="/dev/serial/by-id/usb-ArduPilot_…-if00"
              spellCheck={false} />
          </Field>
        )}

        <Field label="Baud rate" hint={BAUD_NOTE}
          info={[
            <span key="a">A flight controller&apos;s USB socket is a <strong>CDC-ACM</strong> device — a serial port emulated over USB. There is no UART behind it to configure, so the number is handed over and ignored; the link runs at USB speed whatever it says.</span>,
            <span key="b">It is real on a USB-to-serial adapter wired to one of the board&apos;s own UARTs. There it has to match that port&apos;s <code>SERIALn_BAUD</code>, and 921600 is the fastest ArduPilot offers as standard.</span>,
          ]}>
          <Select value={baud} onChange={(e) => setBaud(e.target.value)}
            options={(state?.bauds || [921600]).map((b) => ({
              value: String(b),
              label: b === 921600 ? `${b} — default` : String(b),
            }))} />
        </Field>
      </FormGrid>
      )}

      {chosen && !wired && (
        <p className={styles.hint}>
          {chosen.usb
            ? <>Plugged in over USB{chosen.manufacturer ? `, reported by ${chosen.manufacturer}` : ''}
              {chosen.vid_pid ? <> (<span className="mono">{chosen.vid_pid}</span>)</> : null}. The baud rate above will be ignored.</>
            : <>Not a USB device, so this is a UART behind an adapter — the baud rate matters here.</>}
          {chosen.stable && (
            <> This port is also <span className="mono">{chosen.stable}</span>, which is the name that survives replugging.</>
          )}
        </p>
      )}

      <div className={styles.linkBtns}>
        {wired ? (
          <Button variant="secondary" icon="x" loading={busy === 'udp'}
            disabled={!!busy} onClick={disconnect}>
            Disconnect, back to the radio
          </Button>
        ) : (
          <>
            <Button variant="primary" icon="link" loading={busy === 'serial'}
              disabled={!!busy || !target} onClick={connect}>
              Connect over the wire
            </Button>
            {none && (
              <Button variant="secondary" icon="radio" loading={busy === 'udp'}
                disabled={!!busy} onClick={disconnect}>
                Connect to the radio
              </Button>
            )}
          </>
        )}
      </div>
    </Panel>
  )
}
