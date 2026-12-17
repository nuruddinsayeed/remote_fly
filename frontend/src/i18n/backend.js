// Text the backend writes in English that the operator reads in the mission
// panels: the checklist, what is happening now, mission statuses, and the
// names of the quick and camera missions. Translated here, in the browser,
// so the backend and its logs stay in one language.
//
// trb() first looks the whole text up in de.js, then tries the patterns
// below, and otherwise shows it as it came (the stack's own output, errors
// with details). Log lines are never translated: they are a record.
import { lang, tr } from './index'

// object names as the camera knows them, with their German gender
const OBJECTS = {
  person: ['Person', 'f'], drone: ['Drohne', 'f'], chair: ['Stuhl', 'm'], backpack: ['Rucksack', 'm'],
  bottle: ['Flasche', 'f'], laptop: ['Laptop', 'm'], car: ['Auto', 'n'], dog: ['Hund', 'm'],
  cat: ['Katze', 'f'], ball: ['Ball', 'm'], 'sports ball': ['Ball', 'm'], table: ['Tisch', 'm'],
  'dining table': ['Tisch', 'm'], cup: ['Tasse', 'f'], bicycle: ['Fahrrad', 'n'], tree: ['Baum', 'm'],
  door: ['Tür', 'f'], box: ['Kiste', 'f'], couch: ['Sofa', 'n'], bench: ['Bank', 'f'],
  suitcase: ['Koffer', 'm'], umbrella: ['Regenschirm', 'm'], tv: ['Fernseher', 'm'],
  'potted plant': ['Topfpflanze', 'f'], target: ['Ziel', 'n'],
}
const ART = {
  einDat: { f: 'einer', m: 'einem', n: 'einem' },   // nach einer Person
  einAcc: { f: 'eine', m: 'einen', n: 'ein' },      // eine Person finden
  derAcc: { f: 'die', m: 'den', n: 'das' },         // an die Person
  derDat: { f: 'der', m: 'dem', n: 'dem' },         // an der Person vorbei
}
// "einer Person", or the camera's own word in quotes for anything else
const obj = (name, art) => {
  const o = OBJECTS[(name || '').trim().toLowerCase()]
  return o ? `${ART[art][o[1]]} ${o[0]}` : `„${name}“`
}
const objDat = (name) => obj(name, 'derDat')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** An object the camera looks for, by its German name where known. */
export function objName (name) {
  if (lang() !== 'de') return name
  const o = OBJECTS[(name || '').trim().toLowerCase()]
  return o ? o[0] : name
}

// [pattern, (match) => German]
const PATTERNS = [
  // why a camera mission's step is there (camera_missions.py)
  [/^find an? (.+)$/, (m) => `${obj(m[1], 'einAcc')} finden`],
  [/^point the nose at the (.+)$/, (m) => `Nase auf ${obj(m[1], 'derAcc')} richten`],
  [/^get closer, stop ([\d.]+) m away$/, (m) => `näher heran, ${m[1]} m davor anhalten`],
  [/^LLM unreachable \((.+)\); simulator plan shown$/, (m) => `LLM nicht erreichbar (${m[1]}); Simulator-Plan angezeigt`],
  [/^The plan looks for (.+) but perception is off \(Setup > Mission\)\. The stack will refuse to fly it\.$/,
    (m) => `Der Plan sucht ${m[1]}, aber die Objekterkennung ist aus (Setup > Mission). Der Stack wird ihn nicht fliegen.`],
  [/^Turn ([\d.]+)° on the spot$/, (m) => `Auf der Stelle ${m[1]}° drehen`],
  [/^Search ([\d.]+)° for an? (.+)$/, (m) => `${m[1]}° nach ${obj(m[2], 'einDat')} suchen`],
  [/^Face the (.+)$/, (m) => `Nase auf ${obj(m[1], 'derAcc')} richten`],
  // drone_agent 0.43+ may add how it steps, when the instruction said so
  [/^Approach the (.+?)(?: to ([\d.]+) m)?(, steps up to [\d.]+ m)?(, at most \d+ steps?|, no step limit)?$/,
    (m) => `${m[2] ? `Bis ${m[2]} m an` : 'An'} ${obj(m[1], 'derAcc')} heranfliegen`
      + (m[3] || '').replace('steps up to', 'Schritte bis')
      + (m[4] || '').replace(/at most (\d+) steps/, 'höchstens $1 Schritte').replace('at most 1 step', 'höchstens 1 Schritt')
        .replace('no step limit', 'Schrittzahl unbegrenzt')],
  // why a step was stopped in flight (the stack's own words)
  [/^Stopped mid-step: (.+)$/, (m) => `Im Schritt angehalten: ${trb(m[1])}`],
  [/^the (.+) measures ([\d.]+) m with ([\d.]+) m of the step left: it would end about ([\d.]+) m away, nearer than ([\d.]+) m$/,
    (m) => `${objName(m[1])} in ${m[2]} m, noch ${m[3]} m Schritt übrig: er würde etwa ${m[4]} m davor enden, näher als ${m[5]} m`],
  [/^the (.+) is (\d+) deg off the nose$/, (m) => `${objName(m[1])} ${m[2]}° neben der Nase`],
  [/^the line being flown is (\d+) deg off the (.+)$/, (m) => `die Flugbahn zeigt ${m[1]}° an ${objDat(m[2])} vorbei`],
  [/^no range to the (.+) for ([\d.]+) s$/, (m) => `seit ${m[2]} s keine Entfernung zu ${objDat(m[1])}`],
  [/^Hover ([\d.?]+) s$/, (m) => `${m[1]} s schweben`],
  [/^Climb to ([\d.?]+) m$/, (m) => `Auf ${m[1]} m steigen`],
  [/^Move (.+)$/, (m) => `Bewegen ${m[1]}`],
  [/^Take off to ([\d.]+) m$/, (m) => `Abheben auf ${m[1]} m`],
  [/^Idle ([\d.]+) s, props spinning$/, (m) => `${m[1]} s Leerlauf, Propeller drehen`],
  [/^Armed: motors at idle for ([\d.]+) s\. Keep clear of the props\.$/,
    (m) => `Scharf: Motoren ${m[1]} s im Leerlauf. Abstand zu den Propellern halten.`],
  [/^(.+) planned it( · [\d.]+ s)?$/, (m) => `${trb(m[1])} hat geplant${m[2] || ''}`],
  [/^Quick mission: (.+)$/, (m) => `Schnellmission: ${trb(m[1])}`],
  [/^\[quick mission\] (.+)$/, (m) => `[Schnellmission] ${trb(m[1])}`],
  [/^\[camera mission\] (.+)$/, (m) => `[Kamera-Mission] ${trb(m[1])}`],
  [/^Find (an? .+), land ([\d.]+) m away$/,
    (m) => `${cap(obj(m[1].replace(/^an? /, ''), 'einAcc'))} finden, ${m[2]} m davor landen`],
  [/^Search for an? (.+), face it, approach to ([\d.]+) m, then land$/,
    (m) => `${cap(obj(m[1], 'einAcc'))} suchen, ausrichten, bis ${m[2]} m annähern, dann landen`],
  [/^Mission ended: (.+)$/, (m) => `Mission beendet: ${m[1]}`],
  [/^Arming refused: (.+)$/, (m) => `Scharfschalten abgelehnt: ${m[1]}`],
  [/^Disarm refused: (.+)\. Disarm with the radio\.$/, (m) => `Entschärfen abgelehnt: ${m[1]}. Mit der Funke entschärfen.`],
  [/^could not start the mission: (.+)$/, (m) => `Mission konnte nicht starten: ${m[1]}`],
  [/^not in Setup's classes \((.*)\)$/, (m) => `nicht in den Setup-Klassen (${m[1]})`],
  [/^needs an altitude limit of at least ([\d.]+) m \(this drone's is ([\d.]+) m: Setup > Drones\)$/,
    (m) => `braucht eine Höhengrenze von mindestens ${m[1]} m (diese Drohne hat ${m[2]} m: Setup > Drohnen)`],
]

/** Backend text in the current language, where it is known. */
export function trb (text) {
  if (lang() !== 'de' || typeof text !== 'string' || !text) return text
  const whole = tr(text)
  if (whole !== text) return whole
  for (const [re, fn] of PATTERNS) {
    const m = text.match(re)
    if (m) return fn(m)
  }
  return text
}

const STATUS = {
  idle: 'idle', awaiting_approval: 'awaiting approval', starting: 'starting', running: 'running',
  landing: 'landing', aborting: 'aborting', complete: 'complete', failed: 'failed', aborted: 'aborted',
  rejected: 'rejected', emergency: 'emergency',
}

/** A mission status as a word ("awaiting approval"), in the current language. */
export function missionWord (status) {
  const s = status || 'idle'
  return tr(STATUS[s] || s.replace(/_/g, ' '))
}
