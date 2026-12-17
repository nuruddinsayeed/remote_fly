import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import { Field, FormGrid, Input, Select, Toggle } from '../common/Field'
import Icon from '../common/Icon'
import InfoTip from '../common/InfoTip'
import Panel from '../common/Panel'
import styles from './Setup.module.css'

// the drone's own values come from Setup > Drones; this panel never saves them
const DRONE_KEYS = ['drone', 'airframe', 'intrinsics', 'alt_max', 'forward_rf']
const MODULES = ['numpy', 'pymavlink', 'cv2', 'torch', 'ultralytics']

// How the approach steps (drone_agent 0.43+). Empty = the stack's default.
// The same limits as run_mission.py, which exits before anything starts on a
// value outside them; the backend checks them too (settings.check_approach).
const APPROACH = {
  approach_step_m: [(n) => n >= 0.2 && n <= 3, '0.2 to 3.0 m, or empty for the default'],
  approach_max_steps: [(n) => Number.isInteger(n) && n >= 0, 'A whole number, 0 or more, or empty for the default'],
  approach_max_travel_m: [(n) => n >= 0, '0 or more, or empty for the default'],
}
// null: not set. NaN: not a number. "1,5" is 1.5
const num = (v) => {
  const s = String(v ?? '').trim().replace(',', '.')
  return s === '' ? null : Number(s)
}
const approachError = (key, v) => {
  const n = num(v)
  const [ok, message] = APPROACH[key]
  return n === null || (Number.isFinite(n) && ok(n)) ? null : message
}

// The run_mission.py arguments the dashboard uses when a plan is approved.
export default function MissionSettingsPanel() {
  const { settings, saveSettings, system, notify } = useDrone()
  const [m, setM] = useState(null)
  const [link, setLink] = useState(null)
  const [prm, setPrm] = useState(null)
  const [check, setCheck] = useState(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (settings && !m) {
      setM({ ...settings.mission }); setLink({ ...settings.link })
      setPrm({ ...(settings.params || { pdef_file: '' }) })
    }
  }, [settings, m])
  if (!m) return null

  const set = (k) => (e) => setM((x) => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const setL = (k) => (e) => setLink((x) => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const approachKeys = Object.keys(APPROACH)
  const save = async () => {
    if (approachKeys.some((k) => approachError(k, m[k]))) {
      notify('Not saved: check the approach step fields', 'error', 6000)
      return
    }
    const mission = Object.fromEntries(Object.entries(m).filter(([k]) => !DRONE_KEYS.includes(k)))
    try {
      await saveSettings({
        mission: {
          ...mission, target_height: m.target_height === '' ? null : Number(m.target_height),
          ...Object.fromEntries(approachKeys.map((k) => [k, num(m[k])])),
        },
        link: { ...link, mission_port: Number(link.mission_port) },
        params: { ...prm },
      })
    } catch (e) { notify(`Not saved: ${e.message}`, 'error', 8000) }
  }
  const runCheck = async () => {
    setChecking(true)
    try {
      await saveSettings({ mission: { python: m.python, drone_agent_dir: m.drone_agent_dir } }, true)
      setCheck(await api.stackCheck(true))
    } catch (e) {
      setCheck({ error: e.message })
    } finally { setChecking(false) }
  }

  const da = system?.drone_agent
  const openVocab = !!da?.open_vocabulary            // drone_agent 0.42+
  const anyObject = openVocab && !m.only_classes
  const sp = system?.stack_python
  const cur = settings.mission                     // live: changes with Setup > Drones
  const drone = (settings.drones || []).find((d) => d.id === cur.drone)

  return (
    <Panel title="Flight stack & mission" icon="drone"
      actions={<Button size="sm" variant="primary" onClick={save}>Save</Button>}>
      <p className={`${styles.note} ${da?.found ? styles.okNote : ''}`}>
        <Icon name={da?.found ? 'check' : 'warn'} size={14} /> {da?.message || 'Checking for drone_agent…'}
      </p>

      <div className={styles.droneLine}>
        <span className={styles.muted}>Drone</span>
        <strong>{drone ? drone.name : 'none selected'}</strong>
        <code>--airframe {cur.airframe} --intrinsics {cur.intrinsics || '(none)'} --alt-max {cur.alt_max}{cur.forward_rf ? ' --forward-rf' : ''}</code>
        <span className={styles.muted}>set in Drones above</span>
      </div>

      <FormGrid>
        <Field label="drone_agent folder" hint="The folder with run_mission.py (e.g. ~/Dev/RemoteFly)" wide>
          <Input value={m.drone_agent_dir} onChange={set('drone_agent_dir')} spellCheck={false} />
        </Field>
        <Field label="Python for run_mission.py" wide
          hint={sp ? `Using ${sp.path} (${sp.how}). Leave empty for auto: a .venv next to the stack.` : 'Leave empty for auto'}>
          <div className={styles.pyRow}>
            <Input value={m.python} onChange={set('python')} placeholder="auto" spellCheck={false} />
            <Button icon="check" onClick={runCheck} loading={checking}>Check</Button>
          </div>
        </Field>
        {check && (
          <div style={{ gridColumn: '1 / -1' }}>
            {check.error && <p className={styles.note}><Icon name="warn" size={14} /> {check.error}</p>}
            {check.modules && (
              <>
                <p className={styles.help} style={{ margin: '0 0 4px' }}>
                  {check.python} · Python {check.version} · {check.perception_ok && check.core_ok
                    ? 'ready to fly with the detector'
                    : check.core_ok ? 'can fly, but cannot load the detector' : 'missing packages'}
                </p>
                <ul className={styles.checkList}>
                  {MODULES.map((k) => {
                    const r = check.modules[k] || {}
                    return (
                      <li key={k} className={r.ok ? styles.checkOk : styles.checkBad}>
                        <Icon name={r.ok ? 'check' : 'x'} size={14} />
                        <span><strong>{k}</strong><small>{r.ok ? r.version : r.error}</small></span>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </div>
        )}
        <Field label="Perception">
          <Select value={m.perception} onChange={set('perception')}
            options={[{ value: 'yoloe', label: 'YOLOE (camera on)' }, { value: 'none', label: 'Off (no detection plans)' }]} />
        </Field>
        <Field label="Camera for the detector" hint="Shared keeps the live feed on screen during the mission">
          <Select value={m.camera_source} onChange={set('camera_source')}
            options={[{ value: 'dashboard', label: 'Shared from the dashboard' }, { value: 'device', label: 'Hand the device to the mission' }]} />
        </Field>
        <Field label="Detector device (--device)">
          <Select value={m.device} onChange={set('device')}
            options={[{ value: '', label: 'CPU (default)' }, { value: 'cuda', label: 'CUDA (NVIDIA)' }, { value: 'mps', label: 'MPS (Apple)' }]} />
        </Field>
        <Field label="Always look for (--classes)"
          hint={openVocab
            ? 'Obstacles for move, and targets like anything else'
            : `drone_agent ${da?.version || ''} plans only for these; from 0.42 a plan can name any object`}>
          <Input value={m.classes} onChange={set('classes')} spellCheck={false} />
        </Field>
        <Field label="A plan may look for"
          hint={anyObject ? 'These, and any object the instruction names'
            : openVocab ? 'Nothing else (--only-classes, as before 0.42)'
              : 'Nothing else: this drone_agent is older than 0.42'}>
          <Select value={anyObject ? 'any' : 'only'} disabled={!openVocab}
            onChange={(e) => setM((x) => ({ ...x, only_classes: e.target.value === 'only' }))}
            options={[{ value: 'any', label: 'Any object' }, { value: 'only', label: 'Only the classes above' }]} />
        </Field>
        <Field label="Target class (--target-class)"><Input value={m.target_class} onChange={set('target_class')} spellCheck={false} /></Field>
        <Field label="Target height (m)"><Input type="number" step="0.01" value={m.target_height ?? ''} onChange={set('target_height')} /></Field>
        <div className={styles.group}>
          <div className={styles.groupTitle}>
            <strong>Approach steps</strong>
            <InfoTip label="Approach steps">
              The drone flies to a target in steps and stops after each one to measure how far it still is. A bigger
              step is not faster, it only stops less often. A step that is about to end too close is stopped in
              flight. A step size or a number of steps in the instruction wins over these. Empty: drone_agent's own
              values, shown in grey.
            </InfoTip>
            {da?.found && !da.approach_steps && (
              <span className={styles.groupNote}><Icon name="warn" size={13} /> Needs drone_agent 0.43 or later; {da.version} flies with its own values</span>
            )}
          </div>
          <FormGrid>
            <Field label="Longest step (m)" error={approachError('approach_step_m', m.approach_step_m)}
              hint="Bigger is not faster: it stops to measure less often">
              <Input inputMode="decimal" value={m.approach_step_m ?? ''} onChange={set('approach_step_m')} placeholder="0.4" spellCheck={false} />
            </Field>
            <Field label="Most steps" error={approachError('approach_max_steps', m.approach_max_steps)} hint="0 = no limit">
              <Input inputMode="numeric" value={m.approach_max_steps ?? ''} onChange={set('approach_max_steps')} placeholder="12" spellCheck={false} />
            </Field>
            <Field label="Most travel, all steps (m)" error={approachError('approach_max_travel_m', m.approach_max_travel_m)}
              hint="0 = no limit, the geofence still applies">
              <Input inputMode="decimal" value={m.approach_max_travel_m ?? ''} onChange={set('approach_max_travel_m')} placeholder="3.0" spellCheck={false} />
            </Field>
          </FormGrid>
        </div>
        <Field label="Extra run_mission arguments" wide><Input value={m.extra_args} onChange={set('extra_args')} placeholder="--forward-rf" spellCheck={false} /></Field>
        <Field label="Parameter descriptions" wide
          info="Params shows every parameter the flight controller reports. Point this at the apm.pdef.xml that came with the firmware and each one gets the firmware's own description, unit, range and options; left empty, the built-in descriptions cover the parameters this aircraft is tuned on. Nothing is downloaded."
          hint="Path to apm.pdef.xml, or empty for the built-in descriptions">
          <Input value={prm?.pdef_file || ''} onChange={(e) => setPrm((x) => ({ ...x, pdef_file: e.target.value }))}
            placeholder="(built-in)" spellCheck={false} />
        </Field>
        <Field label="MAVLink listen address" hint="Where the ELRS backpack sends (UDP)"><Input value={link.listen} onChange={setL('listen')} spellCheck={false} /></Field>
        <Field label="Mission relay port" hint="run_mission.py connects to udpin:127.0.0.1:PORT"><Input type="number" value={link.mission_port} onChange={setL('mission_port')} /></Field>
        <div className={styles.toggles}>
          <Toggle checked={link.request_streams} onChange={setL('request_streams')} label="Ask the FC for telemetry when idle (low rates)" />
        </div>
      </FormGrid>
      <p className={styles.help}>The listen address takes effect after restarting the backend.</p>
    </Panel>
  )
}
