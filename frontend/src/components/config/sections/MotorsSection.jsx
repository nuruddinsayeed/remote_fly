import { useCallback, useState } from 'react'
import { api } from '../../../api/client'
import Button from '../../common/Button'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import { Select } from '../../common/Field'
import FrameDiagram from '../FrameDiagram'
import MotorDirection from './MotorDirection'
import ParamField, { ParamBits } from '../ParamField'
import { layoutFor } from '../frames'
import { MAX_OUTPUTS, currentOutputs, expectedMotor, mappingFromRun, motorFunction, motorOfFunction, testOrder } from '../motors'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'
import { trx } from '../../../i18n/rich'

const FN_OPTIONS = (motors) => [
  { value: '0', label: tr('0: Disabled') },
  ...Array.from({ length: Math.max(motors, 8) }, (_, i) => i + 1).map((m) => ({
    value: String(motorFunction(m)), label: `${motorFunction(m)}: Motor${m}`,
  })),
]

// Motors: what protocol the ESCs speak, which output drives which motor, and
// a way to find out whether that is actually true.
export default function MotorsSection({ form, telemetry, notify }) {
  const cls = form.value('FRAME_CLASS', 1)
  const type = form.value('FRAME_TYPE', 1)
  const layout = layoutFor(cls, type)
  const motors = layout ? layout.length : 4
  const outs = currentOutputs(form)
  const live = telemetry?.servo?.outputs || []
  const armed = !!telemetry?.armed

  const [propsOff, setPropsOff] = useState(false)
  const [spinning, setSpinning] = useState(null)
  const [throttle, setThrottle] = useState(8)
  const [secs, setSecs] = useState(3)
  const [wizard, setWizard] = useState(null)   // { step, obs: [] }

  // ArduPilot arms the motors for the length of a test and disarms afterwards.
  // The backend records that a test was asked for, so this page can tell its
  // own bench test apart from an aircraft that has armed to fly.
  const testing = !!telemetry?.motor_test?.active

  const spin = useCallback(async (seq, mark) => {
    try {
      await api.motorTest({ seq, throttle_pct: throttle, timeout_s: secs, props_off: true })
      setSpinning(mark ?? expectedMotor(layout, seq))
      setTimeout(() => setSpinning(null), secs * 1000 + 300)
    } catch (e) {
      notify(e.message, 'error', 10000)
    }
  }, [throttle, secs, layout, notify])

  const stop = async () => {
    try { await api.motorTestStop() } catch { /* nothing to stop */ }
    setSpinning(null)
  }

  // ── guided mapping
  const orders = testOrder(layout)
  const startWizard = () => setWizard({ step: 0, obs: [] })
  const wizardSpin = () => spin(orders[wizard.step], null)
  const wizardPick = (clicked) => {
    const obs = [...wizard.obs, { seq: orders[wizard.step], clicked }]
    if (wizard.step + 1 < orders.length) {
      setWizard({ step: wizard.step + 1, obs })
      return
    }
    const { changes, problems, complete } = mappingFromRun(layout, outs, obs)
    setWizard(null)
    if (!complete) {
      notify(tr('Mapping not applied: {v}. Run it again.', { v: problems.map(([text, vars]) => tr(text, vars)).join('; ') }), 'error', 14000)
      return
    }
    const real = Object.entries(changes).filter(([k, v]) => form.value(k, -1) !== v)
    if (!real.length) {
      notify(tr('The outputs already match the wiring. Nothing to change.'), 'ok', 7000)
      return
    }
    form.setMany(Object.fromEntries(real))
    notify(tr('{length} {length#output/outputs} staged. Review and write them below.', { length: real.length }), 'warn', 9000)
  }

  // Armed *by this test* is expected and must not hide the page: that was the
  // bug where pressing Spin made the controls vanish and told the operator to
  // disarm the thing the test had just armed.
  const gate = armed && !testing
    ? tr('The drone is armed. Disarm before testing motors.') : null

  return (
    <>
      <Panel title={tr('ESC protocol')} icon="bolt">
        <div className={styles.grid}>
          <ParamField form={form} name="MOT_PWM_TYPE" label={tr('ESC protocol')}
            hint={tr('DShot600 for most modern ESCs; DShot300 is the safer choice on long wires.')} />
          <ParamField form={form} name="MOT_SPIN_ARM" label={tr('Spin when armed')}
            hint={tr('Throttle the motors idle at once armed.')} />
          <ParamField form={form} name="MOT_SPIN_MIN" label={tr('Minimum in flight')} />
          <ParamField form={form} name="MOT_THST_EXPO" label={tr('Thrust curve')}
            hint={tr('Lower for small, fast propellers.')} />
        </div>
        {form.has('SERVO_BLH_BDMASK') && (
          <ParamBits form={form} name="SERVO_BLH_BDMASK" label={tr('Bidirectional DShot')}
            collapsible
            bits={Object.fromEntries(Array.from({ length: Math.max(motors, 8) },
              (_, i) => [i, tr('Channel {v}', { v: i + 1 })]))}
            hint={tr('ESC RPM back over the signal wire. It feeds the harmonic notch, which is the main cure for vibration reaching the estimator.')} />
        )}
      </Panel>

      <Panel title={tr('Motor outputs')} icon="sliders"
        actions={<span className={`${styles.pname} mono`}>SERVOn_FUNCTION</span>}>
        <p className={styles.sectionHint}>
          {tr('Which output channel drives which motor. ArduPilot numbers motors by the frame, not by the board — so this is the translation between the two, and getting it wrong is the classic reason an aircraft flips on takeoff.')}
        </p>
        <div className={styles.motorsRow}>
          <div className={styles.outTable}>
            <div className={styles.outHead}>
              <span>CH</span><span>{tr('Output')}</span><span>{tr('Function')}</span>
            </div>
            {Array.from({ length: MAX_OUTPUTS }, (_, i) => i + 1).map((ch) => {
              const name = `SERVO${ch}_FUNCTION`
              if (!form.has(name)) return null
              const fn = form.value(name, 0)
              const m = motorOfFunction(fn)
              const pwm = live[ch - 1]
              return (
                <div key={ch} className={`${styles.outRow} ${m ? styles.outOn : ''} ${form.changed(name) ? styles.staged : ''}`}>
                  <span className={`${styles.outCh} mono`}>{ch}</span>
                  <span className={styles.outVal}>
                    <span className={styles.outBar}>
                      <span style={{ width: `${Math.max(0, Math.min(100, ((pwm || 1000) - 1000) / 10))}%` }} />
                    </span>
                    <span className="mono">{pwm || '—'}</span>
                  </span>
                  <Select value={String(fn)} options={FN_OPTIONS(motors)}
                    onChange={(e) => form.set(name, e.target.value)} />
                </div>
              )
            })}
          </div>

          <div className={styles.motorsSide}>
            <FrameDiagram frameClass={cls} frameType={type} size={220}
              spinning={spinning} onPick={wizard ? wizardPick : null}
              highlight={wizard ? null : spinning} />
            <p className={styles.muted}>
              {tr("ArduPilot's layout for this frame. Motor numbers and directions as the firmware expects them.")}
            </p>
          </div>
        </div>
      </Panel>

      <Panel title={tr('Motor test')} icon="power" tone={propsOff ? undefined : 'warn'}>
        <div className={`${styles.warnBox} ${propsOff ? styles.warnDone : ''}`}>
          <Icon name="warn" size={18} />
          <div>
            <strong>{tr('Take every propeller off first.')}</strong>
            <p className={styles.muted}>
              {tr("A motor test arms the motors and turns off the throttle, GCS and estimator failsafes for as long as it runs. That is ArduPilot's own behaviour, not this dashboard's.")}
            </p>
          </div>
          <label className={styles.confirm}>
            <input type="checkbox" checked={propsOff}
              onChange={(e) => { setPropsOff(e.target.checked); if (!e.target.checked) setWizard(null) }} />
            {tr('Propellers are off')}
          </label>
        </div>

        {gate && <p className={styles.note}><Icon name="warn" size={14} /> {gate}</p>}

        {testing && (
          <p className={styles.testingNote}>
            <Icon name="power" size={15} />
            {tr('The motors are armed because the test is running — ArduPilot arms them for its duration and disarms when it ends. Stop ends it now.')}
          </p>
        )}

        {propsOff && !gate && (
          <>
            <div className={styles.testBar}>
              <label className={styles.inlineField}>
                <span>{tr('Throttle')}</span>
                <Select value={String(throttle)} onChange={(e) => setThrottle(Number(e.target.value))}
                  options={[5, 8, 10, 15, 20].map((v) => ({ value: String(v), label: `${v}%` }))} />
              </label>
              <label className={styles.inlineField}>
                <span>{tr('For')}</span>
                <Select value={String(secs)} onChange={(e) => setSecs(Number(e.target.value))}
                  options={[2, 3, 4, 6, 8].map((v) => ({ value: String(v), label: `${v} s` }))} />
              </label>
              <Button icon="stop" variant={testing ? 'danger' : 'ghost'} onClick={stop}>{tr('Stop')}</Button>
              {!wizard && (
                <Button icon="setup" variant="primary" onClick={startWizard}
                  disabled={!layout}>{tr('Guided mapping')}</Button>
              )}
            </div>

            {!wizard ? (
              <>
                <p className={styles.sectionHint}>
                  {tr('Spin one motor and watch which propeller turns. It should be the one the diagram numbers the same.')}
                </p>
                <div className={styles.motorBtns}>
                  {[...(layout || [])].sort((a, b) => a.order - b.order).map((m) => (
                    <Button key={m.m} size="sm" variant={spinning === m.m ? 'primary' : 'secondary'}
                      onClick={() => spin(m.order, m.m)}>
                      Motor {m.m}
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <div className={styles.wizard}>
                <div className={styles.wizStep}>
                  <span className={styles.wizNum}>{wizard.step + 1}/{orders.length}</span>
                  <p>
                    {trx('Spin, then <b>click the propeller that actually turned</b> on the diagram. If the wiring is already right it will be motor {v}.', { v: expectedMotor(layout, orders[wizard.step]) })}
                  </p>
                </div>
                <div className={styles.wizRow}>
                  <Button variant="primary" icon="power" onClick={wizardSpin}>{tr('Spin')}</Button>
                  <Button variant="ghost" onClick={() => { setWizard(null); stop() }}>{tr('Cancel')}</Button>
                </div>
                <FrameDiagram frameClass={cls} frameType={type} size={240}
                  spinning={spinning} onPick={wizardPick} />
                <p className={styles.muted}>
                  {tr('Nothing is written until the run finishes and you confirm the staged changes.')}
                </p>
              </div>
            )}
          </>
        )}
      </Panel>

      {/* after Motor test: reversing a direction is what the test tells you
          to do, and it is checked by spinning the motor again */}
      <MotorDirection form={form} layout={layout} outs={outs} motors={motors}
        cls={cls} type={type}
        onSpin={spin} spinning={spinning} canSpin={propsOff && !gate} />
    </>
  )
}
