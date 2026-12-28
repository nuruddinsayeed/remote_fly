const name = navigator.userAgentData?.platform || navigator.platform || ''

/** Whether this computer serves the page itself (./start.sh). Otherwise it is
    the website. */
export const FROM_HERE = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

/** A phone or a tablet with Android. Its browsers know no USB ports. */
export const ON_ANDROID = /android/i.test(navigator.userAgent)

/** The kind of computer this page is open on, for instructions that differ. */
export const SYSTEM = /^win/i.test(name) ? 'windows' : /^mac/i.test(name) ? 'mac' : 'linux'
