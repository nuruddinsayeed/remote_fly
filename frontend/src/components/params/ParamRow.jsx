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
// one row, not eleven hundred.
function ParamRow({ p, text, result, open, onEdit, onRevert, onToggle }) {
  const edited = text !== undefined
  const r = edited ? parseEdit(text, p) : {}
  const staged = r.value != null && r.changed
  const shown = edited ? text : fmtValue(p.value, p.type)
  const options = optionsFor(p, text)
  const selected = options
    ? (options.find((o) => sameValue(Number(o.value), Number(shown), p.type))?.value ?? String(shown))
    : shown

  const state = `${staged ? styles.isStaged : ''} ${r.error ? styles.isBad : ''} ${open ? styles.isOpen : ''}`

  return (
    <div className={`${styles.rowWrap} ${state}`}>
      <div className={styles.row}>
        <button type="button" className={styles.nameCell} onClick={() => onToggle(p.name)}
          aria-expanded={open} title={p.desc || p.name}>
          <Icon name="chevron" size={12} className={`${styles.caret} ${open ? styles.caretOpen : ''}`} />
          <span className={`${styles.name} mono`}>{p.name}</span>
          {p.reboot && <span className={styles.chipReboot}>reboot</span>}
        </button>

        <div className={styles.editCell}>
          {/* Input and Select carry the app's own field styling; the size for
              a dense table comes from .editCell in the stylesheet */}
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

      {open && (
        <div className={styles.detail}>
          {p.desc && <p className={styles.detailDesc}>{p.desc}</p>}
          {p.bits && (
            <div className={styles.bitBox}>
              {bitsOf(Number(shown) || 0, p.bits).map(({ bit, label, on }) => (
                <button key={bit} type="button" onClick={() => onEdit(p.name, String(flipBit(Number(shown) || 0, bit)))}
                  className={`${styles.bit} ${on ? styles.bitOn : ''}`}>
                  <span className={`${styles.bitNum} mono`}>{bit}</span>{label}
                </button>
              ))}
            </div>
          )}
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
          </dl>
        </div>
      )}
    </div>
  )
}

export default memo(ParamRow)
