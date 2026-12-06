import Button from '../../common/Button'
import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import ParamField, { ParamBits } from '../ParamField'
import { clearQuietBits, quietBits } from '../statustext'
import styles from '../Config.module.css'

// SERIALn_PROTOCOL. The firmware's own list is used when the descriptions
// have been downloaded; these are the ones that come up on this aircraft.
const PROTOCOLS = [
  [-1, 'None'], [1, 'MAVLink1'], [2, 'MAVLink2'], [3, 'Frsky D'],
  [4, 'Frsky SPort'], [5, 'GPS'], [7, 'Alexmos gimbal'], [8, 'Gimbal'],
  [9, 'Rangefinder'], [10, 'FrSky SPort Passthrough'], [11, 'Lidar360'],
  [13, 'Beacon'], [14, 'Volz servo'], [15, 'SBus servo'], [16, 'ESC telemetry'],
  [17, 'Devo telemetry'], [18, 'OpticalFlow'], [19, 'RobotisServo'],
  [20, 'NMEA output'], [21, 'WindVane'], [22, 'SLCAN'], [23, 'RCIN'],
  [24, 'MegaSquirt EFI'], [25, 'LTM'], [26, 'RunCam'], [27, 'HottTelem'],
  [28, 'Scripting'], [29, 'Crossfire VTX'], [30, 'Generator'],
  [31, 'Winch'], [32, 'MSP'], [33, 'DJI FPV'], [34, 'AirSpeed'],
  [35, 'ADSB'], [36, 'AHRS'], [37, 'SmartAudio'], [38, 'FETtecOneWire'],
  [39, 'Torqeedo'], [40, 'AIS'], [41, 'CoDevESC'], [42, 'DisplayPort'],
  [43, 'MAVLink High Latency'], [44, 'IRC Tramp'],
].map(([v, l]) => ({ value: String(v), label: `${v}: ${l}` }))

const BAUDS = [1, 2, 4, 9, 19, 38, 57, 111, 115, 230, 256, 460, 500, 921, 1500]
  .map((v) => ({ value: String(v), label: `${v * 1000}`.replace('1000000', '1000000') }))

// SERIALn_OPTIONS, which the firmware documents as a bitmask.
const OPTION_BITS = {
  0: 'InvertRX', 1: 'InvertTX', 2: 'HalfDuplex', 3: 'SwapTXRX',
  4: 'RX_PullDown', 5: 'RX_PullUp', 6: 'TX_PullDown', 7: 'TX_PullUp',
  8: 'RX_NoDMA', 9: 'TX_NoDMA', 10: 'Don’t forward MAVLink',
  11: 'DisableFIFO', 12: 'Ignore streamrate',
}
// MAVn_OPTIONS arrived in 4.7: the MAVLink-specific bits moved out of
// SERIALn_OPTIONS into their own parameter, one per MAVLink port.
const MAV_BITS = {
  0: 'Accept unsigned MAVLink2', 1: 'Don’t forward MAVLink',
  2: 'Ignore streamrate', 3: 'Forward packets failing CRC',
  4: 'Unicast',
}

/**
 * Two of those bits do more than their names suggest: they stop ArduPilot
 * sending status messages -- mode changes, pre-arm failures, every line the
 * flight controller writes for a human -- to the link they are set on, while
 * telemetry and commands keep working. See components/config/statustext.js.
 */
function QuietWarning({ form, name }) {
  const value = form.value(name, 0)
  const bits = quietBits(name, value)
  if (!bits.length) return null
  return (
    <p className={styles.quietWarn}>
      <Icon name="warn" size={14} />
      <span>
        Bit{bits.length > 1 ? 's' : ''} {bits.map((b) => b.bit).join(' and ')} (
        {bits.map((b) => b.why).join('; ')}) stop the flight controller sending
        status messages to this link, so mode changes and the reason an arming
        was refused never reach the dashboard.
      </span>
      <Button size="sm" variant="ghost" icon="check"
        onClick={() => form.set(name, clearQuietBits(name, value))}>
        Clear {bits.length > 1 ? 'them' : 'it'}
      </Button>
    </p>
  )
}

const atLeast = (version, major, minor) => {
  const m = /^(\d+)\.(\d+)/.exec(version || '')
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a > major || (a === major && b >= minor)
}

export default function PortsSection({ form, telemetry }) {
  const fw = telemetry?.fc?.version
  const hasMavOptions = atLeast(fw, 4, 7) || form.has('MAV1_OPTIONS')
  const ports = [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => form.has(`SERIAL${n}_PROTOCOL`))

  return (
    <>
      <Panel title="Serial ports" icon="link"
        actions={<span className={`${styles.pname} mono`}>SERIALn_*</span>}>
        <p className={styles.sectionHint}>
          What is wired to each UART. These take effect after a reboot — the
          flight controller sets the port up at startup.
          {hasMavOptions
            ? ' This firmware has MAVn_OPTIONS, so the MAVLink-specific settings live there rather than in the port options.'
            : ''}
        </p>
        {!ports.length && (
          <p className={styles.note}><Icon name="warn" size={14} />
            No SERIALn parameters in the table. Read the parameters first.
          </p>
        )}
        <div className={styles.portGrid}>
          {ports.map((n) => {
            const proto = form.value(`SERIAL${n}_PROTOCOL`, -1)
            const isMav = proto === 1 || proto === 2 || proto === 43
            // ArduPilot numbers the MAVLink channels in port order, so the
            // first MAVLink port is MAV1 and so on
            const mavIndex = isMav
              ? ports.filter((p) => {
                const q = form.value(`SERIAL${p}_PROTOCOL`, -1)
                return (q === 1 || q === 2 || q === 43) && p <= n
              }).length
              : null
            const mavName = mavIndex ? `MAV${mavIndex}_OPTIONS` : null
            return (
              <div key={n} className={styles.port}>
                <div className={styles.portHead}>
                  <strong className="mono">SERIAL{n}</strong>
                  {isMav && <span className={styles.tagMav}>MAV{mavIndex}</span>}
                </div>
                <div className={styles.grid}>
                  <ParamField form={form} name={`SERIAL${n}_PROTOCOL`} label="Protocol"
                    options={PROTOCOLS} />
                  <ParamField form={form} name={`SERIAL${n}_BAUD`} label="Baud rate"
                    options={BAUDS} />
                </div>
                <div className={styles.portOpts}>
                  {form.has(`SERIAL${n}_OPTIONS`) && (
                    <ParamBits form={form} name={`SERIAL${n}_OPTIONS`} label="Port options"
                      bits={OPTION_BITS} collapsible />
                  )}
                  {/* pre-4.7 the MAVLink bits live here, so warn on both */}
                  {isMav && form.has(`SERIAL${n}_OPTIONS`) && !hasMavOptions && (
                    <QuietWarning form={form} name={`SERIAL${n}_OPTIONS`} />
                  )}
                  {isMav && hasMavOptions && mavName && form.has(mavName) && (
                    <>
                      <ParamBits form={form} name={mavName} label="MAVLink options"
                        bits={MAV_BITS} collapsible
                        hint="Only on this MAVLink channel. On 4.7 and later these moved out of the port options." />
                      <QuietWarning form={form} name={mavName} />
                    </>
                  )}
                </div>
                {isMav && hasMavOptions && mavName && !form.has(mavName) && (
                  <p className={styles.muted}>
                    <span className="mono">{mavName}</span> is not in the table —
                    read the parameters again after changing the protocol.
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </Panel>
    </>
  )
}
