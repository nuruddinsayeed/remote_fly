// Shoot the same views in both themes, so the pair can be compared rather
// than imagined.
const { chromium } = require('playwright')
const OUT = process.env.OUT || '.'
const B = process.env.RF || 'http://127.0.0.1:8011'
const VIEWS = [['flight', 'flight'], ['params', 'params'], ['config', 'config']]
;(async () => {
  const br = await chromium.launch()
  const errs = []
  for (const theme of ['dark', 'light']) {
    const p = await br.newPage({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: 2 })
    await p.addInitScript(() => localStorage.setItem('rf.lang', 'en'))   // the checks read English
    p.on('pageerror', (e) => errs.push(`${theme}: ${e}`))
    await p.addInitScript((t) => {
      try { window.localStorage.setItem('rf.theme', t) } catch {}
    }, theme)
    for (const [hash, name] of VIEWS) {
      await p.goto(`${B}/#${hash}`, { waitUntil: 'networkidle' })
      await p.waitForTimeout(2600)
      await p.screenshot({ path: `${OUT}/th-${name}-${theme}.png` })
    }
    // the accelerometer page, for the drawn quad in both themes
    await p.goto(`${B}/#config`, { waitUntil: 'networkidle' })
    await p.waitForTimeout(1500)
    await p.getByRole('button', { name: /^Accelerometer$/ }).click()
    await p.waitForTimeout(3500)
    await p.getByRole('button', { name: /Calibrate accelerometer/ }).click()
    await p.waitForTimeout(3500)
    await p.screenshot({ path: `${OUT}/th-accel-${theme}.png` })
    const applied = await p.evaluate(() => document.documentElement.getAttribute('data-theme'))
    console.log(`${theme}: data-theme=${applied}`)
    await p.close()
  }
  console.log(errs.length ? `PAGE ERRORS: ${errs.slice(0, 4).join(' | ')}` : 'no console errors')
  await br.close()
})()
