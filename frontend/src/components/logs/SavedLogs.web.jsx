import { useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Panel from '../common/Panel'
import styles from './Logs.module.css'
import { tr } from '../../i18n'

// SavedLogs.jsx for the version without a backend: the fetched logs are kept
// in this browser. From here one is saved as a file, or deleted to make room.
export default function SavedLogs ({ files, onChange }) {
  const { notify } = useDrone()
  const [asked, setAsked] = useState(null)     // the log whose deletion was clicked once
  const failed = (e) => notify(e.message, 'error', 9000)

  const save = (name) => api.saveLog(name).catch(failed)
  const remove = (name) => {
    setAsked(null)
    api.deleteSavedLog(name).then(onChange).catch(failed)
  }

  return (
    <Panel title={tr('Fetched logs')} icon="log">
      {!files.length ? (
        <p className={styles.small}>{tr('None yet.')}</p>
      ) : (
        <>
          <ul className={styles.files}>
            {files.map((f) => (
              <li key={f.name} style={{ flexWrap: 'wrap', gap: 4 }}>
                <span className={styles.fileName} style={{ flex: '1 1 100%' }}>
                  <strong className="mono" title={f.name}>{f.name}</strong>
                  <span className={styles.muted}>
                    {f.size_text} · {new Date(f.t * 1000).toLocaleString([], { hour12: false })}
                  </span>
                </span>
                <span style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
                  {asked === f.name ? (
                    <Button size="sm" variant="danger" icon="trash" onClick={() => remove(f.name)}
                      onBlur={() => setAsked(null)} autoFocus>{tr('Delete?')}</Button>
                  ) : (
                    <>
                      <Button size="sm" variant="ghost" icon="download" onClick={() => save(f.name)}>{tr('Save')}</Button>
                      <Button size="sm" variant="ghost" icon="trash" onClick={() => setAsked(f.name)}
                        title={tr('Delete')} aria-label={tr('Delete {name}', { name: f.name })} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.small}>{tr('Kept in this browser. Save a log as a file to use it elsewhere.')}</p>
        </>
      )}
    </Panel>
  )
}
