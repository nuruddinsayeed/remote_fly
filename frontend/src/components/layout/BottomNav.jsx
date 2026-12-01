import EmergencyLandButton from './EmergencyLandButton'
import Icon from '../common/Icon'
import { TABS } from './TopBar'
import styles from './BottomNav.module.css'

// Narrow screens (up to 1000 px): the view tabs and the emergency button sit
// in a bar at the bottom of the screen, always in reach.
export default function BottomNav({ tab, onTab }) {
  return (
    <nav className={styles.nav} aria-label="Views">
      {TABS.map((x) => (
        <button key={x.id} type="button" onClick={() => onTab(x.id)}
          className={`${styles.item} ${tab === x.id ? styles.active : ''}`}>
          <Icon name={x.icon} size={20} />
          <span>{x.label}</span>
        </button>
      ))}
      <div className={styles.land}><EmergencyLandButton nav /></div>
    </nav>
  )
}
