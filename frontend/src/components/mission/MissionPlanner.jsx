import { useCallback, useEffect, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import { useVoiceInput } from '../../hooks/useVoiceInput'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import styles from './MissionPlanner.module.css'
import { tr } from '../../i18n'

const EXAMPLES = [
  'Look for a person and get closer to them, but not nearer than two metres',
  'Hover for ten seconds',
  'Turn around slowly and find a chair',
  'Climb to one metre, then hover for five seconds',
]

const BUSY = ['starting', 'running', 'landing', 'aborting']

export default function MissionPlanner({ compact = false }) {
  const { plan, planning, mission, settings } = useDrone()
  const [text, setText] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const onVoice = useCallback((t) => setText((cur) => (cur ? `${cur} ${t}` : t)), [])
  const voice = useVoiceInput(onVoice)
  const busy = BUSY.includes(mission?.status)

  useEffect(() => {
    if (!planning) { setElapsed(0); return undefined }
    const t0 = (planning.started || Date.now() / 1000) * 1000
    const iv = setInterval(() => setElapsed((Date.now() - t0) / 1000), 200)
    return () => clearInterval(iv)
  }, [planning])

  const submit = async (e) => {
    e?.preventDefault()
    if (!text.trim() || planning || busy) return
    try { await plan(text.trim()) } catch { /* toast shown */ }
  }

  const model = settings?.llm?.model || 'LLM'

  return (
    <Panel title={tr('Mission planner')} icon="brain" tone="accent"
      actions={<span className={`${styles.model} mono`}>{model}</span>}>
      <form onSubmit={submit} className={styles.form}>
        <div className={styles.inputWrap}>
          <textarea
            className={styles.input}
            rows={compact ? 3 : 4}
            value={text}
            placeholder={tr('What should the drone do?')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e) }}
            disabled={busy}
            aria-label={tr('Instruction for the drone')}
          />
          {voice.interim && <div className={styles.interim}>{voice.interim}…</div>}
        </div>

        <div className={styles.row}>
          <button
            type="button"
            className={`${styles.mic} ${voice.recording ? styles.rec : ''}`}
            onClick={voice.recording ? voice.stop : voice.start}
            disabled={!voice.available || voice.busy || busy}
            title={!voice.available ? tr('No speech recognition available')
              : voice.engine === 'browser'
                ? tr('Speak the instruction (browser speech: audio may go to an online service; Whisper on the backend keeps it local, Setup › Voice)')
                : tr('Speak the instruction ({engine})', { engine: voice.engine })}
            aria-pressed={voice.recording}
          >
            {voice.busy ? <span className={styles.spin} /> : <Icon name={voice.recording ? 'stop' : 'mic'} size={18} />}
          </button>
          {(voice.recording || voice.busy) && (
            <span className={styles.voiceNote}>{voice.recording ? tr('Listening…') : tr('Transcribing…')}</span>
          )}
          <Button type="submit" variant="primary" icon="send" loading={!!planning}
            disabled={!text.trim() || busy} className={styles.go}
            title={tr('Show the plan for approval (Ctrl+Enter)')}>
            {planning ? tr('Planning {s} s', { s: elapsed.toFixed(1) }) : tr('Plan|verb')}
          </Button>
        </div>
        {voice.error && <p className={styles.error}>{voice.error}</p>}

        {!compact && (
          <>
            <div className={styles.examples}>
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" className={styles.chip} onClick={() => setText(tr(ex))} disabled={busy}>{tr(ex)}</button>
              ))}
            </div>
            <p className={styles.hint}>{tr('Nothing flies until you approve the plan.')} <kbd>{tr('Ctrl')}</kbd>+<kbd>Enter</kbd> {tr('plans.')}</p>
          </>
        )}
      </form>
    </Panel>
  )
}
