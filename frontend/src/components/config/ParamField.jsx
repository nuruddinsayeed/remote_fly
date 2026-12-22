import { useState } from 'react'
import Icon from '../common/Icon'
import { Input, Select } from '../common/Field'
import { fmtValue } from '../params/paramlib'
import styles from './Config.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { trParam, trValue } from '../../i18n/params'

// "2: Always Land" with the words translated and the number left alone. Names in
// capitals are ArduPilot's own, flight modes above all, and stay as they are.
const trOption = (label) => {
  const [, number = '', name] = String(label).match(/^(-?[\d.]+: )?(.*)$/s)
  if (/^[A-Z0-9_]+$/.test(name)) return label
  const word = tr(name)
  return number + (word === name ? trParam(name) : word)
}

// One labelled control, bound to one parameter.
//
// The parameter's own name is always on screen next to the control. That is
// the whole point of this page: a friendly label is useful, but the operator
// is changing `EK3_SRC1_VELXY`, and should be able to see that, look it up,
// and find it again in the Params tab. A staged control also shows what the
// value was, so the change is legible before it is written.
export default function ParamField({
  form, name, label, hint, options, unit, step, min, max, wide, children,
}) {
  const p = form.param(name)
  // The spelling this aircraft uses, which may not be the one the page asked
  // for: ArduPilot renames parameters between releases.
  const real = form.resolve(name)
  if (!p) {
    // Genuinely absent — a different vehicle type, a disabled feature, or a
    // rename nobody has recorded yet. Stated plainly and quietly: it is not a
    // fault, and a page full of yellow warnings reads like one.
    const spellings = form.spellingsOf(name).join(tr(' or '))
    return (
      <div className={`${styles.field} ${wide ? styles.wide : ''} ${styles.absent}`}>
        <span className={styles.label}>{label || name}</span>
        <span className={styles.missing}>
          {trx('<mono>{spellings}</mono> — not on this firmware', { spellings })}
        </span>
      </div>
    )
  }

  const staged = form.changed(name)
  const err = form.bad(name)
  const text = form.raw(name)
  // the firmware's own option list when the field does not bring one
  const opts = options?.map((o) => ({ ...o, label: trOption(o.label) })) || (p.values
    ? Object.entries(p.values).map(([k, v]) => ({ value: String(Number(k)), label: `${k}: ${trValue(real, v)}` }))
    : null)
  const selected = opts
    ? (opts.find((o) => form.sameValue(Number(o.value), Number(text), p.type))?.value ?? String(text))
    : text

  return (
    <label className={`${styles.field} ${wide ? styles.wide : ''} ${staged ? styles.staged : ''} ${err ? styles.bad : ''}`}>
      <span className={styles.labelRow}>
        <span className={styles.label}>{label || real}</span>
        <span className={`${styles.pname} mono`} title={trParam(p.desc) || real}>{real}</span>
      </span>

      <span className={styles.control}>
        {children || (opts
          ? <Select value={selected} options={opts}
              onChange={(e) => form.set(name, e.target.value)} />
          : <Input value={text} inputMode="decimal" spellCheck={false}
              step={step} min={min} max={max}
              onChange={(e) => form.set(name, e.target.value)}
              onFocus={(e) => e.target.select()} />)}
        {(unit || p.unit) && <span className={styles.unit}>{unit || p.unit}</span>}
      </span>

      {err ? <span className={styles.errText}><Icon name="warn" size={12} /> {err}</span>
        : staged ? (
          <span className={styles.wasText}>
            {trx('was <mono>{v}</mono>', { v: fmtValue(p.value, p.type) })}
            {p.reboot && <span className={styles.rebootTag}>{tr('needs a reboot')}</span>}
          </span>
        ) : hint ? <span className={styles.hint}>{hint}</span> : null}
    </label>
  )
}

// A row of bit checkboxes for a bitmask parameter, with the parameter named.
//
// `collapsible` folds it behind a button showing how many bits are set. A
// serial port has thirteen port options and four MAVLink ones, and eight
// ports of those fill the page with checkboxes nobody came to read — so on
// that page they stay folded until someone wants them.
export function ParamBits({ form, name, label, hint, bits, collapsible = false }) {
  const [open, setOpen] = useState(false)
  const p = form.param(name)
  if (!p) return null
  const real = form.resolve(name)
  const list = bits || p.bits || {}
  const staged = form.changed(name)
  const keys = Object.keys(list).map(Number).sort((a, b) => a - b)
  const setCount = keys.filter((n) => form.bit(name, n)).length

  const checkboxes = (
    <div className={styles.bits}>
      {keys.map((n) => (
        <label key={n} className={`${styles.bit} ${form.bit(name, n) ? styles.bitOn : ''}`}>
          <input type="checkbox" checked={form.bit(name, n)}
            onChange={(e) => form.setBit(name, n, e.target.checked)} />
          <span className={`${styles.bitNum} mono`}>{tr('Bit {n}', { n })}</span>
          <span className={styles.bitLabel}>{bits ? tr(list[n]) : trParam(list[n])}</span>
        </label>
      ))}
    </div>
  )

  if (collapsible) {
    return (
      <div className={`${styles.bitsFold} ${staged ? styles.staged : ''}`}>
        <button type="button" onClick={() => setOpen((x) => !x)}
          className={`${styles.bitsToggle} ${open ? styles.bitsOpen : ''}`}
          aria-expanded={open}>
          <Icon name="chevron" size={12}
            style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
          {label || name}
          <span className={`${styles.bitsCount} ${setCount ? styles.bitsSet : ''}`}>{setCount}</span>
          <span className={`${styles.pname} mono`}>{real}</span>
        </button>
        {open && (
          <div className={styles.bitsPanel}>
            {checkboxes}
            {staged
              ? <span className={styles.wasText}>{trx('was <mono>{v}</mono>', { v: fmtValue(p.value, p.type) })}</span>
              : hint ? <span className={styles.hint}>{hint}</span> : null}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={`${styles.field} ${styles.wide} ${staged ? styles.staged : ''}`}>
      <span className={styles.labelRow}>
        <span className={styles.label}>{label || name}</span>
        <span className={`${styles.pname} mono`} title={trParam(p.desc) || real}>
          {real} = {fmtValue(form.value(name, 0), p.type)}
        </span>
      </span>
      {checkboxes}
      {staged
        ? <span className={styles.wasText}>{trx('was <mono>{v}</mono>', { v: fmtValue(p.value, p.type) })}</span>
        : hint ? <span className={styles.hint}>{hint}</span> : null}
    </div>
  )
}
