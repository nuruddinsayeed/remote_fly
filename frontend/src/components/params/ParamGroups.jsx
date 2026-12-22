import Panel from '../common/Panel'
import styles from './Params.module.css'
import { tr } from '../../i18n'
import { trParam } from '../../i18n/params'

// The firmware's own sections, by name prefix. Eleven hundred parameters in
// one list is not something anyone can read; forty groups of thirty are.
export default function ParamGroups({ groups, total, group, staged, onGroup }) {
  if (!total) return null
  return (
    <Panel title={tr('Groups')} icon="log" bodyClass={styles.groupBody}>
      <ul className={styles.groups}>
        <li>
          <button type="button" onClick={() => onGroup('')}
            className={`${styles.group} ${group === '' ? styles.groupOn : ''}`}>
            <span>{tr('All parameters')}</span><span className={`${styles.groupN} mono`}>{total}</span>
          </button>
        </li>
        {staged > 0 && (
          <li>
            <button type="button" onClick={() => onGroup('\u0000changed')}
              className={`${styles.group} ${styles.groupChanged} ${group === '\u0000changed' ? styles.groupOn : ''}`}>
              <span>{tr('Changed, not written')}</span><span className={`${styles.groupN} mono`}>{staged}</span>
            </button>
          </li>
        )}
        {groups.map((g) => (
          <li key={g.name}>
            <button type="button" onClick={() => onGroup(g.name)}
              className={`${styles.group} ${group === g.name ? styles.groupOn : ''}`}>
              <span>{trParam(g.name)}</span><span className={`${styles.groupN} mono`}>{g.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
