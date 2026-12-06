import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import StatusPill from '../common/StatusPill'
import styles from './Logs.module.css'

const mmss = (s) => (s == null ? '—'
  : s < 90 ? `${Math.round(s)} s`
    : s < 5400 ? `${Math.round(s / 60)} min`
      : `${(s / 3600).toFixed(1)} h`)

// What the transfer in progress is doing. The rate is measured, not assumed,
// so the time left is something to plan around rather than a guess.
export default function LogTransfer({ transfer, onCancel, busy }) {
  const t = transfer
  const running = t?.status === 'running'
  const tone = { running: 'accent', done: 'ok', failed: 'danger',
    cancelled: 'warn' }[t?.status] || 'idle'

  return (
    <Panel title="Transfer" icon="download"
      actions={running
        ? <Button size="sm" variant="ghost" icon="stop" onClick={onCancel} loading={busy}>Stop</Button>
        : null}>
      {!t || t.status === 'idle' ? (
        <p className={styles.small}>Nothing is being fetched.</p>
      ) : (
        <>
          <div className={styles.pills}>
            <StatusPill tone={tone} label={`Log ${t.log_id}`}
              value={(t.status || '').toUpperCase()} pulse={running} />
            {running && <StatusPill tone="live" label="Rate" value={t.rate_text} />}
          </div>
          <div className={styles.bar}>
            <span className={styles.barFill} style={{ width: `${t.pct || 0}%` }} />
          </div>
          <p className={styles.progressLine}>
            <strong className="mono">{t.received_text}</strong> of{' '}
            <span className="mono">{t.size_text}</span>
            {running && t.eta_s != null ? ` · ${mmss(t.eta_s)} left` : ''}
          </p>
          {t.message && <p className={styles.small}>{t.message}</p>}
          {t.status === 'done' && t.file && (
            <p className={styles.okNote}><Icon name="check" size={14} /> {t.file}</p>
          )}
        </>
      )}
    </Panel>
  )
}
