/**
 * Which option bits stop the flight controller talking to this dashboard.
 *
 * Everything ArduPilot writes for a human -- a mode change, a refused arming
 * and its reason, "EKF3 IMU0 is using GPS" -- is a STATUSTEXT message, and
 * ArduPilot picks the links it may go to in
 * GCS::statustext_send_channel_mask() (libraries/GCS_MAVLink/GCS.cpp):
 *
 *     (active | streaming)  minus private  minus unicast
 *
 * A link is *active* the moment any MAVLink message arrives on it, and the
 * dashboard sends a GCS heartbeat every second, so its link always qualifies.
 * That leaves two ways to be excluded, both of them a parameter bit:
 *
 *   - private: MAVn_OPTIONS bit 1, "don't forward MAVLink to/from". On 4.6
 *     and earlier the same bit lived in SERIALn_OPTIONS as bit 10.
 *   - unicast: MAVn_OPTIONS bit 4.
 *
 * Either one silences status messages completely while telemetry, commands
 * and parameter reads carry on working -- which is what makes it so puzzling
 * from the operator's side, and worth naming in the interface.
 *
 * The same table lives in backend/app/mavlink_link.py (STATUSTEXT_BITS); the
 * backend uses it to explain a quiet link, this copy marks the bits up in the
 * Ports page so they cannot be set by accident again.
 */
export const QUIET_BITS = {
  MAV: { 1: 'marks this link private', 4: 'unicast: no unrequested telemetry' },
  SERIAL: { 10: 'marks this link private' },
}

/** The bits set in `value` that would silence status messages. */
export function quietBits(name, value) {
  const fam = /^MAV\d+_OPTIONS$/.test(name) ? 'MAV'
    : /^SERIAL\d+_OPTIONS$/.test(name) ? 'SERIAL' : null
  if (!fam || !Number.isFinite(value)) return []
  const v = Math.round(value)
  return Object.entries(QUIET_BITS[fam])
    .filter(([bit]) => v & (1 << Number(bit)))
    .map(([bit, why]) => ({ bit: Number(bit), why }))
}

/** `value` with every silencing bit cleared. */
export function clearQuietBits(name, value) {
  return quietBits(name, value)
    .reduce((v, { bit }) => v & ~(1 << bit), Math.round(value))
}
