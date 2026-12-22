import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import StatusPill from '../common/StatusPill'
import styles from './Logs.module.css'
import { tr } from '../../i18n'
import { trb } from '../../i18n/backend'
import { trx } from '../../i18n/rich'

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
    <Panel title={tr('Transfer')} icon="download"
      actions={running
        ? <Button size="sm" variant="ghost" icon="stop" onClick={onCancel} loading={busy}>{tr('Stop')}</Button>
        : null}>
      {!t || t.status === 'idle' ? (
        <p className={styles.small}>{tr('Nothing is being fetched.')}</p>
      ) : (
        <>
          <div className={styles.pills}>
            <StatusPill tone={tone} label={tr('Log {log_id}', { log_id: t.log_id })}
              value={tr((t.status || '').toUpperCase())} pulse={running} />
            {running && <StatusPill tone="live" label={tr('Rate')} value={t.rate_text} />}
          </div>
          <div className={styles.bar}>
            <span className={styles.barFill} style={{ width: `${t.pct || 0}%` }} />
          </div>
          <p className={styles.progressLine}>
            <strong className="mono">{t.received_text}</strong>{' '}{trx('of <mono>{size_text}</mono>{v}', { size_text: t.size_text, v: running && t.eta_s != null ? tr(' · {v} left', { v: mmss(t.eta_s) }) : '' })}
          </p>
          {t.message && <p className={styles.small}>{trb(t.message)}</p>}
          {t.status === 'done' && t.file && (
            <p className={styles.okNote}><Icon name="check" size={14} /> {t.file}</p>
          )}
        </>
      )}
    </Panel>
  )
}
