// The theme switch, and that daylight is a real theme rather than a dark one
// with the lights left on: every surface and every piece of text has to come
// from the token set, so the check is that the page actually inverts and that
// nothing is left unreadable against what is behind it.
const { chromium } = require('playwright')
const OUT = process.env.OUT || process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'
const fail = []
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}
const lum = (css) => {
  const m = /rgba?\((\d+), *(\d+), *(\d+)/.exec(css)
  if (!m) return null
  const f = [1, 2, 3].map((i) => {
    const v = Number(m[i]) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]
}

;(async () => {
  const br = await chromium.launch()
  const page = await br.newPage({ viewport: { width: 1680, height: 1000 } })
  await page.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })

  await page.goto(`${B}/#flight`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2200)

  const read = () => page.evaluate(() => {
    const cs = getComputedStyle(document.body)
    const root = getComputedStyle(document.documentElement)
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      bg: cs.backgroundColor, text: cs.color,
      accent: root.getPropertyValue('--accent').trim(),
      scheme: root.colorScheme,
      stored: (() => { try { return localStorage.getItem('rf.theme') } catch { return null } })(),
    }
  })

  const a = await read()
  ok(a.theme === 'dark' || a.theme === 'light', 'the page starts in a named theme', a.theme)

  const toggle = page.getByRole('button', { name: /Switch to (dark|light) theme/ })
  ok(await toggle.count() === 1, 'there is one theme switch in the top bar')

  await toggle.click()
  await page.waitForTimeout(500)
  const b = await read()
  ok(b.theme !== a.theme, 'clicking it switches theme', `${a.theme} -> ${b.theme}`)
  ok(b.stored === b.theme, 'and the choice is remembered', String(b.stored))
  ok(b.scheme === b.theme, 'color-scheme follows, so browser furniture matches', b.scheme)
  ok(b.accent !== a.accent, 'the accent is re-tuned for the new background',
    `${a.accent} -> ${b.accent}`)

  const light = b.theme === 'light' ? b : a
  const dark = b.theme === 'dark' ? b : a
  ok(lum(light.bg) > 0.6, 'daylight really is light', light.bg)
  ok(lum(dark.bg) < 0.05, 'and dark really is dark', dark.bg)
  ok(lum(light.text) < 0.1 && lum(dark.text) > 0.6,
    'the text inverts with it', `${light.text} / ${dark.text}`)

  // the choice survives a reload
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(1800)
  const c = await read()
  ok(c.theme === b.theme, 'and survives a reload', `${b.theme} -> ${c.theme}`)

  // nothing is left invisible: every bit of text has to stand off whatever is
  // actually painted behind it
  for (const [hash, name] of [['flight', 'Flight'], ['params', 'Params'], ['config', 'Configure']]) {
    await page.goto(`${B}/#${hash}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(2000)
    const bad = await page.evaluate(() => {
      const L = (c) => {
        const m = /rgba?\((\d+), *(\d+), *(\d+)(?:, *([0-9.]+))?/.exec(c)
        if (!m) return null
        if (m[4] !== undefined && Number(m[4]) < 0.5) return null   // see-through
        const f = [1, 2, 3].map((i) => {
          const v = Number(m[i]) / 255
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]
      }
      const behind = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const l = L(getComputedStyle(n).backgroundColor)
          if (l !== null) return l
        }
        return L(getComputedStyle(document.body).backgroundColor)
      }
      const out = []
      document.querySelectorAll('main *, header *').forEach((el) => {
        if (el.children.length || !(el.textContent || '').trim()) return
        const r = el.getBoundingClientRect()
        if (r.width < 8 || r.height < 6) return
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.opacity === '0') return
        const fg = L(cs.color); const bgl = behind(el)
        if (fg === null || bgl === null) return
        const [hi, lo] = fg > bgl ? [fg, bgl] : [bgl, fg]
        const ratio = (hi + 0.05) / (lo + 0.05)
        if (ratio < 2.2) out.push(`${(el.textContent || '').trim().slice(0, 22)} ${ratio.toFixed(2)}:1`)
      })
      return [...new Set(out)].slice(0, 6)
    })
    ok(bad.length === 0, `${name}: nothing is washed out in ${c.theme}`, bad.join(' | '))
  }

  ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '))
  await br.close()
  console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed')
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
