import { useDrone } from '../context/DroneContext'
import FpvFeed from '../components/flight/FpvFeed'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import MissionLog from '../components/mission/MissionLog'
import MissionPlanner from '../components/mission/MissionPlanner'
import MissionProgress from '../components/mission/MissionProgress'
import PlanReview from '../components/mission/PlanReview'
import styles from './Views.module.css'

// Planning-focused screen: instruction → plan review → execution and logs.
// The emergency button sits above the progress, where the operator watches.
export default function MissionView() {
  const { mission } = useDrone()
  return (
    <div className={styles.mission}>
      <div className={styles.mCol}>
        <MissionPlanner />
        {mission?.plan && <PlanReview />}
      </div>
      <div className={`${styles.mCol} ${styles.stretch}`}>
        <div className={styles.elandBig}><EmergencyLandButton /></div>
        <MissionProgress />
        <FpvFeed />
      </div>
      <div className={`${styles.mCol} ${styles.mLog}`}>
        <MissionLog />
      </div>
    </div>
  )
}
