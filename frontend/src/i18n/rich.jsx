// tr() for sentences with a little markup in them, so a sentence is
// translated whole and the German can put the marked words where German
// wants them:
//
//   trx('Plug in <code>ttyACM0</code>, then press <b>Connect</b>.')
//
// Understood: <code>, <b> (bold), <em>, <kbd> and <mono> (monospace text).
// No nesting. Everything else is plain text.
import { tr } from './index'

const TAGS = { code: 'code', b: 'strong', em: 'em', kbd: 'kbd', mono: 'span' }
const RE = /<(code|b|em|kbd|mono)>([\s\S]*?)<\/\1>/g

export function trx (text, vars) {
  const s = tr(text, vars)
  if (typeof s !== 'string' || !s.includes('<')) return s
  const out = []
  let last = 0
  let m
  RE.lastIndex = 0
  while ((m = RE.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index))
    const Tag = TAGS[m[1]]
    out.push(<Tag key={m.index} className={m[1] === 'mono' ? 'mono' : undefined}>{m[2]}</Tag>)
    last = RE.lastIndex
  }
  if (last < s.length) out.push(s.slice(last))
  return out
}
