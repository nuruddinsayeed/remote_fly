import EmergencyLandButton from './EmergencyLandButton'
import Icon from '../common/Icon'
import { TABS } from './TopBar'
import styles from './BottomNav.module.css'
import { tr } from '../../i18n'

// Narrow screens (up to 1200 px, where the tabs leave the top bar): the view
// tabs and the emergency button sit in a bar at the bottom of the screen,
// always in reach.
export default function BottomNav({ tab, onTab }) {
  return (
    <nav className={styles.nav} aria-label={tr('Views')}
      style={{ '--tabs': TABS.length, '--cols': Math.ceil(TABS.length / 2) }}>
      {TABS.map((x) => (
        <button key={x.id} type="button" onClick={() => onTab(x.id)}
          className={`${styles.item} ${tab === x.id ? styles.active : ''}`}>
          <Icon name={x.icon} size={20} />
          <span>{tr(x.short || x.label)}</span>
        </button>
      ))}
      <div className={styles.land}><EmergencyLandButton nav /></div>
    </nav>
  )
}
