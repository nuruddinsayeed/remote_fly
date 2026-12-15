import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import StatusPill from '../common/StatusPill'
import ArmButton from './ArmButton'
import ConnectButton from './ConnectButton'
import RebootButton from './RebootButton'
import LanguageToggle from './LanguageToggle'
import ThemeToggle from './ThemeToggle'
import { missionWord } from '../../i18n/backend'
import styles from './TopBar.module.css'
import { tr } from '../../i18n'

export const TABS = [
  { id: 'flight', label: 'Flight', icon: 'flight' },
  { id: 'status', label: 'Status', icon: 'drone' },
  { id: 'mission', label: 'Mission', icon: 'mission' },
  { id: 'config', label: 'Configure', short: 'Configure|short', icon: 'wrench', full: 'Configure Flight Controller' },
  { id: 'params', label: 'Params', icon: 'sliders' },
  { id: 'logs', label: 'Logs', icon: 'log' },
  { id: 'setup', label: 'Setup', icon: 'setup' },
]

export default function TopBar({ tab, onTab }) {
  const { wsUp, telemetry: t, system, mission } = useDrone()
  const link = !wsUp ? ['danger', tr('BACKEND OFF')] : t?.connected ? ['ok', t.source === 'sim' ? 'SIM' : tr('UP')] : ['danger', tr('NO LINK')]
  const ms = mission?.status
  const missionTone = { running: 'accent', landing: 'accent', starting: 'accent', awaiting_approval: 'warn',
    emergency: 'danger', failed: 'danger', complete: 'ok' }[ms] || 'idle'

  return (
    <header className={styles.bar}>
      <div className={styles.brand} title={`RemoteFly Mission Control v${__APP_VERSION__}`}>
        <span className={styles.logo}><Icon name="drone" size={20} strokeWidth={2} /></span>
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
        {/* What the flight controller says it is. The board's name comes from
            its boot banner, which nothing else carries. Always rendered, even
            while empty, so the widths below stay predictable. */}
        <span className={styles.fc}>
          {t?.fc?.board && <span className={`${styles.board} mono`}>{t.fc.board}</span>}
          {t?.fc?.version && (
            <span className={styles.fw} title={t.fc.git ? `git ${t.fc.git}` : undefined}>
              {t.fc.vehicle || 'ArduPilot'} v{t.fc.version}
            </span>
          )}
        </span>
        <StatusPill tone={link[0]} label={tr('Link')} value={link[1]} pulse={link[0] === 'danger'} />
        <StatusPill tone={t?.armed ? 'accent' : 'idle'} label={tr('Mode')} value={t?.mode || '—'} />
        <StatusPill tone={missionTone} label={tr('Mission')} value={missionWord(ms).toUpperCase()}
          pulse={ms === 'running'} />
        {system?.sim && <StatusPill tone="warn" label={tr('Simulator')} />}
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
