import { useEffect, useMemo, useRef, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Panel from '../common/Panel'
import styles from './MissionLog.module.css'
import { tr } from '../../i18n'

const FILTERS = [
  ['all', 'All'], ...(__AUTOFLIGHT__ ? [['stack', 'Stack'], ['mission', 'Mission']] : []), ['operator', 'Operator'],
  ...(__AUTOFLIGHT__ ? [['planner', 'Planner']] : []), ['safety', 'Safety'], ['fc', 'FC'],
]

export default function MissionLog({ height }) {
  const { logs, telemetry } = useDrone()
  const [filter, setFilter] = useState('all')
  const [follow, setFollow] = useState(true)
  const box = useRef(null)

  const rows = useMemo(() => (filter === 'all' ? logs : logs.filter((l) => l.source === filter)), [logs, filter])

  // The flight controller has not said a word since the link came up. That is
  // not a dashboard fault and not a quiet flight: ArduPilot refuses to send
  // status messages to a link marked private or unicast, so the backend goes
  // and reads the option parameters and names the one responsible.
  const q = telemetry?.fc_quiet
  const quiet = q?.quiet && (filter === 'all' || filter === 'fc')

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [rows, follow])

  // keep the newest line in view when the box changes size (window resize,
  // the video above it growing or shrinking, a banner appearing)
  const followRef = useRef(follow)
  followRef.current = follow
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => { if (followRef.current) el.scrollTop = el.scrollHeight })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const srcLabel = (s) => { const f = FILTERS.find(([id]) => id === s); return f ? tr(f[1]) : s }
  const download = () => {
    const text = logs.map((l) => `${new Date(l.t * 1000).toISOString()} [${l.source}] ${l.level.toUpperCase()} ${l.text}`).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    a.download = `${__AUTOFLIGHT__ ? 'mission' : 'remotefly'}-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.txt`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Panel title={tr('Logs')} icon="log" className={styles.panel} bodyClass={styles.body}
      actions={<Button size="sm" variant="ghost" onClick={download}>{tr('Export')}</Button>}>
      <div className={styles.toolbar}>
        <div className={styles.filters} role="tablist">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id}
              className={`${styles.filter} ${filter === id ? styles.on : ''}`} onClick={() => setFilter(id)}>{tr(label)}</button>
          ))}
        </div>
        <label className={styles.follow}>
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> {tr('follow')}
        </label>
      </div>
      {quiet && (
        <div className={styles.quiet} role="status">
          <strong>{tr('Nothing from the flight controller on this link.')}</strong>
          {q.suspects?.length ? (
            <>
              {' '}
              {q.suspects.map((s) => (
                <span key={s.param}>
                  <span className="mono">{s.param}</span>
                  {` = ${s.value} `}
                </span>
              ))}
              {tr('stops ArduPilot sending status messages here — mode changes and pre-arm reasons are dropped before they leave the board. Clear it in')}
              {' '}<strong>{tr('Configure')}&nbsp;→&nbsp;{tr('Ports')}</strong>{tr(', then reboot.')}
            </>
          ) : q.checked ? (
            <> {tr('No mode change or pre-arm message has arrived in {s} s, and none of the MAVLink option bits explain it. Check that the link is MAVLink 2 end to end.', { s: Math.round(q.since_s) })}</>
          ) : (
            <> {tr('Checking which parameter is blocking them…')}</>
          )}
        </div>
      )}
      <div ref={box} className={styles.list} style={height ? { height } : undefined}
        onScroll={(e) => {
          const el = e.currentTarget
          const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24
          if (atEnd !== follow) setFollow(atEnd)
        }}>
        {rows.length === 0 && <div className={styles.empty}>{tr('No log lines yet.')}</div>}
        {rows.map((l, i) => (
          <div key={`${l.t}-${i}`} className={`${styles.line} ${styles[l.level] || ''}`}>
            <time className="mono">{new Date(l.t * 1000).toLocaleTimeString([], { hour12: false })}</time>
            <span className={`${styles.src} ${styles['s_' + l.source] || ''}`}>{srcLabel(l.source)}</span>
            <span className={`${styles.text} mono`}>{l.text}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
