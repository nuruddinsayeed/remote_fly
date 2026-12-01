import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import { Select } from '../common/Field'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './QuickMissions.module.css'

// Fixed missions to test the drone without the LLM or the camera: pick one,
// read its steps, press Execute. The flying ones run through run_mission.py
// with the stack's own checks; the arm check is run by the dashboard.
export default function QuickMissions() {
  const { telemetry: t, mission, settings, runQuick } = useDrone()
  const [list, setList] = useState([])
  const [sel, setSel] = useState('')
  const [busy, setBusy] = useState(false)
  const altMax = settings?.mission?.alt_max

  useEffect(() => {
    api.quickMissions().then((r) => setList(r.missions || [])).catch(() => setList([]))
  }, [altMax])

  const q = list.find((x) => x.id === sel)
  const flying = MISSION_ACTIVE.has(mission?.status)
  const why = !q ? ''
    : !q.available ? q.reason
      : flying ? 'a mission is running'
        : !t?.state_known ? 'no link to the flight controller'
          : t?.armed ? 'the drone is armed: disarm it first' : ''
  const run = async () => {
    setBusy(true)
    try { await runQuick(q.id, q.label) } catch { /* the toast says why */ }
    setBusy(false)
  }

  return (
    <Panel title="Quick missions" icon="bolt">
      <div className={styles.row}>
        <Select value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Quick mission"
          options={[{ value: '', label: 'Choose a mission…' },
            ...list.map((x) => ({ value: x.id, label: x.available ? x.label : `${x.label} (not available)` }))]} />
        <Button variant="primary" icon="play" onClick={run} disabled={!q || !!why || busy} loading={busy}
          title={!q ? 'Choose a mission first' : why || `Run: ${q.label}`}>Execute</Button>
      </div>
      {q ? (
        <div className={styles.detail}>
          <p className={styles.summary}>{q.summary}</p>
          <ol className={styles.steps}>{q.outline.map((s, i) => <li key={i}>{s}</li>)}</ol>
          {why && <p className={styles.why}><Icon name="warn" size={13} /> Not now: {why}</p>}
        </div>
      ) : (
        <p className={styles.hint}>No LLM and no camera. Emergency Land and the radio work as always.</p>
      )}
    </Panel>
  )
}
