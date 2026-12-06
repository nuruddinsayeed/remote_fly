import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './Logs.module.css'

const when = (utc) => (utc
  ? new Date(utc * 1000).toLocaleString([], { hour12: false })
  : 'no time recorded')

// Roughly how long one log takes on this link. The number comes from a
// measured transfer when there has been one, and otherwise from what an ELRS
// telemetry link actually carries — which is the point worth making before
// someone starts a 3 MB download and waits.
function eta(size, rate) {
  const bps = rate > 0 ? rate : 1200
  const s = size / bps
  if (s < 90) return `about ${Math.round(s)} s`
  if (s < 5400) return `about ${Math.round(s / 60)} min`
  return `about ${(s / 3600).toFixed(1)} hours`
}

export default function FcLogList({
  state, transfer, running, busy, missionActive, telemetry,
  confirmErase, onConfirmErase, onRefresh, onDownload, onErase, onCancel,
}) {
  const logs = state?.logs || []
  const gate = state?.available
  const blocked = missionActive || !gate?.ok
  const why = missionActive ? 'A mission is flying on this link.' : gate?.why
  const rate = transfer?.rate_bps || 0

  return (
    <Panel title="Logs on the flight controller" icon="log"
      actions={
        <>
          <Button size="sm" icon="refresh" onClick={onRefresh}
            loading={busy === 'refresh'} disabled={blocked || running}>
            {logs.length ? 'Refresh' : 'Read the list'}
          </Button>
          {!!logs.length && (confirmErase
            ? <Button size="sm" variant="danger" icon="trash" onClick={onErase}
                loading={busy === 'erase'}>Erase all {logs.length}?</Button>
            : <Button size="sm" variant="ghost" icon="trash"
                onClick={() => onConfirmErase(true)} disabled={blocked || running}>
                Erase all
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
            These are the flight controller's own <span className="mono">.bin</span> logs —
            the IMU, estimator and vibration data the ground-station log does
            not carry, and what the analysis tools read.
          </p>
          <p className={styles.small}>
            They come down the same radio the drone flies on, 90 bytes at a
            time. Expect {eta(1 << 20, rate)} per megabyte: for a whole
            flight, the SD card is faster. Short logs are fine over the air.
          </p>
          {!state?.listed_at && !blocked && (
            <Button variant="primary" icon="refresh" onClick={onRefresh}
              loading={busy === 'refresh'}>Read the list</Button>
          )}
          {state?.listed_at && (
            <p className={styles.small}>The flight controller listed none.</p>
          )}
        </div>
      ) : (
        <>
          <div className={styles.head}>
            <span>{logs.length} log{logs.length === 1 ? '' : 's'}</span>
            <span className={styles.muted}>
              {rate ? `measured ${transfer.rate_text}` : 'roughly 1 kB/s on this radio'}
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
                        ? <span className={styles.have}><Icon name="check" size={13} /> fetched</span>
                        : <span className={styles.muted}>{eta(l.size, rate)}</span>}
                  </span>
                  {/* stopping belongs on the row the operator started, not
                      only in the transfer panel they may have scrolled past */}
                  {active
                    ? <Button size="sm" variant="danger" icon="stop"
                        onClick={onCancel} loading={busy === 'cancel'}>Stop</Button>
                    : <Button size="sm" icon="download" onClick={() => onDownload(l.id)}
                        loading={busy === `dl${l.id}`}
                        disabled={blocked || running || !l.size}
                        variant={here ? 'ghost' : 'secondary'}>
                        {here ? 'Again' : 'Fetch'}
                      </Button>}
                </li>
              )
            })}
          </ul>
          <p className={styles.small}>
            A stopped transfer keeps what arrived: fetching the same log again
            carries on from the gaps rather than starting over.
          </p>
        </>
      )}
    </Panel>
  )
}
