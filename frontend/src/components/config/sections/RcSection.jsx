import { useEffect } from 'react'
import { api } from '../../../api/client'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import StatusPill from '../../common/StatusPill'
import ParamField from '../ParamField'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'
import { trx } from '../../../i18n/rich'

const MODES = [
  [0, 'STABILIZE'], [1, 'ACRO'], [2, 'ALT_HOLD'], [3, 'AUTO'], [4, 'GUIDED'],
  [5, 'LOITER'], [6, 'RTL'], [7, 'CIRCLE'], [9, 'LAND'], [11, 'DRIFT'],
  [13, 'SPORT'], [14, 'FLIP'], [15, 'AUTOTUNE'], [16, 'POSHOLD'],
  [17, 'BRAKE'], [18, 'THROW'], [19, 'AVOID_ADSB'], [20, 'GUIDED_NOGPS'],
  [21, 'SMART_RTL'], [22, 'FLOWHOLD'], [23, 'FOLLOW'], [24, 'ZIGZAG'],
  [25, 'SYSTEMID'], [26, 'AUTOROTATE'], [27, 'AUTO_RTL'], [28, 'TURTLE'],
].map(([v, l]) => ({ value: String(v), label: `${v}: ${l}` }))

// The six mode slots are chosen by one channel's PWM. ArduPilot's bands are
// fixed, so they are shown rather than configured.
const BANDS = ['≤1230', '1231–1360', '1361–1490', '1491–1620', '1621–1749', '≥1750']
const NAMED = { 1: 'Roll', 2: 'Pitch', 3: 'Throttle', 4: 'Yaw' }

export default function RcSection({ form, telemetry }) {
  // RC_CHANNELS is only streamed while this page is open: on an ELRS link it
  // is not worth the bandwidth the rest of the time.
  useEffect(() => {
    api.rcStream(true).catch(() => {})
    return () => { api.rcStream(false).catch(() => {}) }
  }, [])

  const rc = telemetry?.rc || {}
  const ch = rc.channels || []
  const fresh = rc.t && Date.now() / 1000 - rc.t < 3
  const modeCh = Math.round(form.value('FLTMODE_CH', 5))
  const modePwm = ch[modeCh - 1]
  const activeSlot = modePwm == null ? -1
    : modePwm <= 1230 ? 0 : modePwm <= 1360 ? 1 : modePwm <= 1490 ? 2
      : modePwm <= 1620 ? 3 : modePwm <= 1749 ? 4 : 5

  return (
    <>
      <Panel title={tr('RC channels')} icon="radio"
        actions={
          <>
            {rc.rssi != null && <StatusPill tone="live" label="RSSI" value={`${rc.rssi}%`} />}
            <StatusPill tone={fresh ? 'ok' : 'idle'} label={tr('Input')}
              value={fresh ? tr('LIVE') : tr('NO DATA')} pulse={fresh} />
          </>
        }>
        {!fresh && (
          <p className={styles.note}>
            <Icon name="warn" size={14} />
            {tr('No RC input. The transmitter has to be on and bound, and the flight controller has to be sending RC_CHANNELS.')}
          </p>
        )}
        <div className={styles.rcGrid}>
          {Array.from({ length: Math.min(16, rc.count || 16) }, (_, i) => i + 1).map((n) => {
            const v = ch[n - 1] || 0
            const pct = Math.max(0, Math.min(100, (v - 988) / (2012 - 988) * 100))
            return (
              <div key={n} className={styles.rcRow}>
                <span className={styles.rcName}>{NAMED[n] ? tr(NAMED[n]) : `CH${n}`}</span>
                <span className={styles.rcBar}><span style={{ width: `${pct}%` }} /></span>
                <span className={`${styles.rcVal} mono`}>{v || '—'}</span>
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel title={tr('Flight modes')} icon="mission"
        actions={<span className={`${styles.pname} mono`}>FLTMODE1-6, FLTMODE_CH</span>}>
        <div className={styles.grid}>
          <ParamField form={form} name="FLTMODE_CH" label={tr('Mode channel')}
            options={[5, 6, 7, 8].map((n) => ({ value: String(n), label: tr('Channel {n}', { n }) }))}
            hint={modePwm ? tr('now reading {modePwm}', { modePwm }) : undefined} />
        </div>
        <div className={styles.modeGrid}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={`${styles.modeCard} ${activeSlot === i - 1 ? styles.modeOn : ''}`}>
              <span className={styles.modeHead}>
                <span>{tr('Mode {i}', { i })}</span><span className={`${styles.muted} mono`}>{BANDS[i - 1]}</span>
              </span>
              <ParamField form={form} name={`FLTMODE${i}`} label=" " options={MODES} />
            </div>
          ))}
        </div>
      </Panel>

      <Panel title={tr('Channel functions')} icon="setup"
        actions={<span className={`${styles.pname} mono`}>RCn_OPTION</span>}>
        <p className={styles.sectionHint}>
          {trx("What each auxiliary switch does. The full option list comes from the firmware's own parameter definitions — press <em>Get descriptions</em> on the Params tab if these are plain numbers.")}
        </p>
        <div className={styles.grid}>
          {[5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
            <ParamField key={n} form={form} name={`RC${n}_OPTION`} label={`RC${n}`} />
          ))}
        </div>
      </Panel>
    </>
  )
}
