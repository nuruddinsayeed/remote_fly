import { useEffect, useMemo, useState } from 'react'
import { api } from '../../api/client'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import { Input, Select } from '../common/Field'
import { MODE, OPT, centresAt, compositeNotches, harmonicList, notchPrefix } from '../../lib/notch'
import styles from './Filter.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { trb } from '../../i18n/backend'

const HARMONICS = Array.from({ length: 16 }, (_, i) => i + 1)
const OPTS = [
  [OPT.DOUBLE, 'Double notch'], [OPT.DYNAMIC_HARMONIC, 'Multi-Source'],
  [OPT.LOOP_RATE, 'Update at loop rate'], [OPT.ALL_IMUS, 'EnableOnAllIMUs'],
  [OPT.TRIPLE, 'Triple notch'], [OPT.LOW_AS_MIN, 'Use min freq on RPM source failure'],
  [OPT.QUINTUPLE, 'Quintuple notch'],
]
const NUM = [
  ['freq', 'FREQ', 'Hz', 'Centre frequency, or the reference for a tracking mode'],
  ['bw', 'BW', 'Hz', 'Bandwidth. Half the centre frequency is the usual starting point'],
  ['att', 'ATT', 'dB', 'Attenuation. Past about 40 dB the notch gets sharp enough to add delay'],
  ['ref', 'REF', '', 'Throttle at hover, for throttle tracking'],
  ['fmRat', 'FM_RAT', '', 'Lowest fraction of the centre frequency the notch will follow down to'],
]

/**
 * The filter settings, editable, with everything on the page recomputed from
 * them on demand.
 *
 * These are the real parameter names, shown as such, because the thing being
 * edited is the aircraft's configuration and the operator has to be able to
 * match what is here against what is in the Params tab. Nothing is sent
 * anywhere until Write is pressed, and the write goes through the same
 * verified path as every other parameter change: each one is read back from
 * the flight controller and compared.
 */
export default function FilterConfig ({ cfg, onChange, dirty, onRecalculate,
                                        centres, rate, telemetry, notify, logParams }) {
  const [open, setOpen] = useState(1)
  const [writing, setWriting] = useState(false)
  const [done, setDone] = useState(null)

  // Which of these parameters the connected aircraft actually has.
  //
  // Not every board carries four harmonic notches, and writing one it has
  // never heard of comes back refused -- correctly, since guessing a type is
  // how a float lands in an integer parameter -- but as a wall of red for
  // something nobody asked for. So the write set is narrowed to what the
  // aircraft reported, and anything left out is named plainly instead.
  const [have, setHave] = useState(null)
  useEffect(() => {
    let gone = false
    api.params()
      .then((r) => { if (!gone) setHave(new Set((r.params || []).map((p) => p.name))) })
      .catch(() => { if (!gone) setHave(null) })
    return () => { gone = true }
  }, [telemetry?.connected])

  const set = (n, key, value) => onChange({
    ...cfg,
    notches: cfg.notches.map((x) => (x.n === n ? { ...x, [key]: value } : x)),
  })
  const num = (v) => (v === '' ? 0 : Number(v))

  // every parameter this panel would write, with the value it would write,
  // narrowed to the ones the aircraft actually has
  const all = useMemo(() => {
    const out = []
    for (const nf of cfg.notches) {
      const p = notchPrefix(nf.n)
      out.push([`${p}ENABLE`, nf.enable ? 1 : 0])
      if (!nf.enable) continue
      out.push([`${p}FREQ`, nf.freq], [`${p}BW`, nf.bw], [`${p}ATT`, nf.att],
        [`${p}REF`, nf.ref], [`${p}FM_RAT`, nf.fmRat],
        [`${p}HMNCS`, nf.harmonics], [`${p}OPTS`, nf.opts], [`${p}MODE`, nf.mode])
    }
    out.push(['INS_GYRO_FILTER', cfg.gyroFilter])
    return out.map(([name, value]) => ({ name, value: Number(value) }))
  }, [cfg])
  // An empty table means nobody has read the parameters yet, not that the
  // aircraft has none -- narrowing against it would write nothing at all.
  const known = have && have.size ? have : null
  const changes = useMemo(
    () => (known ? all.filter((c) => known.has(c.name)) : all), [all, known])
  const absent = useMemo(
    () => (known ? all.filter((c) => !known.has(c.name)).map((c) => c.name) : []),
    [all, known])

  const write = async () => {
    setWriting(true)
    setDone(null)
    try {
      const res = await api.writeParams(changes)
      const refused = (res.results || []).filter((r) => !r.ok)
      setDone(res)
      if (!refused.length) {
        notify(tr('{written} filter parameters written and read back. Reboot the flight controller to apply them.', { written: res.written }), 'ok', 11000)
      } else {
        notify(tr('{written} of {asked} written. Refused: {v}', { written: res.written, asked: res.asked, v: refused.map((r) => `${r.name} — ${trb(r.error)}`).join('; ') }), 'error', 16000)
      }
    } catch (e) {
      notify(tr('Nothing was written: {message}', { message: e.message }), 'error', 12000)
    } finally {
      setWriting(false)
    }
  }

  const loadFromLog = () => {
    const get = (k) => logParams[k]
    onChange({
      ...cfg,
      notches: cfg.notches.map((n) => {
        const p = notchPrefix(n.n)
        const v = (k, d) => (get(p + k) === undefined ? d : Number(get(p + k)))
        return {
          ...n,
          enable: v('ENABLE', 0) >= 0.5,
          freq: v('FREQ', n.freq), bw: v('BW', n.bw), att: v('ATT', n.att),
          ref: v('REF', n.ref), fmRat: v('FM_RAT', n.fmRat),
          harmonics: Math.round(v('HMNCS', n.harmonics)),
          opts: Math.round(v('OPTS', n.opts)),
          mode: Math.round(v('MODE', n.mode)),
        }
      }),
      gyroFilter: Number(get('INS_GYRO_FILTER') ?? cfg.gyroFilter),
    })
  }

  const connected = !!telemetry?.connected
  const armed = !!telemetry?.armed

  return (
    <Panel title={tr('Filter configuration')} icon="setup"
      actions={
        <div className={styles.actions}>
          <Button size="sm" variant="ghost" icon="undo" onClick={loadFromLog}>
            {tr('From the log')}
          </Button>
          <Button size="sm" variant={dirty ? 'primary' : 'secondary'} icon="refresh"
            onClick={onRecalculate} disabled={!dirty}>
            {tr('Recalculate')}
          </Button>
        </div>
      }>
      <p className={styles.hint}>
        {trx('Change a setting, press <b>Recalculate</b>, and every graph on this page is redrawn for it — the estimated post-filter trace and the notch lines on the spectrogram both follow. When the result looks right, write it to the flight controller and reboot.')}
      </p>

      <div className={styles.lpRow}>
        <label className={styles.field}>
          <span>{tr('Gyro low-pass')}{' '}<code className="mono">INS_GYRO_FILTER</code></span>
          <span className={styles.control}>
            <Input value={String(cfg.gyroFilter)} inputMode="decimal" style={{ width: 90 }}
              onChange={(e) => onChange({ ...cfg, gyroFilter: num(e.target.value) })} />
            <span className={styles.unit}>Hz</span>
          </span>
        </label>
        <label className={styles.field}>
          <span>{tr('Loop rate')}{' '}<code className="mono">SCHED_LOOP_RATE</code></span>
          <span className={styles.control}>
            <Input value={String(cfg.loopRate)} inputMode="decimal" style={{ width: 90 }}
              onChange={(e) => onChange({ ...cfg, loopRate: num(e.target.value) })} />
            <span className={styles.unit}>Hz</span>
          </span>
        </label>
        {rate ? (
          <span className={styles.muted}>
            {trx('Gyro sampled at <mono>{v} Hz</mono> in this log', { v: rate.toFixed(0) })}
          </span>
        ) : null}
      </div>

      <div className={styles.notchTabs}>
        {cfg.notches.map((n) => (
          <button key={n.n} type="button"
            className={`${styles.notchTab} ${open === n.n ? styles.notchOn : ''} ${n.enable ? styles.notchLive : ''}`}
            onClick={() => setOpen(n.n)}>
            <span className="mono">{notchPrefix(n.n).replace(/_$/, '')}</span>
            <small>{n.enable ? tr(MODE[n.mode] || 'Fixed') : tr('off')}</small>
          </button>
        ))}
      </div>

      {cfg.notches.filter((n) => n.n === open).map((n) => {
        const cs = centresAt(n, centres)
        return (
          <div key={n.n} className={styles.notchBody}>
            <div className={styles.notchHead}>
              <label className={styles.switch}>
                <input type="checkbox" checked={n.enable}
                  onChange={(e) => set(n.n, 'enable', e.target.checked)} />
                <span>{tr('Enabled')}</span>
              </label>
              <label className={styles.field}>
                <span>{tr('Tracking mode')}{' '}<code className="mono">MODE</code></span>
                <Select value={String(n.mode)} disabled={!n.enable}
                  onChange={(e) => set(n.n, 'mode', Number(e.target.value))}
                  options={Object.entries(MODE).map(([v, l]) => ({ value: v, label: `${v}: ${tr(l)}` }))} />
              </label>
              {n.enable && (
                <span className={styles.trackTag}>
                  {tr('tracking')}{' '}{cs.length === 1
                    ? <>{trx('<mono>{v} Hz</mono> over this window', { v: cs[0].toFixed(1) })}</>
                    : <>{trx('<mono>{length}</mono> sources', { length: cs.length })}</>}
                </span>
              )}
            </div>

            <div className={styles.numGrid}>
              {NUM.map(([key, label, unit, help]) => (
                <label key={key} className={styles.field} title={tr(help)}>
                  <span><code className="mono">{label}</code></span>
                  <span className={styles.control}>
                    <Input value={String(n[key])} inputMode="decimal" disabled={!n.enable}
                      style={{ width: 86 }}
                      onChange={(e) => set(n.n, key, num(e.target.value))} />
                    {unit ? <span className={styles.unit}>{unit}</span> : null}
                  </span>
                </label>
              ))}
            </div>

            <div className={styles.bitBlock}>
              <span className={styles.bitLabel}>
                {tr('Harmonics')}{' '}<code className="mono">HMNCS</code>
                <span className={styles.bitValue}>{n.harmonics}</span>
              </span>
              <div className={styles.bitGrid}>
                {HARMONICS.map((h) => (
                  <label key={h} className={styles.bit}>
                    <input type="checkbox" disabled={!n.enable}
                      checked={!!(n.harmonics & (1 << (h - 1)))}
                      onChange={(e) => set(n.n, 'harmonics',
                        e.target.checked ? n.harmonics | (1 << (h - 1))
                          : n.harmonics & ~(1 << (h - 1)))} />
                    {h}
                  </label>
                ))}
              </div>
            </div>

            <div className={styles.bitBlock}>
              <span className={styles.bitLabel}>
                {tr('Options')}{' '}<code className="mono">OPTS</code>
                <span className={styles.bitValue}>{n.opts}</span>
                <small className={styles.muted}>
                  {tr('{v} notch{v2} per centre, {length} harmonic{v3}', { v: compositeNotches(n.opts), v2: compositeNotches(n.opts) === 1 ? '' : 'es', length: harmonicList(n.harmonics).length, v3: harmonicList(n.harmonics).length === 1 ? '' : 's' })}
                </small>
              </span>
              <div className={styles.bitGrid}>
                {OPTS.map(([bit, label]) => (
                  <label key={bit} className={styles.bitWide}>
                    <input type="checkbox" disabled={!n.enable}
                      checked={!!(n.opts & bit)}
                      onChange={(e) => set(n.n, 'opts',
                        e.target.checked ? n.opts | bit : n.opts & ~bit)} />
                    {tr(label)}
                  </label>
                ))}
              </div>
            </div>
          </div>
        )
      })}

      <div className={styles.writeBar}>
        <div className={styles.writeInfo}>
          <Icon name="warn" size={15} />
          <span>
            {armed
              ? tr('The drone is armed. Disarm before writing filter parameters.')
              : connected
                ? <>{trx('Writes {length} parameters to the connected flight controller, each read back and checked. They take effect after a <b>reboot</b>.', { length: changes.length })}
                  {!known && (
                    <>{' '}{tr('The parameter table has not been read, so this writes every one of them and the flight controller refuses any it does not have. Read the parameters first to avoid that.')}</>
                  )}
                  {absent.length > 0 && (
                    <>{' '}{tr('This flight controller has no')}{' '}{absent.length > 3
                        ? tr('{length} of them', { length: absent.length })
                        : absent.map((n) => <code key={n} className="mono">{n}</code>)
                          .reduce((a, b) => (a === null ? b : <>{a}, {b}</>), null)}
                      {tr(', so {v} left out.', { v: absent.length === 1 ? tr('it is') : tr('they are') })}</>
                  )}
                 </>
                : tr('No flight controller connected — the graphs still work, but there is nothing to write to.')}
          </span>
        </div>
        <Button variant="danger" icon="save" loading={writing}
          disabled={!connected || armed}
          onClick={write}>{tr('Write to the flight controller')}</Button>
      </div>

      {done && (
        <p className={styles.resultLine}>
          <Icon name={done.refused ? 'warn' : 'check'} size={14} />
          {tr('{written} written, {refused} refused.{v}', { written: done.written, refused: done.refused, v: done.reboot ? tr(' Reboot to apply them — the button is in the top bar.') : '' })}
        </p>
      )}
    </Panel>
  )
}
