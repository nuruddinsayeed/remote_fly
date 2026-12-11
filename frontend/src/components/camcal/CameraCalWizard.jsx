import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { MISSION_ACTIVE } from '../../lib/status'
import Button from '../common/Button'
import Icon from '../common/Icon'
import CalVideo from './CalVideo'
import s from './CameraCal.module.css'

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
  return best.r === 1 && best.c === 1 ? 'the middle' : best.r === 1 ? `the ${COL[best.c]} edge`
    : best.c === 1 ? `the ${ROW[best.r]} edge` : `the ${ROW[best.r]}-${COL[best.c]} corner`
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
          <Button variant="ghost" onClick={leave}>Back to Setup</Button></div>
      </div>
    )
  }
  if (!info) return <div className={s.page}><Header name="" step="prepare" onBack={leave} /><p className={s.muted}>Loading…</p></div>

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
                else if (r) notify('No clear line where the wall meets the floor: click it on the picture.', 'info', 6000)
              }}
              onBack={() => setPage('check')}
              onNext={() => setPage('save')} />
          )}
          {step === 'save' && (
            <Save sess={sess} drone={drone} busy={busy} flying={flying}
              onBack={() => setPage('tilt')}
              onSave={async (body) => {
                const r = await run('save', () => api.camcalSave(body), `Saved ${body.file}`)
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
        <Icon name="chevron" size={16} className={s.backIcon} /> Setup
      </button>
      <div className={s.titleBox}>
        <h1 className={s.title}><Icon name="camera" size={18} /> Camera calibration</h1>
        {name && <span className={s.drone}>{name}</span>}
      </div>
      <ol className={s.steps} aria-label="Steps">
        {STEPS.map((x, i) => {
          const state = done || i < at ? 'past' : i === at ? 'now' : 'next'
          return (
            <li key={x.id} className={`${s.stepItem} ${s[state]}`} aria-current={state === 'now' ? 'step' : undefined}>
              <span className={s.stepNum}>{state === 'past' ? <Icon name="check" size={12} strokeWidth={3} /> : i + 1}</span>
              <span className={s.stepLabel}>{x.label}</span>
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
  if (!drone?.file) return <p className={s.muted}>This drone has no calibration file yet: the stack would assume a field of view.</p>
  if (!c) return <p className={s.warnText}><Icon name="warn" size={13} /> {drone.file} is set but cannot be read.</p>
  return (
    <p className={s.muted}>
      Now using <code>{drone.file}</code>: {c.model}{c.hfov_deg ? `, ${c.hfov_deg}° wide` : ''}
      {c.width_px ? `, ${c.width_px}×${c.height_px}` : ''}{c.reproj_err_px != null ? `, ${c.reproj_err_px} px` : ''}
      {c.tilt_up_deg ? `, tilted ${c.tilt_up_deg}° up` : ''}{c.boresight ? ', boresight' : ''}.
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
  const boardBad = !(cols >= 2 && cols <= 30 && rows >= 2 && rows <= 30) || cols === rows ? 'Inner corners: 2–30 each way, different each way.'
    : !(sq >= 5 && sq <= 200) ? 'Square size: 5–200 mm.' : ''
  const camBad = !camera?.open ? 'No camera is open.' : camera?.released_for_mission ? 'A mission has the camera.' : ''
  const why = flying ? 'A mission is flying: calibrate after the landing.'
    : !tools?.ok ? tools?.error : camBad || boardBad
  return (
    <>
      <Block title="What this does">
        <p className={s.lead}>
          Measures this drone&apos;s lens: how wide it sees and how it bends straight lines, so the stack turns
          pixels into the right directions; then how far the camera points up. You hold a printed checkerboard in
          front of the drone&apos;s camera; views are taken by themselves whenever the board is still somewhere new.
        </p>
        <CurrentFile drone={drone} />
      </Block>

      <Block title="1 · The picture">
        {camera?.open ? (
          <p className={s.okText}><Icon name="check" size={13} strokeWidth={2.6} /> Camera {camera.index}: {camera.width}×{camera.height}, {camera.fps} fps.
            {' '}The file will be for this size.</p>
        ) : (
          <p className={s.warnText}><Icon name="warn" size={13} /> No camera is open. Choose the capture card in Setup → Camera.</p>
        )}
        <p className={s.muted}>
          It must be the drone&apos;s own picture through the whole video path (camera, VTX, receiver, capture card),
          not the laptop camera: the card can crop or scale, and that changes the answer. Power the drone and check
          that the picture is its camera.
        </p>
        {info.sim && <p className={s.simNote}><Icon name="info" size={13} /> Simulator: a board is drawn through a known lens, so the result can be checked against it.</p>}
      </Block>

      <Block title="2 · The board">
        <div className={s.boardGrid}>
          <label className={s.fld}><span>Paper</span>
            <select value={board.paper} onChange={setPaper}>
              {PAPERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className={s.fld}><span>Inner corners</span>
            <span className={s.pair}>
              <input type="number" min="2" max="30" value={board.cols} onChange={set('cols')} aria-label="Inner corners across" />
              <span>×</span>
              <input type="number" min="2" max="30" value={board.rows} onChange={set('rows')} aria-label="Inner corners down" />
            </span>
          </label>
          <label className={s.fld}><span>Square (mm)</span>
            <input type="number" min="5" max="200" step="0.5" value={board.square_mm} onChange={set('square_mm')} />
          </label>
        </div>
        <p className={s.muted}>
          Inner corners are where four squares meet: a board of {cols + 1 || '?'}×{rows + 1 || '?'} squares has {cols || '?'}×{rows || '?'}.
          {' '}Measure a printed square and enter it: it is written into the file.
        </p>
        <a className={`${s.dl} ${boardBad ? s.dlOff : ''}`} href={boardBad ? undefined : api.camcalBoardUrl({ ...board })}
          download aria-disabled={!!boardBad}>
          <Icon name="download" size={15} /> Download the board ({PAPERS.find((p) => p.id === board.paper)?.label} PDF)
        </a>
        <p className={s.muted}>Print at 100 % (“actual size”, not “fit to page”) on matte paper, and mount it <strong>flat</strong> on foam board or a clipboard: a curled sheet bends the lines the fit is measuring.</p>
      </Block>

      {other && (
        <p className={s.warnText}><Icon name="warn" size={13} /> A calibration of {other.drone_name} is {other.status}: starting here discards it.</p>
      )}
      {sess?.status === 'error' && <p className={s.errText}><Icon name="warn" size={13} /> {sess.error}</p>}
      {why && <p className={s.warnText}><Icon name="warn" size={13} /> {why}</p>}
      <div className={s.actions}>
        <Button variant="primary" size="lg" icon="play" onClick={onStart} loading={busy === 'start'} disabled={!!why}>
          Start capturing
        </Button>
      </div>
    </>
  )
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
      <Block title="2 · Lens: show it the board">
        {st === 'fitting' ? (
          <div className={`${s.say} ${s.sayinfo}`}><span className={s.spinner} aria-hidden /> Fitting both lens models to {n} views…</div>
        ) : st === 'paused' ? (
          <div className={`${s.say} ${s.saymute}`}><Icon name="stop" size={16} /> Paused{sess.why && sess.why !== 'paused' ? `: ${sess.why}` : ''}. {n} views kept.</div>
        ) : st === 'error' ? (
          <div className={`${s.say} ${s.saybad}`}><Icon name="warn" size={16} /> {sess.error}</div>
        ) : (
          <div className={`${s.say} ${s['say' + tone]}`} role="status" aria-live="polite">
            <Icon name={tone === 'good' ? 'check' : tone === 'bad' ? 'warn' : sess.live?.found ? 'camera' : 'search'} size={16} />
            {sess.why ? sess.why[0].toUpperCase() + sess.why.slice(1) : 'Looking for the board'}
          </div>
        )}
        <div className={s.progress}>
          <div className={s.bar}><span style={{ width: `${pct}%` }} /></div>
          <span className={s.count}><strong>{n}</strong> / {sess.target} views</span>
        </div>
        {st === 'capturing' && n < sess.target && next && (
          <p className={s.next}><Icon name="arrow" size={14} /> Next: move it to {next} of the picture.</p>
        )}
        <Coverage cov={sess.coverage} />
      </Block>

      <Block title="How to hold it">
        <ul className={s.tips}>
          <li>Keep the <strong>whole board</strong> in the picture, and hold it <strong>completely still</strong> until the view is taken: an analog picture smears a board that is still drifting.</li>
          <li>Cover the <strong>whole picture</strong>, corners and edges included: that is where the lens bends most.</li>
          <li><strong>Tilt</strong> it 30–45° in some views, and vary the distance. Twenty views of a flat board straight on fit badly.</li>
        </ul>
      </Block>

      <div className={s.actions}>
        {st === 'capturing' && (
          <>
            <Button variant="secondary" icon="camera" onClick={onTake} loading={busy === 'take'} disabled={!sess.live?.found}
              title="Take the board where it is now, even if a view near it was taken">Take this view</Button>
            <Button variant="ghost" icon="stop" onClick={onPause} loading={busy === 'pause'}>Pause</Button>
          </>
        )}
        {st === 'paused' && (
          <Button variant="primary" icon="play" onClick={onResume} loading={busy === 'resume'} disabled={flying}>Resume</Button>
        )}
        {st !== 'fitting' && (
          <Button variant={enough && st !== 'capturing' ? 'primary' : 'secondary'} icon="check" onClick={onFit}
            loading={busy === 'fit'} disabled={!enough}
            title={enough ? 'Fit with the views so far' : `At least ${sess.min_views} views`}>
            Fit now{n < sess.target ? ` (${n})` : ''}
          </Button>
        )}
      </div>
      {st !== 'fitting' && (
        <div className={s.minor}>
          <button type="button" className={s.link} onClick={onRestart} disabled={!!busy || flying}>Start over</button>
          <button type="button" className={s.link} onClick={onBoard} disabled={!!busy}>Change the board</button>
        </div>
      )}
    </>
  )
}

function Coverage({ cov }) {
  if (!cov) return null
  return (
    <div className={s.cov} aria-label="Views in each part of the picture">
      {cov.flat().map((n, i) => (
        <span key={i} className={`${s.cell} ${n >= 2 ? s.cellFull : n === 1 ? s.cellSome : ''}`}
          title={`${ROW[Math.floor(i / 3)]} ${COL[i % 3]}: ${n} view${n === 1 ? '' : 's'}`}>{n || ''}</span>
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
    <div className={s.strip} aria-label="Views taken">
      {views.map((v, i) => {
        const pv = perView?.[i]
        const out = edit ? pending.includes(i) : !!pv?.out
        const body = (
          <>
            <img src={api.camcalViewUrl(sid, i)} alt={`View ${i + 1}`} loading="lazy" />
            <figcaption>
              <span>{i + 1}{v.manual ? ' · by hand' : ''}</span>
              {pv && pv.bow_px != null && <span className={bowTone(pv.bow_px)}>{pv.bow_px} px</span>}
            </figcaption>
            {out && <span className={s.outTag}>left out</span>}
          </>
        )
        return edit ? (
          <button key={i} type="button" className={`${s.thumb} ${s.thumbBtn} ${out ? s.thumbOut : ''}`}
            onClick={() => onToggle(i)} aria-pressed={out}
            title={out ? `Put view ${i + 1} back in` : `Leave view ${i + 1} out of the fit`}>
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
  return <span className={`${s.pill} ${s['pill' + v.tone]}`}>{v.label}</span>
}

function FitCard({ f, chosen, check, best, disabled, onChoose }) {
  const r = f.summary
  return (
    <button type="button" className={`${s.fitCard} ${chosen ? s.fitOn : ''}`} onClick={onChoose}
      disabled={disabled || chosen} aria-pressed={chosen}>
      <span className={s.fitHead}>
        <span className={s.radio} aria-hidden />
        <strong>{f.label}</strong>
        {best && <span className={s.bestTag}>picked by the check</span>}
      </span>
      <span className={s.fitBody}>
        <Pill verdict={r.verdict} />
        <span>{r.model}, {r.hfov_deg}°, {r.reproj_err_px} px</span>
      </span>
      <span className={s.fitMeta}>
        Its views&apos; lines: {r.median_px ?? '–'} px median, {r.worst_px ?? '–'} px worst
        {check ? <> · new views: <strong>{check.verdict === 'unknown' ? 'too few' : `${check.median_px} px median`}</strong></> : null}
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
        <Block title="3 · Two fits: the check decides">
          <p className={s.muted}>
            Views {viewList(named)} bend the board&apos;s lines far more than the rest. The stack named them but kept
            them, because its rule compares only the <em>median</em> bend, which a few bad views barely move. So there is
            a second fit without them. The straightness check below, on six <strong>new</strong> views, picks the one
            that leaves the lines straighter; you can also pick by hand.
          </p>
          <div className={s.fits}>
            {fits.map((f) => (
              <FitCard key={f.id} f={f} chosen={f.id === sess.chosen} check={v?.per?.[f.id]} best={v?.best === f.id}
                disabled={!!busy || running} onChoose={() => onChoose(f.id)} />
            ))}
          </div>
        </Block>
      )}

      <Block title={two ? `The one chosen: ${fit.label}` : '3 · Check the result'}>
        <div className={s.verdictRow}>
          <Pill verdict={r.verdict} />
          <span className={s.big}>{r.model}, {r.hfov_deg}°{r.vfov_deg ? ` × ${r.vfov_deg}°` : ''}</span>
        </div>
        <p className={s.muted}>
          {r.width_px}×{r.height_px}, fitted on {r.used} of {r.views} views{r.dropped ? ` (${r.dropped} left out)` : ''}.
        </p>
        <ul className={s.checks}>
          {r.checks.map((c) => (
            <li key={c.label} className={s['chk' + c.state]}>
              <span className={s.dot} aria-hidden />
              <span className={s.chkText}><strong>{c.label}</strong> <code>{c.value}</code><small>{c.hint}</small></span>
            </li>
          ))}
        </ul>
        {cur && (
          <table className={s.cmp}>
            <thead><tr><th /><th>Now ({drone.file})</th><th>New</th></tr></thead>
            <tbody>
              <tr><th>Model</th><td>{cur.model}</td><td>{r.model}</td></tr>
              <tr><th>Field of view</th><td>{cur.hfov_deg ?? '–'}°</td><td>{r.hfov_deg}°</td></tr>
              <tr><th>Reprojection</th><td>{cur.reproj_err_px ?? '–'} px</td><td>{r.reproj_err_px} px</td></tr>
              <tr><th>Size</th><td>{cur.width_px}×{cur.height_px}</td><td>{r.width_px}×{r.height_px}</td></tr>
            </tbody>
          </table>
        )}
        {r.bearings?.length > 0 && (
          <p className={s.muted}>
            Near the edge of the picture (0.95 of the way across) this lens sees {r.bearings[3].calibrated}° to the side;
            assuming an ordinary 90° lens would say {r.bearings[3].assumed}°.
          </p>
        )}
      </Block>

      <Block title={`Straightness check${two ? ' (decides between the two)' : ' (recommended)'}`}>
        <p className={s.muted}>
          Six <strong>new</strong> views, not used in the fit: the board&apos;s lines must come out straight once the
          lens is undone. This is the strongest check there is.
        </p>
        {running && (
          <>
            <div className={`${s.say} ${s['say' + whyTone(sess.why, sess.live)]}`} role="status" aria-live="polite">
              <Icon name="camera" size={16} /> {sess.why ? sess.why[0].toUpperCase() + sess.why.slice(1) : 'Looking for the board'}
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
            <span>{myCheck.text}{myCheck.median_px != null ? ` Lines bow ${myCheck.median_px} px median, ${myCheck.worst_px} px worst (${myCheck.median_deg}° / ${myCheck.worst_deg}°).` : ''}</span>
          </div>
        )}
        {v?.status === 'done' && two && v.best && (
          <p className={s.okText}><Icon name="check" size={13} strokeWidth={2.6} /> {fits.find((f) => f.id === v.best)?.label} leaves the new views straighter, so it is the one chosen.</p>
        )}
        <div className={s.actions}>
          {running ? (
            <Button variant="ghost" icon="stop" onClick={onStopVerify} loading={busy === 'pause'}>Stop the check</Button>
          ) : (
            <Button variant={two && v?.status !== 'done' ? 'primary' : 'secondary'} icon="search" onClick={onVerify}
              loading={busy === 'verify'} disabled={flying}>
              {v?.status === 'done' ? 'Check again' : 'Check with 6 new views'}
            </Button>
          )}
        </div>
      </Block>

      <Block title="Leave views out">
        <p className={s.muted}>
          Each view under the picture shows how bent its lines stay under this fit. A view far worse than the rest is a
          bad picture (a board still moving, or curled), not a bad lens: click it to leave it out, then fit again.
        </p>
        {pendingChanged ? (
          <div className={s.actions}>
            <button type="button" className={s.link} onClick={onUndoPending} disabled={!!busy}>Undo</button>
            <Button variant="primary" icon="refresh" onClick={onRefit} loading={busy === 'fit'} disabled={running || left < sess.min_views}>
              {pendingEx.length ? `Fit again without ${viewList(pendingEx)}` : 'Fit again with every view'}
            </Button>
          </div>
        ) : null}
        {pendingChanged && left < sess.min_views && <p className={s.warnText}><Icon name="warn" size={13} /> At least {sess.min_views} views have to stay in.</p>}
      </Block>

      {sess.fit_log?.length > 0 && (
        <details className={s.log}>
          <summary>What the fit printed</summary>
          <pre>{sess.fit_log.join('\n')}</pre>
        </details>
      )}

      <div className={s.actions}>
        <Button variant="ghost" icon="refresh" onClick={onRecapture} disabled={!!busy || running || flying}>Recapture</Button>
        <Button variant="primary" icon="arrow" onClick={onNext} disabled={running}>Continue to the tilt</Button>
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
        <Block title="4 · Tilt">
          <p className={s.warnText}><Icon name="warn" size={13} /> This drone_agent cannot measure the tilt (its lens model has no _camera_angles). Use 0.25 or newer, or skip this step.</p>
        </Block>
        <div className={s.actions}>
          <Button variant="ghost" onClick={onBack}>Back</Button>
          <Button variant="primary" icon="arrow" onClick={onNext}>Continue without it</Button>
        </div>
      </>
    )
  }
  return (
    <>
      <Block title="4 · Tilt: how far the camera points up">
        <p className={s.lead}>
          An FPV camera is mounted nose-up, and the checkerboard cannot see that: it was wherever you held it. A wall
          can. Two heights and one click; the distance to the wall comes out of the picture.
        </p>
        {old ? <p className={s.muted}>{drone.file} has {old}° now.</p> : null}
        {simWall && (
          <p className={s.simNote}><Icon name="info" size={13} /> Simulator: a wall {simWall.wall_m} m away, the lens {simWall.camera_height_m} m
            up and tilted {simWall.tilt_deg}°; the yellow note is on its horizon at {simWall.mark_height_m} m.</p>
        )}
      </Block>

      <Block title="Do this, in order">
        <ol className={s.howto}>
          <li>
            <strong>Set the drone level</strong> on the floor or a table, facing a flat wall 1.5–4 m away, square to it.
            Leave it there until the end.
          </li>
          <li>
            <strong>The red line is the camera&apos;s horizon.</strong> Slide a sticky note up or down the wall until it
            sits on the red line where it crosses the dashed centre line. Measure its height above the floor.
            <label className={s.fldRow}><span>Height of the mark (H)</span>
              <span className={s.unit}><input inputMode="decimal" value={form.H} onChange={set('H')} placeholder="1.24" aria-label="Height of the mark in metres" /> m</span>
            </label>
          </li>
          <li>
            <strong>Measure the lens</strong>: its height above the same floor.
            <label className={s.fldRow}><span>Height of the lens (C)</span>
              <span className={s.unit}><input inputMode="decimal" value={form.C} onChange={set('C')} placeholder="0.66" aria-label="Height of the lens in metres" /> m</span>
            </label>
          </li>
          {!form.byDistance ? (
            <li>
              <strong>Click the picture where the wall meets the floor</strong>, on the dashed centre line. Zoom the page
              if it helps; the arrows move it one pixel.
              <div className={s.pickRow}>
                <span className={s.pickVal}>{jv != null ? <>row <code>{Math.round(jv * h)}</code> of {h} (<code>{jv.toFixed(4)}</code>)</> : 'not clicked yet'}</span>
                <button type="button" className={s.nudge} onClick={() => nudge(-1)} disabled={jv == null} aria-label="One pixel up">▲</button>
                <button type="button" className={s.nudge} onClick={() => nudge(1)} disabled={jv == null} aria-label="One pixel down">▼</button>
                <Button size="sm" variant="ghost" icon="search" onClick={onSuggest} loading={busy === 'suggest'}>Find it for me</Button>
              </div>
            </li>
          ) : (
            <li>
              <strong>Measure the distance</strong> from the lens to the wall, level with the floor.
              <label className={s.fldRow}><span>Distance to the wall (D)</span>
                <span className={s.unit}><input inputMode="decimal" value={form.D} onChange={set('D')} placeholder="2.40" aria-label="Distance to the wall in metres" /> m</span>
              </label>
            </li>
          )}
        </ol>
        <button type="button" className={s.link} onClick={() => setForm((f) => ({ ...f, byDistance: !f.byDistance }))}>
          {form.byDistance ? 'Click the wall–floor line instead (usually more accurate)' : 'I would rather measure the distance to the wall'}
        </button>
        <div className={s.actions}>
          <Button variant={res && !stale ? 'secondary' : 'primary'} icon="check" disabled={!ready} loading={busy === 'tilt'}
            onClick={() => onSolve({ mark_height: H, camera_height: C, ...(form.byDistance ? { distance: D } : { junction_v: jv }) })}>
            Work out the tilt
          </Button>
        </div>
      </Block>

      {t?.error && <p className={s.errText}><Icon name="warn" size={13} /> {t.error}</p>}
      {res && (
        <Block tone={stale ? undefined : 'doneBlock'}>
          <div className={s.tiltBig}>{res.tilt_deg > 0 ? '+' : ''}{res.tilt_deg}° <small>up</small></div>
          <p className={s.muted}>
            {res.method === 'floor'
              ? <>The wall is {res.distance_m.toFixed(2)} m away. A click one pixel out would make it {res.range_deg[0]}–{res.range_deg[1]}°.</>
              : <>With the wall at {res.distance_m.toFixed(2)} m.</>}
            {' '}The mark is {res.rise_m.toFixed(2)} m above the lens.
          </p>
          {res.warnings.map((w) => <p key={w} className={s.warnText}><Icon name="warn" size={13} /> {w}</p>)}
          {stale && <p className={s.warnText}><Icon name="info" size={13} /> The numbers above changed: work it out again.</p>}
          {old ? <p className={s.muted}>{drone.file} had {old}°.</p> : null}
          <div className={s.minor}><button type="button" className={s.link} onClick={onClear} disabled={!!busy}>Forget this measurement</button></div>
        </Block>
      )}

      <div className={s.actions}>
        <Button variant="ghost" onClick={onBack}>Back</Button>
        <Button variant={res && !stale ? 'primary' : 'secondary'} icon="arrow" onClick={onNext}>
          {res ? 'Continue to save' : 'Skip the tilt for now'}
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
      <Block title="5 · Save">
        <p className={s.muted}>
          Saving <strong>{fit?.label}</strong>: {fit?.summary.model}, {fit?.summary.hfov_deg}° wide, {fit?.summary.reproj_err_px} px
          {tres ? <>, tilted <strong>{tres.tilt_deg}°</strong> up (measured just now)</> : null}.
        </p>
        <label className={s.fld}><span>File, in the drone_agent folder</span>
          <input value={file} onChange={(e) => setFile(e.target.value)} spellCheck={false} aria-invalid={bad} />
        </label>
        {bad ? <p className={s.errText}>Letters, digits, dots, dashes and underscores, ending in .json, no folders.</p>
          : <p className={s.muted}>
            {file.trim() === drone?.suggested_file && drone?.suggested_exists
              ? 'A file with this name exists: it is kept beside it as a .bak copy.'
              : 'If a file with this name exists, it is kept beside it as a .bak copy.'}
            {' '}{drone?.name} will use the new file{drone?.file ? ` instead of ${drone.file}` : ''}.
          </p>}
        {!tres && cur?.tilt_up_deg ? (
          <label className={s.check}>
            <input type="checkbox" checked={keepTilt} onChange={(e) => setKeepTilt(e.target.checked)} />
            <span>Keep the camera tilt from {drone.file} (<strong>{cur.tilt_up_deg}°</strong> up).
              <small>Not measured in the Tilt step. The tilt is how the camera is mounted, not the lens, so the old one carries over; without one, every angle is in the camera&apos;s own frame.</small></span>
          </label>
        ) : null}
        {!tres && !cur?.tilt_up_deg && <p className={s.warnText}><Icon name="info" size={13} /> No tilt: every angle will be in the camera&apos;s own frame. The Tilt step measures it.</p>}
        {cur?.boresight ? (
          <label className={s.check}>
            <input type="checkbox" checked={keepBore} onChange={(e) => setKeepBore(e.target.checked)} />
            <span>Keep the rangefinder boresight from {drone.file}.
              <small>Where the forward lidar points in the picture: a property of the mount too.</small></span>
          </label>
        ) : null}
        {!verified && !poor && <p className={s.warnText}><Icon name="info" size={13} /> Not checked with new views yet. You can save anyway; the check is in step 3.</p>}
      </Block>
      {poor && (
        <Block tone="poorBlock">
          <p className={s.errText}><Icon name="warn" size={14} /> This fit was marked <strong>Recapture</strong>{sess.verify?.per?.[fit.id]?.verdict === 'poor' ? ' by the straightness check' : ` (${fit.summary.reproj_err_px} px)`}. Bearings from it can be degrees out.</p>
          <label className={s.check}>
            <input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />
            <span>Save it anyway<small>Better: go back to step 3, leave the worst views out or recapture.</small></span>
          </label>
        </Block>
      )}
      <div className={s.actions}>
        <Button variant="ghost" onClick={onBack} disabled={!!busy}>Back</Button>
        <Button variant={poor ? 'danger' : 'primary'} icon="save" loading={busy === 'save'} disabled={bad || flying || (poor && !anyway)}
          onClick={() => onSave({ file: file.trim(), keep_tilt: keepTilt, keep_boresight: keepBore, confirm_poor: poor && anyway })}>
          Save and use for {drone?.name}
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
        <div className={s.doneHead}><Icon name="check" size={22} strokeWidth={2.6} /> Saved</div>
        <p><code>{sv.file}</code> is {drone?.name}&apos;s camera file now{r ? `: ${r.model}, ${r.hfov_deg}° wide, ${r.reproj_err_px} px` : ''}.</p>
        <p className={s.muted}>
          Tilt: {sv.tilt_deg ? `${sv.tilt_deg}° up` : 'none'}{sv.tilt_measured ? ', measured on the wall' : sv.kept?.some((k) => k.startsWith('tilt')) ? ', kept from the old file' : ''}.
        </p>
        {sv.kept?.length > 0 && <p className={s.muted}>Kept: {sv.kept.join(', ')}.</p>}
        {sv.backup && <p className={s.muted}>The file it replaced is kept as <code>{sv.backup}</code>.</p>}
        <p className={s.muted}>Flights with this drone pass it as <code>--intrinsics</code>, and the camera opens at {r?.width_px}×{r?.height_px}.</p>
      </Block>
      <div className={s.actions}>
        <Button variant="ghost" icon="refresh" onClick={onAgain}>Calibrate again</Button>
        <Button variant="primary" onClick={onLeave}>Back to Setup</Button>
      </div>
    </>
  )
}
