import { useDrone } from '../../context/DroneContext'
import { lang, tr } from '../../i18n'
import { shell } from '../../lib/shell'
import styles from './LegalLinks.module.css'

// The site notice and the privacy page that German and EU law ask for. They say
// who runs this website and the Android app, so a copy that somebody else runs
// does not show them, and neither does ./start.sh. The two pages themselves are
// on remotefly.de, not in this repository.
const OURS = !!shell || /(^|\.)remotefly\.de$/.test(window.location.hostname)
const PAGES = 'https://remotefly.de'

export default function LegalLinks () {
  const { telemetry } = useDrone()
  // On a phone they are right above the tabs, and a finger beside a tab would
  // put the browser in front of the app: not while the drone is armed.
  if (!OURS || telemetry?.armed) return null
  return (
    <footer className={styles.legal}>
      <a href={`${PAGES}/impressum.html#${lang()}`} target="_blank" rel="noreferrer">Impressum</a>
      <a href={`${PAGES}/datenschutz.html#${lang()}`} target="_blank" rel="noreferrer">{tr('Privacy')}</a>
    </footer>
  )
}
