import Button from '../common/Button'
import Icon from '../common/Icon'
import styles from './Params.module.css'
import { fmtValue } from './paramlib'
import { tr } from '../../i18n'

// Nothing reaches the flight controller from one click. The first opens the
// list of what would change; the second writes it. That is the same shape as
// Arm in the top bar, for the same reason: a parameter write lands in EEPROM
// at once and some take effect on the next loop.
export default function PendingBar({ changes, bad, writable, writing, confirm, onReview, onWrite, onDiscard }) {
  if (!changes.length && !bad.length) return null
  const n = changes.length
  const reboot = changes.filter((c) => c.p.reboot)
  const outside = changes.filter((c) => c.warn)
  // A box holding something that is not a value for its parameter stops the
  // whole write. Writing the rest and leaving that one behind would be the
  // quiet kind of mistake: the row is still red, the value is still wrong,
  // and the operator has been told the write succeeded.
  const blocked = !writable?.ok || bad.length > 0

  return (
    <div className={`${styles.pending} ${confirm ? styles.pendingOpen : ''}`}>
      {confirm && (
        <ul className={styles.pendingList}>
          {changes.map((c) => (
            <li key={c.name}>
              <span className={`${styles.name} mono`}>{c.name}</span>
              <span className={`${styles.diffSmall} mono`}>
                {fmtValue(c.from, c.p.type)} <Icon name="arrow" size={11} /> <strong>{fmtValue(c.value, c.p.type)}</strong>
              </span>
              {c.p.unit && <span className={styles.muted}>{c.p.unit}</span>}
              {c.p.reboot && <span className={styles.chipReboot}>reboot</span>}
              {c.warn && <span className={styles.warnText} title={c.warn}><Icon name="warn" size={12} /> {c.warn}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className={styles.pendingBar}>
        <div className={styles.pendingText}>
          {bad.length ? (
            <span className={styles.bad}><Icon name="warn" size={15} />
              {' '}<strong className="mono">{bad[0]}</strong>
              {bad.length > 1 ? ` and ${bad.length - 1} more` : ''}
              {' '}{bad.length > 1 ? 'hold' : 'holds'} something this parameter cannot take.
              {' '}Fix or revert {bad.length > 1 ? 'them' : 'it'} before writing
              {n ? ` the other ${n}` : ''}.
            </span>
          ) : (
            <>
              <strong>{n}</strong> change{n === 1 ? '' : 's'} ready
              <span className={styles.muted}>
                {confirm
                  ? ' · the whole table is saved to a backup file first'
                  : ' · nothing has been sent to the drone'}
                {reboot.length ? ` · ${reboot.length} need${reboot.length === 1 ? 's' : ''} a reboot` : ''}
                {outside.length ? ` · ${outside.length} outside the documented range` : ''}
              </span>
            </>
          )}
          {blocked && !bad && <span className={styles.bad}> · {tr(writable?.why)}</span>}
        </div>

        <div className={styles.pendingBtns}>
          <Button variant="ghost" icon="undo" onClick={onDiscard} disabled={writing}>Discard</Button>
          {confirm
            ? <Button variant="danger" icon="save" loading={writing} disabled={blocked || !n}
                onClick={onWrite}>Write {n} to the drone</Button>
            : <Button variant="primary" icon="check" disabled={blocked || !n}
                onClick={onReview}>Review {n} change{n === 1 ? '' : 's'}</Button>}
        </div>
      </div>
    </div>
  )
}
