import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import StatusPill from '../common/StatusPill'
import styles from './Params.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { trb } from '../../i18n/backend'

// What the aircraft is, whether its table has been read, and whether a write
// would be accepted. The read is the slow part -- the whole table comes down
// the ELRS link -- so its progress is a bar rather than a spinner.
export default function ParamsStatus({ progress, writable, count, telemetry, missionActive, reading, onRead, onCancel }) {
  const t = telemetry
  const link = !t?.connected ? ['danger', tr('NO LINK')] : t.source === 'sim' ? ['warn', 'SIM'] : ['ok', tr('UP')]
  const st = progress?.status
  const read = { ready: ['ok', tr('READ')], partial: ['warn', tr('INCOMPLETE')], reading: ['accent', tr('READING')],
    failed: ['danger', tr('FAILED')], cancelled: ['warn', tr('CANCELLED')] }[st] || ['idle', tr('NOT READ')]

  return (
    <Panel title={tr('Flight controller')} icon="drone"
      actions={reading
        ? <Button size="sm" variant="ghost" icon="stop" onClick={onCancel}>{tr('Stop')}</Button>
        : <Button size="sm" variant="primary" icon="refresh" onClick={onRead}
            disabled={missionActive || !t?.connected}>
            {count ? tr('Re-read') : tr('Read')}
          </Button>}>
      <div className={styles.pills}>
        <StatusPill tone={link[0]} label={tr('Link')} value={link[1]} pulse={link[0] === 'danger'} />
        <StatusPill tone={t?.armed ? 'danger' : 'idle'} label={tr('Motors')} value={t?.armed ? tr('ARMED') : tr('disarmed')} pulse={t?.armed} />
        <StatusPill tone={read[0]} label={tr('Table')} value={read[1]} pulse={st === 'reading'} />
      </div>

      {reading && (
        <>
          <div className={styles.bar}>
            <span className={styles.barFill} style={{ width: `${progress?.pct || 0}%` }} />
          </div>
          <p className={styles.progressLine}>
            <strong className="mono">{progress?.received || 0}</strong>
            {progress?.count ? <>{' '}{trx('of <mono>{count}</mono>', { count: progress.count })}</> : null}
            {' · '}{trb(progress?.phase)}
          </p>
        </>
      )}

      {!reading && count > 0 && (
        <p className={styles.progressLine}>
          <strong className="mono">{count}</strong>{' '}{tr('parameters{v}{v2}', { v: progress?.finished ? tr(' · read at {v}', { v: new Date(progress.finished * 1000).toLocaleTimeString([], { hour12: false }) }) : '', v2: st === 'partial' ? tr(' · some never arrived; read again to fill them in') : '' })}
        </p>
      )}

      {!reading && !count && (
        <p className={styles.progressLine}>
          {tr('Nothing has been read yet. The whole table comes down the telemetry link, which takes a while on this radio.')}
        </p>
      )}

      {missionActive ? (
        <p className={styles.note}><Icon name="warn" size={14} />
          {tr('A mission is flying on this link. Parameters are read and written between flights.')}
        </p>
      ) : !writable?.ok && count > 0 && !reading ? (
        <p className={styles.note}><Icon name="warn" size={14} /> {trb(writable?.why)}</p>
      ) : null}
    </Panel>
  )
}
