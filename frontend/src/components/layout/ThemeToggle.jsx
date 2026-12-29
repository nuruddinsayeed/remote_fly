import Icon from '../common/Icon'
import { applyTheme, nextTheme, useTheme } from '../../lib/theme'
import styles from './ThemeToggle.module.css'
import { tr } from '../../i18n'

/**
 * Dark or daylight.
 *
 * Nothing here holds the theme: lib/theme.js owns the attribute on <html>,
 * this only reflects it and flips it.
 */
export default function ThemeToggle () {
  const theme = useTheme()
  const other = nextTheme(theme)
  return (
    <button type="button" className={styles.btn}
      onClick={() => applyTheme(other)}
      title={tr('Switch to {other} theme', { other: tr(other) })}
      aria-label={tr('Switch to {other} theme', { other: tr(other) })}>
      <Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} strokeWidth={2.2} />
    </button>
  )
}
