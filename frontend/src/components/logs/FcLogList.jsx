import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './Logs.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { trb } from '../../i18n/backend'

const when = (utc) => (utc
  ? new Date(utc * 1000).toLocaleString([], { hour12: false })
  : tr('no time recorded'))

// Roughly how long one log takes on this link. The number comes from a
// measured transfer when there has been one, and otherwise from what an ELRS
// telemetry link actually carries — which is the point worth making before
// someone starts a 3 MB download and waits.
function eta(size, rate) {
  const bps = rate > 0 ? rate : 1200
  const s = __AUTOFLIGHT__ ? size / bps : Math.max(1, size / bps)
  if (s < 90) return tr('about {v} s', { v: Math.round(s) })
  if (s < 5400) return tr('about {v} min', { v: Math.round(s / 60) })
  return tr('about {v} hours', { v: (s / 3600).toFixed(1) })
}

export default function FcLogList({
  state, transfer, running, busy, missionActive, telemetry,
  confirmErase, onConfirmErase, onRefresh, onDownload, onErase, onCancel,
}) {
  const logs = state?.logs || []
  const gate = state?.available
  const blocked = missionActive || !gate?.ok
  const why = missionActive ? tr('A mission is flying on this link.') : trb(gate?.why)
  const rate = transfer?.rate_bps || 0
  // A USB cable is far quicker, and Bluetooth still a few times, unless there
  // is a radio at the other end, which reports a signal strength. The version
  // with Auto-Flight reckons with the radio.
  const wire = __AUTOFLIGHT__ || telemetry?.link?.rssi != null ? 0
    : { browser: 200000, bluetooth: 5000 }[telemetry?.link?.transport] || 0

  return (
    <Panel title={tr('Logs on the flight controller')} icon="log"
      actions={
        <>
          <Button size="sm" icon="refresh" onClick={onRefresh}
            loading={busy === 'refresh'} disabled={blocked || running}>
            {logs.length ? tr('Refresh') : tr('Read the list')}
          </Button>
          {!!logs.length && (confirmErase
            ? <Button size="sm" variant="danger" icon="trash" onClick={onErase}
                loading={busy === 'erase'}>{tr('Erase all {length}?', { length: logs.length })}</Button>
            : <Button size="sm" variant="ghost" icon="trash"
                onClick={() => onConfirmErase(true)} disabled={blocked || running}>
                {tr('Erase all')}
              </Button>)}
        </>
      }>
      {blocked && (
        <p className={styles.note}><Icon name="warn" size={14} /> {why}</p>
      )}

      {!logs.length ? (
        <div className={styles.empty}>
          <Icon name="log" size={28} />
          <p>
            {trx("These are the flight controller's own <mono>.bin</mono> logs — the IMU, estimator and vibration data the ground-station log does not carry, and what the analysis tools read.")}
          </p>
          <p className={styles.small}>
            {tr('They come down the same radio the drone flies on, 90 bytes at a time. Expect {v} per megabyte: for a whole flight, the SD card is faster. Short logs are fine over the air.', { v: eta(1 << 20, __AUTOFLIGHT__ ? rate : rate || wire) })}
          </p>
          {!state?.listed_at && !blocked && (
            <Button variant="primary" icon="refresh" onClick={onRefresh}
              loading={busy === 'refresh'}>{tr('Read the list')}</Button>
          )}
          {state?.listed_at && (
            <p className={styles.small}>{tr('The flight controller listed none.')}</p>
          )}
        </div>
      ) : (
        <>
          <div className={styles.head}>
            <span>{tr('{length} {length#log/logs}', { length: logs.length })}</span>
            <span className={styles.muted}>
              {rate ? tr('measured {rate_text}', { rate_text: transfer.rate_text }) : tr('roughly 1 kB/s on this radio')}
            </span>
          </div>
          <ul className={styles.list}>
            {logs.map((l) => {
              const here = (state?.files || []).some((f) => f.name.includes(`_${String(l.id).padStart(4, '0')}_`))
              const active = running && transfer?.log_id === l.id
              return (
                <li key={l.id} className={active ? styles.rowActive : ''}>
                  <span className={`${styles.id} mono`}>{l.id}</span>
                  <span className={styles.meta}>
                    <strong className="mono">{l.size_text}</strong>
                    <span className={styles.muted}>{when(l.time_utc)}</span>
                  </span>
                  <span className={styles.est}>
                    {active
                      ? <span className={styles.live}>{transfer.pct}% · {transfer.received_text}</span>
                      : here
                        ? <span className={styles.have}><Icon name="check" size={13} />{' '}{tr('fetched')}</span>
                        : <span className={styles.muted}>{eta(l.size, __AUTOFLIGHT__ ? rate : rate || wire)}</span>}
                  </span>
                  {/* stopping belongs on the row the operator started, not
                      only in the transfer panel they may have scrolled past */}
                  {active
                    ? <Button size="sm" variant="danger" icon="stop"
                        onClick={onCancel} loading={busy === 'cancel'}>{tr('Stop')}</Button>
                    : <Button size="sm" icon="download" onClick={() => onDownload(l.id)}
                        loading={busy === `dl${l.id}`}
                        disabled={blocked || running || !l.size}
                        variant={here ? 'ghost' : 'secondary'}>
                        {here ? tr('Again') : tr('Fetch')}
                      </Button>}
                </li>
              )
            })}
          </ul>
          <p className={styles.small}>
            {tr('A stopped transfer keeps what arrived: fetching the same log again carries on from the gaps rather than starting over.')}
          </p>
        </>
      )}
    </Panel>
  )
}
