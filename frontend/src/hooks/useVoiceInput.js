import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { tr } from '../i18n'

// Push-to-talk. Prefers the backend's speech-to-text (local Whisper or a local
// OpenAI-compatible STT server); otherwise falls back to the browser's
// SpeechRecognition, which in Chrome sends audio to Google.
// The transcript is only placed in the instruction box: nothing is planned
// or flown until the operator presses Plan and then Approve.
export function useVoiceInput(onText) {
  const [status, setStatus] = useState(null)       // backend voice status
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [interim, setInterim] = useState('')
  const recRef = useRef(null)
  const chunks = useRef([])
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

  useEffect(() => { api.voiceStatus().then(setStatus).catch(() => setStatus(null)) }, [])

  const engine = status?.server_available ? tr('server · {engine}', { engine: status.engine }) : SR ? 'browser' : null

  const start = useCallback(async () => {
    setError(''); setInterim('')
    if (status?.server_available) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const mr = new MediaRecorder(stream)
        chunks.current = []
        mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop())
          setBusy(true)
          try {
            const r = await api.transcribe(new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' }))
            if (r.text) onText(r.text)
            else setError(tr('Nothing was recognised. Try again, closer to the microphone.'))
          } catch (e) { setError(e.message) } finally { setBusy(false) }
        }
        recRef.current = mr
        mr.start()
        setRecording(true)
      } catch (e) {
        setError(tr('Microphone unavailable: {message}', { message: e.message }))
      }
      return
    }
    if (SR) {
      const rec = new SR()
      rec.lang = status?.language === 'de' ? 'de-DE' : 'en-US'
      rec.interimResults = true
      rec.continuous = false
      rec.onresult = (e) => {
        let final = '', temp = ''
        for (const r of e.results) (r.isFinal ? (final += r[0].transcript) : (temp += r[0].transcript))
        setInterim(temp)
        if (final) onText(final.trim())
      }
      rec.onerror = (e) => setError(tr('Speech recognition: {error}', { error: e.error }))
      rec.onend = () => { setRecording(false); setInterim('') }
      recRef.current = rec
      rec.start()
      setRecording(true)
      return
    }
    setError(tr('No speech recognition available: install faster-whisper on the backend or use Chrome.'))
  }, [status, SR, onText])

  const stop = useCallback(() => {
    const r = recRef.current
    if (!r) return
    try { r.stop() } catch { /* already stopped */ }
    setRecording(false)
  }, [])

  return { engine, recording, busy, error, interim, start, stop, available: Boolean(engine) }
}
