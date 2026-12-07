import { useEffect, useState } from 'react'
import Icon from '../common/Icon'
import { applyTheme, currentTheme, nextTheme } from '../../lib/theme'
import styles from './ThemeToggle.module.css'

/**
 * Dark or daylight.
 *
 * Nothing here holds the theme: lib/theme.js owns the attribute on <html>,
 * this only reflects it and flips it. The listener is for the case where the
 * machine's own preference changes while nobody has chosen yet.
 */
export default function ThemeToggle () {
  const [theme, setTheme] = useState(currentTheme)

  useEffect(() => {
    const onChange = (e) => setTheme(e.detail || currentTheme())
    window.addEventListener('rf-theme', onChange)
    return () => window.removeEventListener('rf-theme', onChange)
  }, [])

  const other = nextTheme(theme)
  return (
    <button type="button" className={styles.btn}
      onClick={() => setTheme(applyTheme(other))}
      title={`Switch to ${other} theme`}
      aria-label={`Switch to ${other} theme`}>
      <Icon name={theme === 'light' ? 'moon' : 'sun'} size={17} />
    </button>
  )
}
