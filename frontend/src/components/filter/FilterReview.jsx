import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import Button from '../common/Button'
import Icon from '../common/Icon'
import Panel from '../common/Panel'
import { Select } from '../common/Field'
import { HarmonicNotch, centresAt, readNotch } from '../../lib/notch'
import { lowPassCoeffs } from '../../lib/dsp'
import { steadiestWindow } from '../../lib/hover'
import { shell } from '../../lib/shell'
import FlightData from './FlightData'
import ImuSpectrum from './ImuSpectrum'
import FilterConfig from './FilterConfig'
import Spectrogram from './Spectrogram'
import styles from './Filter.module.css'
import { tr } from '../../i18n'

const SIZES = [256, 512, 1024, 2048, 4096]

/**
 * Filter review: work out the notch settings on the ground, from a log,
 * instead of flying the aircraft once per guess.
 *
 * The log carries the gyro as the sensor saw it and, if the aircraft was set
 * up for it, as the filters left it. From the first of those plus ArduPilot's
 * own filter arithmetic the page can show what any *other* set of filter
 * parameters would have produced on that same flight -- which is the whole
 * point: change a number, see the result on real data, and only then write it
 * to the aircraft and fly.
 *
 * Everything happens in the browser. The log never leaves the machine.
 */
export default function FilterReview () {
  const { telemetry, notify } = useDrone()
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(null)      // {pct, what}
  const [log, setLog] = useState(null)
  const [err, setErr] = useState(null)
  const [gyro, setGyro] = useState(0)
  const [size, setSize] = useState(1024)
  const [range, setRange] = useState(null)    // [from, to] seconds, live
  const [settled, setSettled] = useState(null)  // the same, once dragging stops
  const [full, setFull] = useState(null)       // the whole span the samples cover
  const [cfg, setCfg] = useState(null)        // the editable filter settings
  const [applied, setApplied] = useState(null)
  const [spectra, setSpectra] = useState(null)
  const [saved, setSaved] = useState(null)    // flight-controller logs to pick from
  const worker = useRef(null)
  const drop = useRef(null)

  // ── the worker does the parsing and every transform
  useEffect(() => {
    const w = new Worker(new URL('../../lib/filterWorker.js', import.meta.url),
      { type: 'module' })
    worker.current = w
    w.onmessage = (ev) => {
      const m = ev.data
      if (m.type === 'progress') setBusy({ pct: Math.round(m.pct * 100), what: tr('Reading the log') })
      else if (m.type === 'loaded') onLoaded(m)
      else if (m.type === 'spectra') { setSpectra(m); setBusy(null) }
      else if (m.type === 'error') { setErr(tr(m.error)); setBusy(null) }
    }
    return () => w.terminate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onLoaded = (m) => {
    setBusy(null)
    if (!m.gyros.length) {
      setErr(tr('This log has no batch IMU data in it. Set INS_LOG_BAT_MASK and INS_LOG_BAT_OPT, then fly again — without them the log has no raw gyro samples to transform.'))
      setLog(null)
      return
    }
    setErr(null)
    setLog(m)
    const g = m.gyros[0]
    setGyro(g.index)
    // Start on the steadiest stretch rather than the whole flight: a
    // spectrum averaged over a takeoff, a hover and a landing is three
    // different aircraft at once. The operator can still drag it anywhere.
    const span = g.span || [0, 1]
    const pick = steadiestWindow(m.flight, span, 30, m.esc) || span
    setFull(span)
    setRange(pick)
    setSettled(pick)        // at once, so a second log is never transformed
    //                         against the window of the first
    const get = (k) => m.params[k]
    const seeded = {
      notches: [1, 2, 3, 4].map((n) => readNotch(get, n)),
      gyroFilter: Number(get('INS_GYRO_FILTER') ?? 0),
      loopRate: Number(get('SCHED_LOOP_RATE') ?? 400),
    }
    setCfg(seeded)
    setApplied(seeded)
  }

  const loadBuffer = useCallback((buf, name, bytes) => {
    setFile({ name, size: bytes })
    setSpectra(null)
    setLog(null)
    setErr(null)
    setBusy({ pct: 0, what: tr('Reading the log') })
    worker.current.postMessage({ cmd: 'load', buffer: buf }, [buf])
  }, [])

  const openFile = async (f) => {
    if (!f) return
    try {
      loadBuffer(await f.arrayBuffer(), f.name, f.size)
    } catch (e) {
      setErr(tr('Could not read {name}: {message}', { name: f.name, message: e.message }))
    }
  }

  // logs already pulled off the flight controller on the Logs page
  useEffect(() => {
    api.savedLogs().then((r) => setSaved(r.files || [])).catch(() => setSaved([]))
  }, [])

  const openSaved = async (name) => {
    try {
      setBusy({ pct: 0, what: tr('Fetching the log') })
      const r = __AUTOFLIGHT__ ? await fetch(api.savedLogUrl(name)) : await api.savedLog(name)
      if (!r.ok) throw new Error(`${r.status}`)
      const buf = await r.arrayBuffer()
      loadBuffer(buf, name, buf.byteLength)
    } catch (e) {
      setBusy(null)
      setErr(tr('Could not fetch {name}: {message}', { name, message: e.message }))
    }
  }

  // ── drag and drop
  useEffect(() => {
    const el = drop.current
    if (!el) return undefined
    const over = (e) => { e.preventDefault(); el.classList.add(styles.over) }
    const out = () => el.classList.remove(styles.over)
    const dropped = (e) => {
      e.preventDefault()
      out()
      const f = e.dataTransfer?.files?.[0]
      if (f) openFile(f)
    }
    el.addEventListener('dragover', over)
    el.addEventListener('dragleave', out)
    el.addEventListener('drop', dropped)
    return () => {
      el.removeEventListener('dragover', over)
      el.removeEventListener('dragleave', out)
      el.removeEventListener('drop', dropped)
    }
  })

  // Dragging the window on the flight plot changes `range` on every pointer
  // move. Transforming on each of those would mean a few hundred FFTs per
  // second of dragging and a page that cannot keep up with the mouse, so the
  // plot follows `range` live and the arithmetic waits for it to stop.
  useEffect(() => {
    if (!range) return undefined
    const id = setTimeout(() => setSettled(range), 220)
    return () => clearTimeout(id)
  }, [range])

  // ── ask for the spectra whenever the window, gyro or FFT size changes
  useEffect(() => {
    if (!log || !settled) return
    setBusy({ pct: null, what: tr('Transforming') })
    worker.current.postMessage({ cmd: 'spectra', gyro, size, from: settled[0], to: settled[1] })
  }, [log, gyro, size, settled])

  // ── the centre frequencies the notches were tracking over this window
  const centres = useMemo(() => {
    const range = settled
    if (!log || !range) return { escHz: [], throttle: null }
    const hz = []
    for (const e of log.esc || []) {
      const inWindow = e.t.map((t, i) => [t, e.hz[i]])
        .filter(([t]) => t >= range[0] && t <= range[1]).map(([, v]) => v)
      if (inWindow.length) hz.push(inWindow.reduce((a, b) => a + b, 0) / inWindow.length)
    }
    let throttle = null
    const f = log.flight
    if (f?.ct?.length) {
      const inWindow = f.ct.map((t, i) => [t, f.thr[i]])
        .filter(([t, v]) => t >= range[0] && t <= range[1] && Number.isFinite(v))
        .map(([, v]) => v)
      if (inWindow.length) throttle = inWindow.reduce((a, b) => a + b, 0) / inWindow.length
    }
    return { escHz: hz, throttle }
  }, [log, settled])

  // ── the filter chain the applied configuration describes
  const model = useMemo(() => {
    if (!applied || !spectra?.rate) return null
    const fs = spectra.rate
    const notches = applied.notches
      .filter((n) => n.enable)
      .map((n) => ({ cfg: n, filter: new HarmonicNotch(n, fs) }))
    const chain = []
    const lines = []
    for (const { cfg: c, filter } of notches) {
      const cs = centresAt(c, centres)
      chain.push(...filter.biquads(cs))
      lines.push({ n: c.n, mode: c.mode, centres: filter.centres(cs) })
    }
    const lp = lowPassCoeffs(fs, applied.gyroFilter)
    if (lp) chain.push(lp)
    // `notches` is kept so the spectrogram can follow each notch through
    // time rather than drawing it at this window's average frequency
    return { chain, lines, fs, notches, esc: log?.esc || [], flight: log?.flight }
  }, [applied, spectra?.rate, centres, log])

  const dirty = useMemo(
    () => JSON.stringify(cfg) !== JSON.stringify(applied), [cfg, applied])

  const recalc = () => {
    setApplied(cfg)
    notify(tr('Graphs recalculated for the new filter settings.'), 'ok', 4000)
  }

  const g = log?.gyros?.find((x) => x.index === gyro)

  return (
    <>
      <Panel title={tr('Filter review')} icon="sliders"
        actions={file
          ? <Button size="sm" variant="ghost" icon="x"
              onClick={() => { setLog(null); setFile(null); setSpectra(null); setErr(null) }}>
              {tr('Close')}
            </Button>
          : null}>
        <p className={styles.hint}>
          {tr("Work out the notch filters on the ground. A log holds the gyro as the sensor saw it; this applies ArduPilot's own filter arithmetic to those samples, so you can change a setting and see what it would have done on that flight — then write the result to the aircraft. Nothing is uploaded: the log is read here.")}
        </p>
        <p className={styles.credit}>
          <Icon name="external" size={13} />
          <span>
            {tr("Inspired by ArduPilot's own")}{' '}<a href="https://firmware.ardupilot.org/Tools/WebTools/FilterReview/"
              target="_blank" rel="noreferrer">Filter Review</a>{tr(" tool. The filter model here is built from the firmware's algorithms (")}<code className="mono">NotchFilter</code>,{' '}
            <code className="mono">HarmonicNotchFilter</code>{tr('), so the numbers should agree with it.')}
          </span>
        </p>

        <div ref={drop} className={styles.drop}>
          <Icon name="upload" size={26} />
          <div>
            <strong>{tr('Drop a .bin log here')}</strong>
            <p>{tr('or choose one — logs are on the SD card, or pull one over the radio on the Flight controller logs page.')}</p>
          </div>
          <label className={styles.pick}>
            <input type="file" accept={shell ? undefined : '.bin,.BIN'} hidden
              onChange={(e) => openFile(e.target.files?.[0])} />
            <span className={styles.pickBtn}><Icon name="upload" size={15} />{' '}{tr('Choose a file')}</span>
          </label>
        </div>

        {!!saved?.length && !log && (
          <div className={styles.savedRow}>
            <span className={styles.muted}>{tr('Already downloaded:')}</span>
            {saved.slice(0, 6).map((s) => (
              <button key={s.name} type="button" className={styles.savedBtn}
                onClick={() => openSaved(s.name)}>
                <span className="mono">{s.name}</span>
                <small>{(s.bytes / 1e6).toFixed(1)} MB</small>
              </button>
            ))}
          </div>
        )}

        {busy && (
          <div className={styles.busy}>
            <span className={styles.spin} />
            {busy.what}{busy.pct !== null && busy.pct !== undefined ? ` — ${busy.pct}%` : '…'}
          </div>
        )}

        {err && (
          <p className={styles.err}><Icon name="warn" size={16} /> <span>{err}</span></p>
        )}

        {log && (
          <div className={styles.summary}>
            <span><strong className="mono">{file?.name}</strong></span>
            <span>{(file?.size / 1e6).toFixed(1)} MB</span>
            <span>{tr('{batches} sample sets', { batches: log.batches })}</span>
            <span>{tr('{length} {length#gyro/gyros}{v2}', { length: log.gyros.length, v2: log.imus?.length ? tr(' of {length} IMUs', { length: log.imus.length }) : '' })}</span>
            {log.mode && (
              <span className={g?.post ? styles.okTag : styles.warnTag}>
                {log.mode.kind === 'both' ? tr('pre- and post-filter logged')
                  : log.mode.kind === 'post' ? tr('post-filter only')
                    : tr('pre-filter only')}
              </span>
            )}
            {g?.rate ? <span className="mono">{g.rate.toFixed(0)} Hz</span> : null}
            {log.info.skipped > 0 && (
              <span className={styles.warnTag}>
                {tr('{skipped} bytes unreadable — the card was pulled mid-write', { skipped: log.info.skipped })}
              </span>
            )}
            <span className={styles.spacer} />
            <label className={styles.inline}>
              <span>{tr('Gyro')}</span>
              <Select value={String(gyro)} onChange={(e) => setGyro(Number(e.target.value))}
                options={log.gyros.map((x) => ({
                  value: String(x.index),
                  label: `${x.index + 1}${x.post ? '' : ''}${x.post === 0 ? tr(' (pre only)') : ''}`,
                }))} />
            </label>
            <label className={styles.inline}>
              <span>{tr('Window')}</span>
              <Select value={String(size)} onChange={(e) => setSize(Number(e.target.value))}
                options={SIZES.map((s) => ({ value: String(s), label: String(s) }))} />
            </label>
            {spectra?.resolution ? (
              <span className={styles.muted}>
                {tr('{v} Hz per bin', { v: spectra.resolution.toFixed(2) })}
              </span>
            ) : null}
          </div>
        )}
      </Panel>

      {log && range && (
        <FlightData log={log} range={range} onRange={setRange} full={full}
          onAuto={() => {
            const pick = steadiestWindow(log.flight, full, 30, log.esc) || full
            setRange(pick)
          }} />
      )}

      {log && spectra && (
        <ImuSpectrum log={log} gyro={gyro} spectra={spectra} model={model}
          centres={centres} />
      )}

      {log && cfg && (
        <FilterConfig cfg={cfg} onChange={setCfg} dirty={dirty} onRecalculate={recalc}
          centres={centres} rate={spectra?.rate} telemetry={telemetry}
          notify={notify} logParams={log.params} />
      )}

      {log && settled && (
        <Spectrogram worker={worker} log={log} gyro={gyro} size={size}
          range={settled} model={model} />
      )}
    </>
  )
}
