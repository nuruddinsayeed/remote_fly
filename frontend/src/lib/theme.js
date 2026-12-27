// Which theme the interface is in, and remembering it.
//
// The attribute goes on <html> rather than a React root, and it is set from
// here at import time — before the first component renders — so the page
// never paints in one theme and then switches. Everything else in the app
// reads tokens off :root and follows automatically.
//
// A ground station gets used in two places that could hardly be less alike: a
// desk indoors, where a dark interface is easier on the eyes for an hour at a
// time, and outdoors next to the aircraft, where a dark interface is a mirror.
// So the choice is the operator's and it outlives the session; the machine's
// own preference only decides what they get before they have made one.

import { useEffect, useState } from 'react'

const KEY = 'rf.theme'
export const THEMES = ['dark', 'light']

function systemTheme () {
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light' : 'dark'
  } catch { return 'dark' }
}

/** What the operator has chosen, or null. */
export function stored () {
  try {
    const v = window.localStorage.getItem(KEY)
    return THEMES.includes(v) ? v : null
  } catch { return null }   // private windows and blocked storage
}

export function currentTheme () {
  return document.documentElement.getAttribute('data-theme') || 'dark'
}

/** The current theme; re-renders the caller when it changes. */
export function useTheme () {
  const [theme, setTheme] = useState(currentTheme)
  useEffect(() => {
    const on = () => setTheme(currentTheme())
    window.addEventListener('rf-theme', on)
    return () => window.removeEventListener('rf-theme', on)
  }, [])
  return theme
}

export function applyTheme (name) {
  const theme = THEMES.includes(name) ? name : 'dark'
  document.documentElement.setAttribute('data-theme', theme)
  try { window.localStorage.setItem(KEY, theme) } catch { /* not fatal */ }
  // let anything holding its own copy know, including other tabs' listeners
  window.dispatchEvent(new CustomEvent('rf-theme', { detail: theme }))
  return theme
}

/** Set the theme before the first paint. Called once, from main.jsx. */
export function initTheme () {
  const theme = stored() || systemTheme()
  document.documentElement.setAttribute('data-theme', theme)
  // follow the machine until the operator has an opinion of their own
  if (!stored()) {
    try {
      window.matchMedia('(prefers-color-scheme: light)')
        .addEventListener('change', (e) => {
          if (!stored()) {
            document.documentElement.setAttribute(
              'data-theme', e.matches ? 'light' : 'dark')
            window.dispatchEvent(new CustomEvent('rf-theme',
              { detail: e.matches ? 'light' : 'dark' }))
          }
        })
    } catch { /* older browsers: the first choice stands */ }
  }
  return theme
}

export const nextTheme = (t) => (t === 'light' ? 'dark' : 'light')
