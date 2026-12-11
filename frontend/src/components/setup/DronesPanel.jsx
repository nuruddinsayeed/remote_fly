import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import { Field, FormGrid, Input, Toggle } from '../common/Field'
import Icon from '../common/Icon'
import InfoTip from '../common/InfoTip'
import Panel from '../common/Panel'
import styles from './Drones.module.css'

// The aircraft that share the stack. Each profile holds what differs between
// them; choosing one sets --airframe, --intrinsics, --alt-max and
// --forward-rf for every flight (and the camera's size, from the file).
const EMPTY = { name: '', airframe: '', intrinsics: '', alt_max: '1.2', forward_rf: false, notes: '' }
const AIRFRAME_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,39}$/
const AIRFRAMES = ['2.2in-cinewhoop', '3.5in-cinewhoop', '3.5in-cinewhoop-mtf15']

const INFO = {
  name: [<span key="a">What this drone is called here. Only the dashboard uses the name.</span>],
  airframe: [
    <span key="a">A label for the aircraft, passed as <code>--airframe</code> and written into every flight log (e.g. <code>3.5in-cinewhoop</code>).</span>,
    <span key="b">The stack does not tune itself from it. It keeps the logs apart: hover throttle, climb authority and sensors differ between frames, so a figure measured on one does not carry over to another.</span>,
  ],
  intrinsics: [
    <span key="a">This drone&apos;s <strong>camera calibration</strong>: a JSON file made through the whole video path (camera, VTX, receiver, capture card), passed as <code>--intrinsics</code>. Make one with the camera button on the drone, or with <code>tools/calibrate_camera.py</code>.</span>,
    <span key="b">It holds the lens model (fisheye or pinhole), the focal lengths and image centre (<code>fx fy cx cy</code>), the distortion (<code>k1</code>–<code>k4</code>), the size it was calibrated at (<code>width_px</code> × <code>height_px</code>), how far the camera points up (<code>tilt_up_deg</code>) and where the forward rangefinder points in the image (<code>boresight</code>).</span>,
    <span key="c">The stack uses it to turn pixels into bearings and distances; the dashboard opens the camera at its size. Give the path relative to the drone_agent folder. Files found there are suggested.</span>,
  ],
  alt_max: [
    <span key="a">The ceiling the stack enforces, in metres above the take-off point (<code>--alt-max</code>). Setpoints above it are clamped, and going clearly over it aborts the flight and lands.</span>,
    <span key="b">Size it to the room. The stack&apos;s default is 1.2 m for a 2.5 m ceiling, because the 2.2″ overshot clamped setpoints by up to 0.85 m.</span>,
  ],
  forward_rf: [
    <span key="a">On if this drone carries the forward-facing <strong>MT-15</strong> rangefinder; the stack then reads it (<code>--forward-rf</code>).</span>,
    <span key="b">It is a 1–2° beam that measures the distance to what the camera is centred on. Leave it off for a drone without one.</span>,
  ],
}

function CalStatus({ check, file }) {
  if (!check) return null
  if (check.ok) {
    return (
      <span className={`${styles.cal} ${styles.calOk}`}>
        <Icon name="check" size={12} strokeWidth={2.4} />
        {file}: {check.width_px}×{check.height_px} {check.model}
        {check.tilt_up_deg ? `, ${check.tilt_up_deg}° up` : ''}{check.boresight ? ', boresight' : ''}
      </span>
    )
  }
  return (
    <span className={`${styles.cal} ${check.empty ? styles.calMuted : styles.calBad}`}>
      <Icon name="warn" size={12} strokeWidth={2.2} />
      {file && !check.empty ? `${file}: ` : ''}{check.error}
    </span>
  )
}

function DroneForm({ mode, initial, files, altRange, busy, error, onSave, onCancel }) {
  const [v, setV] = useState({ ...initial, alt_max: String(initial.alt_max) })
  const [cal, setCal] = useState(null)
  const [tried, setTried] = useState(false)

  useEffect(() => {                       // check the file as it is typed
    let stale = false
    const t = setTimeout(() => {
      api.checkIntrinsics((v.intrinsics || '').trim()).then((r) => { if (!stale) setCal(r) }).catch(() => {})
    }, 300)
    return () => { stale = true; clearTimeout(t) }
  }, [v.intrinsics])

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const alt = Number(v.alt_max)
  const errs = {
    name: !v.name.trim() ? 'Required' : '',
    airframe: !v.airframe.trim() ? 'Required'
      : !AIRFRAME_RE.test(v.airframe.trim()) ? 'Letters, digits, . _ - + only, no spaces' : '',
    intrinsics: v.intrinsics.trim() && !/\.json$/i.test(v.intrinsics.trim()) ? 'Must be a .json file' : '',
    alt_max: v.alt_max === '' || !(alt >= altRange[0] && alt <= altRange[1])
      ? `Between ${altRange[0]} and ${altRange[1]} m` : '',
  }
  const submit = (e) => {
    e.preventDefault()
    setTried(true)
    if (Object.values(errs).some(Boolean)) return
    onSave({ ...v, name: v.name.trim(), airframe: v.airframe.trim(), intrinsics: v.intrinsics.trim(), alt_max: alt })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.formHead}>
        <strong>{mode === 'add' ? 'Add a drone' : `Edit “${initial.name}”`}</strong>
      </div>
      <FormGrid>
        <Field label="Name" info={INFO.name} error={tried && errs.name}>
          <Input value={v.name} onChange={set('name')} placeholder="e.g. 5″ freestyle" maxLength={40} autoFocus />
        </Field>
        <Field label="Airframe (--airframe)" info={INFO.airframe} error={(tried || v.airframe) && errs.airframe}>
          <Input value={v.airframe} onChange={set('airframe')} list="drone-airframes"
            placeholder="5in-freestyle" spellCheck={false} />
        </Field>
        <Field label="Camera calibration file (--intrinsics)" info={INFO.intrinsics} wide
          error={errs.intrinsics} hint={<CalStatus check={cal} file={v.intrinsics.trim()} />}>
          <Input value={v.intrinsics} onChange={set('intrinsics')} list="drone-intrinsics"
            placeholder="camera_5inch.json" spellCheck={false} />
        </Field>
        <Field label="Altitude limit (--alt-max, m)" info={INFO.alt_max} error={errs.alt_max}>
          <Input type="number" step="0.1" min={altRange[0]} max={altRange[1]} value={v.alt_max} onChange={set('alt_max')} />
        </Field>
        <div className={styles.toggleCell}>
          <Toggle checked={v.forward_rf} onChange={set('forward_rf')}
            label={<>Forward MT-15 fitted <code className={styles.flag}>--forward-rf</code></>} />
          <InfoTip label="Forward rangefinder">{INFO.forward_rf}</InfoTip>
        </div>
        <Field label="Notes" wide>
          <Input value={v.notes} onChange={set('notes')} maxLength={200}
            placeholder="e.g. MTF-01P flow + downward rangefinder, 4S 650 mAh" />
        </Field>
      </FormGrid>
      <datalist id="drone-intrinsics">
        {files.map((f) => <option key={f.file} value={f.file}>{`${f.width_px}×${f.height_px} ${f.model}`}</option>)}
      </datalist>
      <datalist id="drone-airframes">{AIRFRAMES.map((a) => <option key={a} value={a} />)}</datalist>
      {error && <p className={styles.formErr}><Icon name="warn" size={14} /> {error}</p>}
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" icon="check" loading={busy}>
          {mode === 'add' ? 'Add drone' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}

export default function DronesPanel() {
  const { settings, refreshSettings, notify, mission } = useDrone()
  const [data, setData] = useState(null)
  const [form, setForm] = useState(null)          // { mode: 'add' | 'edit', id?, initial }
  const [formErr, setFormErr] = useState('')
  const [askDelete, setAskDelete] = useState(null)
  const [busy, setBusy] = useState(false)
  const flying = MISSION_ACTIVE.has(mission?.status)
  const agentDir = settings?.mission?.drone_agent_dir

  const load = useCallback(() => api.drones().then(setData)
    .catch((e) => notify(`Drones: ${e.message}`, 'error', 8000)), [notify])
  useEffect(() => { load() }, [load, agentDir])

  const done = async (r, text) => {
    setData(r)
    await refreshSettings()
    if (text) notify(text, 'ok', 3000)
  }
  const select = async (d) => {
    setBusy(true)
    try { await done(await api.selectDrone(d.id), `Flying with ${d.name}`) } catch (e) { notify(e.message, 'error', 8000) }
    setBusy(false)
  }
  const save = async (v) => {
    setBusy(true)
    setFormErr('')
    try {
      const r = form.mode === 'add' ? await api.addDrone(v) : await api.updateDrone(form.id, v)
      await done(r, form.mode === 'add' ? `Added ${v.name}` : `Saved ${v.name}`)
      setForm(null)
    } catch (e) {
      setFormErr(e.message)
    }
    setBusy(false)
  }
  const remove = async (d) => {
    setBusy(true)
    try {
      await done(await api.deleteDrone(d.id), `Deleted ${d.name}`)
      setAskDelete(null)
      if (form?.id === d.id) setForm(null)
    } catch (e) { notify(e.message, 'error', 8000) }
    setBusy(false)
  }
  const openForm = (f) => { setForm(f); setFormErr(''); setAskDelete(null) }

  const formEl = form && data && (
    <DroneForm key={form.id || 'new'} mode={form.mode} initial={form.initial} files={data.files}
      altRange={data.alt_range} busy={busy} error={formErr} onSave={save} onCancel={() => setForm(null)} />
  )
  const use = data?.in_use

  return (
    <Panel title="Drones" icon="drone"
      actions={!form && <Button size="sm" icon="plus" onClick={() => openForm({ mode: 'add', initial: EMPTY })}>Add drone</Button>}>
      {!data ? <p className={styles.muted}>Loading…</p> : (
        <>
          {data.drones.length === 0 && (
            <p className={styles.muted}>No drones yet. Add one to set the airframe, camera file and altitude limit for your flights.</p>
          )}
          <ul className={styles.list}>
            {data.drones.map((d) => {
              const on = d.id === data.selected
              const lock = flying && on
              return (
                <li key={d.id} className={`${styles.item} ${on ? styles.itemOn : ''}`}>
                  <div className={styles.row}>
                    <button type="button" className={styles.pick} onClick={() => !on && select(d)}
                      disabled={busy || flying || on} aria-pressed={on}
                      title={on ? 'In use' : flying ? 'Change the drone after the mission' : `Fly with ${d.name}`}>
                      <span className={styles.radio} aria-hidden />
                      <span className={styles.text}>
                        <span className={styles.name}>{d.name}</span>
                        <span className={styles.meta}>
                          {d.airframe} · ceiling {d.alt_max} m{d.forward_rf ? ' · forward MT-15' : ''}
                        </span>
                        <CalStatus check={d.check} file={d.intrinsics} />
                        {d.notes && <span className={styles.notes}>{d.notes}</span>}
                      </span>
                    </button>
                    <div className={styles.actions}>
                      {on && <span className={styles.inUse}>In use</span>}
                      <button type="button" className={styles.iconBtn} disabled={busy || flying}
                        onClick={() => { window.location.hash = `setup/camera/${encodeURIComponent(d.id)}` }}
                        aria-label={`Calibrate the camera of ${d.name}`}
                        title={flying ? 'Calibrate after the mission: it has the camera' : 'Calibrate camera'}>
                        <Icon name="camera" size={15} />
                      </button>
                      <button type="button" className={styles.iconBtn} disabled={busy || lock}
                        onClick={() => openForm({ mode: 'edit', id: d.id, initial: d })}
                        aria-label={`Edit ${d.name}`} title={lock ? 'Edit after the mission' : 'Edit'}>
                        <Icon name="edit" size={15} />
                      </button>
                      <button type="button" className={`${styles.iconBtn} ${styles.danger}`} disabled={busy || lock}
                        onClick={() => { setAskDelete(d.id); setForm(null) }}
                        aria-label={`Delete ${d.name}`} title={lock ? 'Delete after the mission' : 'Delete'}>
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </div>
                  {askDelete === d.id && (
                    <div className={styles.confirm}>
                      <span>
                        Delete <strong>{d.name}</strong>?{on ? ' It is in use: its values stay until you pick another drone.' : ''}
                        {' '}The calibration file is not touched.
                      </span>
                      <Button size="sm" variant="danger" icon="trash" onClick={() => remove(d)} loading={busy}>Delete</Button>
                      <Button size="sm" variant="ghost" onClick={() => setAskDelete(null)}>Keep</Button>
                    </div>
                  )}
                  {form?.mode === 'edit' && form.id === d.id && <div className={styles.inRow}>{formEl}</div>}
                </li>
              )
            })}
          </ul>
          {form?.mode === 'add' && formEl}
          {!data.selected && use && (
            <p className={styles.noSel}>
              <Icon name="warn" size={13} /> No drone selected: flights use {use.airframe}, {use.intrinsics || 'no camera file'},
              ceiling {use.alt_max} m. Pick one above.
            </p>
          )}
        </>
      )}
    </Panel>
  )
}
