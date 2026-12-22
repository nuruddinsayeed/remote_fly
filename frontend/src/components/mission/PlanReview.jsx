import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import { objName, trb } from '../../i18n/backend'
import styles from './PlanReview.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'

const SKILL_ICON = { rotate_search: 'refresh', face_target: 'heading', approach: 'plane',
  hover: 'stop', climb_to: 'altitude', move: 'flight', measure_range: 'speed' }

// parameters that read better as words than as key=value
const PARAM_TEXT = {
  step_m: (v) => trx('steps up to <b>{m} m</b>', { m: v }),
  max_steps: (v) => (v === 0 ? trx('steps: <b>no limit</b>')
    : v === 1 ? trx('at most <b>1 step</b>') : trx('at most <b>{n} steps</b>', { n: v })),
}

function Params({ params }) {
  const entries = Object.entries(params || {})
  if (!entries.length) return null
  return (
    <div className={styles.params}>
      {entries.map(([k, v]) => (PARAM_TEXT[k] ? <span key={k}>{PARAM_TEXT[k](v)}</span>
        : <span key={k} className="mono">{k}=<b>{String(v)}</b></span>))}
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
    <Panel title={waiting ? tr('Review the plan') : tr('Plan')} icon="mission" tone={waiting ? 'accent' : undefined}
      actions={<span className={`${styles.meta} mono`}>{plan.llm_label ? tr('no LLM')
        : `${plan.model} · ${Number(plan.latency_s || 0).toFixed(1)} s · ${tr('{n} try', { n: plan.attempts })}`}</span>}>
      <div className={styles.wrap}>
        <blockquote className={styles.instruction}>{tr('“{text}”', { text: trb(plan.instruction) })}</blockquote>
        {plan.understood && <p className={styles.understood}><Icon name="brain" size={14} /> {trb(plan.understood)}</p>}

        {plan.flyable ? (
          <ol className={styles.steps}>
            <li className={styles.auto}><span className={styles.num}>↑</span><div><strong>{tr('Take off')}</strong><small>{tr('automatic, about 0.8 m')}</small></div></li>
            {steps.map((s, i) => (
              <li key={i}>
                <span className={styles.num}>{i + 1}</span>
                <div>
                  <strong><Icon name={SKILL_ICON[s.skill] || 'flight'} size={14} /> {s.skill}</strong>
                  <Params params={s.params} />
                  {s.why && <small>{trb(s.why)}</small>}
                </div>
              </li>
            ))}
            <li className={styles.auto}><span className={styles.num}>↓</span><div><strong>{tr('Land')}</strong><small>{tr('automatic')}</small></div></li>
          </ol>
        ) : (
          <div className={styles.refused}>
            <Icon name="warn" size={18} />
            <div>
              <strong>{plan.ok ? tr('The model says this cannot be done') : tr('No usable plan')}</strong>
              <p>{plan.cannot_do || (plan.errors || []).map(trb).join('; ') || tr('The reply did not pass the checks.')}</p>
            </div>
          </div>
        )}

        <div className={styles.facts}>
          {plan.est_duration_s != null && <span>{tr('≈ {s} s in the air', { s: Math.round(plan.est_duration_s) })}</span>}
          {plan.targets?.length > 0 && <span>{tr('looks for: {what}', { what: plan.targets.map(objName).join(', ') })}</span>}
          {plan.watches?.length > 0 && <span>{tr('also watches for: {what}', { what: plan.watches.map(objName).join(', ') })}</span>}
          {plan.note && <span className={styles.warnText}>{trb(plan.note)}</span>}
        </div>
        {(plan.warnings || []).map((w) => <p key={w} className={styles.warning}><Icon name="warn" size={14} /> {trb(w)}</p>)}

        {waiting && (
          <div className={styles.actions}>
            <Button variant="danger" icon="x" onClick={() => reject(plan.id)}>{tr('Reject')}</Button>
            <Button variant="ok" size="lg" icon="check" disabled={!plan.flyable} onClick={() => approve(plan.id)}>
              {tr('Approve & fly')}
            </Button>
          </div>
        )}
        {waiting && plan.flyable && (
          <p className={styles.fine}>{tr('Approving runs exactly these steps through the flight stack, which checks them again and enforces every safety limit.')}</p>
        )}
      </div>
    </Panel>
  )
}
