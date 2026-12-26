import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import StatusPill from '../common/StatusPill'
import ArmButton from './ArmButton'
import ConnectButton from './ConnectButton'
import RebootButton from './RebootButton'
import LanguageToggle from './LanguageToggle'
import ThemeToggle from './ThemeToggle'
import bar from './TopBar.module.css'
import styles from './TopBar.web.module.css'
import { tr } from '../../i18n'

// TopBar.jsx for the version without a backend, which has no Flight, Mission
// and Setup, and no mission to report on.
export const TABS = [
  { id: 'status', label: 'Status', icon: 'drone' },
  { id: 'config', label: 'Configure', short: 'Configure|short', icon: 'wrench' },
  { id: 'params', label: 'Params', icon: 'sliders' },
  { id: 'logs', label: 'Logs', icon: 'log' },
]

export default function TopBar ({ tab, onTab }) {
  const { wsUp, telemetry: t } = useDrone()
  const { board, vehicle, version, git } = t?.fc || {}
  const link = !wsUp ? tr('BACKEND OFF') : t?.connected ? tr('UP') : tr('NO LINK')
  const up = wsUp && t?.connected

  return (
    <header className={bar.bar}>
      <div className={bar.brand} title={`RemoteFly Mission Control v${__APP_VERSION__}`}>
        <span className={bar.logo}><Icon name="drone" size={20} strokeWidth={2} /></span>
        <div className={bar.brandText}>
          <strong>RemoteFly</strong>
          <span>Mission Control</span>
        </div>
      </div>

      <nav className={bar.tabs} aria-label={tr('Views')}>
        {TABS.map((x) => (
          <button key={x.id} type="button" className={`${bar.tab} ${tab === x.id ? bar.active : ''}`}
            onClick={() => onTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
            {tr(x.label)}
          </button>
        ))}
      </nav>

      <div className={styles.status}>
        {board && <span className={`${bar.board} ${styles.fc} mono`}>{board}</span>}
        {version && (
          <span className={`${bar.fw} ${styles.fc}`} title={git ? `git ${git}` : undefined}>
            {vehicle || 'ArduPilot'} v{version}
          </span>
        )}
        <StatusPill tone={up ? 'ok' : 'danger'} label={tr('Link')} value={link} pulse={!up} />
        <span className={styles.mode}>
          <StatusPill tone={t?.armed ? 'accent' : 'idle'} label={tr('Mode')} value={t?.mode || '—'} />
        </span>
      </div>

      {/* the emergency button is in each view (and in the bottom bar on narrow screens) */}
      <div className={bar.arm}>
        <ThemeToggle />
        <ConnectButton />
        <RebootButton />
        <ArmButton />
        <LanguageToggle />
      </div>
    </header>
  )
}
