// What makes a website of the version without a backend, beyond its pages: a
// security policy, what is needed to install it like an app, and the list of
// files the browser keeps for when there is no internet (public-web/sw.js).
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// The page may load and talk to this and nothing else, should foreign text
// ever get into it as code. It is part of the page because GitHub Pages does
// not send headers of our own.
const POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' http://127.0.0.1:14559 ws://127.0.0.1:14559 https://autotest.ardupilot.org",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const DESCRIPTION = 'Set up an ArduPilot drone in the browser, over USB, Bluetooth or the ELRS radio: '
  + 'firmware, calibration, motors, ports, failsafes, parameters, logs and filters.'

const checksum = (data) => `sha256-${createHash('sha256').update(data).digest('base64')}`

/** Write the files of a built page, each with its checksum, into its sw.js. */
export function listFiles (dir) {
  const files = readdirSync(dir, { recursive: true }).map((path) => path.replaceAll('\\', '/')).sort()
    .filter((path) => path !== 'sw.js' && !/(^|\/)\./.test(path) && statSync(join(dir, path)).isFile())
  const list = Object.fromEntries(files.map((path) => [path, checksum(readFileSync(join(dir, path)))]))
  const sw = join(dir, 'sw.js')
  writeFileSync(sw, readFileSync(sw, 'utf8').replace(/^const FILES = \{.*?\}/m, () => `const FILES = ${JSON.stringify(list)}`))
}

/** The Vite plugin. */
export function website () {
  let dir
  return {
    name: 'website',
    apply: 'build',
    configResolved ({ root, build }) { dir = resolve(root, build.outDir) },
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'description', content: DESCRIPTION }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'manifest', href: 'manifest.webmanifest' }, injectTo: 'head' },
    ],
    writeBundle: { order: 'post', handler () { listFiles(dir) } },
  }
}
