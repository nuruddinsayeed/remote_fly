import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { NO_HELPER } from '../../engine/radioPort'
import Button from '../common/Button'
import Icon from '../common/Icon'
import s from './RadioHelper.module.css'
import { tr } from '../../i18n'
import { SYSTEM } from '../../lib/system'

const LOOK_MS = 2000
const COMMAND = 'python3 ~/Downloads/remotefly_radio.py'
const SYSTEMS = [['windows', 'Windows'], ['mac', 'Mac'], ['linux', 'Linux']]

function Command () {
  const [copied, setCopied] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = () => navigator.clipboard?.writeText(COMMAND).then(() => {
    setCopied(true)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }, () => {})                       // it can still be marked and copied by hand
  return (
    <span className={s.command}>
      <code>{COMMAND}</code>
      <Button size="sm" variant="ghost" icon={copied ? 'check' : undefined} onClick={copy}>
        {copied ? tr('Copied') : tr('Copy')}
      </Button>
    </span>
  )
}

/**
 * The way to the radio, for the version without a backend. A web page cannot
 * receive UDP, so a small program on the operator's computer does it
 * (radio/remotefly_radio.py). This is where it is downloaded and explained,
 * for somebody who has never seen it. As soon as it runs, `connect` succeeds
 * and the page is on the radio without another click.
 */
export default function RadioHelper ({ connect, onBack }) {
  const [system, setSystem] = useState(SYSTEM)
  const [asks, setAsks] = useState(false)      // the browser has yet to ask for its permission
  const [why, setWhy] = useState(null)         // what is wrong, other than that nothing runs yet

  const attempt = useRef(null)
  attempt.current = () => connect().catch((e) => setWhy(e.why === NO_HELPER ? null : e.message))

  // Not while the browser would ask: that has to follow a click.
  useEffect(() => {
    let here = true
    const look = async () => {
      while (here) {
        const access = await api.helperAccess()
        if (!here) return
        setAsks(access === 'prompt')
        if (access !== 'prompt') await attempt.current()
        await new Promise((resolve) => setTimeout(resolve, LOOK_MS))
      }
    }
    look()
    return () => { here = false }
  }, [])

  return (
    <div className={s.panel}>
      <div className={s.head}>
        <button type="button" className={s.back} onClick={onBack} title={tr('Back')} aria-label={tr('Back')}>
          <Icon name="chevron" size={18} />
        </button>
        <strong>{tr('Connect by radio')}</strong>
      </div>
      <p>{tr('A web page cannot receive the Wi-Fi data of an ELRS module. A small helper program on this computer passes it on, to this page only.')}</p>

      <div className={s.systems} role="group" aria-label={tr('Your computer')}>
        {SYSTEMS.map(([id, name]) => (
          <button key={id} type="button" className={system === id ? s.on : ''} aria-pressed={system === id}
            onClick={() => setSystem(id)}>{name}</button>
        ))}
      </div>

      <ol className={s.steps}>
        <li>
          <strong>{tr('Download the helper')}</strong>
          <Button size="sm" variant="primary" icon="download" onClick={api.saveRadioHelper}>remotefly_radio.py</Button>
        </li>
        <li>
          <strong>{tr('Start it and leave its window open')}</strong>
          {system === 'windows' ? (
            <>
              <span>{tr('Double-click the file. If Windows asks about the firewall, allow access.')}</span>
              <small>{tr('Windows does not know the file? Install Python from the Microsoft Store first.')}</small>
            </>
          ) : (
            <>
              <span>{tr('Open a terminal, paste this line and press Enter:')}</span>
              <Command />
              {system === 'mac' && <small>{tr('If the Mac offers to install developer tools, accept: Python is part of them.')}</small>}
            </>
          )}
        </li>
        <li>
          <strong>{tr('Join the Wi-Fi of the ELRS module')}</strong>
          <span>{tr('Its name is “ExpressLRS TX Backpack …”, the password “expresslrs”. This page goes on working without internet.')}</span>
          <small>{tr('It is not there? In the ELRS Lua script, set Link Mode to MAVLink and Backpack → Telemetry to WiFi.')}</small>
        </li>
      </ol>

      {why && <p className={s.why} role="alert">{why}</p>}
      {asks ? (
        <div className={s.ask}>
          <Button variant="primary" icon="radio" onClick={() => attempt.current()}>{tr('Connect')}</Button>
          <small>{tr('Your browser asks once whether this page may access other apps on this device. Allow it.')}</small>
        </div>
      ) : !why && (
        <p className={s.wait} role="status">
          <span className={s.spinner} aria-hidden />{tr('Waiting for the helper. The page connects by itself as soon as it runs.')}
        </p>
      )}
      {api.helperMayBeBlocked && <small>{tr('If nothing happens although the helper is running: this browser may block the way to it. Use Chrome or Edge.')}</small>}
      <small className={s.foot}>{tr('No helper is needed for an external ELRS module on a USB cable: choose USB and 460800 baud.')}</small>
    </div>
  )
}
