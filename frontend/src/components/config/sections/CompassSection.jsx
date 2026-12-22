import { useEffect, useMemo, useState } from 'react'
import { api } from '../../../api/client'
import Button from '../../common/Button'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import ParamField from '../ParamField'
import SensorTrace from '../SensorTrace'
import { useCalibration, useSensors } from '../useSensors'
import cfg from '../Config.module.css'
import s from '../Sensors.module.css'
import { tr } from '../../../i18n'
import { trb } from '../../../i18n/backend'

// Compass calibration.
//
// A compass is calibrated by turning the drone through as much of a sphere as
// a pair of arms can manage, while the board fits an ellipsoid to everything
// it sees. There is nothing to get right except coverage, so the page's job
// is to say how far along each compass is and when it can stop.
//
// ArduPilot sends MAG_CAL_PROGRESS while it runs and MAG_CAL_REPORT at the
// end, one of each per compass, and the backend folds both into one record.
// Fitness is the thing to read afterwards: under about 15 is good, over 30
// usually means a magnet or a current-carrying wire too close to the sensor.

const ROSE = [
  { id: 'level', label: 'Level', hint: 'turn a full circle, holding it flat' },
  { id: 'nose', label: 'Nose down', hint: 'point the nose at the floor, turn a full circle' },
  { id: 'side', label: 'On its side', hint: 'rest it on one side, turn a full circle' },
  { id: 'back', label: 'Upside down', hint: 'turn it over and circle once more' },
]

export default function CompassSection ({ form, telemetry, notify }) {
  const [tab, setTab] = useState('0')
  const [busy, setBusy] = useState(false)
  const [watch, setWatch] = useState(false)
  const { magIds, history, live } = useSensors(true)
  const [cal] = useCalibration(watch)

  const armed = !!telemetry?.armed
  const connected = !!telemetry?.connected
  const running = cal?.kind === 'compass' && cal?.state === 'running'

  useEffect(() => {
    if (magIds.length && !magIds.includes(tab)) setTab(magIds[0])
  }, [magIds, tab])

  useEffect(() => {
    if (cal?.kind === 'compass' && cal.state && cal.state !== 'running') {
      const t = setTimeout(() => setWatch(false), 15000)
      return () => clearTimeout(t)
    }
    return undefined
  }, [cal])

  const start = async () => {
    setBusy(true)
    try {
      await api.calibrateCompass({})
      setWatch(true)
    } catch (e) {
      notify(tr('Compass calibration: {message}', { message: e.message }), 'error', 10000)
    } finally { setBusy(false) }
  }
  const stop = async () => {
    try { await api.cancelCompassCal() } catch (e) {
      notify(e.message, 'error', 8000)
    }
  }
  const accept = async () => {
    try {
      await api.acceptCompassCal()
      notify(tr('Offsets saved. Reboot the flight controller to use them.'), 'ok', 10000)
    } catch (e) { notify(e.message, 'error', 8000) }
  }

  const h = history[tab] || {}
  const why = !connected ? tr('No link to the drone.')
    : armed ? tr('The drone is armed — disarm before calibrating.')
      : null

  return (
    <>
      <Panel title={tr('Calibrate compasses')} icon="compass">
        <p className={cfg.sectionHint}>
          {tr('Turn the drone through as much of a sphere as you can manage while this runs: a full circle held level, then nose down, then on one side, then upside down. Keep it clear of steel benches, speakers, phones and the battery lead — the board is measuring the whole magnetic field it sits in, wiring included.')}
        </p>
        {why && <p className={s.blocked}><Icon name="warn" size={14} />{why}</p>}

        <div className={cfg.wizRow}>
          {!running ? (
            <Button variant="primary" icon="refresh" disabled={!!why || busy}
              loading={busy} onClick={start}>
              {tr('Start compass calibration')}
            </Button>
          ) : (
            <Button variant="danger" icon="stop" onClick={stop}>
              {tr('Stop')}
            </Button>
          )}
          {cal?.kind === 'compass' && cal.state === 'done' && (
            <Button icon="save" onClick={accept}>{tr('Save the offsets')}</Button>
          )}
        </div>

        {cal?.kind === 'compass' && (
          <CompassProgress cal={cal} rose={running} />
        )}
      </Panel>

      <Panel title={tr('Compasses')} icon="compass">
        <p className={cfg.sectionHint}>
          {tr('{v}Live field readings, asked for only while this page is open. Turning the drone should move all three traces smoothly; a step or a spike that happens when something near the drone is switched on is interference, and no calibration will fix it.', { v: magIds.length
            ? tr('{length} {length#compass/compasses} reporting. ', { length: magIds.length })
            : '' })}
        </p>
        {!live ? (
          <p className={s.waiting}>
            <Icon name="refresh" size={14} />
            {tr('Asking the flight controller for live compass readings…')}
          </p>
        ) : (
          <>
            <div className={s.tabs} role="tablist" aria-label={tr('Compasses')}>
              {magIds.map((i) => (
                <button key={i} type="button" role="tab"
                  aria-selected={tab === i}
                  className={`${s.tab} ${tab === i ? s.tabOn : ''}`}
                  onClick={() => setTab(i)}>
                  {tr('Compass {v}', { v: Number(i) + 1 })}
                </button>
              ))}
            </div>
            <MagMeta form={form} index={Number(tab)} history={h.mag || []} />
            <SensorTrace label={tr('Magnetic field')} kind="mag" unit="mGauss"
              history={h.mag || []} floor={200} />
          </>
        )}
      </Panel>

      <Panel title={tr('Compass settings')} icon="sliders">
        <div className={cfg.grid}>
          <ParamField form={form} name="COMPASS_USE" label={tr('Use compass 1')} />
          <ParamField form={form} name="COMPASS_USE2" label={tr('Use compass 2')} />
          <ParamField form={form} name="COMPASS_USE3" label={tr('Use compass 3')} />
          <ParamField form={form} name="COMPASS_AUTO_ROT"
            label={tr('Auto-fix orientation')}
            hint={tr('Lets a calibration correct an externally mounted compass that is rotated.')} />
          <ParamField form={form} name="COMPASS_OFFS_MAX" label={tr('Largest allowed offset')}
            hint={tr('A calibration that needs offsets bigger than this is refused rather than saved.')} />
          <ParamField form={form} name="COMPASS_LEARN" label={tr('In-flight learning')} />
        </div>
      </Panel>
    </>
  )
}

function CompassProgress ({ cal, rose }) {
  const per = cal.per_compass || {}
  const ids = Object.keys(per).sort()
  const pct = Math.round((cal.progress || 0) * 100)
  const done = cal.state === 'done'
  const failed = cal.state === 'failed'
  const stopped = cal.state === 'cancelled'

  return (
    <div className={`${s.calBox} ${s.calWide} ${done ? s.calOk : failed ? s.calBad : ''}`}>
      <div className={s.calHead}>
        <Icon name={done ? 'check' : failed ? 'warn' : stopped ? 'stop' : 'refresh'}
          size={18} />
        <strong>
          {done ? tr('Calibration finished')
            : failed ? tr('Calibration failed')
              : stopped ? tr('Calibration stopped')
                : tr('Calibrating — {pct}%', { pct })}
        </strong>
        <span className={s.calMsg}>{trb(cal.message)}</span>
      </div>

      {!done && !failed && !stopped && (
        <div className={s.bar}>
          <span style={{ width: `${pct}%` }} />
        </div>
      )}

      {ids.length > 0 && (
        <table className={s.calTable}>
          <thead>
            <tr><th>{tr('Compass')}</th><th>{tr('Progress')}</th><th>{tr('State')}</th><th>{tr('Fitness')}</th>
              <th>{tr('Offsets')}</th></tr>
          </thead>
          <tbody>
            {ids.map((i) => {
              const c = per[i]
              const good = c.fitness != null && c.fitness < 15
              const poor = c.fitness != null && c.fitness >= 30
              return (
                <tr key={i}>
                  <td>{tr('Compass {v}', { v: Number(i) + 1 })}</td>
                  <td>
                    <div className={s.miniBar}>
                      <span style={{ width: `${c.pct || 0}%` }} />
                    </div>
                  </td>
                  <td>{tr(STATE[c.state]) || c.state || '—'}</td>
                  <td className={`mono ${good ? s.okText : poor ? s.badText : ''}`}>
                    {c.fitness == null ? '—' : c.fitness.toFixed(1)}
                  </td>
                  <td className="mono">{c.offsets
                    ? c.offsets.map((v) => v.toFixed(0)).join('  ') : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {done && (
        <p className={cfg.hint}>
          {tr('Fitness under about 15 is good; over 30 usually means something magnetic or current-carrying is too close to the sensor, and no amount of turning will fix that.')}
        </p>
      )}

      {rose && (
        <ol className={s.rose}>
          {ROSE.map((r, i) => (
            <li key={r.id}>
              <span className={s.stepDot}>{i + 1}</span>
              <span><b>{tr(r.label)}</b> — {tr(r.hint)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

const STATE = {
  waiting: 'waiting to start',
  step_one: 'collecting',
  step_two: 'refining',
  success: 'good',
  failed: 'failed',
  bad_orientation: 'wrong orientation',
  bad_radius: 'field out of range',
}

function MagMeta ({ form, index, history }) {
  const n = index + 1
  const use = form.value(n === 1 ? 'COMPASS_USE' : `COMPASS_USE${n}`, null)
  const offs = ['X', 'Y', 'Z'].map((ax) =>
    form.value(n === 1 ? `COMPASS_OFS_${ax}` : `COMPASS_OFS${n}_${ax}`, null))
  const extern = form.value(n === 1 ? 'COMPASS_EXTERNAL' : `COMPASS_EXTERN${n}`, null)

  // the field strength the sensor is actually seeing, which is the quickest
  // way to spot a compass sitting in something's magnetic field
  const strength = useMemo(() => {
    const last = history.slice(-10)
    if (!last.length) return null
    return last.reduce((m, v) => m + Math.hypot(v[0], v[1], v[2]), 0) / last.length
  }, [history])
  // Earth's field is 250–650 mGauss depending where you are
  const odd = strength != null && (strength < 200 || strength > 700)

  return (
    <dl className={s.meta}>
      <div>
        <dt>{tr('Used by the EKF')}</dt>
        <dd>{use === null ? '—' : use ? tr('yes') : <span className={s.off}>{tr('no')}</span>}</dd>
      </div>
      <div>
        <dt>{tr('Mounting')}</dt>
        <dd>{extern === null ? '—' : extern ? tr('external') : tr('on the board')}</dd>
      </div>
      <div>
        <dt>{tr('Field strength')}</dt>
        <dd className={`mono ${odd ? s.badText : ''}`}>
          {strength == null ? '—' : `${strength.toFixed(0)} mG`}
        </dd>
      </div>
      <div>
        <dt>{tr('Offsets')}</dt>
        <dd className="mono">{offs.every((v) => v !== null)
          ? offs.map((v) => v.toFixed(0)).join('  ') : '—'}</dd>
      </div>
    </dl>
  )
}
