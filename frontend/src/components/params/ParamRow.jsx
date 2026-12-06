import { memo } from 'react'
import Icon from '../common/Icon'
import { Input, Select } from '../common/Field'
import { bitsOf, flipBit, fmtValue, optionsFor, parseEdit, sameValue } from './paramlib'
import styles from './Params.module.css'

// One parameter. The right-hand column carries the description while nothing
// is staged and the change itself once something is, so the table reads as
// documentation until it has something more urgent to say.
//
// memo plus callbacks the view keeps stable means typing in one box re-renders
// one row, not twelve hundred.
function ParamRow({ p, text, result, open, onEdit, onRevert, onToggle }) {
  const edited = text !== undefined
  const r = edited ? parseEdit(text, p) : {}
  const staged = r.value != null && r.changed
  const shown = edited ? text : fmtValue(p.value, p.type)
  const options = optionsFor(p, text)
  const selected = options
    ? (options.find((o) => sameValue(Number(o.value), Number(shown), p.type))?.value ?? String(shown))
    : shown
  // A bitmask is edited two ways at once: tick the bits, or type the number.
  // Both write the same box, so they can never disagree.
  const bits = p.bits ? bitsOf(Number(shown) || 0, p.bits) : null

  const state = `${staged ? styles.isStaged : ''} ${r.error ? styles.isBad : ''} ${open ? styles.isOpen : ''}`

  return (
    <div className={`${styles.rowWrap} ${state}`}>
      <div className={styles.row}>
        <div className={styles.nameCell}>
          <button type="button" className={styles.info} onClick={() => onToggle(p.name)}
            aria-expanded={open} aria-label={`What ${p.name} does`}
            title={p.desc || `${p.name}: no description`}>
            <Icon name="info" size={14} />
          </button>
          <button type="button" className={styles.nameBtn} onClick={() => onToggle(p.name)}
            aria-expanded={open}>
            <span className={`${styles.name} mono`}>{p.name}</span>
            {p.human && <span className={styles.human}>{p.human}</span>}
          </button>
          {p.reboot && <span className={styles.chipReboot}>reboot</span>}
        </div>

        {/* Input and Select carry the app's own field styling; the size for
            a dense table comes from .editCell in the stylesheet */}
        <div className={styles.editCell}>
          {options
            ? <Select value={selected} options={options} aria-label={p.name}
                onChange={(e) => onEdit(p.name, e.target.value)} />
            : <Input value={shown} inputMode="decimal" spellCheck={false} aria-label={p.name}
                onChange={(e) => onEdit(p.name, e.target.value)}
                onFocus={(e) => e.target.select()} />}
        </div>

        <div className={`${styles.unitCell} mono`}>{p.unit || ''}</div>

        <div className={styles.sideCell}>
          {r.error ? <span className={styles.bad}><Icon name="warn" size={13} /> {r.error}</span>
            : result ? (
              <span className={result.ok ? styles.good : styles.bad}>
                <Icon name={result.ok ? 'check' : 'x'} size={13} />
                {result.ok
                  ? `written${result.reboot ? ', takes effect after a reboot' : ''}`
                  : result.error}
              </span>
            ) : staged ? (
              <span className={styles.diff}>
                <span className="mono">{fmtValue(p.value, p.type)}</span>
                <Icon name="arrow" size={12} className={styles.arrow} />
                <strong className="mono">{fmtValue(r.value, p.type)}</strong>
                {r.warn && <span className={styles.warnText} title={r.warn}><Icon name="warn" size={12} /></span>}
                <button type="button" className={styles.revert} onClick={() => onRevert(p.name)}
                  title={`back to ${fmtValue(p.value, p.type)}`}><Icon name="undo" size={13} /></button>
              </span>
            ) : <span className={styles.desc}>{p.desc || <em className={styles.noDesc}>{p.group}</em>}</span>}
        </div>
      </div>

      {bits && (
        <div className={styles.bitBox} role="group" aria-label={`${p.name} bits`}>
          {bits.map(({ bit, label, on }) => (
            <label key={bit} className={`${styles.bit} ${on ? styles.bitOn : ''}`}>
              <input type="checkbox" checked={on}
                onChange={() => onEdit(p.name, String(flipBit(Number(shown) || 0, bit)))} />
              <span className={`${styles.bitNum} mono`}>Bit {bit}</span>
              <span className={styles.bitLabel}>{label}</span>
            </label>
          ))}
        </div>
      )}

      {open && (
        <div className={styles.detail}>
          {p.desc
            ? <p className={styles.detailDesc}>{p.desc}</p>
            : <p className={styles.detailDesc}>
                <em className={styles.noDesc}>
                  No description for this one. ArduPilot publishes one for every
                  parameter — Parameter files › Get descriptions brings them in.
                </em>
              </p>}
          {p.note && <p className={styles.detailNote}><Icon name="drone" size={13} /> {p.note}</p>}
          {p.values && !p.bits && (
            <ul className={styles.valueList}>
              {Object.entries(p.values).map(([k, label]) => (
                <li key={k} className={sameValue(Number(k), Number(shown), p.type) ? styles.valueOn : ''}>
                  <span className="mono">{fmtValue(Number(k), p.type)}</span> {label}
                </li>
              ))}
            </ul>
          )}
          <dl className={styles.facts}>
            <div><dt>on the drone</dt><dd className="mono">{fmtValue(p.value, p.type)}{p.unit ? ` ${p.unit}` : ''}</dd></div>
            <div><dt>type</dt><dd className="mono">{p.type_name}</dd></div>
            {p.range && <div><dt>documented range</dt><dd className="mono">{fmtValue(p.range[0])} … {fmtValue(p.range[1])}</dd></div>}
            <div><dt>group</dt><dd>{p.group}</dd></div>
            {p.index >= 0 && <div><dt>index</dt><dd className="mono">{p.index}</dd></div>}
            {p.reboot && <div><dt>after writing</dt><dd>reboot the flight controller</dd></div>}
            {p.readonly && <div><dt>note</dt><dd>read-only in the firmware</dd></div>}
          </dl>
          {p.docs && (
            <a className={styles.docsLink} href={p.docs} target="_blank" rel="noreferrer">
              <Icon name="external" size={13} /> ArduPilot's documentation for this parameter
            </a>
          )}
        </div>
      )}
    </div>
  )
}

export default memo(ParamRow)
