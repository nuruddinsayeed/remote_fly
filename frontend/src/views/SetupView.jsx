import { useDrone } from '../context/DroneContext'
import CameraCalWizard from '../components/camcal/CameraCalWizard'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import useHashPath from '../hooks/useHashPath'
import CameraSetupPanel from '../components/setup/CameraSetupPanel'
import DronesPanel from '../components/setup/DronesPanel'
import LinkPanel from '../components/setup/LinkPanel'
import LlmConfigPanel from '../components/setup/LlmConfigPanel'
import MissionSettingsPanel from '../components/setup/MissionSettingsPanel'
import VoiceSettingsPanel from '../components/setup/VoiceSettingsPanel'
import { MISSION_ACTIVE } from '../lib/status'
import styles from './Views.module.css'

export default function SetupView() {
  const path = useHashPath()
  if (path[0] === 'camera' && path[1]) return <CameraCalWizard droneId={path[1]} />
  return <SetupPanels />
}

function SetupPanels() {
  const { telemetry, mission } = useDrone()
  // only while there may be something to land: the drone is armed, a mission
  // is running, or the link to a drone seen before has gone stale
  const showLand = !!telemetry?.armed || MISSION_ACTIVE.has(mission?.status)
    || (telemetry?.heartbeat_age_s != null && !telemetry?.state_known)
  return (
    <div className={styles.setup}>
      <div className={styles.sCol}>
        <LlmConfigPanel />
        <VoiceSettingsPanel />
      </div>
      <div className={`${styles.sCol} ${styles.stretch}`}>
        {showLand && <div className={styles.elandBig}><EmergencyLandButton /></div>}
        <LinkPanel />
        <DronesPanel />
        <CameraSetupPanel />
        <MissionSettingsPanel />
      </div>
    </div>
  )
}
