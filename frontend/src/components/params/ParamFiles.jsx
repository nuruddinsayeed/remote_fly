import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './Params.module.css'
import { fmtValue } from './paramlib'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { shell } from '../../lib/shell'

// `.param` files, the format Mission Planner writes and this project's own
// parameter files already use. A file is never written to the aircraft
// directly: it is compared against what is on the aircraft now and the
// differences are staged, so the same confirmation covers a file and a value
// typed by hand.
export default function ParamFiles({ count, meta, onStage, onReload, refreshKey, notify }) {
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [getting, setGetting] = useState(false)
  const [backups, setBackups] = useState(null)
  const [showBackups, setShowBackups] = useState(false)
  const picker = useRef(null)

  // ArduPilot publishes a description, unit, range and option list for every
  // parameter in a firmware. The backend fetches them, so it is the computer
  // running the dashboard that needs the internet, not the drone.
  const getDescriptions = async () => {
    setGetting(true)
    try {
      const r = await api.getParamDescriptions()
      notify(tr('{count} parameter descriptions from ArduPilot.', { count: r.count }), 'ok', 6000)
      await onReload()
    } catch (e) {
      notify(tr('Could not get the descriptions: {message}', { message: e.message }), 'error', 14000)
    } finally {
      setGetting(false)
    }
  }

  const loadBackups = useCallback(async () => {
    try { setBackups(await api.paramBackups()) } catch { setBackups({ files: [] }) }
  }, [])
  useEffect(() => { if (showBackups) loadBackups() }, [showBackups, refreshKey, loadBackups])

  const stage = (res, from) => {
    setReport({ ...res, from })
    if (res.changes.length) {
      onStage(res.changes)
      notify(tr('{length} {length#difference/differences} from {from} staged. Nothing is written until you confirm.', { length: res.changes.length, from }), 'warn', 7000)
    } else {
      notify(tr('{from} matches the drone: nothing to change.', { from }), 'ok', 4000)
    }
  }

  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try { stage(await api.compareParamFile(file), file.name) }
    catch (err) { notify(err.message, 'error', 9000) }
    finally { setBusy(false) }
  }

  const fromBackup = async (name) => {
    setBusy(true)
    try { stage(await api.compareParamBackup(name), name) }
    catch (err) { notify(err.message, 'error', 9000) }
    finally { setBusy(false) }
  }

  return (
    <Panel title={tr('Parameter files')} icon="log">
      <div className={styles.fileRow}>
        <Button icon="download" disabled={!count}
          onClick={() => {
            if (__AUTOFLIGHT__) window.location.href = api.paramExportUrl
            else api.saveParams().catch((e) => notify(e.message, 'error', 9000))
          }}>{tr('Save all to a file')}</Button>
        <Button icon="upload" disabled={!count} loading={busy}
          onClick={() => picker.current?.click()}>{tr('Compare a file…')}</Button>
        <input ref={picker} type="file" accept={shell ? undefined : '.param,.parm,.txt,text/plain'}
          onChange={pick} style={{ display: 'none' }} />
        <Button icon="download" loading={getting} onClick={getDescriptions}
          variant={meta && count && meta.described < count * 0.9 ? 'primary' : 'secondary'}>
          {tr('Get descriptions')}
        </Button>
      </div>
      {!!count && meta && (
        <p className={styles.muted} style={{ marginTop: 10 }}>
          {tr('{described} of {count} parameters described{v}', { described: meta.described, count, v: meta.downloaded
            ? tr(' · from ArduPilot')
            : tr(' · Get descriptions downloads ArduPilot’s own, for all of them') })}
        </p>
      )}

      {report && (
        <div className={styles.report}>
          <p className={styles.reportHead}>
            <Icon name={report.changes.length ? 'warn' : 'check'} size={14} />
            {trx('<b>{from}</b>: {read} read, {length} different, {unchanged} already matching{v}', { from: report.from, read: report.read, length: report.changes.length, unchanged: report.unchanged, v: report.unknown.length ? tr(', {length} not on this flight controller', { length: report.unknown.length }) : '' })}
          </p>
          {!!report.changes.length && (
            <ul className={styles.reportList}>
              {report.changes.slice(0, 12).map((c) => (
                <li key={c.name}>
                  <span className="mono">{c.name}</span>
                  <span className={`${styles.diffSmall} mono`}>{fmtValue(c.current, c.type)} → {fmtValue(c.value, c.type)}</span>
                </li>
              ))}
              {report.changes.length > 12 && <li className={styles.muted}>{tr('…and {v} more, all staged below', { v: report.changes.length - 12 })}</li>}
            </ul>
          )}
          {!!report.unknown.length && (
            <p className={styles.muted}>{trx('Not on this flight controller, so skipped: <mono>{v}</mono>{v2}', { v: report.unknown.slice(0, 8).join(' '), v2: report.unknown.length > 8 ? ' …' : '' })}</p>
          )}
          {!!report.unreadable.length && (
            <p className={styles.muted}>{trx('Lines that are not a parameter: <mono>{v}</mono>', { v: report.unreadable.slice(0, 3).join(' | ') })}</p>
          )}
        </div>
      )}

      <button type="button" className={styles.linkish} onClick={() => setShowBackups((x) => !x)}>
        <Icon name="chevron" size={12} className={caretClass(showBackups)} />{' '}{tr('Automatic backups')}
      </button>
      {showBackups && (
        <>
          <p className={styles.muted}>
            {tr('Every write saves the whole table first. To undo one, compare its backup and write the differences back.')}
          </p>
          {backups === null ? <p className={styles.muted}>…</p>
            : !backups.files.length ? <p className={styles.muted}>{tr('No backups yet: nothing has been written from here.')}</p>
            : (
              <ul className={styles.backupList}>
                {backups.files.slice(0, 12).map((f) => (
                  <li key={f.name}>
                    <span className="mono">{new Date(f.t * 1000).toLocaleString([], { hour12: false })}</span>
                    <Button size="sm" variant="ghost" onClick={() => fromBackup(f.name)}>{tr('Compare')}</Button>
                  </li>
                ))}
              </ul>
            )}
          {backups?.dir && <p className={styles.muted}>{trx('In <mono>{dir}</mono>', { dir: backups.dir })}</p>}
        </>
      )}
    </Panel>
  )
}

// the caret turns when the list is open; kept out of the markup above so the
// class names stay readable
function caretClass(open) {
  return open ? `${styles.caret} ${styles.caretOpen}` : styles.caret
}
