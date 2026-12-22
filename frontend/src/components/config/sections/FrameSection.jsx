import Icon from '../../common/Icon'
import Panel from '../../common/Panel'
import FrameDiagram from '../FrameDiagram'
import { CLASSES, TYPE_NAME, classOf, layoutFor } from '../frames'
import styles from '../Config.module.css'
import { tr } from '../../../i18n'

// FRAME_CLASS and FRAME_TYPE: how many motors, where they are, and which way
// their propellers turn. Everything else about the aircraft follows from this,
// so it is the first page.
export default function FrameSection({ form }) {
  const cls = form.value('FRAME_CLASS', 1)
  const type = form.value('FRAME_TYPE', 1)
  const c = classOf(cls)
  const types = c ? c.types : []
  const unsupported = !!c && !layoutFor(cls, type)

  const pickClass = (v) => {
    const next = classOf(v)
    form.set('FRAME_CLASS', v)
    // a type the new class does not build would leave the aircraft on a frame
    // the firmware cannot construct, so it moves to that class's first type
    if (next && !next.types.includes(Number(type))) form.set('FRAME_TYPE', next.types[0])
  }

  return (
    <>
      <Panel title={tr('Frame class')} icon="drone"
        actions={<span className={`${styles.pname} mono`}>FRAME_CLASS = {form.value('FRAME_CLASS', 0)}</span>}>
        <p className={styles.sectionHint}>
          {tr('How many motors the aircraft has and how they are arranged. Changing it rebuilds the whole mixer, so it needs a reboot before the aircraft will fly on it.')}
        </p>
        <div className={styles.frameGrid}>
          {CLASSES.map((k) => (
            <button key={k.value} type="button"
              className={`${styles.frameCard} ${Number(cls) === k.value ? styles.frameOn : ''}`}
              onClick={() => pickClass(k.value)}>
              <FrameDiagram frameClass={k.value} frameType={k.types[0]} size={104} labels={false} />
              <span className={styles.frameName}>{k.label}</span>
              <span className={styles.frameSub}>{tr('{motors} motors', { motors: k.motors })}</span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel title={tr('Frame type')} icon="setup"
        actions={<span className={`${styles.pname} mono`}>FRAME_TYPE = {form.value('FRAME_TYPE', 0)}</span>}>
        {!c ? (
          <p className={styles.note}>
            <Icon name="warn" size={14} />
            {tr('FRAME_CLASS is {v}, which this page does not configure — a helicopter, tailsitter or scripting frame. Use the Params tab for those.', { v: form.value('FRAME_CLASS', 0) })}
          </p>
        ) : c.fixedType ? (
          <p className={styles.sectionHint}>
            {tr('A tricopter has one layout, and its yaw comes from the tail servo rather than from propeller torque, so FRAME_TYPE is ignored.')}
          </p>
        ) : (
          <>
            <p className={styles.sectionHint}>
              {tr('The motor layout within that class. The numbers are the motor numbers ArduPilot uses, and the arrows are which way each propeller turns.')}
            </p>
            <div className={styles.frameGrid}>
              {types.map((t) => (
                <button key={t} type="button"
                  className={`${styles.frameCard} ${Number(type) === t ? styles.frameOn : ''}`}
                  onClick={() => form.set('FRAME_TYPE', t)}>
                  <FrameDiagram frameClass={cls} frameType={t} size={128} />
                  <span className={styles.frameName}>{tr(TYPE_NAME[t]) || tr('Type {t}', { t })}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {unsupported && (
          <p className={styles.note}>
            <Icon name="warn" size={14} />
            {tr('ArduPilot does not build FRAME_TYPE {type} for this class. Pick one of the layouts above.', { type })}
          </p>
        )}
        <p className={styles.sectionHint}>
          {tr("These diagrams come from ArduPilot's own motor table, so they are what the firmware expects. Whether this aircraft is wired that way is what Motors → Motor test is for.")}
        </p>
      </Panel>
    </>
  )
}
