import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import Icon from '../common/Icon'
import CalVideo from './CalVideo'
import s from './CameraCal.module.css'
import { tr } from '../../i18n'
import { trx } from '../../i18n/rich'
import { trb } from '../../i18n/backend'

// Camera calibration, Setup → Drones → camera button. A full page at
// #setup/camera/<drone>.
//
// The backend does the work with the stack's own tools/calibrate_camera.py
// (board finder, still-board gate, both lens models fitted, outlier views
// dropped, the straightness test, the tilt from a wall), on the camera it
// already has open. This page shows what it sees and asks for nothing that
// can be worked out: no keys to press, no numbers to read off a picture. The
// board still has to be held and two heights measured, which are the parts
// a person does.
//
// The session lives in the backend and its progress arrives as `camcal` on
// the WebSocket, so leaving the page pauses it rather than losing it.

const STEPS = [
  { id: 'prepare', label: 'Prepare' },
  { id: 'lens', label: 'Lens' },
  { id: 'check', label: 'Check' },
  { id: 'tilt', label: 'Tilt' },
  { id: 'save', label: 'Save' },
]
const PAPERS = [
  { id: 'a4', label: 'A4' }, { id: 'a3', label: 'A3' }, { id: 'a2', label: 'A2' },
  { id: 'a1', label: 'A1' }, { id: 'letter', label: 'Letter' },
]
const ROW = ['top', 'middle', 'bottom']
const COL = ['left', 'centre', 'right']

function stepOf(sess, page) {
  const st = sess?.status || 'idle'
  if (st === 'saved') return 'done'
  if (st === 'verifying') return 'check'
  if (st === 'fitted') return page
  if (st === 'capturing' || st === 'fitting' || st === 'paused') return 'lens'
  if (st === 'error' && sess.views.length) return 'lens'
  return 'prepare'
}

// Where the fewest views are, said the way you would say it to someone holding the board.
function nextCell(cov) {
  if (!cov) return null
  let best = null
  cov.forEach((row, r) => row.forEach((n, c) => {
    if (best === null || n < best.n) best = { n, r, c }
  }))
  if (!best || best.n > 1) return null
  // the English phrase, looked up whole: German needs an article and a case
  return tr(best.r === 1 && best.c === 1 ? 'the middle' : best.r === 1 ? `the ${COL[best.c]} edge`
    : best.c === 1 ? `the ${ROW[best.r]} edge` : `the ${ROW[best.r]}-${COL[best.c]} corner`)
}

const viewList = (idx) => idx.map((i) => `#${i + 1}`).join(', ')
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x))
const poorFit = (sess) => {
  const f = sess?.fits?.find((x) => x.id === sess.chosen)
  return !!f && (f.summary.verdict === 'high' || sess.verify?.per?.[f.id]?.verdict === 'poor')
}

export default function CameraCalWizard({ droneId }) {
  const { camcal, setCamcal, camera, mission, notify, refreshSettings } = useDrone()
  const [info, setInfo] = useState(null)
  const [loadErr, setLoadErr] = useState('')
  const [busy, setBusy] = useState('')
  const [page, setPage] = useState('check')          // check | tilt | save, once fitted
  const [board, setBoard] = useState({ cols: 9, rows: 6, square_mm: 55, paper: 'a2' })
  const [pendingEx, setPendingEx] = useState([])      // views to leave out at the next refit
  const [jv, setJv] = useState(null)                  // where the wall meets the floor, clicked
  const [tiltForm, setTiltForm] = useState({ H: '', C: '', D: '', byDistance: false })

  const load = useCallback(async () => {
    try {
      const r = await api.camcal(droneId)
      setInfo(r)
      setCamcal(r)
      if (r.drone_id === droneId && r.board) setBoard((b) => ({ ...b, ...r.board }))
      const ti = r.drone_id === droneId ? r.tilt?.inputs : null
      if (ti) {
        setTiltForm({ H: String(ti.mark_height), C: String(ti.camera_height), D: ti.distance ? String(ti.distance) : '', byDistance: !!ti.distance })
        if (ti.junction_v) setJv(ti.junction_v)
      }
    } catch (e) { setLoadErr(e.message) }
  }, [droneId, setCamcal])
  useEffect(() => { load() }, [load])

  const sess = camcal && camcal.drone_id === droneId ? camcal : null
  const other = camcal && camcal.drone_id && camcal.drone_id !== droneId
    && !['idle', 'saved'].includes(camcal.status) ? camcal : null
  const step = stepOf(sess, page)
  const chosenFit = sess?.fits?.find((f) => f.id === sess.chosen)
  const fitKey = `${sess?.sid}:${sess?.chosen}:${(chosenFit?.excluded || []).join(',')}`
  useEffect(() => { setPendingEx(chosenFit?.excluded || []) }, [fitKey])        // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sess && sess.status !== 'fitted' && sess.status !== 'verifying') setPage('check') }, [sess?.status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving the page pauses a capture; the views are kept for when it is opened again.
  const statusRef = useRef(null)
  statusRef.current = sess?.status
  useEffect(() => () => {
    if (['capturing', 'verifying'].includes(statusRef.current)) api.camcalStop().catch(() => {})
  }, [])

  const run = async (key, fn, ok) => {
    setBusy(key)
    try {
      const r = await fn()
      if (r && r.sid) setCamcal((c) => ({ ...(c || {}), ...r }))
      if (ok) notify(ok, 'ok', 3500)
      return r || true
    } catch (e) {
      notify(e.message, 'error', 9000)
      return null
    } finally { setBusy('') }
  }

  const flying = MISSION_ACTIVE.has(mission?.status)
  const drone = info?.drone
  const tools = info?.tools
  const leave = () => { window.location.hash = 'setup' }

  const tiltPick = useMemo(() => (step === 'tilt' && sess?.tilt_geom
    ? { ...sess.tilt_geom, jv, onPick: (v) => setJv(Math.round(v * 10000) / 10000) } : null),
  [step, sess?.tilt_geom, jv])

  if (loadErr) {
    return (
      <div className={s.page}>
        <Header name="" step="prepare" onBack={leave} />
        <div className={s.fatal}><Icon name="warn" size={18} /> {loadErr}
          <Button variant="ghost" onClick={leave}>{tr('Back to Setup')}</Button></div>
      </div>
    )
  }
  if (!info) return <div className={s.page}><Header name="" step="prepare" onBack={leave} /><p className={s.muted}>{tr('Loading…')}</p></div>

  const start = () => run('start', () => api.camcalStart({ drone_id: droneId, cols: +board.cols, rows: +board.rows, square_mm: +board.square_mm }))
  const size = sess?.size || (camera?.open ? [camera.width, camera.height] : null)
  const verifying = sess?.status === 'verifying'
  const showLive = ['capturing', 'verifying'].includes(sess?.status)
  const editViews = step === 'check' && sess?.status === 'fitted'

  return (
    <div className={s.page}>
      <Header name={drone?.name} step={step} onBack={leave} />
      <div className={s.body}>
        <div className={s.stage} style={size && size[0] ? { '--ar': size[0] / size[1] } : undefined}>
          <CalVideo size={size} board={sess?.board || board}
            live={showLive ? sess?.live : null}
            views={step === 'lens' ? sess?.views : null}
            checks={verifying || step === 'check' ? sess?.verify?.views : null}
            grid={step === 'lens' || verifying}
            tilt={tiltPick}
            cameraOk={!!camera?.open} />
          {sess && sess.views.length > 0 && (step === 'lens' || step === 'check') && (
            <ViewStrip sid={sess.sid} views={sess.views}
              perView={step === 'check' ? chosenFit?.summary?.per_view : null}
              pending={editViews ? pendingEx : null}
              onToggle={(i) => setPendingEx((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].sort((a, b) => a - b)))} />
          )}
        </div>
        <aside className={s.side}>
          {step === 'prepare' && (
            <Prepare info={info} drone={drone} tools={tools} camera={camera} board={board} setBoard={setBoard}
              sess={sess} other={other} flying={flying} busy={busy} onStart={start} />
          )}
          {step === 'lens' && (
            <Lens sess={sess} busy={busy} flying={flying}
              onTake={() => run('take', api.camcalTake)}
              onFit={() => run('fit', () => api.camcalFit())}
              onPause={() => run('pause', api.camcalStop)}
              onResume={() => run('resume', api.camcalResume)}
              onRestart={start}
              onBoard={() => run('reset', api.camcalReset)} />
          )}
          {step === 'check' && (
            <Check sess={sess} drone={drone} busy={busy} flying={flying} pendingEx={pendingEx}
              onVerify={() => run('verify', api.camcalVerify)}
              onStopVerify={() => run('pause', api.camcalStop)}
              onChoose={(id) => run('choose', () => api.camcalChoose(id))}
              onRefit={() => run('fit', () => api.camcalFit(pendingEx))}
              onUndoPending={() => setPendingEx(chosenFit?.excluded || [])}
              onRecapture={start}
              onNext={() => setPage('tilt')} />
          )}
          {step === 'tilt' && (
            <Tilt sess={sess} drone={drone} simWall={info.sim_wall} busy={busy} jv={jv} setJv={setJv} form={tiltForm} setForm={setTiltForm}
              onSolve={(b) => run('tilt', () => api.camcalTilt(b))}
              onClear={() => run('tiltClear', api.camcalTiltClear)}
              onSuggest={async () => {
                const r = await run('suggest', api.camcalTiltSuggest)
                if (r && r.v != null) setJv(r.v)
                else if (r) notify(tr('No clear line where the wall meets the floor: click it on the picture.'), 'info', 6000)
              }}
              onBack={() => setPage('check')}
              onNext={() => setPage('save')} />
          )}
          {step === 'save' && (
            <Save sess={sess} drone={drone} busy={busy} flying={flying}
              onBack={() => setPage('tilt')}
              onSave={async (body) => {
                const r = await run('save', () => api.camcalSave(body), tr('Saved {file}', { file: body.file }))
                if (r) refreshSettings()
              }} />
          )}
          {step === 'done' && <Done sess={sess} drone={drone} onLeave={leave} onAgain={() => run('reset', api.camcalReset)} />}
        </aside>
      </div>
    </div>
  )
}

function Header({ name, step, onBack }) {
  const at = STEPS.findIndex((x) => x.id === step)
  const done = step === 'done'
  return (
    <header className={s.head}>
      <button type="button" className={s.back} onClick={onBack}>
        <Icon name="chevron" size={16} className={s.backIcon} />{' '}{tr('Setup')}
      </button>
      <div className={s.titleBox}>
        <h1 className={s.title}><Icon name="camera" size={18} />{' '}{tr('Camera calibration')}</h1>
        {name && <span className={s.drone}>{name}</span>}
      </div>
      <ol className={s.steps} aria-label={tr('Steps')}>
        {STEPS.map((x, i) => {
          const state = done || i < at ? 'past' : i === at ? 'now' : 'next'
          return (
            <li key={x.id} className={`${s.stepItem} ${s[state]}`} aria-current={state === 'now' ? 'step' : undefined}>
              <span className={s.stepNum}>{state === 'past' ? <Icon name="check" size={12} strokeWidth={3} /> : i + 1}</span>
              <span className={s.stepLabel}>{tr(x.id === 'save' ? 'Save|step' : x.label)}</span>
            </li>
          )
        })}
      </ol>
    </header>
  )
}

function Block({ title, children, tone }) {
  return (
    <section className={`${s.block} ${tone ? s[tone] : ''}`}>
      {title && <h2 className={s.blockTitle}>{title}</h2>}
      {children}
    </section>
  )
}

function CurrentFile({ drone }) {
  const c = drone?.current
  if (!drone?.file) return <p className={s.muted}>{tr('This drone has no calibration file yet: the stack would assume a field of view.')}</p>
  if (!c) return <p className={s.warnText}><Icon name="warn" size={13} />{' '}{tr('{file} is set but cannot be read.', { file: drone.file })}</p>
  return (
    <p className={s.muted}>
      {trx('Now using <code>{file}</code>: {model}{v}{v2}{v3}{v4}{v5}.', { file: drone.file, model: c.model, v: c.hfov_deg ? tr(', {hfov_deg}° wide', { hfov_deg: c.hfov_deg }) : '', v2: c.width_px ? `, ${c.width_px}×${c.height_px}` : '', v3: c.reproj_err_px != null ? `, ${c.reproj_err_px} px` : '', v4: c.tilt_up_deg ? tr(', tilted {tilt_up_deg}° up', { tilt_up_deg: c.tilt_up_deg }) : '', v5: c.boresight ? ', boresight' : '' })}
    </p>
  )
}

function Prepare({ info, drone, tools, camera, board, setBoard, sess, other, flying, busy, onStart }) {
  const squares = info.paper?.squares || {}
  const set = (k) => (e) => setBoard((b) => ({ ...b, [k]: e.target.value }))
  const setPaper = (e) => {
    const p = e.target.value
    setBoard((b) => ({ ...b, paper: p, square_mm: squares[p] ?? b.square_mm }))
  }
  const cols = +board.cols
  const rows = +board.rows
  const sq = +board.square_mm
  const boardBad = !(cols >= 2 && cols <= 30 && rows >= 2 && rows <= 30) || cols === rows ? tr('Inner corners: 2–30 each way, different each way.')
    : !(sq >= 5 && sq <= 200) ? tr('Square size: 5–200 mm.') : ''
  const camBad = !camera?.open ? tr('No camera is open.') : camera?.released_for_mission ? tr('A mission has the camera.') : ''
  const why = flying ? tr('A mission is flying: calibrate after the landing.')
    : !tools?.ok ? tools?.error : camBad || boardBad
  return (
    <>
      <Block title={tr('What this does')}>
        <p className={s.lead}>
          {tr("Measures this drone's lens: how wide it sees and how it bends straight lines, so the stack turns pixels into the right directions; then how far the camera points up. You hold a printed checkerboard in front of the drone's camera; views are taken by themselves whenever the board is still somewhere new.")}
        </p>
        <CurrentFile drone={drone} />
      </Block>

      <Block title={tr('1 · The picture')}>
        {camera?.open ? (
          <p className={s.okText}><Icon name="check" size={13} strokeWidth={2.6} />{' '}{tr('Camera {index}: {width}×{height}, {fps} fps. The file will be for this size.', { index: camera.index, width: camera.width, height: camera.height, fps: camera.fps })}</p>
        ) : (
          <p className={s.warnText}><Icon name="warn" size={13} />{' '}{tr('No camera is open. Choose the capture card in Setup → Camera.')}</p>
        )}
        <p className={s.muted}>
          {tr("It must be the drone's own picture through the whole video path (camera, VTX, receiver, capture card), not the laptop camera: the card can crop or scale, and that changes the answer. Power the drone and check that the picture is its camera.")}
        </p>
        {info.sim && <p className={s.simNote}><Icon name="info" size={13} />{' '}{tr('Simulator: a board is drawn through a known lens, so the result can be checked against it.')}</p>}
      </Block>

      <Block title={tr('2 · The board')}>
        <div className={s.boardGrid}>
          <label className={s.fld}><span>{tr('Paper')}</span>
            <select value={board.paper} onChange={setPaper}>
              {PAPERS.map((p) => <option key={p.id} value={p.id}>{tr(p.label)}</option>)}
            </select>
          </label>
          <label className={s.fld}><span>{tr('Inner corners')}</span>
            <span className={s.pair}>
              <input type="number" min="2" max="30" value={board.cols} onChange={set('cols')} aria-label={tr('Inner corners across')} />
              <span>×</span>
              <input type="number" min="2" max="30" value={board.rows} onChange={set('rows')} aria-label={tr('Inner corners down')} />
            </span>
          </label>
          <label className={s.fld}><span>{tr('Square (mm)')}</span>
            <input type="number" min="5" max="200" step="0.5" value={board.square_mm} onChange={set('square_mm')} />
          </label>
        </div>
        <p className={s.muted}>
          {tr('Inner corners are where four squares meet: a board of {v}×{v2} squares has {v3}×{v4}. Measure a printed square and enter it: it is written into the file.', { v: cols + 1 || '?', v2: rows + 1 || '?', v3: cols || '?', v4: rows || '?' })}
        </p>
        <a className={`${s.dl} ${boardBad ? s.dlOff : ''}`} href={boardBad ? undefined : api.camcalBoardUrl({ ...board })}
          download aria-disabled={!!boardBad}>
          <Icon name="download" size={15} />{' '}{tr('Download the board ({v} PDF)', { v: tr(PAPERS.find((p) => p.id === board.paper)?.label) })}
        </a>
        <p className={s.muted}>{trx('Print at 100 % (“actual size”, not “fit to page”) on matte paper, and mount it <b>flat</b> on foam board or a clipboard: a curled sheet bends the lines the fit is measuring.')}</p>
      </Block>

      {other && (
        <p className={s.warnText}><Icon name="warn" size={13} />{' '}{tr('A calibration of {drone_name} is {status}: starting here discards it.', { drone_name: other.drone_name, status: tr(other.status) })}</p>
      )}
      {sess?.status === 'error' && <p className={s.errText}><Icon name="warn" size={13} /> {trb(sess.error)}</p>}
      {why && <p className={s.warnText}><Icon name="warn" size={13} /> {why}</p>}
      <div className={s.actions}>
        <Button variant="primary" size="lg" icon="play" onClick={onStart} loading={busy === 'start'} disabled={!!why}>
          {tr('Start capturing')}
        </Button>
      </div>
    </>
  )
}

// what the backend says about the board, as a sentence
const sayWhy = (why) => {
  const w = trb(why)
  return w ? w[0].toUpperCase() + w.slice(1) : tr('Looking for the board')
}

function whyTone(why, live) {
  if (!why) return 'info'
  if (/no picture/.test(why)) return 'bad'
  if (/taken/.test(why)) return 'good'
  if (/moving|still/.test(why)) return 'warn'
  if (/covered/.test(why)) return 'info'
  return live?.found ? 'info' : 'mute'
}

function Lens({ sess, busy, flying, onTake, onFit, onPause, onResume, onRestart, onBoard }) {
  const n = sess.views.length
  const st = sess.status
  const pct = Math.min(100, Math.round((n / sess.target) * 100))
  const tone = whyTone(sess.why, sess.live)
  const next = nextCell(sess.coverage)
  const enough = n >= sess.min_views
  return (
    <>
      <Block title={tr('2 · Lens: show it the board')}>
        {st === 'fitting' ? (
          <div className={`${s.say} ${s.sayinfo}`}><span className={s.spinner} aria-hidden />{' '}{tr('Fitting both lens models to {n} views…', { n })}</div>
        ) : st === 'paused' ? (
          <div className={`${s.say} ${s.saymute}`}><Icon name="stop" size={16} />{' '}{tr('Paused{v}. {n} views kept.', { v: sess.why && sess.why !== 'paused' ? `: ${trb(sess.why)}` : '', n })}</div>
        ) : st === 'error' ? (
          <div className={`${s.say} ${s.saybad}`}><Icon name="warn" size={16} /> {trb(sess.error)}</div>
        ) : (
          <div className={`${s.say} ${s['say' + tone]}`} role="status" aria-live="polite">
            <Icon name={tone === 'good' ? 'check' : tone === 'bad' ? 'warn' : sess.live?.found ? 'camera' : 'search'} size={16} />
            {sayWhy(sess.why)}
          </div>
        )}
        <div className={s.progress}>
          <div className={s.bar}><span style={{ width: `${pct}%` }} /></div>
          <span className={s.count}>{trx('<b>{n}</b> / {target} views', { n, target: sess.target })}</span>
        </div>
        {st === 'capturing' && n < sess.target && next && (
          <p className={s.next}><Icon name="arrow" size={14} />{' '}{tr('Next: move it to {next} of the picture.', { next })}</p>
        )}
        <Coverage cov={sess.coverage} />
      </Block>

      <Block title={tr('How to hold it')}>
        <ul className={s.tips}>
          <li>{trx('Keep the <b>whole board</b> in the picture, and hold it <b>completely still</b> until the view is taken: an analog picture smears a board that is still drifting.')}</li>
          <li>{trx('Cover the <b>whole picture</b>, corners and edges included: that is where the lens bends most.')}</li>
          <li>{trx('<b>Tilt</b> it 30–45° in some views, and vary the distance. Twenty views of a flat board straight on fit badly.')}</li>
        </ul>
      </Block>

      <div className={s.actions}>
        {st === 'capturing' && (
          <>
            <Button variant="secondary" icon="camera" onClick={onTake} loading={busy === 'take'} disabled={!sess.live?.found}
              title={tr('Take the board where it is now, even if a view near it was taken')}>{tr('Take this view')}</Button>
            <Button variant="ghost" icon="stop" onClick={onPause} loading={busy === 'pause'}>{tr('Pause')}</Button>
          </>
        )}
        {st === 'paused' && (
          <Button variant="primary" icon="play" onClick={onResume} loading={busy === 'resume'} disabled={flying}>{tr('Resume')}</Button>
        )}
        {st !== 'fitting' && (
          <Button variant={enough && st !== 'capturing' ? 'primary' : 'secondary'} icon="check" onClick={onFit}
            loading={busy === 'fit'} disabled={!enough}
            title={enough ? tr('Fit with the views so far') : tr('At least {min_views} views', { min_views: sess.min_views })}>
            {tr('Fit now{v}', { v: n < sess.target ? ` (${n})` : '' })}
          </Button>
        )}
      </div>
      {st !== 'fitting' && (
        <div className={s.minor}>
          <button type="button" className={s.link} onClick={onRestart} disabled={!!busy || flying}>{tr('Start over')}</button>
          <button type="button" className={s.link} onClick={onBoard} disabled={!!busy}>{tr('Change the board')}</button>
        </div>
      )}
    </>
  )
}

function Coverage({ cov }) {
  if (!cov) return null
  return (
    <div className={s.cov} aria-label={tr('Views in each part of the picture')}>
      {cov.flat().map((n, i) => (
        <span key={i} className={`${s.cell} ${n >= 2 ? s.cellFull : n === 1 ? s.cellSome : ''}`}
          title={tr('{v} {v2}: {n} {n#view/views}', { v: tr(ROW[Math.floor(i / 3)]), v2: tr(COL[i % 3]), n })}>{n || ''}</span>
      ))}
    </div>
  )
}

// How bent a view's lines stay under the fit: the same 4 px the
// straightness verdict calls the limit of a good view.
const bowTone = (b) => (b == null ? '' : b < 2 ? s.bowOk : b < 4 ? s.bowWarn : s.bowBad)

function ViewStrip({ sid, views, perView, pending, onToggle }) {
  const edit = !!pending
  return (
    <div className={s.strip} aria-label={tr('Views taken')}>
      {views.map((v, i) => {
        const pv = perView?.[i]
        const out = edit ? pending.includes(i) : !!pv?.out
        const body = (
          <>
            <img src={api.camcalViewUrl(sid, i)} alt={tr('View {v}', { v: i + 1 })} loading="lazy" />
            <figcaption>
              <span>{i + 1}{v.manual ? tr(' · by hand') : ''}</span>
              {pv && pv.bow_px != null && <span className={bowTone(pv.bow_px)}>{pv.bow_px} px</span>}
            </figcaption>
            {out && <span className={s.outTag}>{tr('left out')}</span>}
          </>
        )
        return edit ? (
          <button key={i} type="button" className={`${s.thumb} ${s.thumbBtn} ${out ? s.thumbOut : ''}`}
            onClick={() => onToggle(i)} aria-pressed={out}
            title={out ? tr('Put view {v} back in', { v: i + 1 }) : tr('Leave view {v} out of the fit', { v: i + 1 })}>
            {body}
          </button>
        ) : (
          <figure key={i} className={`${s.thumb} ${out ? s.thumbOut : ''}`}>{body}</figure>
        )
      })}
    </div>
  )
}

const VERDICT = {
  good: { label: 'Good', tone: 'good' },
  acceptable: { label: 'Acceptable', tone: 'warn' },
  high: { label: 'Recapture', tone: 'bad' },
  usable: { label: 'Usable', tone: 'warn' },
  poor: { label: 'Poor', tone: 'bad' },
  unknown: { label: 'Not enough views', tone: 'mute' },
}

function Pill({ verdict }) {
  const v = VERDICT[verdict] || VERDICT.unknown
  return <span className={`${s.pill} ${s['pill' + v.tone]}`}>{tr(v.label)}</span>
}

function FitCard({ f, chosen, check, best, disabled, onChoose }) {
  const r = f.summary
  return (
    <button type="button" className={`${s.fitCard} ${chosen ? s.fitOn : ''}`} onClick={onChoose}
      disabled={disabled || chosen} aria-pressed={chosen}>
      <span className={s.fitHead}>
        <span className={s.radio} aria-hidden />
        <strong>{trb(f.label)}</strong>
        {best && <span className={s.bestTag}>{tr('picked by the check')}</span>}
      </span>
      <span className={s.fitBody}>
        <Pill verdict={r.verdict} />
        <span>{r.model}, {r.hfov_deg}°, {r.reproj_err_px} px</span>
      </span>
      <span className={s.fitMeta}>
        {tr("Its views' lines: {v} px median, {v2} px worst", { v: r.median_px ?? '–', v2: r.worst_px ?? '–' })}
        {check ? <>{' '}{trx('· new views: <b>{v}</b>', { v: check.verdict === 'unknown' ? tr('too few') : tr('{median_px} px median', { median_px: check.median_px }) })}</> : null}
      </span>
    </button>
  )
}

function Check({ sess, drone, busy, flying, pendingEx, onVerify, onStopVerify, onChoose, onRefit, onUndoPending, onRecapture, onNext }) {
  const fits = sess.fits || []
  const fit = fits.find((f) => f.id === sess.chosen)
  const v = sess.verify
  const cur = drone?.current
  if (!fit) return null
  const r = fit.summary
  const two = fits.length > 1
  const running = sess.status === 'verifying'
  const named = two ? fits.find((f) => f.kind === 'no_outliers')?.excluded.filter((i) => !sess.exclude.includes(i)) || [] : []
  const pendingChanged = !sameSet(pendingEx, fit.excluded)
  const left = sess.views.length - pendingEx.length
  const myCheck = v?.per?.[fit.id]
  return (
    <>
      {two && (
        <Block title={tr('3 · Two fits: the check decides')}>
          <p className={s.muted}>
            {trx("Views {v} bend the board's lines far more than the rest. The stack named them but kept them, because its rule compares only the <em>median</em> bend, which a few bad views barely move. So there is a second fit without them. The straightness check below, on six <b>new</b> views, picks the one that leaves the lines straighter; you can also pick by hand.", { v: viewList(named) })}
          </p>
          <div className={s.fits}>
            {fits.map((f) => (
              <FitCard key={f.id} f={f} chosen={f.id === sess.chosen} check={v?.per?.[f.id]} best={v?.best === f.id}
                disabled={!!busy || running} onChoose={() => onChoose(f.id)} />
            ))}
          </div>
        </Block>
      )}

      <Block title={two ? tr('The one chosen: {label}', { label: trb(fit.label) }) : tr('3 · Check the result')}>
        <div className={s.verdictRow}>
          <Pill verdict={r.verdict} />
          <span className={s.big}>{r.model}, {r.hfov_deg}°{r.vfov_deg ? ` × ${r.vfov_deg}°` : ''}</span>
        </div>
        <p className={s.muted}>
          {tr('{width_px}×{height_px}, fitted on {used} of {views} views{v}.', { width_px: r.width_px, height_px: r.height_px, used: r.used, views: r.views, v: r.dropped ? tr(' ({dropped} left out)', { dropped: r.dropped }) : '' })}
        </p>
        <ul className={s.checks}>
          {r.checks.map((c) => (
            <li key={c.label} className={s['chk' + c.state]}>
              <span className={s.dot} aria-hidden />
              <span className={s.chkText}><strong>{trb(c.label)}</strong> <code>{trb(c.value)}</code><small>{trb(c.hint)}</small></span>
            </li>
          ))}
        </ul>
        {cur && (
          <table className={s.cmp}>
            <thead><tr><th /><th>{tr('Now ({file})', { file: drone.file })}</th><th>{tr('New')}</th></tr></thead>
            <tbody>
              <tr><th>{tr('Model')}</th><td>{cur.model}</td><td>{r.model}</td></tr>
              <tr><th>{tr('Field of view')}</th><td>{cur.hfov_deg ?? '–'}°</td><td>{r.hfov_deg}°</td></tr>
              <tr><th>{tr('Reprojection')}</th><td>{cur.reproj_err_px ?? '–'} px</td><td>{r.reproj_err_px} px</td></tr>
              <tr><th>{tr('Size')}</th><td>{cur.width_px}×{cur.height_px}</td><td>{r.width_px}×{r.height_px}</td></tr>
            </tbody>
          </table>
        )}
        {r.bearings?.length > 0 && (
          <p className={s.muted}>
            {tr('Near the edge of the picture (0.95 of the way across) this lens sees {calibrated}° to the side; assuming an ordinary 90° lens would say {assumed}°.', { calibrated: r.bearings[3].calibrated, assumed: r.bearings[3].assumed })}
          </p>
        )}
      </Block>

      <Block title={tr('Straightness check{v}', { v: two ? tr(' (decides between the two)') : tr(' (recommended)') })}>
        <p className={s.muted}>
          {trx("Six <b>new</b> views, not used in the fit: the board's lines must come out straight once the lens is undone. This is the strongest check there is.")}
        </p>
        {running && (
          <>
            <div className={`${s.say} ${s['say' + whyTone(sess.why, sess.live)]}`} role="status" aria-live="polite">
              <Icon name="camera" size={16} /> {sayWhy(sess.why)}
            </div>
            <div className={s.progress}>
              <div className={s.bar}><span style={{ width: `${Math.round(((v?.views.length || 0) / sess.verify_target) * 100)}%` }} /></div>
              <span className={s.count}><strong>{v?.views.length || 0}</strong> / {sess.verify_target}</span>
            </div>
          </>
        )}
        {v?.status === 'done' && myCheck && (
          <div className={s.verdictRow}>
            <Pill verdict={myCheck.verdict} />
            <span>{trb(myCheck.text)}{myCheck.median_px != null ? tr(' Lines bow {median_px} px median, {worst_px} px worst ({median_deg}° / {worst_deg}°).', { median_px: myCheck.median_px, worst_px: myCheck.worst_px, median_deg: myCheck.median_deg, worst_deg: myCheck.worst_deg }) : ''}</span>
          </div>
        )}
        {v?.status === 'done' && two && v.best && (
          <p className={s.okText}><Icon name="check" size={13} strokeWidth={2.6} />{' '}{tr('{v} leaves the new views straighter, so it is the one chosen.', { v: trb(fits.find((f) => f.id === v.best)?.label) })}</p>
        )}
        <div className={s.actions}>
          {running ? (
            <Button variant="ghost" icon="stop" onClick={onStopVerify} loading={busy === 'pause'}>{tr('Stop the check')}</Button>
          ) : (
            <Button variant={two && v?.status !== 'done' ? 'primary' : 'secondary'} icon="search" onClick={onVerify}
              loading={busy === 'verify'} disabled={flying}>
              {v?.status === 'done' ? tr('Check again') : tr('Check with 6 new views')}
            </Button>
          )}
        </div>
      </Block>

      <Block title={tr('Leave views out')}>
        <p className={s.muted}>
          {tr('Each view under the picture shows how bent its lines stay under this fit. A view far worse than the rest is a bad picture (a board still moving, or curled), not a bad lens: click it to leave it out, then fit again.')}
        </p>
        {pendingChanged ? (
          <div className={s.actions}>
            <button type="button" className={s.link} onClick={onUndoPending} disabled={!!busy}>{tr('Undo')}</button>
            <Button variant="primary" icon="refresh" onClick={onRefit} loading={busy === 'fit'} disabled={running || left < sess.min_views}>
              {pendingEx.length ? tr('Fit again without {v}', { v: viewList(pendingEx) }) : tr('Fit again with every view')}
            </Button>
          </div>
        ) : null}
        {pendingChanged && left < sess.min_views && <p className={s.warnText}><Icon name="warn" size={13} />{' '}{tr('At least {min_views} views have to stay in.', { min_views: sess.min_views })}</p>}
      </Block>

      {sess.fit_log?.length > 0 && (
        <details className={s.log}>
          <summary>{tr('What the fit printed')}</summary>
          <pre>{sess.fit_log.join('\n')}</pre>
        </details>
      )}

      <div className={s.actions}>
        <Button variant="ghost" icon="refresh" onClick={onRecapture} disabled={!!busy || running || flying}>{tr('Recapture')}</Button>
        <Button variant="primary" icon="arrow" onClick={onNext} disabled={running}>{tr('Continue to the tilt')}</Button>
      </div>
    </>
  )
}

const num = (x) => (x === '' || x == null ? NaN : Number(String(x).replace(',', '.')))

function Tilt({ sess, drone, simWall, busy, jv, setJv, form, setForm, onSolve, onClear, onSuggest, onBack, onNext }) {
  const geom = sess.tilt_geom
  const t = sess.tilt
  const res = t?.result
  const h = sess.size?.[1] || 576
  const H = num(form.H)
  const C = num(form.C)
  const D = num(form.D)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const ready = H > 0 && C > 0 && (form.byDistance ? D > 0 : jv != null)
  const nudge = (px) => setJv((v) => Math.min(0.999, Math.max(0.001, Math.round(((v ?? 0.9) + px / h) * 10000) / 10000)))
  const old = drone?.current?.tilt_up_deg
  const stale = res && t.inputs && (t.inputs.mark_height !== H || t.inputs.camera_height !== C
    || (form.byDistance ? t.inputs.distance !== D : t.inputs.junction_v !== jv))
  if (!geom) {
    return (
      <>
        <Block title={tr('4 · Tilt')}>
          <p className={s.warnText}><Icon name="warn" size={13} />{' '}{tr('This drone_agent cannot measure the tilt (its lens model has no _camera_angles). Use 0.25 or newer, or skip this step.')}</p>
        </Block>
        <div className={s.actions}>
          <Button variant="ghost" onClick={onBack}>{tr('Back')}</Button>
          <Button variant="primary" icon="arrow" onClick={onNext}>{tr('Continue without it')}</Button>
        </div>
      </>
    )
  }
  return (
    <>
      <Block title={tr('4 · Tilt: how far the camera points up')}>
        <p className={s.lead}>
          {tr('An FPV camera is mounted nose-up, and the checkerboard cannot see that: it was wherever you held it. A wall can. Two heights and one click; the distance to the wall comes out of the picture.')}
        </p>
        {old ? <p className={s.muted}>{tr('{file} has {old}° now.', { file: drone.file, old })}</p> : null}
        {simWall && (
          <p className={s.simNote}><Icon name="info" size={13} />{' '}{tr('Simulator: a wall {wall_m} m away, the lens {camera_height_m} m up and tilted {tilt_deg}°; the yellow note is on its horizon at {mark_height_m} m.', { wall_m: simWall.wall_m, camera_height_m: simWall.camera_height_m, tilt_deg: simWall.tilt_deg, mark_height_m: simWall.mark_height_m })}</p>
        )}
      </Block>

      <Block title={tr('Do this, in order')}>
        <ol className={s.howto}>
          <li>
            {trx('<b>Set the drone level</b> on the floor or a table, facing a flat wall 1.5–4 m away, square to it. Leave it there until the end.')}
          </li>
          <li>
            {trx("<b>The red line is the camera's horizon.</b> Slide a sticky note up or down the wall until it sits on the red line where it crosses the dashed centre line. Measure its height above the floor.")}
            <label className={s.fldRow}><span>{tr('Height of the mark (H)')}</span>
              <span className={s.unit}><input inputMode="decimal" value={form.H} onChange={set('H')} placeholder="1.24" aria-label={tr('Height of the mark in metres')} /> m</span>
            </label>
          </li>
          <li>
            {trx('<b>Measure the lens</b>: its height above the same floor.')}
            <label className={s.fldRow}><span>{tr('Height of the lens (C)')}</span>
              <span className={s.unit}><input inputMode="decimal" value={form.C} onChange={set('C')} placeholder="0.66" aria-label={tr('Height of the lens in metres')} /> m</span>
            </label>
          </li>
          {!form.byDistance ? (
            <li>
              {trx('<b>Click the picture where the wall meets the floor</b>, on the dashed centre line. Zoom the page if it helps; the arrows move it one pixel.')}
              <div className={s.pickRow}>
                <span className={s.pickVal}>{jv != null ? <>{trx('row <code>{v}</code> of {h} (<code>{v2}</code>)', { v: Math.round(jv * h), h, v2: jv.toFixed(4) })}</> : tr('not clicked yet')}</span>
                <button type="button" className={s.nudge} onClick={() => nudge(-1)} disabled={jv == null} aria-label={tr('One pixel up')}>▲</button>
                <button type="button" className={s.nudge} onClick={() => nudge(1)} disabled={jv == null} aria-label={tr('One pixel down')}>▼</button>
                <Button size="sm" variant="ghost" icon="search" onClick={onSuggest} loading={busy === 'suggest'}>{tr('Find it for me')}</Button>
              </div>
            </li>
          ) : (
            <li>
              {trx('<b>Measure the distance</b> from the lens to the wall, level with the floor.')}
              <label className={s.fldRow}><span>{tr('Distance to the wall (D)')}</span>
                <span className={s.unit}><input inputMode="decimal" value={form.D} onChange={set('D')} placeholder="2.40" aria-label={tr('Distance to the wall in metres')} /> m</span>
              </label>
            </li>
          )}
        </ol>
        <button type="button" className={s.link} onClick={() => setForm((f) => ({ ...f, byDistance: !f.byDistance }))}>
          {form.byDistance ? tr('Click the wall–floor line instead (usually more accurate)') : tr('I would rather measure the distance to the wall')}
        </button>
        <div className={s.actions}>
          <Button variant={res && !stale ? 'secondary' : 'primary'} icon="check" disabled={!ready} loading={busy === 'tilt'}
            onClick={() => onSolve({ mark_height: H, camera_height: C, ...(form.byDistance ? { distance: D } : { junction_v: jv }) })}>
            {tr('Work out the tilt')}
          </Button>
        </div>
      </Block>

      {t?.error && <p className={s.errText}><Icon name="warn" size={13} /> {trb(t.error)}</p>}
      {res && (
        <Block tone={stale ? undefined : 'doneBlock'}>
          <div className={s.tiltBig}>{res.tilt_deg > 0 ? '+' : ''}{res.tilt_deg}° <small>{tr('up')}</small></div>
          <p className={s.muted}>
            {res.method === 'floor'
              ? <>{tr('The wall is {v} m away. A click one pixel out would make it {v2}–{v3}°.', { v: res.distance_m.toFixed(2), v2: res.range_deg[0], v3: res.range_deg[1] })}</>
              : <>{tr('With the wall at {v} m.', { v: res.distance_m.toFixed(2) })}</>}{' '}{tr('The mark is {v} m above the lens.', { v: res.rise_m.toFixed(2) })}
          </p>
          {res.warnings.map((w) => <p key={w} className={s.warnText}><Icon name="warn" size={13} /> {w}</p>)}
          {stale && <p className={s.warnText}><Icon name="info" size={13} />{' '}{tr('The numbers above changed: work it out again.')}</p>}
          {old ? <p className={s.muted}>{tr('{file} had {old}°.', { file: drone.file, old })}</p> : null}
          <div className={s.minor}><button type="button" className={s.link} onClick={onClear} disabled={!!busy}>{tr('Forget this measurement')}</button></div>
        </Block>
      )}

      <div className={s.actions}>
        <Button variant="ghost" onClick={onBack}>{tr('Back')}</Button>
        <Button variant={res && !stale ? 'primary' : 'secondary'} icon="arrow" onClick={onNext}>
          {res ? tr('Continue to save') : tr('Skip the tilt for now')}
        </Button>
      </div>
    </>
  )
}

const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.json$/

function Save({ sess, drone, busy, flying, onBack, onSave }) {
  const cur = drone?.current
  const [file, setFile] = useState(drone?.suggested_file || 'camera.json')
  const [keepTilt, setKeepTilt] = useState(true)
  const [keepBore, setKeepBore] = useState(true)
  const [anyway, setAnyway] = useState(false)
  const bad = !FILE_RE.test(file.trim())
  const fit = sess.fits.find((f) => f.id === sess.chosen)
  const verified = sess.verify?.status === 'done'
  const poor = poorFit(sess)
  const tres = sess.tilt?.result
  return (
    <>
      <Block title={tr('5 · Save')}>
        <p className={s.muted}>
          {trx('Saving <b>{v}</b>: {v2}, {v3}° wide, {v4} px', { v: trb(fit?.label), v2: fit?.summary.model, v3: fit?.summary.hfov_deg, v4: fit?.summary.reproj_err_px })}
          {tres ? <>{trx(', tilted <b>{tilt_deg}°</b> up (measured just now)', { tilt_deg: tres.tilt_deg })}</> : null}.
        </p>
        <label className={s.fld}><span>{tr('File, in the drone_agent folder')}</span>
          <input value={file} onChange={(e) => setFile(e.target.value)} spellCheck={false} aria-invalid={bad} />
        </label>
        {bad ? <p className={s.errText}>{tr('Letters, digits, dots, dashes and underscores, ending in .json, no folders.')}</p>
          : <p className={s.muted}>
            {tr('{v} {v2} will use the new file{v3}.', { v: file.trim() === drone?.suggested_file && drone?.suggested_exists
              ? tr('A file with this name exists: it is kept beside it as a .bak copy.')
              : tr('If a file with this name exists, it is kept beside it as a .bak copy.'), v2: drone?.name, v3: drone?.file ? tr(' instead of {file}', { file: drone.file }) : '' })}
          </p>}
        {!tres && cur?.tilt_up_deg ? (
          <label className={s.check}>
            <input type="checkbox" checked={keepTilt} onChange={(e) => setKeepTilt(e.target.checked)} />
            <span>{trx('Keep the camera tilt from {file} (<b>{tilt_up_deg}°</b> up).', { file: drone.file, tilt_up_deg: cur.tilt_up_deg })}
              <small>{tr("Not measured in the Tilt step. The tilt is how the camera is mounted, not the lens, so the old one carries over; without one, every angle is in the camera's own frame.")}</small></span>
          </label>
        ) : null}
        {!tres && !cur?.tilt_up_deg && <p className={s.warnText}><Icon name="info" size={13} />{' '}{tr("No tilt: every angle will be in the camera's own frame. The Tilt step measures it.")}</p>}
        {cur?.boresight ? (
          <label className={s.check}>
            <input type="checkbox" checked={keepBore} onChange={(e) => setKeepBore(e.target.checked)} />
            <span>{tr('Keep the rangefinder boresight from {file}.', { file: drone.file })}
              <small>{tr('Where the forward lidar points in the picture: a property of the mount too.')}</small></span>
          </label>
        ) : null}
        {!verified && !poor && <p className={s.warnText}><Icon name="info" size={13} />{' '}{tr('Not checked with new views yet. You can save anyway; the check is in step 3.')}</p>}
      </Block>
      {poor && (
        <Block tone="poorBlock">
          <p className={s.errText}><Icon name="warn" size={14} />{' '}{trx('This fit was marked <b>Recapture</b>{v}. Bearings from it can be degrees out.', { v: sess.verify?.per?.[fit.id]?.verdict === 'poor' ? tr(' by the straightness check') : ` (${fit.summary.reproj_err_px} px)` })}</p>
          <label className={s.check}>
            <input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />
            <span>{tr('Save it anyway')}<small>{tr('Better: go back to step 3, leave the worst views out or recapture.')}</small></span>
          </label>
        </Block>
      )}
      <div className={s.actions}>
        <Button variant="ghost" onClick={onBack} disabled={!!busy}>{tr('Back')}</Button>
        <Button variant={poor ? 'danger' : 'primary'} icon="save" loading={busy === 'save'} disabled={bad || flying || (poor && !anyway)}
          onClick={() => onSave({ file: file.trim(), keep_tilt: keepTilt, keep_boresight: keepBore, confirm_poor: poor && anyway })}>
          {tr('Save and use for {v}', { v: drone?.name })}
        </Button>
      </div>
    </>
  )
}

function Done({ sess, drone, onLeave, onAgain }) {
  const sv = sess.saved || {}
  const r = sess.result
  return (
    <>
      <Block tone="doneBlock">
        <div className={s.doneHead}><Icon name="check" size={22} strokeWidth={2.6} />{' '}{tr('Saved')}</div>
        <p>{trx("<code>{file}</code> is {v}'s camera file now{v2}.", { file: sv.file, v: drone?.name, v2: r ? tr(': {model}, {hfov_deg}° wide, {reproj_err_px} px', { model: r.model, hfov_deg: r.hfov_deg, reproj_err_px: r.reproj_err_px }) : '' })}</p>
        <p className={s.muted}>
          {tr('Tilt: {v}{v2}.', { v: sv.tilt_deg ? tr('{tilt_deg}° up', { tilt_deg: sv.tilt_deg }) : tr('none'), v2: sv.tilt_measured ? tr(', measured on the wall') : sv.kept?.some((k) => k.startsWith('tilt')) ? tr(', kept from the old file') : '' })}
        </p>
        {sv.kept?.length > 0 && <p className={s.muted}>{tr('Kept: {v}.', { v: sv.kept.map(trb).join(', ') })}</p>}
        {sv.backup && <p className={s.muted}>{trx('The file it replaced is kept as <code>{backup}</code>.', { backup: sv.backup })}</p>}
        <p className={s.muted}>{trx('Flights with this drone pass it as <code>--intrinsics</code>, and the camera opens at {v}×{v2}.', { v: r?.width_px, v2: r?.height_px })}</p>
      </Block>
      <div className={s.actions}>
        <Button variant="ghost" icon="refresh" onClick={onAgain}>{tr('Calibrate again')}</Button>
        <Button variant="primary" onClick={onLeave}>{tr('Back to Setup')}</Button>
      </div>
    </>
  )
}
