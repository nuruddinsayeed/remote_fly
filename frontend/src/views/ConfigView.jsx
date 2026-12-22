import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { useDrone } from '../context/DroneContext'
import Button from '../components/common/Button'
import Icon from '../components/common/Icon'
import Panel from '../components/common/Panel'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import PendingBar from '../components/params/PendingBar'
import StaleBanner from '../components/params/StaleBanner'
import { badEdits, fmtValue, stagedChanges } from '../components/params/paramlib'
import { useParamForm } from '../components/config/useParamForm'
import FrameSection from '../components/config/sections/FrameSection'
import MotorsSection from '../components/config/sections/MotorsSection'
import RcSection from '../components/config/sections/RcSection'
import PortsSection from '../components/config/sections/PortsSection'
import AccelSection from '../components/config/sections/AccelSection'
import CompassSection from '../components/config/sections/CompassSection'
import TuneSection from '../components/config/sections/TuneSection'
import EkfSection from '../components/config/sections/EkfSection'
import FailsafeSection from '../components/config/sections/FailsafeSection'
import { MISSION_ACTIVE } from '../lib/status'
import cfg from '../components/config/Config.module.css'
import styles from './Views.module.css'
import { tr } from '../i18n'
import { trb } from '../i18n/backend'

// Roughly the order a drone is set up in: what it is, how it is wired, what
// its sensors read, what flies it, then tuning and the things that catch a
// flight going wrong.
const SECTIONS = [
  { id: 'frame', label: 'Frame type', icon: 'drone', Body: FrameSection },
  { id: 'ports', label: 'Ports', icon: 'link', Body: PortsSection },
  { id: 'accel', label: 'Accelerometer', icon: 'speed', Body: AccelSection },
  { id: 'compass', label: 'Compass', icon: 'compass', Body: CompassSection },
  { id: 'rc', label: 'RC input', icon: 'radio', Body: RcSection },
  { id: 'motors', label: 'Motors', icon: 'power', Body: MotorsSection },
  { id: 'tune', label: 'Auto tuning', icon: 'bolt', Body: TuneSection },
  { id: 'ekf', label: 'EKF', icon: 'gps', Body: EkfSection },
  { id: 'failsafe', label: 'Fail safe', icon: 'shield', Body: FailsafeSection },
]

// Configure Flight Controller.
//
// Every page here is a view onto the parameter table the Params tab reads.
// Nothing writes on its own: a control stages a change, and the bar at the
// bottom writes them through exactly the same path as the Params tab —
// backed up first, confirmed by the flight controller's own echo, refused
// while armed. So this tab is a friendlier way to reach the same parameters,
// not a second way to change them.
export default function ConfigView() {
  const { telemetry, mission, paramRead, notify } = useDrone()
  const [table, setTable] = useState(null)
  const [edits, setEdits] = useState({})
  const [results, setResults] = useState({})
  const [section, setSection] = useState('frame')
  const [confirm, setConfirm] = useState(false)
  const [writing, setWriting] = useState(false)

  const missionActive = MISSION_ACTIVE.has(mission?.status)
  const reading = paramRead?.status === 'reading'
  const params = table?.params || []

  const load = useCallback(async () => {
    try { setTable(await api.params()) } catch (e) { notify(tr('Parameters: {why}', { why: e.message }), 'error', 8000) }
  }, [notify])
  useEffect(() => { load() }, [load])

  const wasReading = useRef(reading)
  useEffect(() => {
    if (wasReading.current && !reading) load()
    wasReading.current = reading
  }, [reading, load])

  const onEdit = useCallback((name, text) => {
    setEdits((e) => ({ ...e, [name]: text }))
    setResults((r) => { if (!(name in r)) return r; const n = { ...r }; delete n[name]; return n })
    setConfirm(false)
  }, [])

  const form = useParamForm(params, edits, onEdit)
  const staged = useMemo(() => stagedChanges(params, edits), [params, edits])
  const bad = useMemo(() => badEdits(params, edits), [params, edits])

  const writable = useMemo(() => {
    if (missionActive) return { ok: false, why: 'a mission is flying on this link' }
    if (telemetry?.armed) return { ok: false, armed: true, why: 'the drone is armed. Parameters are written on the ground: disarm first.' }
    if (reading) return { ok: false, why: 'a parameter read is running' }
    if (!params.length) return { ok: false, why: 'no parameters have been read yet' }
    if (!telemetry?.connected) return { ok: false, why: 'no link to the drone' }
    return { ok: true }
  }, [missionActive, telemetry, reading, params.length])

  const write = async () => {
    setWriting(true)
    try {
      const res = await api.writeParams(staged.map((c) => ({ name: c.name, value: c.value })))
      const map = {}
      for (const r of res.results || []) map[r.name] = r
      setResults(map)
      setEdits((e) => {
        const n = { ...e }
        for (const r of res.results || []) if (r.ok) delete n[r.name]
        return n
      })
      setConfirm(false)
      const refused = (res.results || []).filter((r) => !r.ok)
      const reboot = (res.results || []).filter((r) => r.reboot).length
      // enable-style writes change which parameters exist: say so, and the
      // banner above offers the re-read
      const grew = res.table?.changed
        ? tr(' The flight controller now reports {after} parameters, not {before} — read the list again.', { after: res.table.after, before: res.table.before })
        : ''
      if (!refused.length) {
        notify((res.written === 1 ? tr('1 parameter written and read back.') : tr('{n} parameters written and read back.', { n: res.written }))
          + (reboot ? tr(' {n} take effect after a reboot — use REBOOT in the top bar.', { n: reboot }) : '')
          + grew, grew ? 'warn' : 'ok', grew || reboot ? 11000 : 8000)
      } else {
        notify(tr('{n} of {asked} written. {bad} not written: {list}', { n: res.written, asked: res.asked, bad: refused.length, list: refused.map((r) => `${r.name} — ${trb(r.error)}`).join('; ') }), 'error', 16000)
      }
      await load()
    } catch (e) {
      notify(tr('Nothing was written: {why}', { why: e.message }), 'error', 12000)
    } finally {
      setWriting(false)
    }
  }

  // A motor test arms the motors on purpose, with the propellers off and the
  // aircraft on a bench. Raising an emergency-landing button for that is noise
  // about an aircraft that is not flying; the Motors page shows Stop instead.
  const showLand = (!!telemetry?.armed && !telemetry?.motor_test?.active)
    || missionActive
  const Body = (SECTIONS.find((s) => s.id === section) || SECTIONS[0]).Body
  // how many staged changes each page is responsible for, so a change made on
  // one page and forgotten on another is still visible
  const perSection = useMemo(() => {
    const where = {}
    for (const c of staged) where[c.name] = true
    return where
  }, [staged])

  return (
    <div className={styles.config}>
      <nav className={cfg.sideNav} aria-label={tr('Configure sections')}>
        {SECTIONS.map((s) => (
          <button key={s.id} type="button"
            className={`${cfg.navItem} ${section === s.id ? cfg.navOn : ''}`}
            onClick={() => setSection(s.id)}>
            <Icon name={s.icon} size={17} />
            <span>{tr(s.label)}</span>
          </button>
        ))}
        {showLand && <div className={cfg.navLand}><EmergencyLandButton /></div>}
      </nav>

      <div className={styles.pCol}>
        {!params.length ? (
          <Panel title={tr('Configure flight controller')} icon="setup">
            <div className={cfg.empty}>
              <Icon name="sliders" size={28} />
              <p>
                {tr('This tab configures the flight controller by changing its parameters, so it needs the parameter table first. Reading it takes a while over this radio.')}
              </p>
              <Button variant="primary" icon="refresh" loading={reading}
                onClick={async () => {
                  try { await api.readParams() } catch (e) { notify(e.message, 'error', 9000) }
                }}>{tr('Read from the drone')}</Button>
            </div>
          </Panel>
        ) : (
          <>
            <StaleBanner />
            {Object.keys(results).length > 0 && (
              <p className={cfg.resultLine}>
                <Icon name="check" size={14} />
                {tr('Last write: {n} written', { n: Object.values(results).filter((r) => r.ok).length })}
                {Object.values(results).some((r) => !r.ok)
                  ? tr(', {n} refused', { n: Object.values(results).filter((r) => !r.ok).length }) : ''}
              </p>
            )}
            <Body form={form} telemetry={telemetry} notify={notify}
              staged={perSection} />
          </>
        )}
        <PendingBar changes={staged} bad={bad} writable={writable} writing={writing}
          confirm={confirm} onReview={() => setConfirm(true)} onWrite={write}
          onDiscard={() => { setEdits({}); setConfirm(false) }} />
      </div>
    </div>
  )
}
