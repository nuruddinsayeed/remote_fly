import { FROM_HERE } from './system'

/** Have the browser keep a copy of this website for when there is no internet
    (public-web/sw.js). A page that this computer serves itself is there
    anyway, and an old copy would only hide the next build. */
export function keepOffline () {
  if (FROM_HERE || !navigator.serviceWorker) return
  navigator.serviceWorker.register('sw.js').catch(() => {})      // it goes on like any website
}
