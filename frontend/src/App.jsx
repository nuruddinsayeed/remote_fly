import { useEffect, useState } from 'react'
import BottomNav from './components/layout/BottomNav'
import LandingBanner from './components/layout/LandingBanner'
import ParamsLine from './components/layout/ParamsLine'
import Toasts from './components/layout/Toasts'
import TopBar from './components/layout/TopBar'
import { DroneProvider } from './context/DroneContext'
import ConfigView from './views/ConfigView'
import FirmwareView from './views/FirmwareView'
import FlightView from './views/FlightView'
import LogsView from './views/LogsView'
import MissionView from './views/MissionView'
import ParamsView from './views/ParamsView'
import SetupView from './views/SetupView'
import StatusView from './views/StatusView'
import { useLang } from './i18n'
import styles from './App.module.css'

const VIEWS = {
  flight: FlightView, status: StatusView, mission: MissionView, config: ConfigView,
  params: ParamsView, logs: LogsView, firmware: FirmwareView, setup: SetupView,
}

// #setup/camera/<drone> opens a page inside a tab: the first part is the tab
function useHashTab() {
  const read = () => {
    const t = window.location.hash.replace('#', '').split('/')[0]
    return t in VIEWS ? t : 'flight'
  }
  const [tab, setTab] = useState(read)
  useEffect(() => {
    const on = () => setTab(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (t) => { window.location.hash = t; setTab(t) }
  return [tab, go]
}

export default function App() {
  const [tab, setTab] = useHashTab()
  // a new language re-renders the whole tree (tr() is read while rendering)
  useLang()
  const View = VIEWS[tab]
  return (
    <DroneProvider>
      <div className={styles.app}>
        <TopBar tab={tab} onTab={setTab} />
        <LandingBanner />
        <ParamsLine />
        <main className={styles.main}>
          <View />
        </main>
        <BottomNav tab={tab} onTab={setTab} />
        <Toasts />
      </div>
    </DroneProvider>
  )
}
