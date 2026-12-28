// What web_radio.js and web_site.js have in common: the radio helper, the
// pretend drone, and somebody who uses the page.
const { spawn } = require('child_process')
const { copyFileSync, readFileSync } = require('fs')
const { createConnection } = require('net')
const { join } = require('path')

const OUT = process.env.OUT || '.'
const PY = process.env.PYTHON || 'python3'
const SCRIPT = join(__dirname, '../../radio/remotefly_radio.py')

// ───────────── results
const fail = []
const errs = []                  // what the browser's console complains about
const ok = (c, what, d = '') => {
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${what}${c ? '' : '  <- ' + d}`)
  if (!c) fail.push(what)
}
function finish (name) {
  ok(!errs.length, 'no errors in the console', errs.slice(0, 3).join(' | '))
  console.log(fail.length ? `\nFAILED (${name}): ${fail.join('; ')}` : `\nall ${name} checks passed`)
  process.exit(fail.length ? 1 : 0)
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (fn, secs = 10) => {
  for (const end = Date.now() + secs * 1000; Date.now() < end; await wait(100)) {
    if (await Promise.resolve().then(fn).catch(() => false)) return true
  }
  return false
}

// ───────────── programs
const kids = new Set()
process.on('exit', () => kids.forEach((p) => p.kill('SIGKILL')))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

/** Start a program. What it says is in `.said`; `.gone` is when it has ended. */
function start (cmd, args, env = {}) {
  const p = spawn(cmd, args, { env: { ...process.env, PYTHONUNBUFFERED: '1', ...env } })
  p.said = ''
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.said += d })
  p.gone = new Promise((resolve) => { p.on('exit', () => { kids.delete(p); resolve() }) })
  kids.add(p)
  return p
}
const stop = (p) => { p.kill(); return p.gone }
const stopAll = () => Promise.all([...kids].map(stop))

const listens = (port) => new Promise((resolve) => {
  const s = createConnection(port, '127.0.0.1', () => { s.destroy(); resolve(true) })
  s.on('error', () => resolve(false))
})
/** The radio helper, from this file: the drone's side is UDP port `radio`. */
const helper = async (file, radio, port = 14559) => {
  const p = start(PY, ['-I', file, '--port', String(radio)])
  await until(() => listens(port), 5)
  return p
}
const board = (port, ...args) => start(PY, ['-I', join(__dirname, '../fake_fc.py'), '90', '--burst', '100', ...args], { RF_UDP_PORT: String(port) })

// ───────────── somebody who uses the page
class Visitor {
  constructor (page) { this.page = page }

  bar () { return this.page.locator('header').first().innerText() }
  main () { return this.page.locator('main').innerText() }
  async shows (what) { return new RegExp(`RADIO\\s+${what}`).test(await this.bar()) }
  connect () { return this.page.locator('button[title="Connect the drone by radio, Bluetooth or USB"]') }
  pop () { return this.page.getByRole('dialog', { name: 'Connection' }) }
  says (text, secs = 3) { return until(async () => (await this.pop().innerText()).includes(text), secs) }
  button (name) { return this.page.getByRole('button', { name }).first() }
  tab (name) { return this.page.locator('nav button', { hasText: name }).first() }

  toast (text, secs = 5) {
    return this.page.locator('[role="status"][aria-live] > div', { hasText: text }).first()
      .waitFor({ timeout: secs * 1000 }).then(() => true, () => false)
  }

  /** Connect → Radio */
  async radio () {
    if (!await this.pop().count()) await this.connect().click()
    await this.pop().getByRole('button', { name: /^Radio/ }).click()
  }

  /** The parameters are loaded by themselves when a drone is there. */
  async tableLoaded () {
    await this.tab('Params').click()
    return until(async () => /TABLE\s*READ\b(?!ING)/i.test(await this.main()), 25)
  }

  /** The helper, as the page gives it out. */
  async download () {
    const [d] = await Promise.all([this.page.waitForEvent('download'),
      this.pop().getByRole('button', { name: 'remotefly_radio.py' }).click()])
    const file = join(OUT, `helper-${Date.now()}.py`)
    copyFileSync(await d.path(), file)
    return { name: d.suggestedFilename(), file, text: readFileSync(file, 'utf8') }
  }
}

/** Open the page. `expected` matches console errors that are no mistake. */
async function visit (context, url, { expected = /$^/, before } = {}) {
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  await page.addInitScript(() => { try { localStorage.setItem('rf.lang', 'en') } catch { /* a page without storage */ } })
  await before?.(page)
  page.on('pageerror', (e) => errs.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !expected.test(`${m.text()} ${m.location().url}`)) errs.push(`${m.text()} ${m.location().url}`)
  })
  await page.goto(url, { waitUntil: 'load' })
  await page.locator('header').first().waitFor({ timeout: 30000 })     // a dozen browsers that start at once need 7 s
  return new Visitor(page)
}

module.exports = { OUT, SCRIPT, board, finish, helper, listens, ok, start, stop, stopAll, until, visit, wait }
