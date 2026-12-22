import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { useDrone } from '../context/DroneContext'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import ParamFiles from '../components/params/ParamFiles'
import ParamGroups from '../components/params/ParamGroups'
import ParamTable from '../components/params/ParamTable'
import ParamsStatus from '../components/params/ParamsStatus'
import PendingBar from '../components/params/PendingBar'
import StaleBanner from '../components/params/StaleBanner'
import { badEdits, fmtValue, stagedChanges } from '../components/params/paramlib'
import { MISSION_ACTIVE } from '../lib/status'
import styles from './Views.module.css'
import { lang, tr } from '../i18n'
import { trParam } from '../i18n/params'

const CHANGED = '\u0000changed'

// The flight controller's own parameters: read the table, change values, and
// write them back.
//
// Everything typed here stays in the browser until it is confirmed. The view
// holds the edits, the table holds what the aircraft last reported, and the
// difference between them is the only thing that can be written -- so a value
// typed and then typed back is not a change, and a float that merely looks
// different because it travelled as a 32-bit number is not one either.
export default function ParamsView() {
  const { telemetry, mission, paramRead, notify } = useDrone()
  const [table, setTable] = useState(null)
  const [edits, setEdits] = useState({})
  const [results, setResults] = useState({})
  const [open, setOpen] = useState(() => new Set())
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [writing, setWriting] = useState(false)
  const [backupKey, setBackupKey] = useState(0)

  const missionActive = MISSION_ACTIVE.has(mission?.status)
  const reading = paramRead?.status === 'reading'
  const params = table?.params || []

  const load = useCallback(async () => {
    try { setTable(await api.params()) } catch (e) { notify(tr('Parameters: {why}', { why: e.message }), 'error', 8000) }
  }, [notify])
  useEffect(() => { load() }, [load])

  // a read fills the table in the backend; fetch it once the read is over,
  // whether it finished, failed or was stopped half way
  const wasReading = useRef(reading)
  useEffect(() => {
    if (wasReading.current && !reading) load()
    wasReading.current = reading
  }, [reading, load])

  // ── edits. These callbacks never change, which is what lets the table
  // re-render one row per keystroke instead of all of them.
  const onEdit = useCallback((name, text) => {
    setEdits((e) => ({ ...e, [name]: text }))
    setResults((r) => { if (!(name in r)) return r; const n = { ...r }; delete n[name]; return n })
    setConfirm(false)
  }, [])
  const onRevert = useCallback((name) => {
    setEdits((e) => { const n = { ...e }; delete n[name]; return n })
    setConfirm(false)
  }, [])
  const onToggle = useCallback((name) => {
    setOpen((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n })
  }, [])
  const onStage = useCallback((changes) => {
    setEdits((e) => {
      const n = { ...e }
      for (const c of changes) n[c.name] = fmtValue(c.value, c.type)
      return n
    })
    setConfirm(false)
    setGroup(CHANGED)
  }, [])
  const discard = useCallback(() => {
    setEdits({}); setConfirm(false)
    if (group === CHANGED) setGroup('')
  }, [group])

  const staged = useMemo(() => stagedChanges(params, edits), [params, edits])
  const bad = useMemo(() => badEdits(params, edits), [params, edits])
  // What still wants attention: a real change, or a box holding something
  // that is not a value. A row typed back to the value already on the drone
  // is in neither, so it leaves this list as soon as it stops being a change.
  const attention = useMemo(
    () => new Set([...staged.map((c) => c.name), ...bad]), [staged, bad])

  // The write gate, worked out here as well as in the backend: this one
  // follows the telemetry, so arming the drone greys out the button at once
  // rather than at the next page load. The backend checks again before
  // anything is sent.
  // Whether the aircraft would accept a write. It says nothing about what is
  // in the boxes: a value that is not a value is the staged-changes bar's own
  // business, so that this panel only ever reports on the drone.
  const writable = useMemo(() => {
    if (missionActive) return { ok: false, why: 'a mission is flying on this link' }
    if (telemetry?.armed) return { ok: false, armed: true, why: 'the drone is armed. Parameters are written on the ground: disarm first.' }
    if (reading) return { ok: false, why: 'a parameter read is running' }
    if (!params.length) return { ok: false, why: 'no parameters have been read yet' }
    if (!telemetry?.connected) return { ok: false, why: 'no link to the drone' }
    if (telemetry?.source !== 'sim' && !telemetry?.state_known) {
      return { ok: false, why: 'no fresh heartbeat, so whether the drone is armed is unknown' }
    }
    return { ok: true }
  }, [missionActive, telemetry, reading, params.length])

  const rows = useMemo(() => {
    let out = params
    if (group === CHANGED) {
      out = out.filter((p) => attention.has(p.name))
    } else if (group) {
      out = out.filter((p) => p.group === group)
    }
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (terms.length) {
      out = out.filter((p) => {
        const hay = `${p.name} ${p.group} ${p.desc || ''} ${trParam(p.group)} ${trParam(p.desc) || ''}`.toLowerCase()
        return terms.every((t) => hay.includes(t))
      })
    }
    return out
  }, [params, group, query, attention, lang()])

  const read = async () => {
    try { await api.readParams() } catch (e) { notify(e.message, 'error', 9000) }
  }
  const cancel = async () => {
    try { await api.cancelParamRead() } catch (e) { notify(e.message, 'error', 6000) }
  }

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
      setGroup((g) => (g === CHANGED ? '' : g))
      setBackupKey((k) => k + 1)
      const refused = (res.results || []).filter((r) => !r.ok)
      // writing an enable-style parameter changes which parameters exist; the
      // backend checks the count and the banner offers the re-read
      const grew = res.table?.changed
        ? tr(' The flight controller now reports {after} parameters, not {before} — read the list again.', { after: res.table.after, before: res.table.before })
        : ''
      if (!refused.length) {
        const reboot = (res.results || []).filter((r) => r.reboot).length
        notify((res.written === 1 ? tr('1 parameter written and read back from the flight controller.') : tr('{n} parameters written and read back from the flight controller.', { n: res.written }))
          + (reboot ? tr(' {n} of them take effect after a reboot — use REBOOT in the top bar.', { n: reboot }) : '')
          + grew, grew ? 'warn' : 'ok', grew || reboot ? 11000 : 7000)
      } else {
        notify(tr('{n} of {asked} written. {bad} not written; each row says why.', { n: res.written, asked: res.asked, bad: refused.length }), 'error', 14000)
      }
      await load()
    } catch (e) {
      notify(tr('Nothing was written: {why}', { why: e.message }), 'error', 12000)
    } finally {
      setWriting(false)
    }
  }

  // Only while there is something to land. `armed` keeps the last value the
  // flight controller reported, so a drone that was flying when the link went
  // stale still shows the button -- but one that was sitting disarmed when it
  // was unplugged does not, because there is nothing there to land.
  const showLand = !!telemetry?.armed || missionActive

  return (
    <div className={styles.params}>
      <div className={`${styles.pCol} ${styles.pSide}`}>
        {showLand && <div className={styles.elandBig}><EmergencyLandButton /></div>}
        <ParamsStatus progress={paramRead} writable={writable} count={params.length}
          telemetry={telemetry} missionActive={missionActive} reading={reading}
          onRead={read} onCancel={cancel} />
        <ParamGroups groups={table?.groups || []} total={params.length} group={group}
          staged={attention.size} onGroup={setGroup} />
        <ParamFiles count={params.length} meta={table?.meta} onStage={onStage}
          onReload={load} refreshKey={backupKey} notify={notify} />
      </div>

      <div className={styles.pCol}>
        <StaleBanner />
        <ParamTable rows={rows} total={params.length} group={group} query={query} onQuery={setQuery}
          edits={edits} results={results} open={open} onEdit={onEdit} onRevert={onRevert}
          onToggle={onToggle} reading={reading} onRead={read} metaNote={table?.meta?.source} />
        <PendingBar changes={staged} bad={bad} writable={writable} writing={writing}
          confirm={confirm} onReview={() => setConfirm(true)} onWrite={write} onDiscard={discard} />
      </div>
    </div>
  )
}
