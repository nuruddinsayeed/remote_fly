import { useEffect, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import { trb } from '../../i18n/backend'
import styles from './MissionProgress.module.css'
import { tr } from '../../i18n'

const STATUS = {
  idle: ['Idle', 'idle'], awaiting_approval: ['Awaiting approval', 'warn'], rejected: ['Rejected', 'idle'],
  starting: ['Starting', 'accent'], running: ['Running', 'accent'], landing: ['Landing', 'accent'],
  aborting: ['Stopping', 'warn'], complete: ['Complete', 'ok'], failed: ['Failed', 'danger'],
  aborted: ['Stopped', 'warn'], emergency: ['Emergency landing', 'danger'],
}
const RUNNING = ['starting', 'running', 'landing']

function Elapsed({ start, end }) {
  const [, tick] = useState(0)
  useEffect(() => { if (end) return undefined; const i = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(i) }, [end])
  if (!start) return null
  const s = Math.max(0, (end || Date.now() / 1000) - start)
  return <span className="mono">T+{Math.floor(s / 60)}:{String(Math.floor(s % 60)).padStart(2, '0')}</span>
}

function Check({ state }) {
  if (state === 'done') return <span className={`${styles.mark} ${styles.done}`}><Icon name="check" size={13} strokeWidth={3} /></span>
  if (state === 'failed' || state === 'rejected') return <span className={`${styles.mark} ${styles.failed}`}><Icon name="x" size={12} strokeWidth={3} /></span>
  if (state === 'skipped') return <span className={`${styles.mark} ${styles.skipped}`}>–</span>
  return <span className={`${styles.mark} ${state === 'active' ? styles.active : ''}`} />
}

// why drone_agent 0.43+ stopped an approach step in flight
const STOP_KIND = { range: 'Too close', cone: 'Off the nose', turn: 'Off course', blind: 'No range' }

// Under an approach: the step settings it flew with, and each step that was
// stopped in flight. The settings and the kinds come when it has ended.
function ApproachNotes({ used, stops }) {
  if (!used && !stops?.length) return null
  const { step_max_m: step, max_steps: n, max_travel_m: travel, live_stop: watched } = used || {}
  const flown = [
    step != null && tr('steps up to {m} m', { m: step }),
    n != null && (n === 0 ? tr('no step limit') : n === 1 ? tr('at most 1 step') : tr('at most {n} steps', { n })),
    travel != null && (travel === 0 ? tr('no travel limit but the geofence') : tr('at most {m} m in all', { m: travel })),
    watched === false && tr('not watched in flight'),
  ].filter(Boolean)
  return (
    <>
      {flown.length > 0 && <small className={styles.used}>{tr('Flown with:')} {flown.join(' · ')}</small>}
      {stops?.length > 0 && (
        <ul className={styles.stops} aria-label={tr('Steps stopped in flight')}>
          {stops.map((s, k) => (
            <li key={k}>
              <Icon name="warn" size={13} />
              <span><b>{tr(STOP_KIND[s.kind] || 'Stopped mid-step')}</b>{s.step ? ` (${tr('step {n}', { n: s.step })})` : ''}: {trb(s.why)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default function MissionProgress() {
  const { mission, abort } = useDrone()
  const items = mission?.items || []
  const [label, tone] = STATUS[mission?.status] || STATUS.idle
  const groups = [['ground', tr('On the ground')], ['air', tr('In the air')]]
  const done = items.filter((i) => i.state === 'done').length

  return (
    <Panel title={tr('Mission')} icon="mission"
      actions={<span className={`${styles.status} ${styles[tone]}`}>{tr(label)}</span>}>
      {items.length === 0 ? (
        <div className={styles.empty}>
          <Icon name="mission" size={28} strokeWidth={1.4} />
          <p>{tr('No mission yet.')}</p>
        </div>
      ) : (
        <div className={styles.wrap}>
          <div className={styles.now}>
            <span className={styles.nowLabel}>{tr('Now')}</span>
            <strong title={trb(mission.current_action)}>{trb(mission.current_action)}</strong>
            <span className={styles.clock}><Elapsed start={mission.started} end={mission.ended} /></span>
          </div>
          <div className={styles.progress} aria-label={tr('{done} of {n} steps done', { done, n: items.length })}>
            <span style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          {groups.map(([g, title]) => (
            <div key={g} className={styles.group}>
              <h3>{title}</h3>
              <ul>
                {items.filter((i) => i.group === g).map((i) => (
                  <li key={i.id} className={styles[i.state]}>
                    <Check state={i.state} />
                    <div className={styles.item}>
                      <span>{trb(i.label)}</span>
                      <ApproachNotes used={i.approach} stops={i.stops} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {RUNNING.includes(mission.status) && (
            <Button variant="secondary" icon="stop" onClick={abort} className={styles.stop}>
              {tr('Stop mission (the stack lands)')}
            </Button>
          )}
          {mission.log_file && <p className={styles.file}>{tr('Flight log:')} <span className="mono">{mission.log_file.split('/').slice(-1)[0]}</span></p>}
        </div>
      )}
    </Panel>
  )
}
