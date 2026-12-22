import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import ParamField, { ParamBits } from '../ParamField'
import PortsVisual from '../ports/PortsVisual'
import {
  IS_MAV, baudOf, baudOptions, mavChannel, portsOf, protocolOf, protocolOptions,
} from '../ports/devices'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'
import { trx } from '../../../i18n/rich'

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

const atLeast = (version, major, minor) => {
  const m = /^(\d+)\.(\d+)/.exec(version || '')
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a > major || (a === major && b >= minor)
}

export default function PortsSection({ form, telemetry, notify }) {
  const fw = telemetry?.fc?.version
  const hasMavOptions = atLeast(fw, 4, 7) || form.has('MAV1_OPTIONS')
  // SERIAL0 is the USB console: counted for the MAVLink numbering, but not
  // in this list, because there is nothing useful to change on it from here
  const ports = portsOf(form)
  const usbIsMav = form.has('SERIAL0_PROTOCOL') && IS_MAV(protocolOf(form, 0))

  const toCard = (n) => {
    const card = document.getElementById(`port-${n}`)
    card?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    card?.querySelector('select')?.focus({ preventScroll: true })
  }

  return (
    <>
      {ports.length > 0 && (
        <Panel title={tr('What is connected')} icon="link">
          <p className={styles.sectionHint}>
            {tr('Press a port on the flight controller to choose the device that is plugged into it. Its protocol, baud rate and options are filled in for you, and nothing is sent until you write the changes.')}
          </p>
          <PortsVisual form={form} telemetry={telemetry} notify={notify}
            mavOptions={hasMavOptions} onByHand={toCard} />
        </Panel>
      )}

      <Panel title={tr('Every port by hand')} icon="sliders"
        actions={<span className={`${styles.pname} mono`}>SERIALn_*</span>}>
        <p className={styles.sectionHint}>
          {tr('The same ports as plain settings. These take effect after a reboot — the flight controller sets the port up at startup.{v}{v2} Turning a port into or out of MAVLink here renumbers the ones after it and leaves their MAVLink settings behind; the picture above moves them along.', { v: hasMavOptions
            ? tr(' This firmware has MAVn_OPTIONS, so the MAVLink-specific settings live there rather than in the port options.')
            : '', v2: usbIsMav
            ? tr(' SERIAL0 is the USB console and is MAVLink, so it takes MAV1 — which is why the first MAVLink port below is MAV2.')
            : '' })}
        </p>
        {!ports.length && (
          <p className={styles.note}><Icon name="warn" size={14} />
            {tr('No SERIALn parameters in the table. Read the parameters first.')}
          </p>
        )}
        <div className={styles.portGrid}>
          {ports.map((n) => {
            const isMav = IS_MAV(protocolOf(form, n))
            const mavIndex = isMav ? mavChannel(form, n) : null
            const mavName = mavIndex ? `MAV${mavIndex}_OPTIONS` : null
            return (
              <div key={n} id={`port-${n}`} className={styles.port}>
                <div className={styles.portHead}>
                  <strong className="mono">SERIAL{n}</strong>
                  {isMav && <span className={styles.tagMav}>MAV{mavIndex}</span>}
                </div>
                <div className={styles.grid}>
                  <ParamField form={form} name={`SERIAL${n}_PROTOCOL`} label={tr('Protocol')}
                    options={protocolOptions(protocolOf(form, n))} />
                  <ParamField form={form} name={`SERIAL${n}_BAUD`} label={tr('Baud rate')}
                    options={baudOptions(baudOf(form, n))} />
                </div>
                <div className={styles.portOpts}>
                  {form.has(`SERIAL${n}_OPTIONS`) && (
                    <ParamBits form={form} name={`SERIAL${n}_OPTIONS`} label={tr('Port options')}
                      bits={OPTION_BITS} collapsible />
                  )}
                  {isMav && hasMavOptions && mavName && form.has(mavName) && (
                    <ParamBits form={form} name={mavName} label={tr('MAVLink options')}
                      bits={MAV_BITS} collapsible
                      hint={tr('Only on this MAVLink channel. On 4.7 and later these moved out of the port options.')} />
                  )}
                </div>
                {isMav && hasMavOptions && mavName && !form.has(mavName) && (
                  <p className={styles.muted}>
                    {trx('<mono>{mavName}</mono> is not in the table — read the parameters again after changing the protocol.', { mavName })}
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
