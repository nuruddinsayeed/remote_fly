import { useEffect, useState } from 'react'
import { shell } from '../../lib/shell'
import Icon from '../common/Icon'
import helper from './RadioHelper.module.css'
import s from './BluetoothList.module.css'
import { tr } from '../../i18n'

const WHY = {
  NONE: 'This device has no Bluetooth.',
  OFF: 'Bluetooth is switched off.',
  DENIED: 'Android keeps Bluetooth from this app. Allow “Nearby devices” in the settings of the app.',
}

/**
 * The Bluetooth devices around a phone or a tablet, for the app: a page in a
 * browser gets such a list from the browser. It looks for them for as long as
 * it is open. Modules come first, and everything else that has a name below,
 * because a module cannot always be told from a loudspeaker.
 *
 * `connect` tries the one that was chosen, and `error` says why it did not work.
 */
export default function BluetoothList ({ connect, error, onBack }) {
  const [devices, setDevices] = useState([])
  const [why, setWhy] = useState(null)          // why there is nothing to see
  const [nearby, setNearby] = useState(true)    // it looks around, not only among the paired ones
  const [chosen, setChosen] = useState(null)    // the one it is connecting to
  const [search, setSearch] = useState(1)       // counts the searches

  useEffect(() => {
    shell.searchBluetooth((device) => setDevices((all) => {
      const known = all.some((x) => x.address === device.address)
      return known ? all.map((x) => (x.address === device.address ? device : x)) : [...all, device]
    })).then((res) => setNearby(res.nearby), (e) => { setNearby(false); setWhy(WHY[e.code] ? tr(WHY[e.code]) : e.message) })
    return () => { shell.stopSearch() }
  }, [search])

  const choose = async (device) => {
    setChosen(device.address)
    await connect(device)
    setChosen(null)
    setSearch((n) => n + 1)                     // it stopped looking for the attempt
  }

  const list = [...devices.filter((d) => d.likely), ...devices.filter((d) => !d.likely)]
  return (
    <div className={helper.panel}>
      <div className={helper.head}>
        <button type="button" className={helper.back} onClick={onBack} title={tr('Back')} aria-label={tr('Back')}>
          <Icon name="chevron" size={18} />
        </button>
        <strong>Bluetooth</strong>
        {nearby && !chosen && <span className={`${helper.spinner} ${s.looking}`} role="status" aria-label={tr('Looking for devices')} />}
      </div>

      {list.length > 0 && (
        <ul className={s.list}>
          {list.map((d) => (
            <li key={d.address}>
              <button type="button" className={d.likely ? '' : s.other} onClick={() => choose(d)} disabled={!!chosen}>
                <span>{d.name}</span>
                {chosen === d.address ? <span className={helper.spinner} role="status" aria-label={tr('Connecting')} />
                  : d.paired && <small>{tr('paired')}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {(why || error) && <p className={helper.why} role="alert">{why || error}</p>}
      <small>{nearby ? tr('Not in the list? Switch the board on. On a MicoAir743 a blue light shows that Bluetooth is on: if it is dark, hold BOOT for two seconds.')
        : !why && tr('Only paired devices are listed. Pair the board in the Bluetooth settings of Android first, or let the app use the location: without it, older Androids do not search.')}</small>
    </div>
  )
}
