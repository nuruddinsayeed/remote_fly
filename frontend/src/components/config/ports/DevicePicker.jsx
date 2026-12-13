import { useEffect, useState } from 'react'
import Button from '../../common/Button'
import Icon from '../../common/Icon'
import { Select } from '../../common/Field'
import DeviceArt from './DeviceArt'
import {
  DEVICES, IS_MAV, baudOptions, baudRate, defaultBaud, deviceById, notesFor,
  planDevice, protocolName, startChoice,
} from './devices'
import cfg from '../Config.module.css'
import styles from './Ports.module.css'

// Choosing what is on one port. The list of changes is always in view before
// anything is staged: a device stands for up to a dozen parameters, and the
// person pressing the button should see which.
export default function DevicePicker ({
  form, n, on, mavOptions, onConnect, onRemove, onClose, onByHand,
}) {
  const [pick, setPick] = useState(() => (on?.id ? startChoice(form, n, on.id, on) : null))
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const d = pick && deviceById(pick.id)
  const ready = !!pick && pick.protocol != null && pick.baud != null
  const plan = ready ? planDevice(form, n, pick, mavOptions, on) : null
  const notes = ready ? notesFor(form, n, pick) : []
  const setProtocol = (protocol) => setPick({ ...pick, protocol,
    baud: on?.protocol === protocol && on.id === pick.id ? on.baud : defaultBaud(d, protocol) })

  // the same device, already on this port, nothing left to set
  const done = plan && !plan.changes.length && on?.id === pick.id
  const usual = ready ? defaultBaud(d, pick.protocol) : null
  const quiet = d?.sensor && pick?.protocol != null && IS_MAV(pick.protocol)

  return (
    <section className={styles.picker} aria-label={`What is connected to SERIAL${n}`}>
      <header className={styles.pickHead}>
        <h3>What is connected to <span className="mono">SERIAL{n}</span>?</h3>
        <Button variant="ghost" size="sm" icon="x" onClick={onClose}>Close</Button>
      </header>

      {on && !on.id && (
        <p className={styles.now}>
          Now: <b>{on.name}</b>, {protocolName(on.protocol)} at {baudRate(on.baud)} baud.
          {IS_MAV(on.protocol)
            ? ' MAVLink does not say what is at the other end, so pick it below if it is one of these.'
            : ''}
        </p>
      )}
      {on?.id && !on.sure && (
        <p className={styles.now}>
          This looks like <b>{on.name}</b> from its settings. The flight controller
          cannot tell for certain: if it is something else, pick that instead.
        </p>
      )}

      <div className={styles.tiles} role="group" aria-label="Devices">
        {DEVICES.map((x) => (
          <button key={x.id} type="button" aria-pressed={pick?.id === x.id}
            className={`${styles.tile} ${pick?.id === x.id ? styles.tileOn : ''}`}
            onClick={() => setPick(startChoice(form, n, x.id, on))}>
            <DeviceArt art={x.art} size={58} />
            <span>{x.name}</span>
            {x.sub && <small>{x.sub}</small>}
          </button>
        ))}
      </div>

      {d && (
        <div className={styles.setup}>
          {d.modes && (
            <fieldset className={styles.modes}>
              <legend>What is the receiver set to? <em>Needed</em></legend>
              {d.modes.map((m) => (
                <label key={m.id} className={`${styles.mode} ${pick.protocol === m.protocol ? styles.modeOn : ''}`}>
                  <input type="radio" name={`mode-${n}`} checked={pick.protocol === m.protocol}
                    onChange={() => setProtocol(m.protocol)} />
                  <span><b>{m.label}</b>{m.hint}</span>
                </label>
              ))}
            </fieldset>
          )}

          {pick.protocol != null && (
            <div className={styles.fields}>
              <label>
                <span>Protocol</span>
                {d.protocols?.length > 1
                  ? <Select value={String(pick.protocol)}
                      options={d.protocols.map(([p]) => ({ value: String(p), label: `${p}: ${protocolName(p)}` }))}
                      onChange={(e) => setProtocol(Number(e.target.value))} />
                  : <b className={styles.fixed}>{pick.protocol}: {protocolName(pick.protocol)}</b>}
              </label>
              <label>
                <span>Baud rate</span>
                <Select value={String(pick.baud)} options={baudOptions(pick.baud)}
                  onChange={(e) => setPick({ ...pick, baud: Number(e.target.value) })} />
                {usual != null && usual !== pick.baud && (
                  <small>Usually {baudRate(usual)} for this device.</small>
                )}
              </label>
              {d.protocols?.length > 1 && (
                <p>
                  Set both to what the sensor sends, as its manual or its own
                  setup program says.
                  {quiet ? ' “Don’t forward MAVLink” is switched on with it, so the sensor’s messages stay on this port.' : ''}
                </p>
              )}
            </div>
          )}

          {notes.length > 0 && (
            <ul className={styles.notes}>
              {notes.map((x) => (
                <li key={x.text} className={x.set ? styles.noteFix : ''}>
                  <Icon name={x.set ? 'warn' : 'info'} size={14} />
                  <span>{x.text}</span>
                  {x.set && (
                    <Button size="sm" icon="plus" onClick={() => form.setMany(x.set)}>
                      Set {Object.entries(x.set).map(([k, v]) => `${form.resolve(k)} to ${v}`).join(', ')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {plan?.changes.length > 0 && (
            <div className={styles.plan}>
              <h4>This changes {plan.changes.length} parameter{plan.changes.length === 1 ? '' : 's'}</h4>
              <ul className="mono">
                {plan.changes.map((c) => (
                  <li key={c.name}>
                    <span>{c.name}</span>
                    <span>{c.from} <Icon name="arrow" size={10} /> <b>{c.value}</b></span>
                  </li>
                ))}
              </ul>
              {plan.moved.length > 0 && (
                <p className={cfg.hint}>
                  MAVLink ports are numbered in order, so{' '}
                  {plan.moved.map((m) => `SERIAL${m.port} becomes MAV${m.to} (was MAV${m.from})`).join(', ')}.
                  {' '}Their settings move with them.
                </p>
              )}
            </div>
          )}
          {plan?.later.length > 0 && (
            <p className={styles.later}>
              <Icon name="refresh" size={14} />
              <span>
                <b>After the reboot:</b>{' '}
                {plan.later.map((c) => `${c.name} = ${c.value}`).join(', ')}.
                {' '}These do not exist until the flight controller has restarted
                with this port as MAVLink. Read the parameters again then, and
                this port will offer to finish.
              </span>
            </p>
          )}
        </div>
      )}

      <footer className={styles.pickFoot}>
        <Button variant="primary" icon="check" disabled={!ready || done}
          onClick={() => onConnect(pick)}>
          {done ? 'Already set up'
            : plan && !plan.changes.length ? `Show it as ${d.name}`
              : on?.id === pick?.id && on?.id ? `Update SERIAL${n}` : `Connect to SERIAL${n}`}
        </Button>
        {on && <Button icon="trash" onClick={onRemove}>Remove device</Button>}
        <button type="button" className={styles.byHand} onClick={onByHand}>
          Something else? Set the protocol by hand
        </button>
      </footer>
    </section>
  )
}
