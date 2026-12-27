/** Tells `fn(width, height, ratio)` how many pixels of the screen a canvas
    covers and how many there are to one of the page, now and whenever that
    changes. Drawn at that size it is sharp, whatever the zoom. */
export function watchPixels (canvas, fn) {
  // The browser knows it to the pixel. Safari does not say, though, and one
  // that plays another device (the phone preview of the developer tools) is
  // far off: then what the page's own numbers come to.
  const pixels = (exact, css) => {
    const about = css * window.devicePixelRatio
    return Math.abs(exact - about) < 2 ? exact : Math.round(about)
  }
  const watch = new ResizeObserver(([entry]) => {
    const exact = entry.devicePixelContentBoxSize?.[0]
    const box = canvas.getBoundingClientRect()
    const w = pixels(exact?.inlineSize, box.width)
    const h = pixels(exact?.blockSize, box.height)
    if (w && h) fn(w, h, w / canvas.clientWidth)
  })
  try { watch.observe(canvas, { box: 'device-pixel-content-box' }) } catch { watch.observe(canvas) }
  return () => watch.disconnect()
}
