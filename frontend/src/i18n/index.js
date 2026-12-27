// The interface's language: German unless the operator picks English. The
// version without a backend is a website for anybody, so there a browser that is
// not set to German starts in English.
//
// Text is written in English in the components and passed through tr(); the
// German for it is looked up in de.js, keyed by the English. Anything missing
// there shows in English, so a new string never breaks the page. Names in
// braces are filled in from the second argument:
//
//   tr('Hover {s} s', { s: 10 })   →  "10 s schweben"
//
// A count picks its word: '{n} {n#change/changes}' gives "1 change", "3 changes".
//
// The version of the app without a backend says some things differently; those
// sentences are in web.js, for both languages. On a phone or a tablet, where
// it is an app and not a page in a browser, those in shell.js come first.
//
// Like the theme (lib/theme.js), the choice lives on <html lang> and in
// localStorage, and is set before the first render. App re-renders everything
// when it changes (useLang), so tr() must be called while rendering, never
// once at import time.
import { useEffect, useState } from 'react'
import de from './de'
import inShell from './shell'
import web from './web'
import { shell } from '../lib/shell'

const KEY = 'rf.lang'
export const LANGS = ['de', 'en']
export const DEFAULT_LANG = __AUTOFLIGHT__ || /^de\b/i.test(navigator.language) ? 'de' : 'en'
const ours = __AUTOFLIGHT__ ? {} : shell ? { ...web, ...inShell } : web

let current = DEFAULT_LANG

function stored () {
  try {
    const v = window.localStorage.getItem(KEY)
    return LANGS.includes(v) ? v : null
  } catch { return null }   // private windows and blocked storage
}

/** Set the language before the first paint. Called once, from main.jsx. */
export function initLang () {
  current = stored() || DEFAULT_LANG
  document.documentElement.lang = current
  return current
}

export const lang = () => current

export function setLang (name) {
  current = LANGS.includes(name) ? name : DEFAULT_LANG
  document.documentElement.lang = current
  try { window.localStorage.setItem(KEY, current) } catch { /* not fatal */ }
  window.dispatchEvent(new CustomEvent('rf-lang', { detail: current }))
  return current
}

const fill = (s, vars) => (vars
  ? s.replace(/\{(\w+)#([^/}]*)\/([^}]*)\}/g, (m, k, one, many) => (Number(vars[k]) === 1 ? one : many))
    .replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m))
  : s)

/** The text in the current language. A word that needs two translations
 * carries its sense after a bar, which English never shows: tr('Plan|verb'). */
export function tr (text, vars) {
  if (text === undefined || text === null) return text
  let s = ours[text]?.[current] ?? (current === 'de' ? de[text] : undefined)
  if (s === undefined) {
    const bar = text.indexOf('|')
    s = bar > 0 ? text.slice(0, bar) : text
  }
  return fill(s, vars)
}

/** The current language; re-renders the caller when it changes. */
export function useLang () {
  const [l, setL] = useState(current)
  useEffect(() => {
    const on = (e) => setL(e.detail)
    window.addEventListener('rf-lang', on)
    return () => window.removeEventListener('rf-lang', on)
  }, [])
  return l
}
