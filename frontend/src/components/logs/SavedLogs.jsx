import { api } from '../../api/client'
import Button from '../common/Button'
import Panel from '../common/Panel'
import styles from './Logs.module.css'

// Logs already fetched. They live on the computer running the backend; the
// button hands one to the browser so it can be saved anywhere, including the
// folder the analysis tools read from.
export default function SavedLogs({ files, dir }) {
  return (
    <Panel title="Fetched logs" icon="log">
      {!files.length ? (
        <p className={styles.small}>None yet.</p>
      ) : (
        <ul className={styles.files}>
          {files.map((f) => (
            <li key={f.name}>
              <span className={styles.fileName}>
                <strong className="mono">{f.name}</strong>
                <span className={styles.muted}>
                  {f.size_text} · {new Date(f.t * 1000).toLocaleString([], { hour12: false })}
                </span>
              </span>
              <Button size="sm" variant="ghost" icon="download"
                onClick={() => { window.location.href = api.fcLogFileUrl(f.name) }}>
                Save
              </Button>
            </li>
          ))}
        </ul>
      )}
      {dir && <p className={styles.muted}>On the backend in <span className="mono">{dir}</span></p>}
    </Panel>
  )
}
