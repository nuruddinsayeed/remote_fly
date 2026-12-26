// The website without internet.
//
// A computer in the Wi-Fi of an ELRS module has no internet, and that is where
// this page is needed. So the browser keeps a copy of all its files, and this
// decides when it is used:
//
//   the page     comes from the network, if that answers in time. A new version
//                is there with the next reload, and should the website move to
//                another address, its visitors are taken along.
//   its files    come from the copy. Their names change with what is in them,
//                so none can belong to another version.
//
// What goes to other addresses (the radio helper, ArduPilot) is left alone.
// Only the website has this, ./start.sh does not: see src/lib/offline.js.
const FILES = {}                  // path -> checksum, filled in by the build (website.js)
const OURS = 'remotefly '
const COPY = OURS + FILES['index.html']
const PATIENCE_MS = 3000

self.addEventListener('install', (event) => {
  self.skipWaiting()
  // All or nothing. While a new version is being published there may be files
  // of two versions around; the checksums keep them apart.
  event.waitUntil(caches.open(COPY).then((copy) => copy.addAll(
    Object.entries(FILES).map(([path, integrity]) => new Request(path, { integrity, cache: 'no-cache' })))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // The version before stays: a page of it may be open that has not loaded
    // all its files yet.
    const old = (await caches.keys()).filter((name) => name.startsWith(OURS) && name !== COPY)
    await Promise.all(old.slice(0, -1).map((name) => caches.delete(name)))
    await self.clients.claim()    // so that the very first visit is enough
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  event.respondWith(request.mode === 'navigate' ? page(request) : file(request))
})

const kept = async (what) => {
  const copy = await caches.open(COPY)
  return await copy.match(what, { ignoreVary: true }) ?? caches.match(what, { ignoreVary: true })
}

const file = async (request) => await kept(request) ?? fetch(request)

async function page (request) {
  const asking = new AbortController()
  const network = fetch(request, { signal: asking.signal })
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))
  const answer = await Promise.race([network, late]).catch(() => null)
  if (answer?.ok || answer?.type === 'opaqueredirect') return answer
  const copy = await kept('index.html')
  if (!copy) return network
  asking.abort()                  // left hanging, it would hold up the next one
  return copy
}
