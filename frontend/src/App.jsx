import { useEffect, useState } from 'react'
import BottomNav from './components/layout/BottomNav'
import LandingBanner from './components/layout/LandingBanner'
import Toasts from './components/layout/Toasts'
import TopBar from './components/layout/TopBar'
import { DroneProvider } from './context/DroneContext'
import ConfigView from './views/ConfigView'
import FlightView from './views/FlightView'
import LogsView from './views/LogsView'
import MissionView from './views/MissionView'
import ParamsView from './views/ParamsView'
import SetupView from './views/SetupView'
import styles from './App.module.css'

const VIEWS = {
  flight: FlightView, mission: MissionView, config: ConfigView,
  params: ParamsView, logs: LogsView, setup: SetupView,
}

function useHashTab() {
  const read = () => (window.location.hash.replace('#', '') in VIEWS ? window.location.hash.replace('#', '') : 'flight')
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
  const View = VIEWS[tab]
  return (
    <DroneProvider>
      <div className={styles.app}>
        <TopBar tab={tab} onTab={setTab} />
        <LandingBanner />
        <main className={styles.main}>
          <View />
        </main>
        <BottomNav tab={tab} onTab={setTab} />
        <Toasts />
      </div>
    </DroneProvider>
  )
}
