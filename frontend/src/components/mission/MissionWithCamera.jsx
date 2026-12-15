import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import { Select } from '../common/Field'
import Panel from '../common/Panel'
import styles from './QuickMissions.module.css'

// Fixed missions that use the camera. Plan shows the plan for review, as for
// a typed instruction; nothing flies until it is approved.
export default function MissionWithCamera() {
  const { mission, settings, system, planning, plan } = useDrone()
  const [list, setList] = useState([])
  const [sel, setSel] = useState('')
  const m = settings?.mission
  const reload = JSON.stringify([m?.perception, m?.classes, m?.only_classes, m?.drone_agent_dir,
    system?.drone_agent?.version])

  useEffect(() => {
    api.cameraMissions().then((r) => setList(r.missions || [])).catch(() => setList([]))
  }, [reload])

  const q = list.find((x) => x.id === sel)
  const why = !q ? '' : !q.available ? q.reason
    : MISSION_ACTIVE.has(mission?.status) ? 'a mission is running' : ''
  const go = async () => {
    try { await plan(q.label, q.id) } catch { /* the toast says why */ }
  }

  return (
    <Panel title="Mission with camera" icon="camera">
      <div className={styles.row}>
        <Select value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Mission with camera"
          options={[{ value: '', label: 'Choose a mission…' },
            ...list.map((x) => ({ value: x.id, label: x.available ? x.label : `${x.label} (not available)` }))]} />
        <Button variant="primary" icon="send" onClick={go} disabled={!q || !!why || !!planning}
          loading={!!planning && planning.instruction === q?.label}
          title={!q ? 'Choose a mission first' : why || 'Show the plan for approval'}>Plan</Button>
      </div>
    </Panel>
  )
}
