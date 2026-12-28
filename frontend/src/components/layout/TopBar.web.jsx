import { useDrone } from '../../context/DroneContext'
import Logo from '../common/Logo'
import StatusPill from '../common/StatusPill'
import ArmButton from './ArmButton'
import ConnectButton from './ConnectButton'
import RebootButton from './RebootButton'
import LanguageToggle from './LanguageToggle'
import ThemeToggle from './ThemeToggle'
import styles from './TopBar.module.css'
import { tr } from '../../i18n'

// TopBar.jsx for the version without a backend, which has no Flight, Mission
// and Setup, and no mission to report on.
export const TABS = [
  { id: 'status', label: 'Status', icon: 'drone' },
  { id: 'config', label: 'Configure', short: 'Configure|short', icon: 'wrench' },
  { id: 'params', label: 'Params', icon: 'sliders' },
  { id: 'logs', label: 'Logs', icon: 'log' },
  { id: 'firmware', label: 'Firmware', icon: 'chip' },
]

export default function TopBar ({ tab, onTab }) {
  const { wsUp, telemetry: t } = useDrone()
  const { board, vehicle, version, git } = t?.fc || {}
  const link = !wsUp ? tr('BACKEND OFF') : t?.connected ? tr('UP') : tr('NO LINK')
  const up = wsUp && t?.connected

  return (
    <header className={styles.bar}>
      <div className={styles.brand} title={`RemoteFly Mission Control v${__APP_VERSION__}`}>
        <Logo />
        <div className={styles.brandText}>
          <strong>RemoteFly</strong>
          <span>Mission Control</span>
        </div>
      </div>

      <nav className={styles.tabs} aria-label={tr('Views')}>
        {TABS.map((x) => (
          <button key={x.id} type="button" className={`${styles.tab} ${tab === x.id ? styles.active : ''}`}
            onClick={() => onTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
            {tr(x.label)}
          </button>
        ))}
      </nav>

      <div className={styles.status}>
        <span className={styles.fc}>
          {board && <span className={`${styles.board} mono`}>{board}</span>}
          {version && (
            <span className={styles.fw} title={git ? `git ${git}` : undefined}>
              {vehicle || 'ArduPilot'} v{version}
            </span>
          )}
        </span>
        <span className={styles.live}>
          <StatusPill tone={up ? 'ok' : 'danger'} label={tr('Link')} value={link} pulse={!up} />
          <StatusPill tone={t?.armed ? 'accent' : 'idle'} label={tr('Mode')} value={t?.mode || '—'} />
        </span>
      </div>

      {/* the emergency button is in each view (and in the bottom bar on narrow screens) */}
      <div className={styles.arm}>
        <ThemeToggle />
        <ConnectButton />
        <RebootButton />
        <ArmButton />
        <LanguageToggle />
      </div>
    </header>
  )
}
