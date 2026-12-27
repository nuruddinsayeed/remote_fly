import { useEffect, useMemo, useState } from 'react'
import { api } from '../../../api/client'
import Button from '../../common/Button'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import ParamField from '../ParamField'
import QuadPose, { POSE_HOW, POSE_TITLE } from '../QuadPose'
import SensorTrace from '../SensorTrace'
import { useCalibration, useSensors } from '../useSensors'
import { ATTITUDE_ORDER, BY_VALUE, POSES, ROTATIONS, detectOrientation }
  from '../../../lib/rotations'
import cfg from '../Config.module.css'
import s from '../Sensors.module.css'
import { tr } from '../../../i18n'
import { trx } from '../../../i18n/rich'
import { trb } from '../../../i18n/backend'

// Accelerometer calibration.
//
// Three things live here, in the order they matter.
//
// First AHRS_ORIENTATION, because every other number on this page is wrong if
// it is wrong, and because once the drone is built there is no way to check
// it by eye. The wizard measures it instead: hold the drone in two or three
// known attitudes, and the rotation that explains all of them is the answer.
// lib/rotations.js has the working.
//
// Then the calibrations. Level is one position and a few seconds. The full
// accelerometer calibration is a conversation — the board asks for each of
// six positions in turn and waits — which is why the drawn drone changes as
// it goes.
//
// Then the sensors themselves, one tab per IMU, so an accelerometer reading
// wrong or a gyro that will not settle is visible rather than inferred.

// ACCELCAL_VEHICLE_POS 1 to 6, so a position's number is its index plus one.
// Taken from lib/rotations.js rather than written out again here: a second
// copy of this list is a second thing to get out of step with the firmware.
const ORDER = ATTITUDE_ORDER
// A rotation in words, "Roll 180° Yaw 90°", with each axis called what the rest
// of the page calls it.
const rotName = (r) => r?.label.replace(/None|Roll|Pitch|Yaw/g, (w) => tr(w))
// The firmware's own list, rather than whatever the downloaded parameter
// metadata happens to carry: the page already knows all 44 rotations, and
// this way the control works before any metadata has been fetched.
const orientOptions = () => ROTATIONS.map((r) => ({
  value: String(r.value), label: `${r.value}: ${rotName(r)}`,
}))

export default function AccelSection ({ form, telemetry, notify }) {
  const [tab, setTab] = useState('0')
  const [busy, setBusy] = useState(null)
  const [watch, setWatch] = useState(false)
  const { imuIds, history, live } = useSensors(true)
  const [cal] = useCalibration(watch)

  const armed = !!telemetry?.armed
  const connected = !!telemetry?.connected

  // a calibration that has finished stops being worth polling for
  useEffect(() => {
    if (cal && cal.state && cal.state !== 'running') {
      const t = setTimeout(() => setWatch(false), 4000)
      return () => clearTimeout(t)
    }
    return undefined
  }, [cal])

  useEffect(() => {
    if (imuIds.length && !imuIds.includes(tab)) setTab(imuIds[0])
  }, [imuIds, tab])

  const start = async (what) => {
    setBusy(what)
    try {
      if (what === 'level') await api.calibrateLevel()
      else await api.calibrateAccel()
      setWatch(true)
    } catch (e) {
      notify(tr('Calibration: {message}', { message: e.message }), 'error', 10000)
    } finally {
      setBusy(null)
    }
  }

  const confirm = async () => {
    const pos = ORDER.indexOf(cal?.step) + 1
    if (pos < 1) return
    try { await api.accelPosition(pos) } catch (e) {
      notify(tr('Calibration: {message}', { message: e.message }), 'error', 9000)
    }
  }

  const h = history[tab] || {}
  const why = !connected ? tr('No link to the drone.')
    : armed ? tr('The drone is armed — disarm before calibrating.')
      : null
  const running = cal?.state === 'running'

  return (
    <>
      <Panel title={tr('Board orientation')} icon="compass">
        <p className={cfg.sectionHint}>
          {tr('How the flight controller is mounted in the frame. Every attitude the drone reports is turned by this, so a wrong value makes the accelerometer calibration, the compass and the EKF wrong together — and it is the one setting a finished drone gives no way to check by eye.')}
        </p>
        <div className={s.orientRow}>
          <ParamField form={form} name="AHRS_ORIENTATION"
            label={tr('Board orientation')} options={orientOptions()}
            hint={tr('Takes effect after a reboot.')} />
          <OrientationWizard form={form} notify={notify} history={history}
            disabled={!!why} why={why} />
        </div>
      </Panel>

      <Panel title={tr('Calibrate')} icon="sliders">
        <p className={cfg.sectionHint}>
          {trx("On the bench, propellers off, nothing touching the drone.<b> Level</b> trims the attitude where the drone stands now — a minute's work after moving the flight controller.<b> Accelerometer</b> measures all three axes through six positions, and is the one to run on a new build.")}
        </p>
        {why && (
          <p className={s.blocked}><Icon name="warn" size={14} />{why}</p>
        )}
        <div className={cfg.wizRow}>
          <Button icon="compass" disabled={!!why || !!busy || running}
            loading={busy === 'level'} onClick={() => start('level')}>
            {tr('Calibrate level')}
          </Button>
          <Button variant="primary" icon="refresh"
            disabled={!!why || !!busy || running}
            loading={busy === 'accel'} onClick={() => start('accel')}>
            {tr('Calibrate accelerometer')}
          </Button>
        </div>
        {cal?.kind && <CalProgress cal={cal} onConfirm={confirm} />}
      </Panel>

      <Panel title={tr('Inertial sensors')} icon="speed">
        <p className={cfg.sectionHint}>
          {tr('{v}Live readings, asked for only while this page is open. On a still bench the accelerometer should sit at about −9.8 m/s² on one axis and near zero on the other two, and all three gyro traces should sit on the line.', { v: imuIds.length
            ? tr('{length} {length#IMU/IMUs} reporting. ', { length: imuIds.length })
            : '' })}
        </p>
        {!live ? (
          <p className={s.waiting}>
            <Icon name="refresh" size={14} />
            {tr('Asking the flight controller for live sensor readings…')}
          </p>
        ) : (
          <>
            <div className={s.tabs} role="tablist" aria-label={tr('IMUs')}>
              {imuIds.map((i) => (
                <button key={i} type="button" role="tab"
                  aria-selected={tab === i}
                  className={`${s.tab} ${tab === i ? s.tabOn : ''}`}
                  onClick={() => setTab(i)}>
                  {tr('IMU {v}', { v: Number(i) + 1 })}
                </button>
              ))}
            </div>
            <ImuMeta form={form} index={Number(tab)} />
            <SensorTrace label={tr('Accelerometer')} kind="acc" unit="m/s²"
              history={h.acc || []} floor={1.5} />
            <SensorTrace label={tr('Gyroscope')} kind="gyro" unit="rad/s"
              history={h.gyro || []} floor={0.12} />
          </>
        )}
      </Panel>
    </>
  )
}

// ───────── what the parameters say about this IMU
//
// ArduPilot names the first three IMUs' parameters flat and irregularly --
// INS_ACCOFFS_X, INS_ACC2OFFS_X, INS_ACC3OFFS_X, but INS_ACC1_CALTEMP,
// INS_ACC2_CALTEMP -- and only the fourth and fifth get the tidy subgroup
// form, INS4_ACCOFFS_X and INS4_ACC_CALTEMP (AP_InertialSensor.cpp, where 1
// to 3 are the *_old_param entries kept for compatibility). Working that out
// from a pattern gives INS_ACC1OFFS_X, which exists on no board.
function insName (n, what) {
  if (n >= 4) {
    return what === 'USE' ? `INS${n}_USE`
      : what === 'CALTEMP' ? `INS${n}_ACC_CALTEMP`
        : `INS${n}_ACC${what}`
  }
  const tail = n === 1 ? '' : String(n)
  if (what === 'USE') return `INS_USE${tail}`
  if (what === 'CALTEMP') return `INS_ACC${n}_CALTEMP`
  return `INS_ACC${tail}${what}`
}

function ImuMeta ({ form, index }) {
  const n = index + 1
  const use = form.value(insName(n, 'USE'), null)
  const calTemp = form.value(insName(n, 'CALTEMP'), null)
  const offs = ['X', 'Y', 'Z'].map((ax) => form.value(insName(n, `OFFS_${ax}`), null))
  const scal = ['X', 'Y', 'Z'].map((ax) => form.value(insName(n, `SCAL_${ax}`), null))
  const known = offs.every((v) => v !== null)
  return (
    <dl className={s.meta}>
      <div>
        <dt>{tr('Used by the EKF')}</dt>
        <dd>{use === null ? '—' : use ? tr('yes') : <span className={s.off}>{tr('no')}</span>}</dd>
      </div>
      <div>
        <dt>{tr('Calibrated')}</dt>
        <dd>{!known ? '—' : offs.some((v) => v !== 0)
          ? tr('yes') : <span className={s.off}>{tr('not yet')}</span>}</dd>
      </div>
      <div>
        <dt>{tr('At temperature')}</dt>
        <dd>{calTemp === null || calTemp <= -300 ? '—' : `${calTemp.toFixed(0)} °C`}</dd>
      </div>
      <div>
        <dt>{tr('Offsets')}</dt>
        <dd className="mono">{known ? offs.map((v) => v.toFixed(2)).join('  ') : '—'}</dd>
      </div>
      <div>
        <dt>{tr('Scale')}</dt>
        <dd className="mono">{scal.every((v) => v !== null)
          ? scal.map((v) => v.toFixed(3)).join('  ') : '—'}</dd>
      </div>
    </dl>
  )
}

// ───────── the six-position conversation
function CalProgress ({ cal, onConfirm }) {
  const done = cal.state === 'done'
  const failed = cal.state === 'failed'
  const step = cal.step

  if (cal.kind === 'level') {
    return (
      <div className={`${s.calBox} ${done ? s.calOk : failed ? s.calBad : ''}`}>
        <Icon name={done ? 'check' : failed ? 'warn' : 'refresh'} size={18} />
        <div>
          <strong>{done ? tr('Level calibration saved')
            : failed ? tr('Level calibration failed') : tr('Levelling…')}</strong>
          <p>{trb(cal.message) || tr('Hold the drone still and level.')}</p>
        </div>
      </div>
    )
  }

  const at = ORDER.indexOf(step)
  return (
    <div className={s.wizard}>
      <ol className={s.steps}>
        {ORDER.map((p, i) => {
          const state = done ? 'done'
            : i === at ? 'now'
              : (cal.steps || []).includes(p) ? 'done' : 'todo'
          return (
            <li key={p} className={`${s.step} ${s[`step_${state}`]}`}>
              <span className={s.stepDot}>{state === 'done' ? '✓' : i + 1}</span>
              <span>{tr(POSE_TITLE[p])}</span>
            </li>
          )
        })}
      </ol>
      <div className={s.wizMain}>
        <QuadPose pose={done || failed ? 'level' : (step || 'level')} dim={done || failed} />
        <div className={s.wizSide}>
          {done ? (
            <>
              <strong className={s.okText}>
                <Icon name="check" size={16} />{' '}{tr('Calibration saved')}
              </strong>
              <p>{trb(cal.message) || tr('All six positions accepted.')}</p>
            </>
          ) : failed ? (
            <>
              <strong className={s.badText}>
                <Icon name="warn" size={16} />{' '}{tr('Calibration failed')}
              </strong>
              <p>{trb(cal.message) || tr('Start again, and keep the drone still in each position until it has been accepted.')}</p>
            </>
          ) : (
            <>
              <strong>{tr(POSE_TITLE[step]) || tr('Waiting for the flight controller…')}</strong>
              <p>{tr(POSE_HOW[step]) || tr('The board will ask for the first position in a moment.')}</p>
              <p className={s.hold}>
                {tr('Hold it still, then confirm. Nothing is measured until you do.')}
              </p>
              <div className={cfg.wizRow}>
                <Button variant="primary" icon="check" disabled={!step}
                  onClick={onConfirm}>
                  {tr('It is in position')}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ───────── measuring AHRS_ORIENTATION
function OrientationWizard ({ form, notify, history, disabled, why }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const [samples, setSamples] = useState([])
  const [result, setResult] = useState(null)

  const current = form.value('AHRS_ORIENTATION', 0)
  const pose = POSES[Math.min(at, POSES.length - 1)]

  // a steady average of the last second or so, which is what gets scored
  const steady = useMemo(() => {
    const acc = (history['0']?.acc || []).slice(-6)
    if (acc.length < 3) return null
    const mean = [0, 1, 2].map((a) => acc.reduce((m, v) => m + v[a], 0) / acc.length)
    const wobble = Math.max(...acc.map((v) =>
      Math.hypot(v[0] - mean[0], v[1] - mean[1], v[2] - mean[2])))
    return { mean, wobble, still: wobble < 0.9 }
  }, [history])

  const close = () => { setOpen(false); setAt(0); setSamples([]); setResult(null) }

  const take = () => {
    if (!steady) return
    const next = samples.concat([{ pose: pose.id, acc: steady.mean }])
    setSamples(next)
    setAt(next.length)
    // two attitudes already pin a rotation down; show the answer as soon as
    // it is there, and let another attitude be added if it is not convincing
    setResult(next.length >= 2 ? detectOrientation(next, current) : null)
  }

  const apply = () => {
    if (!result?.best) return
    form.set('AHRS_ORIENTATION', String(result.best.value))
    notify(tr('Board orientation staged as {label}. Write it with the bar at the bottom, then reboot.', { label: rotName(result.best) }), 'ok', 10000)
    close()
  }

  if (!open) {
    return (
      <div className={s.wizOpen}>
        {/* a label of its own, as the dropdown beside it has: that is what
            puts the two controls on one line rather than a number of pixels */}
        <span className={cfg.labelRow}>
          <span className={cfg.label}>{tr('Not sure which?')}</span>
        </span>
        <Button icon="search" disabled={disabled} onClick={() => setOpen(true)}>
          {tr('Measure it')}
        </Button>
        <p className={cfg.hint}>
          {disabled
            ? why
            : tr('Currently {v}. Hold the drone in two or three attitudes and the readings will say which one it is really in.', { v: rotName(BY_VALUE.get(Number(current))) ?? current })}
        </p>
      </div>
    )
  }

  const showing = result && (result.ok || samples.length >= POSES.length)
  return (
    <div className={s.wizard}>
      <ol className={s.steps}>
        {POSES.map((p, i) => (
          <li key={p.id} className={`${s.step} ${s[`step_${
            i < samples.length ? 'done' : i === at ? 'now' : 'todo'}`]}`}>
            <span className={s.stepDot}>{i < samples.length ? '✓' : i + 1}</span>
            <span>{tr(p.label)}</span>
          </li>
        ))}
      </ol>
      <div className={s.wizMain}>
        <QuadPose pose={pose.id} dim={!!showing} />
        <div className={s.wizSide}>
          {showing ? (
            <OrientationResult result={result} current={current} onApply={apply}
              canRefine={samples.length < POSES.length}
              onMore={() => setResult(null)} onCancel={close} />
          ) : (
            <>
              <strong>{tr(pose.label)}</strong>
              <p>{tr('Hold the drone {hint}, and keep it still.', { hint: tr(pose.hint) })}</p>
              <p className={`${s.hold} ${steady?.still ? s.holdOk : ''}`}>
                {!steady
                  ? tr('Waiting for readings…')
                  : steady.still
                    ? tr('Steady — take the reading.')
                    : tr('Still moving. Rest it on the bench if you can.')}
              </p>
              <div className={cfg.wizRow}>
                <Button variant="primary" icon="check" disabled={!steady?.still}
                  onClick={take}>
                  {tr('Take reading {v} of {length}', { v: samples.length + 1, length: POSES.length })}
                </Button>
                <Button icon="x" onClick={close}>{tr('Cancel')}</Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function OrientationResult ({ result, current, onApply, onMore, canRefine,
  onCancel }) {
  if (!result?.ok) {
    return (
      <>
        <strong className={s.badText}>
          <Icon name="warn" size={16} />{' '}{tr('No orientation fits')}
        </strong>
        <p>{tr(result?.why)}</p>
        <div className={cfg.wizRow}>
          {canRefine && <Button icon="plus" onClick={onMore}>{tr('Another attitude')}</Button>}
          <Button icon="x" onClick={onCancel}>{tr('Close')}</Button>
        </div>
      </>
    )
  }
  const same = result.unchanged
  return (
    <>
      <strong className={same ? s.okText : ''}>
        {same ? <><Icon name="check" size={16} />{' '}{tr('Already correct')}</> : tr('Measured')}
      </strong>
      <p className={s.bigAnswer}>{rotName(result.best)}</p>
      <p>
        {tr('{v} Fits to within {v2}°.', { v: same
          ? tr('The readings match AHRS_ORIENTATION as it is set — nothing to change.')
          : tr('AHRS_ORIENTATION says {v}; the readings say otherwise.', { v: rotName(BY_VALUE.get(Number(current))) }), v2: result.fit.toFixed(1) })}
      </p>
      {result.also?.length > 0 && (
        <p className={cfg.hint}>
          {tr('{names} {n#measures/measure} the same: other names for this rotation, or a tilt too small to tell apart by hand.',
            { names: result.also.map(rotName).join(tr(' and ')), n: result.also.length })}
        </p>
      )}
      <div className={cfg.wizRow}>
        {!same && (
          <Button variant="primary" icon="check" onClick={onApply}>
            {tr('Use {label}', { label: rotName(result.best) })}
          </Button>
        )}
        {canRefine && <Button icon="plus" onClick={onMore}>{tr('Another attitude')}</Button>}
        <Button icon="x" onClick={onCancel}>{same ? tr('Close') : tr('Leave it')}</Button>
      </div>
    </>
  )
}
