import { useEffect, useRef, useState } from 'react'
import Button from '../components/common/Button'
import { Field, Select } from '../components/common/Field'
import field from '../components/common/Field.module.css'
import Icon from '../components/common/Icon'
import Panel from '../components/common/Panel'
import cfg from '../components/config/Config.module.css'
import BoardSearch from '../components/firmware/BoardSearch'
import styles from '../components/firmware/Firmware.module.css'
import { useDrone } from '../context/DroneContext'
import { detect, erase, first, flash, loadList, misfit, renew, setBoard, setFile, setMode, setVehicle, setVersion, unreachable, useFlasher } from '../flash/flasher'
import { tr } from '../i18n'
import { trb } from '../i18n/backend'
import { shell } from '../lib/shell'
import views from './Views.module.css'

// The three ways, with what each does and what is asked before it begins
const MODES = [
  { id: 'flash', label: 'Flash', icon: 'chip', go: flash, verb: 'Flash',
    hint: 'Another version of ArduPilot, over USB. The settings stay, as long as the vehicle is the same.',
    sure: 'Flash {what}?' },
  { id: 'renew', label: 'Erase and flash', icon: 'eraser', go: renew, verb: 'Erase and flash', dfu: true,
    hint: 'Erases the whole chip, whatever is on it, and puts ArduPilot on it.',
    sure: 'Erase everything on the board, settings included, and flash {what}?' },
  { id: 'erase', label: 'Erase only', icon: 'trash', go: erase, verb: 'Erase', dfu: true,
    hint: 'Erases the whole chip, whatever is on it.',
    sure: 'Erase everything on the board, settings included?' },
]

const STEPS = { download: 'Downloading', restart: 'Starting the bootloader', erase: 'Erasing', write: 'Writing', verify: 'Checking' }

/** The Firmware tab: ArduPilot on the board that is plugged in (src/flash). */
export default function FirmwareView () {
  const { telemetry } = useDrone()
  const it = useFlasher()
  const { mode, job } = it
  const now = MODES.find((m) => m.id === mode)
  useEffect(() => { loadList() }, [])

  return (
    <div className={views.config}>
      <nav className={cfg.sideNav} aria-label={tr('Ways to flash')}>
        {MODES.map((m) => (
          <button key={m.id} type="button" className={`${cfg.navItem} ${mode === m.id ? cfg.navOn : ''}`}
            onClick={() => setMode(m.id)} disabled={!!job} aria-label={tr(m.label)}>
            <Icon name={m.icon} size={17} />
            <span>{tr(m.label)}</span>
          </button>
        ))}
      </nav>
      <Panel title={tr(now.label)} icon={now.icon}>
        <div className={styles.page}>
          <p className={styles.hint}>{tr(now.hint)}</p>
          {now.dfu && <p className={styles.dfu}><Icon name="usb" size={17} />{tr('DFU mode: hold BOOT while plugging in USB.')}</p>}
          {mode !== 'erase' && <Choice {...it} telemetry={telemetry} />}
          <Action {...it} now={now} telemetry={telemetry} />
        </div>
      </Panel>
    </div>
  )
}

/** Which firmware: a version for a board, or a file. */
function Choice ({ list, listError, board, among, vehicle, version, file, job, telemetry }) {
  const picker = useRef(null)
  const busy = !!job
  if (file) {
    return (
      <div className={styles.file}>
        <Icon name="log" size={17} />
        <strong>{file.file}</strong>
        <small>{file.name}</small>
        <Button size="sm" variant="ghost" icon="x" onClick={() => setFile(null)} disabled={busy} aria-label={tr('Remove the file')} />
      </div>
    )
  }
  return (
    <fieldset className={styles.choice} disabled={busy}>
      <div className={styles.board}>
        <span className={field.label}>{tr('Board')}</span>
        <div className={styles.row}>
          <BoardSearch boards={list} among={among} board={board} onPick={setBoard}
            placeholder={list ? tr('Search') : listError ? '' : tr('Loading the list…')} />
          <Button icon="search" onClick={() => detect(telemetry)} loading={job?.what === 'detect'} disabled={!list || busy || !!unreachable('flash')}>{tr('Detect')}</Button>
        </div>
        {among && <p className={styles.hint}>{tr('It is one of these. Choose yours.')}</p>}
        {listError && (
          <p className={styles.hint}>{tr('The list of ArduPilot could not be loaded. Is there internet?')}{' '}
            <Button size="sm" variant="ghost" icon="refresh" onClick={loadList}>{tr('Try again')}</Button></p>
        )}
      </div>
      {board && (
        <div className={styles.two}>
          <Field label={tr('Vehicle')}>
            <Select value={vehicle} onChange={(e) => setVehicle(e.target.value)} options={Object.keys(board.vehicles).map((v) => ({ value: v, label: v }))} />
          </Field>
          <Field label={tr('Version')}>
            <Select value={version.version} onChange={(e) => setVersion(e.target.value)}
              options={board.vehicles[vehicle].map((v) => ({ value: v.version, label: v.version }))} />
          </Field>
        </div>
      )}
      <div className={styles.upload}>
        <Button size="sm" variant="ghost" icon="upload" onClick={() => picker.current.click()}>{tr('Upload file')}</Button>
        <input ref={picker} type="file" accept={shell ? undefined : '.apj,.hex'} hidden
          onChange={(e) => { setFile(e.target.files[0]); e.target.value = '' }} />
      </div>
    </fieldset>
  )
}

/** The button, the question before it begins, how far it is and how it ended. */
function Action ({ now, telemetry, ...it }) {
  const { mode, board, vehicle, version, file, job, done } = it
  const [asking, setAsking] = useState(false)
  useEffect(() => setAsking(false), [mode, version, file, job])

  if (job && job.what !== 'detect') return <Working {...job} />
  const chosen = mode === 'erase' || file || version
  const what = file ? file.file : version && `${vehicle} ${version.version}\u00a0· ${board.name}`
  const why = unreachable(mode) ?? tr(first(mode, telemetry) ?? misfit(it))
  return (
    <>
      <div className={styles.act}>
        {asking ? (
          <>
            <p className={styles.sure}>{tr(now.sure, { what })}</p>
            <div className={styles.buttons}>
              <Button variant="ghost" onClick={() => setAsking(false)}>{tr('Cancel')}</Button>
              <Button variant={now.dfu ? 'danger' : 'primary'} icon={now.icon} onClick={() => now.go(telemetry)}>{tr(now.verb)}</Button>
            </div>
          </>
        ) : (
          <>
            <Button variant="primary" icon={now.icon} onClick={() => setAsking(true)} disabled={!chosen || !!why || !!job}>{tr(now.verb)}</Button>
            {why && <p className={styles.hint}>{why}</p>}
          </>
        )}
      </div>
      {done && !asking && (
        <p role="status" className={`${styles.done} ${done.ok ? '' : styles.failed}`}>
          <Icon name={done.ok ? 'check' : 'warn'} size={16} /><span>{trb(done.text)}</span>
        </p>
      )}
    </>
  )
}

function Working ({ step, percent, stop, choose }) {
  return (
    <div className={styles.act}>
      <div className={styles.work}>
        <div className={styles.workHead}>
          <span><strong>{tr(STEPS[step] ?? 'Please wait')}</strong>{step && ` · ${percent} %`}</span>
          {stop && <Button size="sm" variant="ghost" icon="x" onClick={stop}>{tr('Cancel')}</Button>}
        </div>
        <div className={styles.bar} role="progressbar" aria-label={tr('Firmware')} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${percent}%` }} />
        </div>
        {choose ? (
          <div className={styles.act}>
            <p className={styles.sure}>{tr('The board has restarted. Choose it once more.')}</p>
            <Button variant="primary" icon="usb" onClick={choose}>{tr('Choose port')}</Button>
          </div>
        ) : <p className={styles.hint}>{tr('Leave the board plugged in.')}</p>}
      </div>
    </div>
  )
}
