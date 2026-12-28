import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../common/Icon'
import BoardArt, { Cable, Plug } from './BoardArt'
import DeviceArt from './DeviceArt'
import DevicePicker from './DevicePicker'
import {
  IS_MAV, baudRate, chosenFor, deviceById, deviceOn, hasBluetooth, mavChannel, notesFor,
  planDevice, planRemove, portsOf, protocolName, protocolOf, remember, unfinished,
} from './devices'
import styles from './Ports.module.css'
import { tr } from '../../../i18n'

const MAX_SHOWN = 12
const CARD_H = 80
const SPACE = 18               // between one card and the next
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// Where everything goes, in pixels. Wide screens have devices on both sides of
// the board; a phone has the board's right-hand edge and one column, because a
// board shrunk to fit between two columns there would be too small to press.
function layout (W, ports) {
  const at = (n, dir, x, y, cardX, cardW, cardY) => ({ n, dir, x, y, cardX, cardW, cardY })
  if (W >= 800) {
    const ROW = CARD_H + SPACE
    const perSide = Math.ceil(ports.length / 2)
    const bw = clamp(W * 0.3, 300, 340)
    const bh = Math.max(310, perSide * 48 + 64)
    const area = Math.max(perSide * ROW, bh + 24)
    const cardW = clamp((W - bw) / 2 - 78, 180, 300)
    const gap = clamp((W - bw) / 2 - cardW, 70, 150)
    const bx = (W - bw) / 2
    const by = (area - bh) / 2
    const pitch = (bh - 64) / perSide
    const place = (n, i, count, dir) => at(n, dir,
      dir > 0 ? bx + bw + 3 : bx - 3, by + 32 + pitch * (i + 0.5),
      dir > 0 ? bx + bw + gap : bx - gap - cardW, cardW,
      area / 2 + (i - (count - 1) / 2) * ROW)
    const right = ports.length - perSide
    return {
      H: Math.max(area, by + bh + 64),
      cardH: CARD_H,
      lines: cardW < 250 ? 'tight' : 'roomy',
      box: { x: bx, y: by, w: bw, h: bh },
      chip: { cx: W / 2, cy: by + bh / 2 - 12, size: 92 },
      holes: [[bx + 17, by + 17], [bx + bw - 17, by + 17],
        [bx + 17, by + bh - 17], [bx + bw - 17, by + bh - 17]],
      sockets: ports.map((n, i) => (i < perSide
        ? place(n, i, perSide, -1) : place(n, i - perSide, right, 1))),
    }
  }
  const small = W < 560
  const tiny = W < 310
  const seen = tiny ? 94 : small ? 100 : 236       // how much of the board is in view
  const bw = 300
  const bx = seen - bw
  const gap = tiny ? 34 : small ? 40 : 76
  const cardH = tiny ? 104 : small ? 86 : CARD_H
  const row = cardH + SPACE
  const bh = ports.length * row + 8
  return {
    H: bh + 64,
    cardH,
    lines: tiny ? 'tiny' : small ? 'tight' : 'roomy',
    oneSide: true,
    box: { x: bx, y: 0, w: bw, h: bh },
    // on a phone the middle of the board is out of view, and the chip with it
    chip: { cx: small ? 34 : 68, cy: bh / 2, size: 92, hidden: small },
    holes: [[seen - 17, 17], [seen - 17, bh - 17]],
    sockets: ports.map((n, i) => at(n, 1, seen + 3, 4 + (i + 0.5) * row,
      seen + gap, W - seen - gap, 4 + (i + 0.5) * row)),
    small,
  }
}

function useWidth () {
  const ref = useRef(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const read = () => setW(el.clientWidth)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

const cardEdge = (s) => (s.dir > 0 ? s.cardX : s.cardX + s.cardW)
// What is written on a card, by how much room it has. The port and the speed
// are never cut short; a narrow card gives each its own line instead.
function cardLines (d, room) {
  const port = `SERIAL${d.port}`
  const speed = d.baud == null ? tr('no speed') : String(baudRate(d.baud))
  const protocol = protocolName(d.protocol)
  if (room === 'tiny') return [port, speed, protocol]
  if (room === 'tight') return [`${port} · ${speed}`, protocol]
  return [`${port} · ${protocol}`, tr('{speed} baud', { speed })]
}

export default function PortsVisual ({ form, telemetry, mavOptions, notify, onByHand }) {
  const [ref, W] = useWidth()
  const [open, setOpen] = useState(null)
  const picker = useRef(null)
  const board = telemetry?.fc?.board || null
  const [chosen, setChosen] = useState(() => chosenFor(board))
  useEffect(() => { setChosen(chosenFor(board)) }, [board])

  const all = portsOf(form)
  const ports = all.slice(0, MAX_SHOWN)
  const L = useMemo(() => (W ? layout(W, ports) : null), [W, ports.join()])
  const on = new Map(ports.map((n) => [n, deviceOn(form, n, mavOptions, chosen[n], board)]))

  const choose = useCallback((n, choice) => setChosen(remember(board, n, choice)), [board])

  // the choices are under the picture, which on a laptop is below the fold
  useEffect(() => {
    if (open != null) picker.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [open])

  const stage = (plan) => {
    form.setMany(Object.fromEntries(plan.changes.map((c) => [c.name, c.value])))
    // back up to the picture: what was just chosen is drawn there
    window.requestAnimationFrame(() => ref.current?.scrollIntoView(
      { block: 'nearest', behavior: 'smooth' }))
  }
  const rebootPart = (plan) => (plan.later.length
    ? tr(' {n} {n#setting/settings} can only be set after the reboot: restart, and the port it belongs to will offer to finish.', { n: plan.later.length })
    : '')

  const connect = (n, choice) => {
    const plan = planDevice(form, n, choice, mavOptions, on.get(n))
    stage(plan)
    choose(n, choice)
    setOpen(null)
    const name = tr(deviceById(choice.id).name)
    if (!plan.changes.length) notify(tr('SERIAL{n} is shown as {name}. Nothing had to change.', { n, name }), 'ok')
    else {
      notify(tr('{name} on SERIAL{port}: {n} {n#change/changes} ready. Write them with the bar at the bottom, then reboot.',
        { name, port: n, n: plan.changes.length }) + rebootPart(plan),
      plan.later.length ? 'warn' : 'ok', plan.later.length ? 16000 : 9000)
    }
  }

  const remove = (n) => {
    const was = on.get(n)
    const plan = planRemove(form, n, mavOptions)
    stage(plan)
    choose(n, null)
    setOpen(null)
    // only said when it could be true: a sensor is nobody's way in, and over
    // USB the port in question is not the one in use
    const wayIn = IS_MAV(was.protocol) && !deviceById(was.id)?.sensor
      && ['udp', 'bluetooth'].includes(telemetry?.link?.transport)
    notify(tr('{name} taken off SERIAL{n}: protocol None, options 0. Write it with the bar at the bottom, then reboot.{v}{v2}', { name: was.name, n, v: rebootPart(plan), v2: wayIn ? tr(' If this dashboard reaches the drone through SERIAL{n}, the link is gone after that, and only USB gets you back in.', { n }) : '' }),
    wayIn || plan.later.length ? 'warn' : 'ok', wayIn || plan.later.length ? 16000 : 9000)
  }

  const usb = form.has('SERIAL0_PROTOCOL')
    ? `SERIAL0 · ${protocolName(protocolOf(form, 0))}` : 'SERIAL0'
  const removed = (n) => protocolOf(form, n) === -1
    && form.onDrone(`SERIAL${n}_PROTOCOL`, -1) !== -1

  const state = (n) => {
    const d = on.get(n)
    if (!d) return null
    if (d.staged) return { text: tr('Not written yet'), tone: styles.tagStaged }
    const u = unfinished(form, d, mavOptions)
    if (u.later.length) return { text: tr('Reboot to finish'), tone: styles.tagWarn }
    if (u.changes.length) return { text: tr('Finish setup'), tone: styles.tagWarn }
    if (notesFor(form, n, d).some((x) => x.set)) return { text: tr('Check'), tone: styles.tagWarn }
    return null
  }

  return (
    <>
      <div ref={ref} className={styles.stage} style={{ height: L?.H }}>
        {L && (
          <>
            <svg className={styles.svg} width={W} height={L.H} viewBox={`0 0 ${W} ${L.H}`}
              role="group" aria-label={tr('The flight controller and what is connected to it')}>
              <UsbCable x={L.chip.cx} y={L.box.y + L.box.h} label={usb} oneSide={L.oneSide} />
              {L.sockets.map((s) => on.get(s.n) && (
                <Cable key={s.n} from={[s.x + s.dir * 10, s.y]} to={[cardEdge(s) - s.dir * 6, s.cardY]} />
              ))}
              <BoardArt box={L.box} chip={L.chip} holes={L.holes} name={board}
                sockets={L.sockets} />
              {L.sockets.map((s) => (
                <PortSpot key={s.n} s={s} h={L.cardH} device={on.get(s.n)} on={open === s.n}
                  mav={IS_MAV(protocolOf(form, s.n)) ? mavChannel(form, s.n) : null}
                  removed={removed(s.n)} bluetooth={hasBluetooth(board, s.n)}
                  onPick={() => setOpen(open === s.n ? null : s.n)} />
              ))}
            </svg>

            {L.sockets.map((s) => {
              const d = on.get(s.n)
              if (!d) return null
              const tag = state(s.n)
              return (
                <div key={s.n} style={{ left: s.cardX, width: s.cardW, top: s.cardY - L.cardH / 2, height: L.cardH }}
                  className={`${styles.card} ${s.dir < 0 ? styles.cardLeft : ''} ${L.lines === 'roomy' ? '' : styles.cardTight} ${L.lines === 'tiny' ? styles.cardTiny : ''} ${open === s.n ? styles.cardOn : ''}`}>
                  <button type="button" className={styles.cardMain}
                    aria-expanded={open === s.n}
                    onClick={() => setOpen(open === s.n ? null : s.n)}>
                    <DeviceArt art={d.art} size={{ roomy: 54, tight: 42, tiny: 32 }[L.lines]} className={styles.cardArt} />
                    <span className={styles.cardText}>
                      <strong>{d.name}</strong>
                      {cardLines(d, L.lines).map((t) => (
                        <span key={t} className="mono" title={t}>{t}</span>
                      ))}
                    </span>
                  </button>
                  <button type="button" className={styles.cardX} onClick={() => remove(s.n)}
                    aria-label={tr('Remove {name} from SERIAL{n}', { name: d.name, n: s.n })} title={tr('Remove this device')}>
                    <Icon name="x" size={14} />
                  </button>
                  {tag && <span className={`${styles.tag} ${tag.tone}`}>{tag.text}</span>}
                </div>
              )
            })}
          </>
        )}
      </div>

      {all.length > ports.length && (
        <p className={styles.more}>
          {tr('The picture shows the first {MAX_SHOWN} of {length} ports. The rest are in the list below.', { MAX_SHOWN, length: all.length })}
        </p>
      )}

      {open != null && (
        <div ref={picker} className={styles.pickerWrap}>
          <DevicePicker key={open} form={form} n={open} on={on.get(open)}
            mavOptions={mavOptions} bluetooth={hasBluetooth(board, open)} onConnect={(c) => connect(open, c)}
            onRemove={() => remove(open)} onClose={() => setOpen(null)}
            onByHand={() => { const n = open; setOpen(null); onByHand(n) }} />
        </div>
      )}
    </>
  )
}

// One port: the part of the picture you press. A port in use has its plug in;
// an empty one has a wire that ends where a device would be.
function PortSpot ({ s, h, device, on, mav, removed, bluetooth, onPick }) {
  const { n, x, y, dir } = s
  const inside = x - dir * 34
  const end = cardEdge(s)
  const side = dir > 0 ? 'start' : 'end'
  const empty = bluetooth ? tr('Bluetooth module, off') : tr('empty')
  const what = device ? device.name : bluetooth ? empty : tr('nothing connected')
  return (
    <g className={`${styles.spot} ${on ? styles.spotOn : ''} ${device ? '' : styles.spotEmpty}`}
      role="button" tabIndex={0} aria-expanded={on}
      aria-label={`SERIAL${n}, ${what}`} onClick={onPick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick() } }}>
      <rect className={styles.hit} x={dir > 0 ? x - 92 : x - 14} y={y - 23}
        width="106" height="46" rx="10" />
      {device ? <Plug x={x + dir * 10} y={y} dir={dir} /> : (
        <>
          <rect className={styles.slot} x={s.cardX} y={s.cardY - h / 2}
            width={s.cardW} height={h} rx="14" />
          <g className={styles.lead}>
            <Cable from={[x + dir * 10, y]} to={[end + dir * 4, s.cardY]} />
            <Plug x={x + dir * 10} y={y} dir={dir} />
            {/* the far end faces away from the board, with nothing in it */}
            <Plug x={end + dir * 4} y={s.cardY} dir={-dir} open />
            <text x={end + dir * 26} y={s.cardY + 4} textAnchor={side}
              className={removed ? styles.emptyStaged : styles.emptyText}>
              {removed ? tr('removed, not written yet') : empty}
            </text>
          </g>
        </>
      )}
      <text x={inside} y={y + (mav ? -1 : 4)} textAnchor={dir > 0 ? 'end' : 'start'}
        className={styles.silk}>SERIAL{n}</text>
      {mav && (
        <text x={inside} y={y + 12} textAnchor={dir > 0 ? 'end' : 'start'}
          className={styles.silkSub}>MAV{mav}</text>
      )}
    </g>
  )
}

// USB is SERIAL0. It is drawn, because it is a serial port like the others and
// takes a MAVLink channel, but it is not for changing: it is the way back in
// when a mistake on the other ports has cut off the radio.
function UsbCable ({ x, y, label, oneSide }) {
  return (
    <g>
      <path d={`M${x} ${y - 4}v34`} stroke="#000" strokeWidth="11" opacity="0.12" strokeLinecap="round" />
      <path d={`M${x} ${y - 4}v32`} stroke="#39485a" strokeWidth="8" strokeLinecap="round" />
      <path d={`M${x - 1.8} ${y - 4}v32`} stroke="#7d92a8" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      <text x={oneSide ? 4 : x} y={y + 50} textAnchor={oneSide ? 'start' : 'middle'} className={styles.usbText}>
        USB · {label}
      </text>
    </g>
  )
}
