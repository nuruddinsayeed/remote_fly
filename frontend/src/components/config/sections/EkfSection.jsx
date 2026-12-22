import { useState } from 'react'
import Panel from '../../common/Panel'
import ParamField, { ParamBits } from '../ParamField'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'

// The EKF3 source options, exactly as the firmware defines them.
const POSXY = [[0, 'None'], [3, 'GPS'], [4, 'Beacon'], [6, 'ExternalNav']]
const VELXY = [[0, 'None'], [3, 'GPS'], [5, 'OpticalFlow'], [6, 'ExternalNav'], [7, 'WheelEncoder']]
const POSZ = [[0, 'None'], [1, 'Barometer'], [2, 'RangeFinder'], [3, 'GPS'], [4, 'Beacon'], [6, 'ExternalNav']]
const VELZ = [[0, 'None'], [3, 'GPS'], [4, 'Beacon'], [6, 'ExternalNav']]
const YAW = [[0, 'None'], [1, 'Compass'], [2, 'GPS'], [3, 'GPS with compass fallback'], [6, 'ExternalNav'], [8, 'GSF']]
const opt = (pairs) => pairs.map(([v, l]) => ({ value: String(v), label: `${v}: ${l}` }))

const ROWS = [
  ['POSXY', 'Horizontal position', POSXY],
  ['VELXY', 'Horizontal velocity', VELXY],
  ['POSZ', 'Height', POSZ],
  ['VELZ', 'Vertical velocity', VELZ],
  ['YAW', 'Heading', YAW],
]

// Three source sets, switchable in flight from an RC switch. Set 1 is what
// the aircraft normally flies on.
export default function EkfSection({ form }) {
  const [set, setSet] = useState(1)

  return (
    <>
      <Panel title={tr('Estimator sources')} icon="compass"
        actions={
          <div className={styles.setTabs}>
            {[1, 2, 3].map((n) => (
              <button key={n} type="button"
                className={`${styles.setTab} ${set === n ? styles.setTabOn : ''}`}
                onClick={() => setSet(n)}>EK3_SRC{n}</button>
            ))}
          </div>
        }>
        <p className={styles.sectionHint}>
          {tr('Where EKF3 takes each piece of its estimate from. Source set 1 is what the aircraft flies on; sets 2 and 3 are alternatives an RC switch can select mid-flight. Indoors this aircraft flies set 1 on optical flow and the rangefinder, with no GPS at all.')}
        </p>
        <div className={styles.grid}>
          {ROWS.map(([key, label, options]) => (
            <ParamField key={key} form={form} name={`EK3_SRC${set}_${key}`}
              label={tr(label)} options={opt(options)} />
          ))}
        </div>
      </Panel>

      <Panel title={tr('Estimator options')} icon="setup">
        <div className={styles.grid}>
          <ParamField form={form} name="AHRS_EKF_TYPE" label={tr('Estimator')} />
          <ParamField form={form} name="EK3_ENABLE" label={tr('EKF3 enabled')} />
          <ParamField form={form} name="EK3_IMU_MASK" label={tr('IMUs used')} />
          <ParamField form={form} name="EK3_FLOW_USE" label={tr('Optical flow used for')} />
          <ParamField form={form} name="EK3_RNG_USE_HGT" label={tr('Rangefinder as height below')} />
          <ParamField form={form} name="EK3_ABIAS_P_NSE" label={tr('Accel bias learning rate')}
            hint={tr('How fast the estimator may learn that an accelerometer reads light. Too slow and vibration is integrated as real motion.')} />
        </div>
        {form.has('EK3_SRC_OPTIONS') && (
          <ParamBits form={form} name="EK3_SRC_OPTIONS" label={tr('Source options')}
            bits={{ 0: tr('Fuse all velocities') }} />
        )}
        {form.has('EK3_GPS_CHECK') && (
          <ParamBits form={form} name="EK3_GPS_CHECK" label={tr('GPS checks before use')}
            hint={tr('All bits clear means fly without GPS, which is the indoor configuration.')} />
        )}
      </Panel>

      <Panel title={tr('Noise and gates')} icon="sliders">
        <p className={styles.sectionHint}>
          {tr('How much the estimator trusts each measurement, and how far from its own prediction a reading may sit before it is thrown away.')}
        </p>
        <div className={styles.grid}>
          {[['EK3_FLOW_M_NSE', tr('Flow noise')], ['EK3_FLOW_I_GATE', tr('Flow gate')],
            ['EK3_FLOW_DELAY', tr('Flow delay')], ['EK3_RNG_M_NSE', tr('Rangefinder noise')],
            ['EK3_RNG_I_GATE', tr('Rangefinder gate')], ['EK3_RNG_USE_SPD', tr('Rangefinder speed limit')],
            ['EK3_ACC_P_NSE', tr('Accelerometer noise')], ['EK3_GYRO_P_NSE', tr('Gyro noise')],
            ['EK3_ALT_M_NSE', tr('Barometer noise')]].map(([n, l]) => (
            <ParamField key={n} form={form} name={n} label={l} />
          ))}
        </div>
      </Panel>
    </>
  )
}
