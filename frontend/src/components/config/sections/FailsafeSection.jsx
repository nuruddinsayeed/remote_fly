import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import ParamField, { ParamBits } from '../ParamField'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'

const opt = (pairs) => pairs.map(([v, l]) => ({ value: String(v), label: `${v}: ${l}` }))

const BATT_ACTION = opt([[0, 'None'], [1, 'Land'], [2, 'RTL'],
  [3, 'SmartRTL, else RTL'], [4, 'SmartRTL, else Land'], [5, 'Terminate'],
  [6, 'Auto DO_LAND_START, else RTL']])
const THR_FS = opt([[0, 'Disabled'], [1, 'Always RTL'],
  [2, 'Continue mission in AUTO, else RTL'], [3, 'Always Land'],
  [4, 'SmartRTL, else RTL'], [5, 'SmartRTL, else Land'], [6, 'Brake, else Land']])
const GCS_FS = opt([[0, 'Disabled'], [1, 'RTL'], [2, 'Continue mission in AUTO'],
  [3, 'SmartRTL, else RTL'], [4, 'SmartRTL, else Land'], [5, 'Land'], [6, 'Brake, else Land']])
const EKF_FS = opt([[0, 'Disabled'], [1, 'Land'], [2, 'Land even in Stabilize'], [3, 'Switch to AltHold']])
const FS_OPTION_BITS = {
  0: 'Continue in AUTO on RC failsafe', 1: 'Continue in AUTO on GCS failsafe',
  2: 'Continue in GUIDED on RC failsafe', 3: 'Continue landing on any failsafe',
  4: 'Continue in pilot modes on GCS failsafe', 5: 'Release gripper',
}

// What the aircraft does when something goes wrong. On this airframe the
// radio is the primary safety device, so the radio failsafe matters more than
// anything else on this page.
export default function FailsafeSection({ form }) {
  return (
    <>
      <Panel title={tr('Radio and ground station')} icon="radio">
        <p className={styles.note}>
          <Icon name="warn" size={14} />
          {tr('The radio is the primary safety device on this aircraft. Whatever else is set here, the transmitter has to be able to take it back.')}
        </p>
        <div className={styles.grid}>
          <ParamField form={form} name="FS_THR_ENABLE" label={tr('On radio loss')} options={THR_FS} />
          <ParamField form={form} name="FS_THR_VALUE" label={tr('Throttle PWM counting as lost')} />
          <ParamField form={form} name="FS_GCS_ENABLE" label={tr('On ground-station loss')} options={GCS_FS}
            hint={tr('The dashboard sends a heartbeat every second, so this is what happens if the laptop or its WiFi dies.')} />
          <ParamField form={form} name="FS_EKF_ACTION" label={tr('On a bad estimate')} options={EKF_FS} />
          <ParamField form={form} name="FS_EKF_THRESH" label={tr('How bad counts as bad')} />
          <ParamField form={form} name="FS_CRASH_CHECK" label={tr('Disarm on a crash')} />
        </div>
        {form.has('FS_OPTIONS') && (
          <ParamBits form={form} name="FS_OPTIONS" label={tr('Failsafe options')} bits={FS_OPTION_BITS} />
        )}
      </Panel>

      <Panel title={tr('Battery')} icon="battery">
        <div className={styles.grid}>
          <ParamField form={form} name="BATT_MONITOR" label={tr('Battery monitor')} />
          <ParamField form={form} name="BATT_CAPACITY" label={tr('Capacity')} />
          <ParamField form={form} name="BATT_VOLT_MULT" label={tr('Voltage multiplier')} />
          <ParamField form={form} name="BATT_AMP_PERVLT" label={tr('Amps per volt')} />
          <ParamField form={form} name="BATT_LOW_VOLT" label={tr('Low voltage')} />
          <ParamField form={form} name="BATT_FS_LOW_ACT" label={tr('On low battery')} options={BATT_ACTION} />
          <ParamField form={form} name="BATT_CRT_VOLT" label={tr('Critical voltage')} />
          <ParamField form={form} name="BATT_FS_CRT_ACT" label={tr('On critical battery')} options={BATT_ACTION} />
          <ParamField form={form} name="BATT_LOW_MAH" label={tr('Low capacity')} />
        </div>
      </Panel>

      <Panel title={tr('Return to launch')} icon="home">
        <div className={styles.grid}>
          <ParamField form={form} name="RTL_ALT" label={tr('RTL altitude')} />
          <ParamField form={form} name="RTL_ALT_FINAL" label={tr('Final altitude')} />
          <ParamField form={form} name="RTL_LOIT_TIME" label={tr('Pause before descending')} />
          <ParamField form={form} name="RTL_SPEED" label={tr('RTL speed')} />
          <ParamField form={form} name="RTL_ALT_TYPE" label={tr('Altitude reference')} />
        </div>
      </Panel>

      <Panel title={tr('Fence and arming')} icon="shield">
        <p className={styles.sectionHint}>
          {tr('The fence is what stops this aircraft leaving the room, and the arming checks are what stop it taking off with a known problem.')}
        </p>
        <div className={styles.grid}>
          <ParamField form={form} name="FENCE_ENABLE" label={tr('Fence enabled')} />
          <ParamField form={form} name="FENCE_ACTION" label={tr('On reaching the fence')} />
          <ParamField form={form} name="FENCE_ALT_MAX" label={tr('Ceiling')} />
          <ParamField form={form} name="FENCE_RADIUS" label={tr('Radius')} />
          <ParamField form={form} name="FENCE_MARGIN" label={tr('Margin')} />
          <ParamField form={form} name="DISARM_DELAY" label={tr('Auto-disarm after')} />
        </div>
        {form.has('FENCE_TYPE') && (
          <ParamBits form={form} name="FENCE_TYPE" label={tr('Which fences')}
            bits={{ 0: tr('Maximum altitude'), 1: tr('Circle'), 2: 'Polygon', 3: tr('Minimum altitude') }} />
        )}
        {form.has('ARMING_CHECK') && (
          <ParamBits form={form} name="ARMING_CHECK" label={tr('Pre-arm checks')}
            hint={tr('Bit 0 runs all of them. Clearing bits lets the aircraft arm with a known problem.')} />
        )}
      </Panel>
    </>
  )
}
