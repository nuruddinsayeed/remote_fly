// The flight display of the Status tab, drawn on a canvas: the horizon as the
// drone sees it, with its roll, speed, height, climb and heading.
//
//   sky over ground   turns against the roll and sinks when the nose goes up,
//                     like the real horizon in a window
//   band on top       fills from the middle to the roll angle
//   left, right       ground speed (m/s) and height (m); beside the height a
//                     bar for climbing and sinking
//   rose below        the heading, at its top
//
// Sizes are for a display 320 wide and 400 high; `u` scales them to others.
const D = Math.PI / 180
const TURN = 2 * Math.PI

const LOOKS = {
  dark: { sky: ['#123a63', '#2a78bd', '#78b6e6'], ground: ['#8b6844', '#523b27', '#2a1e14'] },
  light: { sky: ['#2569a8', '#4c9bdb', '#a5d2f3'], ground: ['#a98258', '#735338', '#46321f'] },
}
const INK = '#ffffff'
const PANE = 'rgba(8, 14, 22, 0.46)'         // what the scales are drawn on
const BOX = 'rgba(8, 13, 20, 0.92)'          // and the numbers
const EDGE = 'rgba(255, 255, 255, 0.28)'
const PLANE = '#ffb52e'
const UP = '#5fe08d'
const DOWN = '#ffc65c'

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
/** A number as it is written here: with a real minus, and never "−0". */
export const number = (v, digits) => (v == null ? '—' : v.toFixed(digits).replace(/^-(0(\.0+)?)$/, '$1').replace('-', '−'))
export const heading = (v) => ((Math.round(v) % 360) + 360) % 360

/** Where the horizon is: turned by `angle` (radians, clockwise) and `drop`
    pixels below the middle, measured along its own upright. It stays inside
    the display, so that there is always some sky and some ground. */
export function horizonLine (roll, pitch, scale, half, above, below) {
  const angle = -roll * D
  const drop = pitch * scale
  const down = Math.cos(angle) * drop > 0
  const room = Math.min(half / Math.max(1e-6, Math.abs(Math.sin(angle))), (down ? below : above) / Math.max(1e-6, Math.abs(Math.cos(angle))))
  return { angle, drop, edge: clamp(drop, -0.9 * room, 0.9 * room) }
}

/**
 * a: { roll, pitch, yaw } in degrees, { speed, climb } in m/s, { height } in
 * m; null for what is not known. `read` has the same for the numbers, which
 * may change less often than the picture moves. `words`: the names of roll
 * and pitch and the letter for east. `font`: the family for all of it.
 */
export function drawHorizon (g, w, h, a, { read = a, theme = 'dark', words = ['Roll', 'Pitch', 'E'], font = 'monospace' } = {}) {
  const u = clamp(Math.min(w / 320, h / 400), 0.66, 1.3)
  const look = LOOKS[theme] || LOOKS.dark
  const cx = w / 2
  const cy = h * 0.46
  const text = (size, weight = 600) => { g.font = `${weight} ${size * u}px ${font}` }
  const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]) }
  const known = a.roll != null
  const roll = a.roll ?? 0
  const pitch = a.pitch ?? 0

  g.clearRect(0, 0, w, h)
  g.lineCap = 'round'; g.lineJoin = 'round'
  g.textAlign = 'center'; g.textBaseline = 'middle'

  const tape = 50 * u            // the width of the scales left and right
  const r = Math.min(cy - 18 * u, (cx - tape - 6 * u) / Math.sin(48 * D))        // of the band for the roll

  // ───────── sky and ground
  const scale = h / 62           // pixels for a degree of pitch
  const { angle, drop, edge } = horizonLine(roll, pitch, scale, cx, cy, h - cy)
  const far = Math.hypot(w, h)
  const shades = (y0, y1, [one, two, three]) => {
    const s = g.createLinearGradient(0, y0, 0, y1)
    s.addColorStop(0, one); s.addColorStop(0.55, two); s.addColorStop(1, three)
    return s
  }
  g.save()
  g.translate(cx, cy)
  g.rotate(angle)
  g.fillStyle = shades(edge - h * 0.62, edge, look.sky)
  g.fillRect(-far, edge - 2 * far, 2 * far, 2 * far)
  g.fillStyle = shades(edge, edge + h * 0.5, look.ground)
  g.fillRect(-far, edge, 2 * far, 2 * far)
  g.strokeStyle = 'rgba(255, 255, 255, 0.95)'
  g.lineWidth = 2 * u
  line(-far, edge, far, edge); g.stroke()

  // ───────── the pitch ladder: a rung every 5 degrees, a number every 10
  const reach = Math.min(h * 0.27, r - 14 * u)
  for (let p = Math.ceil((pitch - reach / scale) / 5) * 5; p <= pitch + reach / scale; p += 5) {
    const y = drop - p * scale
    if (!p || Math.abs(p) > 90) continue
    const ten = p % 10 === 0
    const half = (ten ? 34 : 16) * u
    g.globalAlpha = 1 - (Math.abs(y) / reach) ** 3
    g.strokeStyle = INK
    g.lineWidth = (ten ? 1.8 : 1.4) * u
    line(-half, y, half, y); g.stroke()
    if (ten) {
      const foot = Math.sign(p) * 5 * u                     // its ends point to the horizon
      line(-half, y, -half, y + foot); g.stroke()
      line(half, y, half, y + foot); g.stroke()
      g.fillStyle = INK
      text(11.5)
      g.fillText(Math.abs(p), -half - 13 * u, y); g.fillText(Math.abs(p), half + 13 * u, y)
    }
  }
  g.restore()

  // ───────── roll: a band that fills from the middle
  const at = (deg, d) => [cx + Math.sin(deg * D) * d, cy - Math.cos(deg * D) * d]
  const band = (from, to) => { g.beginPath(); g.arc(cx, cy, r, from * D - Math.PI / 2, to * D - Math.PI / 2) }
  g.lineCap = 'butt'
  g.lineWidth = 7 * u
  g.strokeStyle = PANE
  band(-47, 47); g.stroke()
  if (known) {
    const to = clamp(-roll, -47, 47)
    g.strokeStyle = PLANE
    g.globalAlpha = 0.9
    band(Math.min(0, to), Math.max(0, to)); g.stroke()
    g.globalAlpha = 1
  }
  g.strokeStyle = INK
  for (const deg of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) {
    g.lineWidth = (deg % 30 === 0 ? 2 : 1.3) * u
    line(...at(deg, r - 3.5 * u), ...at(deg, r + (deg % 30 === 0 ? 7 : 4.5) * u)); g.stroke()
  }
  if (known) {                   // the pointer, which always points to the sky
    g.save()
    g.translate(cx, cy); g.rotate(angle)
    line(0, -r + 6 * u, 6.5 * u, -r + 17 * u, -6.5 * u, -r + 17 * u); g.closePath()
    g.fillStyle = PLANE; g.fill()
    g.lineWidth = u; g.strokeStyle = 'rgba(0, 0, 0, 0.55)'; g.stroke()
    g.restore()
  }

  // ───────── the drone
  g.lineCap = 'round'
  for (const [color, wide] of [['rgba(10, 14, 20, 0.85)', 7.5], [PLANE, 4]]) {
    g.strokeStyle = color; g.lineWidth = wide * u
    line(cx - 17 * u, cy + 12 * u, cx, cy, cx + 17 * u, cy + 12 * u); g.stroke()
    line(cx - 66 * u, cy, cx - 42 * u, cy); g.stroke()
    line(cx + 42 * u, cy, cx + 66 * u, cy); g.stroke()
  }

  // ───────── speed and height
  const tall = Math.min(h * 0.55, (cy - 40 * u) * 2)
  const top = cy - tall / 2
  const step = 34 * u            // pixels for 1 m, or 1 m/s
  const round = (x, y, ww, hh, radii) => { g.beginPath(); g.roundRect(x, y, ww, hh, radii.map((k) => k * u)) }
  const side = (value, told, unit, right) => {
    const x0 = right ? w - tape : 0
    const s = right ? 1 : -1
    const inner = right ? w - tape : tape                      // the edge towards the middle
    g.save()
    round(x0, top, tape, tall, right ? [8, 0, 0, 8] : [0, 8, 8, 0])
    g.fillStyle = PANE; g.fill(); g.clip()
    if (value != null) {
      // far up a mark for every metre says little: every 5, then every 10
      const by = Math.abs(value) < 20 ? 1 : Math.abs(value) < 100 ? 5 : 10
      const px = step / by
      const half = by / (by === 1 ? 2 : 5)
      const zero = cy + value * px
      if (right && zero < top + tall) {                        // the ground
        g.fillStyle = look.ground[0]; g.globalAlpha = 0.75
        g.fillRect(x0, zero, tape, top + tall - zero)
      }
      g.strokeStyle = g.fillStyle = INK
      const lowest = Math.min(0, Math.floor(value))            // below the ground only if it is there itself
      for (let i = Math.max(lowest / half, Math.ceil((value - tall / px) / half)); i * half <= value + tall / px; i++) {
        const v = i * half
        const y = cy - (v - value) * px
        const main = Math.abs(v / by - Math.round(v / by)) < 1e-6
        g.globalAlpha = clamp(1.15 - (Math.abs(y - cy) / (tall / 2)) ** 2, 0, 1) * (main ? 1 : 0.6)
        g.lineWidth = 1.4 * u
        line(inner, y, inner + s * (main ? 9 : 5) * u, y); g.stroke()
        if (main) { text(11, 500); g.textAlign = right ? 'left' : 'right'; g.fillText(number(v, 0), inner + s * 14 * u, y) }
      }
    }
    g.restore()
    // the number itself
    const bh = 27 * u
    const nose = 6 * u
    const bx = right ? w : 0
    g.beginPath()
    g.moveTo(bx, cy - bh / 2)
    g.lineTo(inner - s * 2 * u, cy - bh / 2)
    g.lineTo(inner - s * 2 * u, cy - nose); g.lineTo(inner - s * (2 * u + nose), cy); g.lineTo(inner - s * 2 * u, cy + nose)
    g.lineTo(inner - s * 2 * u, cy + bh / 2)
    g.lineTo(bx, cy + bh / 2)
    g.fillStyle = BOX; g.fill()
    g.lineWidth = u; g.strokeStyle = EDGE; g.stroke()
    g.fillStyle = INK
    text(16, 700); g.textAlign = 'center'
    g.fillText(number(told, Math.abs(told) >= 100 ? 0 : 1), x0 + tape / 2, cy + 0.5 * u)
    text(11); g.globalAlpha = 0.85
    g.fillText(unit, x0 + tape / 2, top + tall + 11 * u)
    g.globalAlpha = 1
  }
  side(a.speed, read.speed, 'm/s', false)
  side(a.height, read.height, 'm', true)

  // ───────── climbing and sinking
  if (a.climb != null) {
    const x = w - tape - 13 * u
    const full = Math.min(tall / 2 - 6 * u, r * 0.68 - 16 * u)      // it ends below the band for the roll
    const y = cy - clamp(a.climb / 2, -1, 1) * full          // 2 m/s fill it
    g.lineCap = 'round'
    g.lineWidth = 5 * u; g.strokeStyle = PANE
    line(x, cy - full, x, cy + full); g.stroke()
    if (Math.abs(a.climb) >= 0.05) {
      g.strokeStyle = a.climb > 0 ? UP : DOWN
      line(x, cy, x, y); g.stroke()
      round(x - 43 * u, y - 9 * u, 36 * u, 18 * u, [5, 5, 5, 5])
      g.fillStyle = BOX; g.fill()
      g.fillStyle = a.climb > 0 ? UP : DOWN
      text(11.5, 700)
      g.fillText(`${read.climb > 0 ? '+' : ''}${number(read.climb, 1)}`, x - 25 * u, y + 0.5 * u)
    }
  }

  // ───────── heading
  const R = Math.min(118 * u, w * 0.4)
  const cr = h - 50 * u + R      // the middle of the rose, below the display
  g.beginPath(); g.arc(cx, cr, R, 0, TURN)
  g.fillStyle = 'rgba(8, 14, 22, 0.62)'; g.fill()
  g.lineWidth = 1.2 * u; g.strokeStyle = EDGE; g.stroke()
  if (a.yaw != null) {
    g.save()
    g.beginPath(); g.arc(cx, cr, R, 0, TURN); g.clip()
    g.translate(cx, cr)
    g.strokeStyle = INK
    const first = Math.ceil((a.yaw - 70) / 5) * 5
    for (let deg = first; deg <= a.yaw + 70; deg += 5) {
      const ten = deg % 10 === 0
      const d = heading(deg)
      g.save()
      g.rotate((deg - a.yaw) * D)
      g.globalAlpha = ten ? 0.95 : 0.5
      g.lineWidth = (d % 30 === 0 ? 1.8 : 1.2) * u
      line(0, -R + 1.5 * u, 0, -R + (ten ? 8 : 5) * u); g.stroke()
      if (d % 30 === 0) {
        const name = { 0: 'N', 90: words[2], 180: 'S', 270: 'W' }[d]
        g.globalAlpha = 1
        g.fillStyle = d ? INK : PLANE
        text(name ? 13 : 11, name ? 700 : 500)
        g.fillText(name ?? d, 0, -R + 17 * u)
      }
      g.restore()
    }
    g.restore()
  }
  const [bw, bh] = [52 * u, 23 * u]
  const by = cr - R - bh + 3 * u
  round(cx - bw / 2, by, bw, bh, [6, 6, 6, 6])
  g.fillStyle = BOX; g.fill()
  g.lineWidth = u; g.strokeStyle = EDGE; g.stroke()
  line(cx - 5 * u, by + bh - 0.5 * u, cx + 5 * u, by + bh - 0.5 * u, cx, by + bh + 6 * u); g.closePath()
  g.fillStyle = PLANE; g.fill()
  g.fillStyle = INK
  text(14.5, 700)
  g.fillText(read.yaw == null ? '—' : `${String(heading(read.yaw)).padStart(3, '0')}°`, cx, by + bh / 2 + 0.5 * u)

  // ───────── roll and pitch as numbers
  for (const [name, v, right] of [[words[0], read.roll, false], [words[1], read.pitch, true]]) {
    const x = right ? w - 12 * u : 12 * u
    g.textAlign = right ? 'right' : 'left'
    g.fillStyle = 'rgba(255, 255, 255, 0.72)'
    text(10.5)
    g.fillText(name, x, h - 31 * u)
    g.fillStyle = INK
    text(14, 700)
    g.fillText(v == null ? '—' : `${number(v, 1)}°`, x, h - 15 * u)
  }
}
