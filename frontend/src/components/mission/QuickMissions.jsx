import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import { Select } from '../common/Field'
import Panel from '../common/Panel'
import { trb } from '../../i18n/backend'
import styles from './QuickMissions.module.css'
import { tr } from '../../i18n'

// Fixed missions to test the drone without the LLM or the camera: pick one,
// press Execute (the button's tooltip says what it does, or why not now).
// The flying ones run through run_mission.py with the stack's own checks;
// the arm check is run by the dashboard.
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
    : !q.available ? trb(q.reason)
      : flying ? tr('a mission is running')
        : !t?.state_known ? tr('no link to the flight controller')
          : t?.armed ? tr('the drone is armed: disarm it first') : ''
  const run = async () => {
    setBusy(true)
    try { await runQuick(q.id, q.label) } catch { /* the toast says why */ }
    setBusy(false)
  }

  return (
    <Panel title={tr('Quick missions')} icon="bolt">
      <div className={styles.row}>
        <Select value={sel} onChange={(e) => setSel(e.target.value)} aria-label={tr('Quick mission')}
          options={[{ value: '', label: tr('Choose a mission…') },
            ...list.map((x) => ({ value: x.id, label: x.available ? trb(x.label) : tr('{label} (not available)', { label: trb(x.label) }) }))]} />
        <Button variant="primary" icon="play" onClick={run} disabled={!q || !!why || busy} loading={busy}
          title={!q ? tr('Choose a mission first') : why ? tr('Not now: {why}', { why }) : `${trb(q.summary)} ${tr('No LLM, no camera.')}`}>{tr('Execute')}</Button>
      </div>
    </Panel>
  )
}
