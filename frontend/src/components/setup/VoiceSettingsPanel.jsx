import { useEffect, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import { Field, FormGrid, Input, Select } from '../common/Field'
import Panel from '../common/Panel'
import styles from './Setup.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'

export default function VoiceSettingsPanel() {
  const { settings, saveSettings, system } = useDrone()
  const [v, setV] = useState(null)
  useEffect(() => { if (settings && !v) setV({ ...settings.voice }) }, [settings, v])
  if (!v) return null
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  const st = system?.voice

  return (
    <Panel title={tr('Voice instructions')} icon="mic"
      actions={<Button size="sm" variant="primary" onClick={() => saveSettings({ voice: v })}>{tr('Save')}</Button>}>
      <p className={styles.help}>
        {trx('Active engine: <b>{v}</b>{v2}. Spoken text only fills the instruction box; you still press Plan and Approve.', { v: st?.engine || '—', v2: st?.server_engines?.length ? tr(' (on the backend: {v})', { v: st.server_engines.join(', ') }) : tr(' (none on the backend: the browser is used)') })}
      </p>
      <FormGrid>
        <Field label={tr('Engine')}>
          <Select value={v.engine} onChange={set('engine')} options={[
            { value: 'auto', label: tr('Auto') }, { value: 'whisper', label: tr('faster-whisper (local, backend)') },
            { value: 'openai', label: tr('OpenAI-compatible STT server') }, { value: 'browser', label: tr('Browser') }]} />
        </Field>
        <Field label={tr('Whisper model')} hint="tiny, base, small … (pip install faster-whisper)">
          <Input value={v.whisper_model} onChange={set('whisper_model')} spellCheck={false} />
        </Field>
        <Field label={tr('STT server address')} hint={tr('…/v1 with /audio/transcriptions, e.g. a local whisper server')} wide>
          <Input value={v.stt_url} onChange={set('stt_url')} placeholder="http://localhost:8001/v1" spellCheck={false} />
        </Field>
        <Field label={tr('STT model')}><Input value={v.stt_model} onChange={set('stt_model')} spellCheck={false} /></Field>
        <Field label={tr('Language')}><Input value={v.language} onChange={set('language')} spellCheck={false} /></Field>
      </FormGrid>
    </Panel>
  )
}
