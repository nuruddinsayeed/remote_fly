import styles from './Panel.module.css'
import Icon from './Icon'

export default function Panel({ title, icon, actions, children, className = '', bodyClass = '', tone, id }) {
  return (
    <section id={id} className={`${styles.panel} ${tone ? styles[tone] : ''} ${className}`}>
      {(title || actions) && (
        <header className={styles.head}>
          <h2 className={styles.title}>
            {icon && <Icon name={icon} size={16} className={styles.icon} />}
            {/* the title gives way when the actions need the room, rather
                than pushing them out past the panel's edge */}
            <span className={styles.titleText}>{title}</span>
          </h2>
          {actions && <div className={styles.actions}>{actions}</div>}
        </header>
      )}
      <div className={`${styles.body} ${bodyClass}`}>{children}</div>
    </section>
  )
}
