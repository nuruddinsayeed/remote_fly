import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { OS_LABEL, useOsDetect } from '../../hooks/useOsDetect'
import Button from '../common/Button'
import { Field, FormGrid, Input, Toggle } from '../common/Field'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './Setup.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { trb } from '../../i18n/backend'

const OS_HELP = {
  macos: 'The number is what you pass as --camera N. macOS lists its cameras in a different order from these numbers, and an iPhone (Continuity Camera) takes a number too, so press Probe and pick the capture card by its picture.',
  linux: 'The number is N of /dev/videoN. A USB card makes two nodes; use the first. Laptop cameras can take several numbers.',
  windows: 'Windows lists cameras by DirectShow index without names: press Probe and pick the capture card by its picture.',
}

export default function CameraSetupPanel() {
  const { settings, saveSettings, system, camera, notify } = useDrone()
  const browserOs = useOsDetect()
  const [os, setOs] = useState(null)
  const [list, setList] = useState(null)
  const [loading, setLoading] = useState(false)
  const [opening, setOpening] = useState(null)
  const [size, setSize] = useState(null)

  // OS: stored choice, else the backend's OS, else the browser's
  useEffect(() => {
    if (os || !settings) return
    const stored = settings.camera.os
    setOs(stored && stored !== 'auto' ? stored : system?.host_os || browserOs || 'linux')
    setSize({ width: settings.camera.width, height: settings.camera.height })
  }, [settings, system, browserOs, os])

  const load = useCallback(async (probe = false) => {
    if (!os) return
    setLoading(true)
    try { setList(await api.cameras(os, probe)) } catch (e) { notify(e.message, 'error') } finally { setLoading(false) }
  }, [os, notify])
  useEffect(() => { load(false) }, [load])

  const pickOs = (v) => { setOs(v); saveSettings({ camera: { os: v } }, true) }

  const open = async (index) => {
    setOpening(index)
    try {
      const st = await api.selectCamera(index)
      if (st.error) notify(tr('Camera {index}: {error}', { index, error: trb(st.error) }), 'error')
      else if (index != null) notify(tr('Camera {index} selected: use --camera {index}', { index }), 'ok', 3000)
    } catch (e) { notify(e.message, 'error') } finally { setOpening(null) }
  }

  const fromIntrinsics = settings?.camera?.size_from_intrinsics !== false
  const setFromIntrinsics = (on) => saveSettings({ camera: { size_from_intrinsics: on } }, true)
  const saveSize = () => saveSettings({ camera: { width: Number(size.width), height: Number(size.height) } })

  const detected = system?.host_os
  const req = camera?.requested || []
  return (
    <Panel title={tr('OS & camera')} icon="camera"
      actions={<Button size="sm" icon="refresh" onClick={() => load(true)} loading={loading}>{tr('Probe')}</Button>}>
      <div className={styles.osRow}>
        <div className={styles.osInfo}>
          <span className={styles.muted}>{tr('Detected')}</span>
          <strong>{detected ? OS_LABEL[detected] || detected : browserOs ? OS_LABEL[browserOs] : tr('unknown')}</strong>
          <span className={styles.muted}>
            {detected ? tr('(backend computer, where the camera is plugged in)') : tr('(from the browser)')}
          </span>
        </div>
        <div className={styles.segmented} role="radiogroup" aria-label={tr('Operating system')}>
          {['macos', 'linux', 'windows'].map((o) => (
            <button key={o} type="button" role="radio" aria-checked={os === o}
              className={os === o ? styles.segOn : ''} onClick={() => pickOs(o)}>{OS_LABEL[o]}</button>
          ))}
        </div>
      </div>
      <p className={styles.help}>{tr(OS_HELP[os])}</p>
      {list?.note && <p className={styles.note}><Icon name="warn" size={14} /> {trb(list.note)}</p>}

      <div className={styles.camLayout}>
        <div>
          <ul className={styles.camList}>
            {(list?.cameras || []).map((c) => {
              const selected = camera?.index === c.index
              return (
                <li key={`${c.index}-${c.name}`} className={`${selected ? styles.camOn : ''} ${c.video_node === false ? styles.camMeta : ''}`}>
                  {c.thumb
                    ? <img className={styles.camThumb} src={c.thumb} alt={tr('Camera {index}', { index: c.index })} />
                    : <div className={styles.camNum}>{c.index}</div>}
                  <div className={styles.camText}>
                    <strong>{c.thumb ? tr('Camera {index}', { index: c.index }) : trb(c.name)}</strong>
                    <span>
                      {c.path ? `${c.path} · ` : ''}
                      {c.frames ? `${c.width}×${c.height}` : c.opens === false ? tr('does not open')
                        : c.frames === false ? tr('opens, but no picture') : trb(c.hint) || ''}
                    </span>
                  </div>
                  <Button size="sm" variant={selected ? 'ok' : 'secondary'} loading={opening === c.index}
                    disabled={c.video_node === false || c.opens === false} onClick={() => open(c.index)}>
                    {selected ? tr('In use') : tr('Use')}
                  </Button>
                </li>
              )
            })}
            {list && !list.cameras?.length && <li className={styles.muted}>{tr('No cameras found. Plug in the capture card and press Probe.')}</li>}
          </ul>
          {list?.os_devices?.length > 0 && (
            <p className={styles.help}>
              {trx('macOS reports: <b>{v}</b>. That list is not in the same order as the numbers, so go by the pictures.', { v: list.os_devices.join(' · ') })}
            </p>
          )}
        </div>

        <div className={styles.preview}>
          {camera?.open ? (
            <img src={`${api.streamUrl}?preview=${camera.index}`} alt={tr('Camera {index} preview', { index: camera.index })} />
          ) : (
            <div className={styles.noPreview}><Icon name="camera" size={28} /> {trb(camera?.error) || tr('Select a camera to preview it')}</div>
          )}
          <div className={styles.previewBar}>
            <span className="mono">{camera?.open ? `--camera ${camera.index} · ${camera.width}×${camera.height} · ${camera.fps} fps` : tr('no camera open')}</span>
            {camera?.index != null && <Button size="sm" variant="ghost" onClick={() => open(null)}>{tr('Close')}</Button>}
          </div>
        </div>
      </div>

      <div className={styles.sizeRow}>
        <Toggle checked={fromIntrinsics} onChange={setFromIntrinsics}
          label={tr('Open the camera at the size the intrinsics file was calibrated at')} />
        <span className={`${styles.sizeInfo} mono`}>
          {tr('asks for {v}×{v2} ({v3})', { v: req[0] || '—', v2: req[1] || '—', v3: trb(camera?.size_source) || '—' })}
        </span>
      </div>
      {camera?.open && camera.size_matches === false && (
        <p className={styles.note}><Icon name="warn" size={14} />
          {tr('The camera gives {width}×{height} but {v}×{v2} was asked for: the stack will refuse to fly with these intrinsics. Pick another size the card supports, or recalibrate.', { width: camera.width, height: camera.height, v: req[0], v2: req[1] })}
        </p>
      )}
      {!fromIntrinsics && size && (
        <FormGrid>
          <Field label={tr('Capture width')}><Input type="number" value={size.width} onChange={(e) => setSize((s) => ({ ...s, width: e.target.value }))} /></Field>
          <Field label={tr('Capture height')}><Input type="number" value={size.height} onChange={(e) => setSize((s) => ({ ...s, height: e.target.value }))} /></Field>
          <Field label=" "><Button onClick={saveSize}>{tr('Apply size')}</Button></Field>
        </FormGrid>
      )}
    </Panel>
  )
}
