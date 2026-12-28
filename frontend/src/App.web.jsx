// App.jsx for the version without a backend: looking at a drone and setting it
// up. Flight, Mission and Setup need the backend and are not here.
import { useEffect, useRef, useState } from 'react'
import BottomNav from './components/layout/BottomNav'
import LandingBanner from './components/layout/LandingBanner'
import LegalLinks from './components/layout/LegalLinks'
import ParamsLine from './components/layout/ParamsLine'
import Toasts from './components/layout/Toasts'
import TopBar from './components/layout/TopBar'
import { DroneProvider, useDrone } from './context/DroneContext'
import { useFlashing } from './flash/flasher'
import ConfigView from './views/ConfigView'
import FirmwareView from './views/FirmwareView'
import LogsView from './views/LogsView'
import ParamsView from './views/ParamsView'
import StatusView from './views/StatusView'
import { tr, useLang } from './i18n'
import { keepOffline } from './lib/offline'
import { shell } from './lib/shell'
import { FROM_HERE } from './lib/system'
import { stored as chosenTheme, useTheme } from './lib/theme'
import styles from './App.module.css'

const VIEWS = { status: StatusView, config: ConfigView, params: ParamsView, logs: LogsView, firmware: FirmwareView }

const tabInAddress = () => {
  const t = window.location.hash.replace('#', '').split('/')[0]
  return t in VIEWS ? t : 'status'
}

/** The drone code runs in this page: closing it ends the connection. While
    the drone is armed or a log is coming down, the browser asks first. */
function AskBeforeLeaving () {
  const { telemetry, logProgress } = useDrone()
  const ask = !!telemetry?.armed || logProgress?.transfer?.status === 'running'
  useEffect(() => {
    if (!ask) return undefined
    const stay = (e) => { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', stay)
    return () => window.removeEventListener('beforeunload', stay)
  }, [ask])
  return null
}

/** On a phone or a tablet, the app around the page has to be told what a
    browser does by itself or does not do at all. */
function InShell () {
  const { telemetry, logProgress, notify } = useDrone()
  const theme = useTheme()
  const connected = !!telemetry?.connected
  const flashing = useFlashing()
  const back = useRef(null)
  // Android's back button: close what is open, else the page before, else leave
  back.current = () => {
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    if (!document.dispatchEvent(escape)) return
    if (window.navigation.canGoBack) window.history.back()
    else if (telemetry?.armed || flashing || logProgress?.transfer?.status === 'running') {
      notify(tr('Stay in the app: in the background, Android soon stops the connection.'), 'warn', 6000)
    } else shell.leave()
  }

  useEffect(() => { shell.keepAwake(connected || flashing) }, [connected, flashing])
  useEffect(() => { shell.look(chosenTheme()) }, [theme])
  useEffect(() => shell.onBack(() => back.current()), [])
  return null
}

/** Inside another website's page: there, a click on something harmless could
    be made to arm the drone. */
function Framed () {
  useLang()
  return (
    <p style={{ padding: 24, textAlign: 'center' }}>
      <a href={window.location.href} target="_top">{tr('Open RemoteFly in a window of its own')}</a>
    </p>
  )
}

function Pages () {
  const [tab, setTab] = useState(tabInAddress)
  useEffect(() => {
    const on = () => setTab(tabInAddress())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (t) => { window.location.hash = t; setTab(t) }
  useEffect(keepOffline, [])
  // a new language re-renders the whole tree (tr() is read while rendering)
  useLang()
  const View = VIEWS[tab]
  return (
    <DroneProvider>
      {shell ? <InShell /> : <AskBeforeLeaving />}
      <div className={styles.app}>
        <TopBar tab={tab} onTab={go} />
        <LandingBanner />
        <ParamsLine />
        <main className={styles.main}>
          <View />
        </main>
        <LegalLinks />
        <BottomNav tab={tab} onTab={go} />
        <Toasts />
      </div>
    </DroneProvider>
  )
}

export default !FROM_HERE && window.top !== window ? Framed : Pages
