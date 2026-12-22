import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Icon from '../common/Icon'
import styles from './FpvFeed.module.css'
import { tr } from '../../i18n'
import { trb } from '../../i18n/backend'

const fmt = (v, d = 1) => (v == null || Number.isNaN(v) ? '—' : Number(v).toFixed(d))

function HeadingTape({ heading }) {
  // 120° window, a tick every 10°, a number every 30°
  const h = heading ?? 0
  const ticks = []
  for (let a = Math.floor((h - 60) / 10) * 10; a <= h + 60; a += 10) {
    const x = 50 + ((a - h) / 120) * 100
    const n = ((a % 360) + 360) % 360
    const label = { 0: 'N', 90: tr('E'), 180: 'S', 270: 'W' }[n] ?? (n % 30 === 0 ? String(n).padStart(3, '0') : null)
    ticks.push(
      <g key={a}>
        <line x1={x} x2={x} y1={label ? 0 : 1.6} y2={4} />
        {label && <text x={x} y={8.4}>{label}</text>}
      </g>,
    )
  }
  return (
    <svg className={styles.tape} viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden>
      {ticks}
      <path className={styles.caret} d="M48.6 0 L50 2 L51.4 0 Z" />
    </svg>
  )
}

export default function FpvFeed({ tall = false }) {
  const { camera, telemetry: t, detections, mission } = useDrone()
  const [streamKey, setStreamKey] = useState(0)
  const open = camera?.open
  const w = camera?.width || 720
  const h = camera?.height || 576
  // analog PAL/NTSC frames are shown 4:3 (their pixels are not square)
  const ratio = (w === 720 && (h === 576 || h === 480)) ? 4 / 3 : w / h

  useEffect(() => { setStreamKey((k) => k + 1) }, [camera?.index, open])

  const fresh = detections && Date.now() / 1000 - detections.t < 1.0
  const objects = fresh ? detections.objects || [] : []
  const active = mission?.items?.find((i) => i.state === 'active')

  return (
    <div className={`${styles.wrap} ${tall ? styles.tall : ''}`}>
      <div className={styles.frame} style={{ aspectRatio: ratio, '--ratio': ratio }}>
        {open ? (
          <img key={streamKey} className={styles.video} src={`${api.streamUrl}?k=${streamKey}`} alt={tr('Live FPV video')}
            onError={() => setTimeout(() => setStreamKey((k) => k + 1), 2000)} />
        ) : (
          <div className={styles.placeholder}>
            <Icon name="camera" size={40} strokeWidth={1.4} />
            <strong>{camera?.released_for_mission ? tr('Camera handed to the mission') : tr('No video')}</strong>
            <span>
              {camera?.released_for_mission
                ? tr("The mission's detector has the capture device; the feed returns after landing.")
                : trb(camera?.error) || tr('Pick the capture card in Setup > Camera.')}
            </span>
          </div>
        )}

        {/* detections from the stack's flight log */}
        <svg className={styles.boxes} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
          {objects.filter((o) => o.bbox).map((o) => {
            const [x1, y1, x2, y2] = o.bbox
            return <rect key={`${o.label}-${o.track_id}`} x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
          })}
        </svg>
        {objects.filter((o) => o.bbox).map((o) => (
          <span key={`l-${o.label}-${o.track_id}`} className={styles.boxLabel}
            style={{ left: `${o.bbox[0] * 100}%`, top: `${o.bbox[1] * 100}%` }}>
            {o.label} #{o.track_id}{o.range_m != null ? ` · ${o.range_m.toFixed(2)} m` : ''}
          </span>
        ))}

        {/* HUD */}
        <div className={styles.hud}>
          <div className={styles.topRow}>
            <span className={`${styles.badge} ${open ? styles.live : ''}`}>
              <i /> {open ? tr('LIVE') : tr('NO SIGNAL')}
            </span>
            <HeadingTape heading={t?.heading_deg} />
            <span className={`${styles.badge} mono`}>{open ? `${w}×${h} · ${fmt(camera?.fps, 0)} fps` : '—'}</span>
          </div>
          <div className={styles.headingNum + ' mono'}>{t?.heading_deg != null ? String(Math.round(t.heading_deg) % 360).padStart(3, '0') + '°' : '---'}</div>

          <div className={styles.reticle} aria-hidden>
            <span /><span /><span /><span />
          </div>

          <div className={`${styles.side} ${styles.left}`}>
            <small>GS</small>
            <strong className="mono">{fmt(t?.speed?.ground_mps)}</strong>
            <small>m/s</small>
          </div>
          <div className={`${styles.side} ${styles.right}`}>
            <small>{t?.altitude?.rangefinder_m != null ? 'RNG' : 'ALT'}</small>
            <strong className="mono">{fmt(t?.altitude?.rangefinder_m ?? t?.altitude?.relative_m, 2)}</strong>
            <small>m</small>
          </div>

          <div className={styles.bottomRow}>
            <span className={`${styles.badge} ${t?.armed ? styles.armed : ''}`}>
              {t?.armed ? tr('ARMED') : tr('DISARMED')} · {t?.mode || '—'}
            </span>
            {active && <span className={`${styles.badge} ${styles.step}`}>{trb(active.label)}</span>}
            <span className={`${styles.badge} mono`}>
              {fmt(t?.battery?.voltage, 2)} V · {t?.battery?.remaining_pct ?? '—'}%
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
