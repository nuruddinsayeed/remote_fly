import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import { Field, FormGrid, Input, Toggle } from '../common/Field'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './Setup.module.css'
import { tr } from '../../i18n'
import { trb } from '../../i18n/backend'

export default function LlmConfigPanel() {
  const { settings, saveSettings } = useDrone()
  const [form, setForm] = useState(null)
  const [test, setTest] = useState(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => { if (settings && !form) setForm({ ...settings.llm }) }, [settings, form])
  if (!form) return <Panel title={tr('Language model')} icon="brain"><p className={styles.muted}>{tr('Loading…')}</p></Panel>

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }))

  const runTest = async () => {
    setTesting(true); setTest(null)
    try {
      setTest(await api.testLlm({ url: form.url, model: form.model, api_key: form.api_key || '' }))
    } catch (e) {
      setTest({ ok: false, error: e.message })
    } finally { setTesting(false) }
  }

  const save = () => saveSettings({ llm: { ...form, timeout_s: Number(form.timeout_s), max_tokens: Number(form.max_tokens) } })

  return (
    <Panel title={tr('Language model')} icon="brain"
      actions={<Button size="sm" variant="primary" onClick={save}>{tr('Save')}</Button>}>
      <FormGrid>
        <Field label="DRONE_LLM_URL" hint={tr('OpenAI-compatible address up to /v1 (Ollama: http://localhost:11434/v1)')} wide>
          <Input value={form.url} onChange={set('url')} placeholder="http://localhost:11434/v1" spellCheck={false} />
        </Field>
        <Field label="DRONE_LLM_MODEL" hint={tr('e.g. gpt-oss:20b, qwen3:8b')}>
          <Input value={form.model} onChange={set('model')} list="llm-models" spellCheck={false} />
          <datalist id="llm-models">{(test?.models || []).map((m) => <option key={m} value={m} />)}</datalist>
        </Field>
        <Field label={tr('API key')} hint={settings.llm.api_key_set ? tr('A key is stored; leave empty to keep it') : tr('Only for servers that need one')}>
          <Input type="password" value={form.api_key || ''} onChange={set('api_key')} autoComplete="off" />
        </Field>
        <Field label={tr('Timeout (s)')}><Input type="number" min="5" value={form.timeout_s} onChange={set('timeout_s')} /></Field>
        <Field label={tr('Max tokens')}><Input type="number" min="256" step="256" value={form.max_tokens} onChange={set('max_tokens')} /></Field>
        <div className={styles.toggles}>
          <Toggle checked={form.no_think} onChange={set('no_think')} label={tr('Thinking off (--no-think)')} />
          <Toggle checked={form.json_mode} onChange={set('json_mode')} label={tr('JSON mode')} />
        </div>
      </FormGrid>

      <div className={styles.testRow}>
        <Button icon="link" onClick={runTest} loading={testing}>{tr('Test connection')}</Button>
        {test && (
          <span className={`${styles.result} ${test.ok ? styles.ok : styles.bad}`}>
            <Icon name={test.ok ? 'check' : 'warn'} size={15} />
            {test.ok ? tr('Connected · list {list_ms} ms · answer {chat_ms} ms', { list_ms: test.list_ms, chat_ms: test.chat_ms }) : trb(test.error)}
          </span>
        )}
      </div>
      {test?.models?.length > 0 && (
        <div className={styles.models}>
          <span className={styles.muted}>{tr('Models on the server (click to use):')}</span>
          {test.models.map((m) => (
            <button key={m} type="button" className={`${styles.modelChip} ${m === form.model ? styles.modelOn : ''}`}
              onClick={() => setForm((f) => ({ ...f, model: m }))}>{m}</button>
          ))}
        </div>
      )}
    </Panel>
  )
}
