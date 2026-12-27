import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { useDrone } from '../context/DroneContext'
import Icon from '../components/common/Icon'
import EmergencyLandButton from '../components/layout/EmergencyLandButton'
import FilterReview from '../components/filter/FilterReview'
import FcLogList from '../components/logs/FcLogList'
import LogTransfer from '../components/logs/LogTransfer'
import SavedLogs from '../components/logs/SavedLogs'
import { MISSION_ACTIVE } from '../lib/status'
import cfg from '../components/config/Config.module.css'
import styles from './Views.module.css'
import { tr } from '../i18n'

// Vertical, like the Configure tab, because the horizontal row at the top is
// already the main navigation and a second one under it reads as a mistake.
const PAGES = [
  { id: 'fc', label: 'Flight controller logs', icon: 'download' },
  { id: 'filter', label: 'Filter review', icon: 'sliders' },
]

// The flight controller's own `.bin` logs: the IMU, the estimator and the
// vibration data that the ground-station log does not carry, and that the
// analysis tools in drone_agent/tools/ read.
//
// Everything here is slow by nature — a log comes down 90 bytes at a time
// over the same radio the aircraft flies on — so the view is built around
// showing the real rate and letting a transfer be stopped and resumed rather
// than pretending it is quick.
export default function LogsView() {
  const { telemetry, mission, logProgress, notify } = useDrone()
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState('')
  const [confirmErase, setConfirmErase] = useState(false)
  const [page, setPage] = useState('fc')

  const missionActive = MISSION_ACTIVE.has(mission?.status)
  const transfer = logProgress?.transfer || state?.transfer
  const running = transfer?.status === 'running'

  const load = useCallback(async () => {
    try { setState(await api.fcLogs()) } catch (e) { notify(tr('Logs: {why}', { why: e.message }), 'error', 8000) }
  }, [notify])
  useEffect(() => { load() }, [load])

  // when a transfer ends, re-read: the saved-file list has a new entry
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running) load()
    wasRunning.current = running
  }, [running, load])

  const act = async (what, fn, okMsg) => {
    setBusy(what)
    try {
      const r = await fn()
      if (okMsg) notify(okMsg(r), 'ok', 6000)
      await load()
      return r
    } catch (e) {
      notify(e.message, 'error', 10000)
    } finally {
      setBusy('')
    }
  }

  const refresh = () => act('refresh', api.refreshFcLogs,
    (r) => (r.count === 1 ? tr('1 log on the flight controller.') : r.count ? tr('{n} logs on the flight controller.', { n: r.count })
      : tr('The flight controller listed no logs.')))
  const download = (id) => act(`dl${id}`, () => api.downloadFcLog(id))
  const cancel = () => act('cancel', api.cancelFcLog)
  const erase = async () => {
    setConfirmErase(false)
    await act('erase', api.eraseFcLogs,
      (r) => tr('Erase sent. The flight controller now lists {n} log(s).', { n: r.remaining }))
  }

  const showLand = !!telemetry?.armed || missionActive

  return (
    <div className={page === 'fc' ? styles.logs : styles.config}>
      <nav className={cfg.sideNav} aria-label={tr('Log pages')}>
        {PAGES.map((p) => (
          <button key={p.id} type="button"
            className={`${cfg.navItem} ${page === p.id ? cfg.navOn : ''}`}
            onClick={() => setPage(p.id)} aria-label={tr(p.label)}>
            <Icon name={p.icon} size={17} />
            <span>{tr(p.label)}</span>
          </button>
        ))}
        {showLand && <div className={cfg.navLand}><EmergencyLandButton /></div>}
      </nav>

      {page === 'fc' ? (
        <>
          <div className={`${styles.pCol} ${styles.pSide}`}>
            <LogTransfer transfer={transfer} onCancel={cancel} busy={busy === 'cancel'} />
            <SavedLogs files={state?.files || []} dir={state?.dir} {...(__AUTOFLIGHT__ ? {} : { onChange: load })} />
          </div>
          <div className={styles.pCol}>
            <FcLogList state={state} transfer={transfer} running={running} busy={busy}
              missionActive={missionActive} telemetry={telemetry}
              confirmErase={confirmErase} onConfirmErase={setConfirmErase}
              onRefresh={refresh} onDownload={download} onErase={erase} onCancel={cancel} />
          </div>
        </>
      ) : (
        <div className={styles.pCol}>
          <FilterReview />
        </div>
      )}
    </div>
  )
}
