import InfoTip from './InfoTip'
import styles from './Field.module.css'

// Labelled form controls with one consistent look. `info` adds an (i) next to
// the label that explains the field.
export function Field({ label, hint, error, children, wide, info }) {
  return (
    <label className={`${styles.field} ${wide ? styles.wide : ''}`}>
      <span className={styles.labelRow}>
        <span className={styles.label}>{label}</span>
        {info && <InfoTip label={label}>{info}</InfoTip>}
      </span>
      {children}
      {error ? <span className={styles.error}>{error}</span> : hint && <span className={styles.hint}>{hint}</span>}
    </label>
  )
}

export function Input(props) {
  return <input className={styles.input} {...props} />
}

export function Select({ options, ...props }) {
  return (
    <select className={styles.input} {...props}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}

export function Toggle({ checked, onChange, label }) {
  return (
    <label className={styles.toggle}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={styles.track}><span className={styles.thumb} /></span>
      <span>{label}</span>
    </label>
  )
}

export function FormGrid({ children }) {
  return <div className={styles.grid}>{children}</div>
}
