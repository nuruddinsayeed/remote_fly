// The version without a backend as a website: what GitHub Pages does with it,
// from a folder and over https, at an address that Chrome is told to take for
// a public one. Then the internet goes away, a new version comes, one is only
// half published, and the website moves to a domain of its own.
//
//   node web_site.js                run_web.sh runs it beside the others
//
// The files are the ones that get published. Only the port of the radio helper
// is another one, so that this can run beside web_radio.js.
const { execFileSync } = require('child_process')
const { createHash } = require('crypto')
const { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } = require('fs')
const { createServer } = require('https')
const { extname, join } = require('path')
const { chromium } = require('playwright')
const { OUT, SCRIPT, board, finish, helper, ok, stop, stopAll, until, visit, wait } = require('./bench')
const DIST = process.env.RF_DIST || join(__dirname, '../../frontend/dist-web')
const BUILT = readFileSync(join(__dirname, '../../VERSION'), 'utf8').trim()
const LOG = join(OUT, 'known.bin')
const PORT = 8068
const HELPER = 14569
const UDP = 14627
const SITE = `https://fly.example:${PORT}`
const AT = `${SITE}/remote_fly/`
const OWN = `https://own.example:${PORT}`
const REAL = `https://app.remotefly.de:${PORT}`          // the links to remotefly.de are only there

// ───────────── what is published
/** The built page as if it were this version: files with a checksum in their
    name get another name, as they do when something in them has changed. */
async function publish (version) {
  const { listFiles } = await import('../../frontend/website.js')
  const dir = join(OUT, `site-${version}`)
  rmSync(dir, { recursive: true, force: true })
  cpSync(DIST, dir, { recursive: true })
  const assets = readdirSync(join(dir, 'assets'))
  const renamed = (text) => assets.reduce((s, name) => s.replaceAll(name, name.replace(/(\.\w+)$/, `-${version}$1`)), text)
  for (const file of ['index.html', ...assets.map((name) => join('assets', name))]) {
    const path = join(dir, file)
    writeFileSync(path, renamed(readFileSync(path, 'utf8')).replaceAll('127.0.0.1:14559', `127.0.0.1:${HELPER}`)
      .replaceAll(`Mission Control v${BUILT}`, `Mission Control v${version}`))
  }
  for (const name of assets) renameSync(join(dir, 'assets', name), join(dir, 'assets', renamed(name)))
  listFiles(dir)
  return dir
}

// ───────────── the server
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
let dir                          // what is published now
let moved = false                // the address in GitHub's folder leads to the own domain
let silent = false               // it takes every request and answers none
function answer (req, res) {
  if (silent) return
  const url = new URL(req.url, `https://${req.headers.host}`)
  if (url.hostname === 'other.example') {
    res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<iframe src="${OWN}/" width="900" height="700"></iframe>`)
    return
  }
  const folder = [OWN, REAL].includes(url.origin) ? '/' : '/remote_fly/'
  if (moved && folder !== '/') {
    res.writeHead(301, { Location: `${OWN}/${url.pathname.replace(folder, '')}` }).end()
    return
  }
  const file = join(dir, url.pathname.replace(folder, '/').replace(/\/$/, '/index.html'))
  if (!url.pathname.startsWith(folder) || !file.startsWith(dir) || !existsSync(file)) { res.writeHead(404).end(); return }
  const body = readFileSync(file)
  const etag = `"${createHash('sha1').update(body).digest('hex')}"`
  const head = { 'Content-Type': TYPES[extname(file)], 'Cache-Control': 'max-age=600', ETag: etag }
  if (req.headers['if-none-match'] === etag) res.writeHead(304, head).end()
  else res.writeHead(200, head).end(body)
}

async function run (browser, server) {
  const online = () => new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve))
  const offline = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
  // the browser says so when it cannot reach the helper, or look for a new version
  const expected = new RegExp(`127\\.0\\.0\\.1:${HELPER}|/sw\\.js`)
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true })
  const version = async (v) => (await v.page.locator('[title^="RemoteFly Mission Control v"]').getAttribute('title')).split(' v')[1]
  const reload = async (v) => { await v.page.reload({ waitUntil: 'load' }); await v.page.locator('header').first().waitFor() }
  const files = readdirSync(DIST, { recursive: true }).filter((f) => extname(f) && f !== 'sw.js').length
  const copies = (v) => v.page.evaluate(async () => Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).length)))
  const reviewLog = async (v) => {
    await v.tab('Logs').click()
    await v.button(/Filter review/).click()
    await v.page.setInputFiles('input[type=file]', LOG)
    return until(async () => /12 sample sets/.test(await v.main()), 12)
  }

  dir = await publish('1.0.1')
  await online()
  const starts = []
  for (const locale of ['de-DE', 'de-AT', 'en-US', 'fr-FR']) {
    const stranger = await browser.newContext({ locale, ignoreHTTPSErrors: true })
    const page = await stranger.newPage()
    const language = async () => {
      await page.locator('header').first().waitFor()
      return `${await page.evaluate(() => document.documentElement.lang)}: ${/Konfigurieren/i.test(await page.locator('header').first().innerText()) ? 'German' : 'English'}`
    }
    await page.goto(AT, { waitUntil: 'load' })
    starts.push(await language())
    await page.getByRole('button', { name: /switch to English|auf Deutsch umschalten/ }).click()
    await page.reload({ waitUntil: 'load' })
    starts.push(await language())
    await stranger.close()
  }
  const [german, english] = ['de: German', 'en: English']
  ok(String(starts) === String([german, english, german, english, english, german, english, german]),
    'it starts in German for a German browser, in English for others, and keeps what is chosen', String(starts))
  const elsewhere = await visit(context, AT, { expected, before: (page) => page.addInitScript(() => { delete Navigator.prototype.serial }) })
  await elsewhere.radio()
  ok(await elsewhere.says('Use Chrome or Edge', 4), 'another browser is told that the radio may not work there', await elsewhere.pop().innerText())
  await elsewhere.page.close()

  const v = await visit(context, AT, { expected })
  ok(await version(v) === '1.0.1', 'it works in a folder of a website')
  const cdp = await context.newCDPSession(v.page)
  const { errors } = await cdp.send('Page.getAppManifest')
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  const wrong = installabilityErrors.map((e) => e.errorId)
    .filter((id) => id !== 'in-incognito' && id !== 'not-from-secure-origin')       // this test's window, and its certificate
  ok(!errors.length && !wrong.length, 'and can be installed like an app', JSON.stringify([errors, wrong]))
  ok(await until(async () => String(await copies(v)) === String(files) && await v.page.evaluate(() => !!navigator.serviceWorker.controller)),
    'the browser has a copy of all its files', `${await copies(v)} of ${files}`)

  console.log('  no internet, still in the first visit')
  await offline()
  ok(await reviewLog(v), 'a page that needs one more file has it')
  await v.radio()
  ok(await v.says('Your browser asks once'), 'the radio: before the browser asks for permission it is explained', await v.pop().innerText())
  ok(await v.pop().getByRole('button', { name: 'Connect', exact: true }).count() === 1, 'and asked for with a click')
  await v.page.screenshot({ path: `${OUT}/73-web-site-radio.png` })
  const got = await v.download()
  ok(got.text.includes(`\nSITE = "${SITE}" `), 'the helper is told which website it belongs to', got.text.slice(900, 1300))
  writeFileSync(got.file, got.text.replace('PAGE_PORT = 14559', `PAGE_PORT = ${HELPER}`))
  const h = await helper(got.file, UDP, HELPER)
  const ground = board(UDP, '--params', '420')
  const all = await browser.newBrowserCDPSession()
  const { targetInfos } = await all.send('Target.getTargets')
  const { browserContextId } = targetInfos.find((t) => t.url.startsWith(AT))
  const permission = (setting, origin = SITE) => all.send('Browser.setPermission', { permission: { name: 'loopback-network' }, setting, origin, browserContextId })
  await permission('granted')
  ok(await until(() => v.shows('connected'), 8), 'once allowed, the page is connected', await v.bar())
  ok(await v.tableLoaded(), 'the parameters are loaded')
  await reload(v)
  ok(await version(v) === '1.0.1' && await until(() => v.shows('connected'), 8), 'after a reload the page is there, and on the radio again', await v.bar())

  console.log('  a new version')
  await online()
  const old = await visit(context, AT, { expected })
  dir = await publish('1.0.2')
  await reload(v)
  ok(await version(v) === '1.0.2', 'is there with the next reload', await version(v))
  ok(await until(async () => String(await copies(v)) === `${files},${files}`), 'and copied', String(await copies(v)))
  await wait(300)
  await offline()
  await reload(v)
  ok(await version(v) === '1.0.2', 'so it is the one without internet, too', await version(v))
  ok(await version(old) === '1.0.1' && await reviewLog(old), 'a tab that still has the version before finds all its files')
  await old.page.close()

  dir = await publish('1.0.3')
  appendFileSync(join(dir, 'icon-512.png'), 'not the file it should be')
  await online()
  await reload(v)
  ok(await version(v) === '1.0.3', 'one that is only half published')
  await wait(1500)
  await offline()
  await reload(v)
  ok(await version(v) === '1.0.2', 'does not get into the copy', await version(v))

  console.log('  a network that does not answer')
  await online()
  silent = true
  const since = Date.now()
  await reload(v)
  ok(await version(v) === '1.0.2' && Date.now() - since < 5000, 'holds nobody up for long', `${Date.now() - since} ms`)
  silent = false

  console.log('  a domain of its own')
  dir = await publish('1.0.4')
  moved = true
  await reload(v)                // or 10 minutes later: until then it does not ask the server again
  ok(v.page.url().startsWith(`${OWN}/`) && await version(v) === '1.0.4', 'visitors of the old address are taken there', v.page.url())
  await permission('granted', OWN)
  await v.radio()
  ok(await v.says('was downloaded from another website', 5), 'the helper from the old address says no', await v.pop().innerText())
  ok(h.said.includes('refused a page'), 'and why', h.said)
  await permission('denied', OWN)
  ok(await v.says('The browser blocks the way to the helper', 6), 'a browser that forbids it is told from a missing helper', await v.pop().innerText())
  await stop(h)

  console.log('  the site notice and the privacy page')
  const legal = (page) => page.getByRole('contentinfo').getByRole('link')
  ok(!await legal(v.page).count(), 'a copy at another address does not name us', String(await legal(v.page).allInnerTexts()))
  const real = await visit(context, `${REAL}/`, { expected })
  const leads = () => legal(real.page).evaluateAll((all) => all.map((a) => `${a.textContent} ${a.href} ${a.target}`).join(', '))
  const both = (word, l) => `Impressum https://remotefly.de/impressum.html#${l} _blank, ${word} https://remotefly.de/datenschutz.html#${l} _blank`
  ok(await leads() === both('Privacy', 'en'), 'ours has both links', await leads())
  await stop(ground)
  const file = join(OUT, 'helper-real.py')
  writeFileSync(file, got.text.replace(`SITE = "${SITE}"`, `SITE = "${REAL}"`).replace('PAGE_PORT = 14559', `PAGE_PORT = ${HELPER}`))
  await helper(file, UDP, HELPER)
  const landed = board(UDP, '--params', '60')
  await permission('granted', REAL)
  await real.radio()
  ok(await until(() => real.shows('connected'), 8), 'a drone is connected', await real.bar())
  await real.button(/auf Deutsch umschalten/).click()
  ok(await leads() === both('Datenschutz', 'de'), 'and in German', await leads())
  // at the end of each page, on each screen, they can be seen and nothing covers them
  const hidden = []
  for (const [width, height] of [[1500, 1000], [1280, 720], [820, 1180], [390, 844], [844, 390]]) {
    await real.page.setViewportSize({ width, height })
    for (const tab of ['status', 'config', 'params', 'logs']) {
      await real.page.evaluate((t) => { window.location.hash = t }, tab)
      await wait(150)
      await real.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const free = () => legal(real.page).evaluateAll((all) => all.length === 2 && all.every((a) => {
        const { left, right, top, bottom } = a.getBoundingClientRect()
        return document.elementFromPoint((left + right) / 2, (top + bottom) / 2) === a
      }))
      // the newest line of the log floats there until the log itself is in sight
      if (!await until(free, 2)) hidden.push(`${tab} ${width}x${height}`)
      if (tab === 'status') await real.page.screenshot({ path: `${OUT}/74-legal-${width}.png` })
    }
  }
  ok(!hidden.length, 'at the end of every page nothing covers them', hidden.join(', '))
  await stop(landed)
  board(UDP, '--armed', '--alt', '20')
  await real.page.setViewportSize({ width: 1500, height: 1000 })
  ok(await until(async () => /(^|\W)SCHARF/.test(await real.bar()) && !await legal(real.page).count(), 10),
    'while the drone is armed there is nothing to tap by mistake', await real.bar())
  await real.page.close()

  const other = await context.newPage()
  await other.goto(`https://other.example:${PORT}/`, { waitUntil: 'load' })
  const inside = other.frameLocator('iframe')
  ok(await inside.getByRole('link').waitFor({ timeout: 5000 }).then(() => true, () => false) && !await inside.locator('header, button').count(),
    'inside another website there is nothing to click but a way out', await inside.locator('body').innerText())
}

;(async () => {
  const cert = join(OUT, 'cert')
  mkdirSync(cert, { recursive: true })
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=fly.example',
    '-keyout', join(cert, 'key.pem'), '-out', join(cert, 'cert.pem')], { stdio: 'ignore' })
  execFileSync(process.env.PYTHON || 'python3', ['-I', join(__dirname, '../gen_binlog.py'), LOG], { stdio: 'ignore' })
  const server = createServer({ key: readFileSync(join(cert, 'key.pem')), cert: readFileSync(join(cert, 'cert.pem')) }, answer)
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP *.example 127.0.0.1, MAP app.remotefly.de 127.0.0.1',
    `--ip-address-space-overrides=127.0.0.1:${PORT}=public`, '--ignore-certificate-errors'] })
  try {
    await run(browser, server)
  } catch (e) {
    ok(false, 'it ran to its end', e.message)
    await browser.contexts()[0]?.pages()[0]?.screenshot({ path: `${OUT}/79-web-site.png` }).catch(() => {})
  }
  await browser.close()
  await stopAll()
  finish('website')
})()
