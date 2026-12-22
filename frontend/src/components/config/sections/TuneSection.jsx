import { useState } from 'react'
import Button from '../../common/Button'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import { Input, Select } from '../../common/Field'
import ParamField from '../ParamField'
import { fmtValue } from '../../params/paramlib'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'

/**
 * A starting tune from the propeller size, as ArduPilot's own tuning guide
 * sets it out: the rate gains scale with the propeller, because a small
 * propeller changes thrust faster than a large one and needs less gain to
 * follow the same demand. The filters follow from the same place.
 *
 * This is a starting point for a first hover, not a tune. It is what
 * ArduPilot calls the initial parameter set; the aircraft still has to be
 * flown and, ideally, run through AUTOTUNE.
 */
export function initialTune(propIn, cells, chem) {
  const d = Math.max(1, Math.min(30, Number(propIn) || 5))
  // ArduPilot's initial-tune relation: gains fall roughly with propeller size
  const rateP = Math.max(0.03, Math.min(0.35, 0.288 * Math.pow(d, -0.57)))
  const rateD = Math.max(0.0005, Math.min(0.02, 0.0144 * Math.pow(d, -0.57)))
  const gyroFilt = Math.max(10, Math.min(120, Math.round(1600 / d)))
  const accelFilt = Math.max(5, Math.min(40, Math.round(gyroFilt / 2)))
  const n = Math.max(1, Math.min(14, Math.round(Number(cells) || 4)))
  const perCell = chem === 'liion' ? [4.1, 3.0] : chem === 'lihv' ? [4.35, 3.3] : [4.2, 3.3]
  const round = (x, p) => Number(x.toFixed(p))
  return {
    ATC_RAT_RLL_P: round(rateP, 4), ATC_RAT_RLL_I: round(rateP, 4), ATC_RAT_RLL_D: round(rateD, 5),
    ATC_RAT_PIT_P: round(rateP, 4), ATC_RAT_PIT_I: round(rateP, 4), ATC_RAT_PIT_D: round(rateD, 5),
    ATC_RAT_YAW_P: round(rateP * 2, 4), ATC_RAT_YAW_I: round(rateP * 0.2, 4),
    INS_GYRO_FILTER: gyroFilt, INS_ACCEL_FILTER: accelFilt,
    MOT_BAT_VOLT_MAX: round(n * perCell[0], 2),
    MOT_BAT_VOLT_MIN: round(n * perCell[1], 2),
    BATT_LOW_VOLT: round(n * (perCell[1] + 0.2), 2),
    BATT_CRT_VOLT: round(n * perCell[1], 2),
  }
}

export default function TuneSection({ form, notify }) {
  const [prop, setProp] = useState('')
  const [cells, setCells] = useState('4')
  const [chem, setChem] = useState('lipo')
  const [preview, setPreview] = useState(null)

  const calculate = () => {
    const d = Number(prop)
    if (!Number.isFinite(d) || d <= 0) {
      notify(tr('Enter the propeller diameter in inches.'), 'error', 6000)
      return
    }
    const t = initialTune(d, cells, chem)
    setPreview(Object.entries(t).filter(([k]) => form.has(k)))
  }

  const apply = () => {
    form.setMany(Object.fromEntries(preview))
    notify(tr('{length} parameters staged. Review and write them below.', { length: preview.length }), 'warn', 9000)
    setPreview(null)
  }

  return (
    <>
      <Panel title={tr('Starting tune')} icon="bolt">
        <p className={styles.sectionHint}>
          {tr("A first set of gains from the propeller size and the battery, the way ArduPilot's tuning guide derives them. It is what to fly the first hover on — not a tune. Fly it, then let AUTOTUNE do the rest.")}
        </p>
        <div className={styles.calcRow}>
          <label className={styles.inlineField}>
            <span>{tr('Propeller size')}</span>
            <span className={styles.control}>
              <Input value={prop} inputMode="decimal" placeholder="e.g. 3.5"
                onChange={(e) => setProp(e.target.value)} style={{ width: 90 }} />
              <span className={styles.unit}>{tr('inches')}</span>
            </span>
          </label>
          <label className={styles.inlineField}>
            <span>{tr('Battery cells')}</span>
            <Select value={cells} onChange={(e) => setCells(e.target.value)}
              options={[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => ({ value: String(n), label: `${n}S` }))} />
          </label>
          <label className={styles.inlineField}>
            <span>{tr('Chemistry')}</span>
            <Select value={chem} onChange={(e) => setChem(e.target.value)}
              options={[
                { value: 'lipo', label: 'LiPo (4.2 / 3.3 V)' },
                { value: 'lihv', label: 'LiHV (4.35 / 3.3 V)' },
                { value: 'liion', label: 'Li-ion (4.1 / 3.0 V)' },
              ]} />
          </label>
          <Button variant="primary" icon="refresh" onClick={calculate}>{tr('Calculate')}</Button>
        </div>

        {preview && (
          <div className={styles.preview}>
            <p className={styles.previewHead}>
              <Icon name="warn" size={14} />
              {tr('{length} parameters would change. Nothing is staged until you apply them.', { length: preview.length })}
            </p>
            <ul className={styles.previewList}>
              {preview.map(([k, v]) => (
                <li key={k}>
                  <span className="mono">{k}</span>
                  <span className={`${styles.diffSmall} mono`}>
                    {fmtValue(form.onDrone(k), form.param(k)?.type)}
                    <Icon name="arrow" size={11} />
                    <strong>{fmtValue(v, form.param(k)?.type)}</strong>
                  </span>
                </li>
              ))}
            </ul>
            <div className={styles.wizRow}>
              <Button variant="primary" icon="check" onClick={apply}>{tr('Stage these')}</Button>
              <Button variant="ghost" onClick={() => setPreview(null)}>{tr('Discard')}</Button>
            </div>
          </div>
        )}
      </Panel>

      <Panel title={tr('Rate controllers')} icon="sliders">
        <p className={styles.sectionHint}>
          {tr('The inner loop: how hard the aircraft works to hold the rotation rate it has been asked for.')}
        </p>
        <div className={styles.grid}>
          {['ATC_RAT_RLL_P', 'ATC_RAT_RLL_I', 'ATC_RAT_RLL_D',
            'ATC_RAT_PIT_P', 'ATC_RAT_PIT_I', 'ATC_RAT_PIT_D',
            'ATC_RAT_YAW_P', 'ATC_RAT_YAW_I', 'ATC_RAT_YAW_D'].map((n) => (
            <ParamField key={n} form={form} name={n}
              label={{ RLL: tr('Roll'), PIT: tr('Pitch'), YAW: tr('Yaw') }[n.slice(8, 11)] + ' ' + n.slice(-1)} />
          ))}
        </div>
      </Panel>

      <Panel title={tr('Angle, height and filters')} icon="setup">
        {/* Names are the 4.6 spellings; on 4.7 they resolve to PSC_D_* and
            PSC_NE_* automatically, and the field shows whichever the aircraft
            actually has. See components/config/paramNames.js. */}
        <div className={styles.grid}>
          {[['ATC_ANG_RLL_P', tr('Roll angle gain')],
            ['ATC_ANG_PIT_P', tr('Pitch angle gain')],
            ['ATC_ANG_YAW_P', tr('Yaw angle gain')],
            ['PSC_POSZ_P', tr('Height position gain')],
            ['PSC_VELZ_P', tr('Climb rate gain')],
            ['PSC_ACCZ_P', tr('Vertical accel P')],
            ['PSC_ACCZ_I', tr('Vertical accel I')],
            ['PSC_POSXY_P', tr('Horizontal position gain')],
            ['PSC_VELXY_P', tr('Horizontal velocity P')],
            ['PSC_VELXY_I', tr('Horizontal velocity I')],
            ['PSC_VELXY_D', tr('Horizontal velocity D')],
            ['INS_GYRO_FILTER', tr('Gyro low-pass')],
            ['INS_ACCEL_FILTER', tr('Accel low-pass')],
            ['MOT_THST_HOVER', tr('Hover throttle')]].map(([n, l]) => (
            <ParamField key={n} form={form} name={n} label={l} />
          ))}
        </div>
      </Panel>
    </>
  )
}
