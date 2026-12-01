import { useMemo } from 'react'

// The browser's operating system. The cameras belong to the computer that
// runs the backend, so the Setup page shows both and lets the user override.
export function detectBrowserOs() {
  const nav = typeof navigator !== 'undefined' ? navigator : {}
  const hint = (nav.userAgentData?.platform || nav.platform || nav.userAgent || '').toLowerCase()
  if (hint.includes('mac')) return 'macos'
  if (hint.includes('win')) return 'windows'
  if (hint.includes('linux') || hint.includes('x11') || hint.includes('ubuntu')) return 'linux'
  return null
}

export const OS_LABEL = { macos: 'macOS', linux: 'Linux', windows: 'Windows' }

export function useOsDetect() {
  return useMemo(() => detectBrowserOs(), [])
}
