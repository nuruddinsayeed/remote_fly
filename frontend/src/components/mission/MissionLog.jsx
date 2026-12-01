import { useEffect, useMemo, useRef, useState } from 'react'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Panel from '../common/Panel'
import styles from './MissionLog.module.css'

const FILTERS = [
  ['all', 'All'], ['stack', 'Stack'], ['mission', 'Mission'], ['operator', 'Operator'],
  ['planner', 'Planner'], ['safety', 'Safety'], ['fc', 'FC'],
]

export default function MissionLog({ height }) {
  const { logs } = useDrone()
  const [filter, setFilter] = useState('all')
  const [follow, setFollow] = useState(true)
  const box = useRef(null)

  const rows = useMemo(() => (filter === 'all' ? logs : logs.filter((l) => l.source === filter)), [logs, filter])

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

  const download = () => {
    const text = logs.map((l) => `${new Date(l.t * 1000).toISOString()} [${l.source}] ${l.level.toUpperCase()} ${l.text}`).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    a.download = `mission-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.txt`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Panel title="Logs" icon="log" className={styles.panel} bodyClass={styles.body}
      actions={<Button size="sm" variant="ghost" onClick={download}>Export</Button>}>
      <div className={styles.toolbar}>
        <div className={styles.filters} role="tablist">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id}
              className={`${styles.filter} ${filter === id ? styles.on : ''}`} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
        <label className={styles.follow}>
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> follow
        </label>
      </div>
      <div ref={box} className={styles.list} style={height ? { height } : undefined}
        onScroll={(e) => {
          const el = e.currentTarget
          const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24
          if (atEnd !== follow) setFollow(atEnd)
        }}>
        {rows.length === 0 && <div className={styles.empty}>No log lines yet.</div>}
        {rows.map((l, i) => (
          <div key={`${l.t}-${i}`} className={`${styles.line} ${styles[l.level] || ''}`}>
            <time className="mono">{new Date(l.t * 1000).toLocaleTimeString([], { hour12: false })}</time>
            <span className={`${styles.src} ${styles['s_' + l.source] || ''}`}>{l.source}</span>
            <span className={`${styles.text} mono`}>{l.text}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
