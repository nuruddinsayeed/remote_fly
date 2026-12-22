import { memo } from 'react'
import Icon from '../common/Icon'
import { Input, Select } from '../common/Field'
import { bitsOf, flipBit, fmtValue, optionsFor, parseEdit, sameValue } from './paramlib'
import styles from './Params.module.css'
import { tr, useLang } from '../../i18n'
import { trb } from '../../i18n/backend'
import { trParam, trValue } from '../../i18n/params'

// One parameter. The right-hand column carries the description while nothing
// is staged and the change itself once something is, so the table reads as
// documentation until it has something more urgent to say.
//
// memo plus callbacks the view keeps stable means typing in one box re-renders
// one row, not twelve hundred. It also means a new language does not reach a row
// by itself, so each one listens for it.
function ParamRow({ p, text, result, open, onEdit, onRevert, onToggle }) {
  useLang()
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
            aria-expanded={open} aria-label={tr('What {name} does', { name: p.name })}
            title={trParam(p.desc) || tr('{name}: no description', { name: p.name })}>
            <Icon name="info" size={14} />
          </button>
          <button type="button" className={styles.nameBtn} onClick={() => onToggle(p.name)}
            aria-expanded={open}>
            <span className={`${styles.name} mono`}>{p.name}</span>
            {p.human && <span className={styles.human}>{p.human}</span>}
          </button>
          {p.reboot && <span className={styles.chipReboot}>{tr('reboot')}</span>}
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
                  ? tr('written') + (result.reboot ? tr(', takes effect after a reboot') : '')
                  : trb(result.error)}
              </span>
            ) : staged ? (
              <span className={styles.diff}>
                <span className="mono">{fmtValue(p.value, p.type)}</span>
                <Icon name="arrow" size={12} className={styles.arrow} />
                <strong className="mono">{fmtValue(r.value, p.type)}</strong>
                {r.warn && <span className={styles.warnText} title={r.warn}><Icon name="warn" size={12} /></span>}
                <button type="button" className={styles.revert} onClick={() => onRevert(p.name)}
                  title={tr('back to {v}', { v: fmtValue(p.value, p.type) })}><Icon name="undo" size={13} /></button>
              </span>
            ) : <span className={styles.desc}>{trParam(p.desc) || <em className={styles.noDesc}>{trParam(p.group)}</em>}</span>}
        </div>
      </div>

      {bits && (
        <div className={styles.bitBox} role="group" aria-label={tr('{name} bits', { name: p.name })}>
          {bits.map(({ bit, label, on }) => (
            <label key={bit} className={`${styles.bit} ${on ? styles.bitOn : ''}`}>
              <input type="checkbox" checked={on}
                onChange={() => onEdit(p.name, String(flipBit(Number(shown) || 0, bit)))} />
              <span className={`${styles.bitNum} mono`}>{tr('Bit {bit}', { bit })}</span>
              <span className={styles.bitLabel}>{trParam(label)}</span>
            </label>
          ))}
        </div>
      )}

      {open && (
        <div className={styles.detail}>
          {p.desc
            ? <p className={styles.detailDesc}>{trParam(p.desc)}</p>
            : <p className={styles.detailDesc}>
                <em className={styles.noDesc}>
                  {tr('No description for this one. ArduPilot publishes one for every parameter — Parameter files › Get descriptions brings them in.')}
                </em>
              </p>}
          {p.note && <p className={styles.detailNote}><Icon name="drone" size={13} /> {trParam(p.note)}</p>}
          {p.values && !p.bits && (
            <ul className={styles.valueList}>
              {Object.entries(p.values).map(([k, label]) => (
                <li key={k} className={sameValue(Number(k), Number(shown), p.type) ? styles.valueOn : ''}>
                  <span className="mono">{fmtValue(Number(k), p.type)}</span> {trValue(p.name, label)}
                </li>
              ))}
            </ul>
          )}
          <dl className={styles.facts}>
            <div><dt>{tr('on the drone')}</dt><dd className="mono">{fmtValue(p.value, p.type)}{p.unit ? ` ${p.unit}` : ''}</dd></div>
            <div><dt>{tr('type')}</dt><dd className="mono">{p.type_name}</dd></div>
            {p.range && <div><dt>{tr('documented range')}</dt><dd className="mono">{fmtValue(p.range[0])} … {fmtValue(p.range[1])}</dd></div>}
            <div><dt>{tr('group')}</dt><dd>{trParam(p.group)}</dd></div>
            {p.index >= 0 && <div><dt>{tr('index')}</dt><dd className="mono">{p.index}</dd></div>}
            {p.reboot && <div><dt>{tr('after writing')}</dt><dd>{tr('reboot the flight controller')}</dd></div>}
            {p.readonly && <div><dt>{tr('note')}</dt><dd>{tr('read-only in the firmware')}</dd></div>}
          </dl>
          {p.docs && (
            <a className={styles.docsLink} href={p.docs} target="_blank" rel="noreferrer">
              <Icon name="external" size={13} />{' '}{tr("ArduPilot's documentation for this parameter")}
            </a>
          )}
        </div>
      )}
    </div>
  )
}

export default memo(ParamRow)
