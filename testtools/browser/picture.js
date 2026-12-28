// What the pictures of the drone show, for the checks: it is drawn on a canvas,
// so there is nothing to read but its colours. In front the drone is blue, at
// the back it is red and has two antennas, which stand up from its top. In the
// dark theme they are white.

/** What is where in the picture of a canvas: how much of it has a colour, the
    middle of that (0 to 1 from the left and from the top), and how much lower
    its right half is than its left. */
const seen = (page, canvas) => page.evaluate(async (selector) => {
  const from = document.querySelector(selector)
  await new Promise(requestAnimationFrame)       // armed, the drone is drawn in every frame, and just now
  const { width, height } = from
  const g = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')
  g.drawImage(from, 0, 0)
  const { data } = g.getImageData(0, 0, width, height)
  const is = { blue: (r, gr, b) => b > r + 60 && b > 110, red: (r, gr, b) => r > 150 && r > b + 80 && r > gr + 80,
    brown: (r, gr, b) => r > b + 20, white: (r, gr, b, a) => a === 255 && Math.min(r, gr, b) > 200, body: (r, gr, b, a) => a === 255 }
  const points = Object.fromEntries(Object.keys(is).map((k) => [k, []]))
  let light = 0
  for (let i = 0; i < data.length; i += 4) {
    const [r, gr, b, a] = data.subarray(i, i + 4)
    if (a < 60) continue
    for (const k in is) if (is[k](r, gr, b, a)) points[k].push([(i / 4) % width / width, Math.floor(i / 4 / width) / height])
    if (a === 255) light += (r + gr + b) / 3
  }
  const mean = (list, j) => list.reduce((s, p) => s + p[j], 0) / (list.length || 1)
  const result = { light: light / points.body.length }
  for (const [k, list] of Object.entries(points)) {
    const x = mean(list, 0)
    result[k] = { share: list.length / width / height, x, y: mean(list, 1),
      tilt: mean(list.filter((p) => p[0] > x), 1) - mean(list.filter((p) => p[0] < x), 1) }
  }
  return result
}, canvas)

/** The same for the simple drawing, where there is no graphics card: its front
    arms are what is blue, its rear ones red, and the board on its top white. */
const drawn = (page, svg) => page.evaluate((selector) => {
  const from = document.querySelector(selector)
  const all = from.getBoundingClientRect()
  const mean = (list) => list.reduce((s, x) => s + x, 0) / list.length
  const middle = (name) => {
    const boxes = [...from.querySelectorAll(`[class*="_${name}_"]`)].map((e) => e.getBoundingClientRect())
    return { x: mean(boxes.map((b) => (b.left + b.width / 2 - all.left) / all.width)),
      y: mean(boxes.map((b) => (b.top + b.height / 2 - all.top) / all.height)) }
  }
  return { blue: middle('armFront'), red: middle('armRear'), white: middle('fcBoard'), body: middle('body') }
}, svg)

module.exports = { drawn, seen }
