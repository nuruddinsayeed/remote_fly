import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import StatusPill from '../common/StatusPill'
import styles from './Params.module.css'
import { tr } from '../../i18n'

// What the aircraft is, whether its table has been read, and whether a write
// would be accepted. The read is the slow part -- the whole table comes down
// the ELRS link -- so its progress is a bar rather than a spinner.
export default function ParamsStatus({ progress, writable, count, telemetry, missionActive, reading, onRead, onCancel }) {
  const t = telemetry
  const link = !t?.connected ? ['danger', 'NO LINK'] : t.source === 'sim' ? ['warn', 'SIM'] : ['ok', 'UP']
  const st = progress?.status
  const read = { ready: ['ok', 'READ'], partial: ['warn', 'INCOMPLETE'], reading: ['accent', 'READING'],
    failed: ['danger', 'FAILED'], cancelled: ['warn', 'CANCELLED'] }[st] || ['idle', 'NOT READ']

  return (
    <Panel title="Flight controller" icon="drone"
      actions={reading
        ? <Button size="sm" variant="ghost" icon="stop" onClick={onCancel}>Stop</Button>
        : <Button size="sm" variant="primary" icon="refresh" onClick={onRead}
            disabled={missionActive || !t?.connected}>
            {count ? 'Re-read' : 'Read'}
          </Button>}>
      <div className={styles.pills}>
        <StatusPill tone={link[0]} label="Link" value={link[1]} pulse={link[0] === 'danger'} />
        <StatusPill tone={t?.armed ? 'danger' : 'idle'} label="Motors" value={t?.armed ? 'ARMED' : 'disarmed'} pulse={t?.armed} />
        <StatusPill tone={read[0]} label="Table" value={read[1]} pulse={st === 'reading'} />
      </div>

      {reading && (
        <>
          <div className={styles.bar}>
            <span className={styles.barFill} style={{ width: `${progress?.pct || 0}%` }} />
          </div>
          <p className={styles.progressLine}>
            <strong className="mono">{progress?.received || 0}</strong>
            {progress?.count ? <> of <span className="mono">{progress.count}</span></> : null}
            {' · '}{progress?.phase}
          </p>
        </>
      )}

      {!reading && count > 0 && (
        <p className={styles.progressLine}>
          <strong className="mono">{count}</strong> parameters
          {progress?.finished ? ` · read at ${new Date(progress.finished * 1000).toLocaleTimeString([], { hour12: false })}` : ''}
          {st === 'partial' ? ' · some never arrived; read again to fill them in' : ''}
        </p>
      )}

      {!reading && !count && (
        <p className={styles.progressLine}>
          Nothing has been read yet. The whole table comes down the telemetry
          link, which takes a while on this radio.
        </p>
      )}

      {missionActive ? (
        <p className={styles.note}><Icon name="warn" size={14} />
          A mission is flying on this link. Parameters are read and written
          between flights.
        </p>
      ) : !writable?.ok && count > 0 && !reading ? (
        <p className={styles.note}><Icon name="warn" size={14} /> {tr(writable?.why)}</p>
      ) : null}
    </Panel>
  )
}
