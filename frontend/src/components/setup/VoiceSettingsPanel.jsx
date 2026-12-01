import { useEffect, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import { Field, FormGrid, Input, Select } from '../common/Field'
import Panel from '../common/Panel'
import styles from './Setup.module.css'

export default function VoiceSettingsPanel() {
  const { settings, saveSettings, system } = useDrone()
  const [v, setV] = useState(null)
  useEffect(() => { if (settings && !v) setV({ ...settings.voice }) }, [settings, v])
  if (!v) return null
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  const st = system?.voice

  return (
    <Panel title="Voice instructions" icon="mic"
      actions={<Button size="sm" variant="primary" onClick={() => saveSettings({ voice: v })}>Save</Button>}>
      <p className={styles.help}>
        Active engine: <strong>{st?.engine || '—'}</strong>
        {st?.server_engines?.length ? ` (on the backend: ${st.server_engines.join(', ')})` : ' (none on the backend: the browser is used)'}.
        Spoken text only fills the instruction box; you still press Plan and Approve.
      </p>
      <FormGrid>
        <Field label="Engine">
          <Select value={v.engine} onChange={set('engine')} options={[
            { value: 'auto', label: 'Auto' }, { value: 'whisper', label: 'faster-whisper (local, backend)' },
            { value: 'openai', label: 'OpenAI-compatible STT server' }, { value: 'browser', label: 'Browser' }]} />
        </Field>
        <Field label="Whisper model" hint="tiny, base, small … (pip install faster-whisper)">
          <Input value={v.whisper_model} onChange={set('whisper_model')} spellCheck={false} />
        </Field>
        <Field label="STT server address" hint="…/v1 with /audio/transcriptions, e.g. a local whisper server" wide>
          <Input value={v.stt_url} onChange={set('stt_url')} placeholder="http://localhost:8001/v1" spellCheck={false} />
        </Field>
        <Field label="STT model"><Input value={v.stt_model} onChange={set('stt_model')} spellCheck={false} /></Field>
        <Field label="Language"><Input value={v.language} onChange={set('language')} spellCheck={false} /></Field>
      </FormGrid>
    </Panel>
  )
}
