import styles from './Button.module.css'
import Icon from './Icon'

// variant: primary | secondary | ghost | danger | ok ; size: sm | md | lg
export default function Button({ variant = 'secondary', size = 'md', icon, loading, children, className = '', ...rest }) {
  return (
    <button
      type="button"
      className={`${styles.btn} ${styles[variant]} ${styles[size]} ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <span className={styles.spinner} aria-hidden /> : icon && <Icon name={icon} size={size === 'lg' ? 20 : 16} />}
      {children && <span>{children}</span>}
    </button>
  )
}
