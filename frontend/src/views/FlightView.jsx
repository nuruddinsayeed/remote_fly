import { useDrone } from '../context/DroneContext'
import FpvFeed from '../components/flight/FpvFeed'
import TelemetryPanel from '../components/flight/TelemetryPanel'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import MissionLog from '../components/mission/MissionLog'
import MissionPlanner from '../components/mission/MissionPlanner'
import MissionProgress from '../components/mission/MissionProgress'
import MissionWithCamera from '../components/mission/MissionWithCamera'
import PlanReview from '../components/mission/PlanReview'
import QuickMissions from '../components/mission/QuickMissions'
import styles from './Views.module.css'

// Operator's main screen: video in the middle, mission on the left,
// telemetry and the big emergency button on the right. The emergency button
// is rendered twice and CSS shows one: at the top of the right column on wide
// screens, above the video (which stays in view) on medium ones; narrow
// screens use the one in the bottom bar.
export default function FlightView() {
  const { mission } = useDrone()
  const reviewing = mission?.status === 'awaiting_approval'
  return (
    <div className={styles.flight}>
      <div className={styles.colLeft}>
        {reviewing ? <PlanReview /> : <MissionPlanner compact />}
        <QuickMissions />
        <MissionWithCamera />
        <MissionProgress />
      </div>
      <div className={styles.colCenter}>
        <div className={`${styles.elandBig} ${styles.elandMid}`}><EmergencyLandButton /></div>
        <div className={styles.fpv}><FpvFeed tall /></div>
        <div className={styles.log}><MissionLog /></div>
      </div>
      <div className={styles.colRight}>
        <div className={`${styles.elandBig} ${styles.elandSide}`}><EmergencyLandButton /></div>
        <TelemetryPanel />
      </div>
    </div>
  )
}
