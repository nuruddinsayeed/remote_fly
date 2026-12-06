import { useState } from 'react'
import Button from '../../common/Button'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import FrameDiagram from '../FrameDiagram'
import ParamField, { ParamBits } from '../ParamField'
import { MAX_OUTPUTS } from '../motors'
import styles from '../Config.module.css'

// MOT_PWM_TYPE values that are DShot. ArduPilot applies the reversal with
//   hal.rcout->set_reversed_mask(channel_reversed_mask & digital_mask)
// (AP_BLHeli.cpp), so on an analogue PWM or brushed output the mask is
// masked away and setting it does nothing at all.
const DSHOT = { 4: 'DShot150', 5: 'DShot300', 6: 'DShot600', 7: 'DShot1200' }

const CH_BITS = Object.fromEntries(
  Array.from({ length: MAX_OUTPUTS }, (_, i) => [i, `Channel ${i + 1}`]))

/**
 * Motor direction.
 *
 * Yes, ArduPilot can do what Betaflight does: SERVO_BLH_RVMASK is a bitmask of
 * output channels whose ESCs should run backwards, and the firmware sends the
 * reverse command over DShot at startup. No ESC configurator, no swapping two
 * of the three motor wires. The catch is that it is a *startup* command, so the
 * board has to be rebooted for a change to reach the ESC, and it only works on
 * DShot — the mask is ANDed with the digital outputs.
 *
 * The bits are output channels, not motor numbers, and on this aircraft those
 * are not the same thing (that is what SERVOn_FUNCTION decides). So the rows
 * here are motors, each one resolved to the channel that currently drives it,
 * and the raw mask is kept alongside for anyone who wants to see it.
 *
 * ESC passthrough is the fallback for ESCs that are not on DShot: it bridges
 * the ESCs to a configurator over USB so direction can be set in the ESC
 * itself instead.
 */
export default function MotorDirection({ form, layout, outs, motors, cls, type,
                                         onSpin, spinning, canSpin }) {
  const [guided, setGuided] = useState(false)
  const mask = 'SERVO_BLH_RVMASK'
  const hasMask = form.has(mask)
  const pwm = Math.round(form.value('MOT_PWM_TYPE', 0))
  // a board that does not report MOT_PWM_TYPE at all is not evidence of
  // anything: say nothing rather than warn about a protocol we cannot see
  const knowPwm = form.has('MOT_PWM_TYPE')
  const isDshot = !knowPwm || pwm in DSHOT
  const rows = [...(layout || [])].sort((a, b) => a.m - b.m)

  // which motors are currently set to run backwards, by motor number rather
  // than by the output channel the mask is really indexed on
  const bitOf = (m) => (outs.get(m) ? outs.get(m) - 1 : null)
  const isRev = (m) => { const b = bitOf(m); return b === null ? false : form.bit(mask, b) }
  const flip = (m) => { const b = bitOf(m); if (b !== null) form.setBit(mask, b, !form.bit(mask, b)) }
  const revSet = new Set(rows.filter((m) => isRev(m.m)).map((m) => m.m))
  const anyStaged = form.changed(mask)

  return (
    <>
      <Panel title="Motor direction" icon="refresh"
        actions={hasMask ? <span className={`${styles.pname} mono`}>{form.resolve(mask)}</span> : null}>
        <p className={styles.sectionHint}>
          A motor turning the wrong way is the other classic reason an aircraft
          flips on takeoff. ArduPilot can reverse one without touching the
          wiring: it sends the reverse command to the ESC over DShot at
          startup. Tick the motors that spin the wrong way, write the change,
          then <strong>reboot the flight controller</strong> — the command only
          goes out at boot, so nothing changes until it does.
        </p>

        {!hasMask && (
          <p className={styles.note}><Icon name="warn" size={14} />
            <span className="mono">SERVO_BLH_RVMASK</span> is not in the
            parameter table, so this firmware has no DShot ESC support built
            in. Use ESC passthrough below and set the direction in the ESC.
          </p>
        )}

        {hasMask && !isDshot && (
          <p className={styles.quietWarn}>
            <Icon name="warn" size={14} />
            <span>
              <span className="mono">MOT_PWM_TYPE</span> is {pwm}, which is not
              DShot. ArduPilot masks the reversal down to the digital outputs,
              so ticking a motor here would have no effect. Either set the ESC
              protocol to DShot600 on the ESC protocol panel above, or use ESC
              passthrough below.
            </span>
          </p>
        )}

        {hasMask && (
          <>
            <div className={styles.dirBar}>
              <Button icon={guided ? 'check' : 'setup'}
                variant={guided ? 'primary' : 'secondary'}
                disabled={!rows.length}
                onClick={() => setGuided(!guided)}>
                {guided ? 'Done' : 'Guided reverse'}
              </Button>
              <span className={styles.muted}>
                {guided
                  ? 'Click a motor on the diagram to flip it. The arrow shows which way it will turn.'
                  : 'Or pick the motors off the frame diagram instead of the table.'}
              </span>
            </div>

            {guided && (
              <div className={styles.guidedRev}>
                <FrameDiagram frameClass={cls} frameType={type} size={260}
                  reversed={revSet} onPick={flip} spinning={spinning} />
                <div className={styles.guidedSide}>
                  <p className={styles.sectionHint}>
                    Spin a motor, watch which way the bell turns, and click it
                    here if it is wrong. The arrows redraw as you go, so the
                    diagram always shows what the aircraft will actually do
                    once this is written and the board has restarted.
                  </p>
                  <ul className={styles.guidedList}>
                    {rows.map((m) => (
                      <li key={m.m} className={isRev(m.m) ? styles.guidedOn : ''}>
                        <button type="button" onClick={() => flip(m.m)}
                          disabled={bitOf(m.m) === null}>
                          <span className={styles.dirMotor}>Motor {m.m}</span>
                          <span className="mono">
                            {m.dir === 'NONE' ? '—'
                              : isRev(m.m) ? (m.dir === 'CW' ? 'CCW' : 'CW') : m.dir}
                          </span>
                          {isRev(m.m) && <span className={styles.revTag}>reversed</span>}
                        </button>
                        {onSpin && (
                          <Button size="sm" variant={spinning === m.m ? 'primary' : 'ghost'}
                            icon="power" disabled={!canSpin}
                            aria-label={`Spin motor ${m.m} from the diagram`}
                            onClick={() => onSpin(m.order, m.m)}>Spin</Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {anyStaged && (
              <p className={styles.rebootNote}>
                <Icon name="refresh" size={15} />
                <span>
                  Once this is written, <strong>reboot the flight
                  controller</strong> — the reverse command is only sent to the
                  ESCs at startup, so until then the motors keep turning the
                  way they do now. The REBOOT button is in the top bar.
                </span>
              </p>
            )}

            <div className={styles.dirTable}>
              <div className={styles.dirHead}>
                <span>Motor</span><span>Output</span><span>Frame wants</span>
                <span>Reversed</span><span />
              </div>
              {rows.map((m) => {
                const ch = outs.get(m.m)
                const bit = ch ? ch - 1 : null
                const on = bit === null ? false : form.bit(mask, bit)
                const want = m.dir === 'NONE' ? '—' : m.dir
                const actual = m.dir === 'NONE' ? '—'
                  : on ? (m.dir === 'CW' ? 'CCW' : 'CW') : m.dir
                return (
                  <div key={m.m} className={`${styles.dirRow} ${on ? styles.dirOn : ''}`}>
                    <span className={styles.dirMotor}>Motor {m.m}</span>
                    <span className="mono">{ch ? `CH${ch}` : 'unassigned'}</span>
                    <span className={styles.dirWant}>
                      {want}
                      {actual !== want && (
                        <span className={styles.dirNow}>
                          <Icon name="arrow" size={11} /> {actual}
                        </span>
                      )}
                    </span>
                    <span className={styles.dirBox}>
                      <input type="checkbox" checked={on} disabled={bit === null}
                        aria-label={`Reverse motor ${m.m}`}
                        onChange={(e) => form.setBit(mask, bit, e.target.checked)} />
                    </span>
                    <span>
                      {onSpin && (
                        // the visible word is "Spin" on every row, so each one
                        // carries the motor it spins as its accessible name
                        <Button size="sm" variant={spinning === m.m ? 'primary' : 'ghost'}
                          icon="power" disabled={!canSpin}
                          aria-label={`Spin motor ${m.m}`}
                          onClick={() => onSpin(m.order, m.m)}>Spin</Button>
                      )}
                    </span>
                  </div>
                )
              })}
              {!rows.length && (
                <p className={styles.muted}>
                  Pick a frame on the Frame page first — the motor list comes
                  from it.
                </p>
              )}
            </div>
            <p className={styles.muted}>
              “Frame wants” is the direction ArduPilot's layout expects for that
              position; an arrow shows where a tick would leave it. The bits are
              output channels, so a motor has to be assigned to a channel on the
              Motor outputs panel before it can be reversed.
            </p>
            <ParamBits form={form} name={mask} label="Reversed channels (raw mask)"
              bits={CH_BITS} collapsible
              hint="The same setting as the rows above, by output channel. Reboot required." />
          </>
        )}
      </Panel>

      <Panel title="ESC passthrough" icon="link"
        actions={<span className={`${styles.pname} mono`}>SERVO_BLH_*</span>}>
        <p className={styles.sectionHint}>
          The other way to fix a direction: hand the ESCs through to a
          configurator — BLHeliSuite, ESC Configurator, AM32 — over the USB
          link, and set the direction in the ESC itself, where it survives
          without any flight-controller parameter. Use this when the ESCs are
          not on DShot, or when you want to change anything else in them.
        </p>
        <div className={styles.warnBox}>
          <Icon name="warn" size={18} />
          <div>
            <strong>Propellers off, and the flight controller cannot fly while
            passthrough is on.</strong>
            <p className={styles.muted}>
              The ESCs need battery power for the configurator to reach them,
              and the autopilot hands the signal wires over for as long as
              passthrough is enabled. Turn it off and reboot before flying.
            </p>
          </div>
        </div>
        <div className={styles.grid}>
          {form.has('SERVO_BLH_AUTO') && (
            <ParamField form={form} name="SERVO_BLH_AUTO" label="Passthrough on all motors"
              options={[{ value: '0', label: '0: Off' }, { value: '1', label: '1: On' }]}
              hint="Enables passthrough on every multicopter motor output at once. This is the switch to use unless you need one specific channel." />
          )}
          {form.has('SERVO_BLH_PORT') && (
            <ParamField form={form} name="SERVO_BLH_PORT" label="Passthrough port"
              hint="Which MAVLink link carries the passthrough. The USB connection is the normal choice — not the radio." />
          )}
        </div>
        {form.has('SERVO_BLH_MASK') && (
          <ParamBits form={form} name="SERVO_BLH_MASK" label="Passthrough channels"
            bits={CH_BITS} collapsible
            hint="Specific output channels, for when the automatic switch above is not what you want." />
        )}
        {!form.has('SERVO_BLH_AUTO') && !form.has('SERVO_BLH_MASK') && (
          <p className={styles.note}><Icon name="warn" size={14} />
            No <span className="mono">SERVO_BLH_*</span> parameters in the
            table. Read the parameters first; if they are still missing, this
            firmware was built without BLHeli passthrough.
          </p>
        )}
      </Panel>
    </>
  )
}
