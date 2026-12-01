// Mission statuses during which the stack (or the arm check) controls the
// drone: the arm button is locked and the emergency button always works.
export const MISSION_ACTIVE = new Set(['starting', 'running', 'landing', 'aborting'])

// The flight controller reports (fresh heartbeat) that it is disarmed and no
// mission is running: the backend would send no LAND, so the button is off.
export function onGroundIdle(telemetry, mission) {
  return !!telemetry?.state_known && !telemetry?.armed && !MISSION_ACTIVE.has(mission?.status)
}
