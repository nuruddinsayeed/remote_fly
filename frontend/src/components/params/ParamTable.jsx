import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import ParamRow from './ParamRow'
import styles from './Params.module.css'
import { tr } from '../../i18n'
import { trb } from '../../i18n/backend'
import { trParam } from '../../i18n/params'

// At most this many rows are drawn at once. A group is rarely larger, and
// "All parameters" on a real flight controller is eleven hundred: drawing
// them all makes every keystroke slow for a list nobody reads to the end.
const CAP = 400

export default function ParamTable({
  rows, total, group, query, onQuery, edits, results, open,
  onEdit, onRevert, onToggle, reading, onRead, metaNote,
}) {
  const shown = rows.slice(0, CAP)
  const title = group === '\u0000changed' ? tr('Changed, not written') : trParam(group) || tr('All parameters')

  return (
    <Panel title={tr('Parameters')} icon="sliders" bodyClass={styles.tableBody}
      actions={
        <div className={styles.search}>
          <Icon name="search" size={14} className={styles.searchIcon} />
          <input value={query} onChange={(e) => onQuery(e.target.value)} spellCheck={false}
            placeholder={tr('name or description')} aria-label={tr('Search parameters')} />
          {!!query && (
            <button type="button" onClick={() => onQuery('')} aria-label={tr('Clear the search')}>
              <Icon name="x" size={13} />
            </button>
          )}
        </div>
      }>
      {!total ? (
        <div className={styles.empty}>
          <Icon name="sliders" size={28} />
          <p>
            {tr("The flight controller's parameters are not here yet. Reading them asks for the whole table over the telemetry link; it takes a while on this radio and can be stopped at any time.")}
          </p>
          <Button variant="primary" icon="refresh" onClick={onRead} loading={reading}>
            {tr('Read from the drone')}
          </Button>
        </div>
      ) : (
        <>
          <div className={styles.tableHead}>
            <span>{title}</span>
            <span className={styles.muted}>
              {rows.length === total ? tr('{total} parameters', { total }) : tr('{length} of {total}', { length: rows.length, total })}
              {shown.length < rows.length ? tr(' · showing {length}, narrow the search', { length: shown.length }) : ''}
            </span>
          </div>
          <div className={styles.rows}>
            {shown.map((p) => (
              <ParamRow key={p.name} p={p} text={edits[p.name]} result={results[p.name]}
                open={open.has(p.name)} onEdit={onEdit} onRevert={onRevert} onToggle={onToggle} />
            ))}
            {!rows.length && (
              <p className={styles.nothing}>
                {tr('Nothing here matches')}{query ? <> <span className="mono">{query}</span></> : ''}.
              </p>
            )}
          </div>
          {metaNote && <p className={styles.metaNote}><Icon name="info" size={13} /> {trb(metaNote)}</p>}
        </>
      )}
    </Panel>
  )
}
