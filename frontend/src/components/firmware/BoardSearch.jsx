import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { search } from '../../flash/list'
import { tr } from '../../i18n'
import field from '../common/Field.module.css'
import styles from './Firmware.module.css'

/** Choose a board by typing a part of its name, or from the list. `among` are
    the few that it can be, where that is known. */
export default function BoardSearch ({ boards, among, board, onPick, placeholder }) {
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)              // the one that Enter takes
  const input = useRef(null)
  const list = useRef(null)
  const id = useId()
  const found = useMemo(() => (typed ? search(boards ?? [], typed) : among ?? boards ?? []), [boards, among, typed])

  const show = () => { setOpen(true); setAt(0) }
  const close = () => { setOpen(false); setTyped('') }
  const pick = (b) => { onPick(b); close(); input.current.blur() }

  useEffect(() => { if (among) input.current.focus() }, [among])
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at, open])
  useEffect(() => {
    if (!open) return undefined
    const esc = (e) => { if (e.key === 'Escape') { close(); input.current.blur(); e.preventDefault() } }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open])

  const onKey = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) { setAt((n) => Math.min(found.length - 1, Math.max(0, n + step))); e.preventDefault() }
    if (e.key === 'Enter' && found[at]) pick(found[at])
  }

  return (
    <div className={styles.search}>
      <input ref={input} id={`${id}-input`} className={field.input} role="combobox" aria-label={tr('Board')} aria-expanded={open}
        aria-controls={`${id}-list`} aria-activedescendant={open && found[at] ? `${id}-${at}` : undefined} aria-autocomplete="list"
        autoComplete="off" spellCheck={false} inputMode={among ? 'none' : undefined} disabled={!boards} placeholder={placeholder}
        value={open ? typed : board?.name ?? ''} onFocus={show} onClick={() => open || show()} onBlur={close} onKeyDown={onKey}
        onChange={(e) => { setTyped(e.target.value); show() }} />
      {open && (
        <ul ref={list} id={`${id}-list`} className={styles.found} role="listbox" aria-label={tr('Boards')}
          onMouseDown={(e) => e.preventDefault()}>
          {found.map((b, i) => (
            <li key={b.name} id={`${id}-${i}`} role="option" aria-selected={i === at} className={i === at ? styles.at : ''}
              onClick={() => pick(b)}>
              <span>{b.name}</span>
              {b.brand && <small>{b.brand}</small>}
            </li>
          ))}
          {!found.length && <li className={styles.none}>{tr('There is no firmware for such a board.')}</li>}
        </ul>
      )}
    </div>
  )
}
