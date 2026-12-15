import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './PlanReview.module.css'

const SKILL_ICON = { rotate_search: 'refresh', face_target: 'heading', approach: 'plane',
  hover: 'stop', climb_to: 'altitude', move: 'flight', measure_range: 'speed' }

function Params({ params }) {
  const entries = Object.entries(params || {})
  if (!entries.length) return null
  return (
    <div className={styles.params}>
      {entries.map(([k, v]) => <span key={k} className="mono">{k}=<b>{String(v)}</b></span>)}
    </div>
  )
}

export default function PlanReview() {
  const { mission, approve, reject } = useDrone()
  const plan = mission?.plan
  if (!plan) return null
  const waiting = mission.status === 'awaiting_approval'
  const steps = plan.steps || []

  return (
    <Panel title={waiting ? 'Review the plan' : 'Plan'} icon="mission" tone={waiting ? 'accent' : undefined}
      actions={<span className={`${styles.meta} mono`}>{plan.llm_label ? 'no LLM'
        : `${plan.model} · ${Number(plan.latency_s || 0).toFixed(1)} s · ${plan.attempts} try`}</span>}>
      <div className={styles.wrap}>
        <blockquote className={styles.instruction}>“{plan.instruction}”</blockquote>
        {plan.understood && <p className={styles.understood}><Icon name="brain" size={14} /> {plan.understood}</p>}

        {plan.flyable ? (
          <ol className={styles.steps}>
            <li className={styles.auto}><span className={styles.num}>↑</span><div><strong>Take off</strong><small>automatic, about 0.8 m</small></div></li>
            {steps.map((s, i) => (
              <li key={i}>
                <span className={styles.num}>{i + 1}</span>
                <div>
                  <strong><Icon name={SKILL_ICON[s.skill] || 'flight'} size={14} /> {s.skill}</strong>
                  <Params params={s.params} />
                  {s.why && <small>{s.why}</small>}
                </div>
              </li>
            ))}
            <li className={styles.auto}><span className={styles.num}>↓</span><div><strong>Land</strong><small>automatic</small></div></li>
          </ol>
        ) : (
          <div className={styles.refused}>
            <Icon name="warn" size={18} />
            <div>
              <strong>{plan.ok ? 'The model says this cannot be done' : 'No usable plan'}</strong>
              <p>{plan.cannot_do || (plan.errors || []).join('; ') || 'The reply did not pass the checks.'}</p>
            </div>
          </div>
        )}

        <div className={styles.facts}>
          {plan.est_duration_s != null && <span>≈ {Math.round(plan.est_duration_s)} s in the air</span>}
          {plan.targets?.length > 0 && <span>looks for: {plan.targets.join(', ')}</span>}
          {plan.watches?.length > 0 && <span>also watches for: {plan.watches.join(', ')}</span>}
          {plan.note && <span className={styles.warnText}>{plan.note}</span>}
        </div>
        {(plan.warnings || []).map((w) => <p key={w} className={styles.warning}><Icon name="warn" size={14} /> {w}</p>)}

        {waiting && (
          <div className={styles.actions}>
            <Button variant="danger" icon="x" onClick={() => reject(plan.id)}>Reject</Button>
            <Button variant="ok" size="lg" icon="check" disabled={!plan.flyable} onClick={() => approve(plan.id)}>
              Approve &amp; fly
            </Button>
          </div>
        )}
        {waiting && plan.flyable && (
          <p className={styles.fine}>Approving runs exactly these steps through the flight stack, which checks them again and enforces every safety limit.</p>
        )}
      </div>
    </Panel>
  )
}
