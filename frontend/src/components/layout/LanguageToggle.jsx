import { setLang, useLang } from '../../i18n'
import styles from './LanguageToggle.module.css'

// The flag of the language the interface is in; a click switches to the
// other one. Drawn, not emoji: Windows shows flag emoji as two letters.
function Germany () {
  return (
    <svg viewBox="0 0 5 3" preserveAspectRatio="none" aria-hidden="true">
      <rect width="5" height="1" y="0" fill="#000" />
      <rect width="5" height="1" y="1" fill="#DD0000" />
      <rect width="5" height="1" y="2" fill="#FFCE00" />
    </svg>
  )
}

function UnitedKingdom () {
  return (
    <svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <clipPath id="rf-uk-t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#rf-uk-t)" stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  )
}

export default function LanguageToggle () {
  const lang = useLang()
  const de = lang === 'de'
  // the hint is in the language it switches to, for whoever needs it
  const hint = de ? 'Deutsch · switch to English' : 'English · auf Deutsch umschalten'
  return (
    <button type="button" className={styles.btn} onClick={() => setLang(de ? 'en' : 'de')}
      title={hint} aria-label={hint}>
      <span className={styles.flag}>{de ? <Germany /> : <UnitedKingdom />}</span>
    </button>
  )
}
