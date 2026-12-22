// Text the backend writes in English that the operator reads in the mission
// panels: the checklist, what is happening now, mission statuses, and the
// names of the quick and camera missions. Translated here, in the browser,
// so the backend and its logs stay in one language. The reasons it gives for
// refusing something come through here too (api/client.js).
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

// how a flight ended, as the stack names it in its log
const OUTCOME = {
  pilot_takeover: 'Übernahme durch den Piloten', flight_error: 'Flugfehler', unexpected_error: 'unerwarteter Fehler',
  target_not_found: 'Ziel nicht gefunden', skill_failed: 'Schritt fehlgeschlagen', skill_aborted: 'Schritt abgebrochen',
}
// Python's ['a', 'b'] as a plain list
const list = (s) => s.replace(/[[\]']/g, '')

// [pattern, (match) => German]. The first one that fits is used, so the
// special ones stand before the general ones.
const PATTERNS = [
  // why a camera mission's step is there (camera_missions.py)
  [/^find an? (.+)$/, (m) => `${obj(m[1], 'einAcc')} finden`],
  [/^point the nose at the (.+)$/, (m) => `Nase auf ${obj(m[1], 'derAcc')} richten`],
  [/^get closer, stop ([\d.]+) m away$/, (m) => `näher heran, ${m[1]} m davor anhalten`],
  [/^LLM unreachable \((.+)\); simulator plan shown$/, (m) => `LLM nicht erreichbar (${trb(m[1])}); Simulator-Plan angezeigt`],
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
  [/^Mission ended: exit code (.+)$/, (m) => `Mission beendet: Exit-Code ${m[1]}`],
  [/^Mission ended: (.+)$/, (m) => `Mission beendet: ${OUTCOME[m[1]] || trb(m[1])}`],
  [/^Arming refused: (.+)$/, (m) => `Scharfschalten abgelehnt: ${trb(m[1])}`],
  [/^Disarm refused: (.+)\. Disarm with the radio\.$/, (m) => `Entschärfen abgelehnt: ${trb(m[1])}. Mit der Funke entschärfen.`],
  [/^Disarm refused: (.+)$/, (m) => `Entschärfen abgelehnt: ${trb(m[1])}`],
  [/^could not start the mission: (.+)$/, (m) => `Mission konnte nicht starten: ${m[1]}`],
  [/^NOT FLYING: (.+) cannot load the detector \((.+)\)\. Set Setup > Flight stack > Python to the interpreter you use for run_mission\.py, e\.g\. (.+)$/s,
    (m) => `KEIN FLUG: ${m[1]} kann den Detektor nicht laden (${m[2]}). Unter Setup > Flug-Stack > Python den Interpreter eintragen, mit dem run_mission.py läuft, z. B. ${m[3]}`],
  [/^NOT FLYING: (.+)$/s, (m) => `KEIN FLUG: ${m[1]}`],
  // why a plan did not pass the stack's checks (planner.py)
  [/^step (\d+): (.+)$/s, (m) => `Schritt ${m[1]}: ${trb(m[2])}`],
  [/^step (\d+) must be an object$/, (m) => `Schritt ${m[1]} muss ein Objekt sein`],
  [/^unknown skill (.+); the skills are (.+)$/, (m) => `den Skill ${m[1]} gibt es nicht; es gibt ${list(m[2])}`],
  [/^(\w+) has no parameter (.+); it has (.+)$/, (m) => `${m[1]} hat keinen Parameter ${m[2]}; es gibt ${list(m[3])}`],
  [/^(\w+) must be a number, got (.+)$/, (m) => `${m[1]} muss eine Zahl sein, nicht ${m[2]}`],
  [/^(\w+) must be a whole number, got (.+)$/, (m) => `${m[1]} muss eine ganze Zahl sein, nicht ${m[2]}`],
  [/^(\w+) must be a non-empty string, got (.+)$/, (m) => `${m[1]} muss ein Text sein, nicht ${m[2]}`],
  [/^(\w+) must be one of (.+), got (.+)$/, (m) => `${m[1]} muss eines hiervon sein: ${list(m[2])}, nicht ${m[3]}`],
  [/^(\w+=\S+) is below the minimum (\S+)$/, (m) => `${m[1]} liegt unter dem Mindestwert ${m[2]}`],
  [/^(\w+=\S+) is above the maximum (\S+)$/, (m) => `${m[1]} liegt über dem Höchstwert ${m[2]}`],
  [/^(altitude_m=\S+) is above this room's limit of (\S+) m$/, (m) => `${m[1]} liegt über der Grenze dieses Raums von ${m[2]} m`],
  [/^the camera is not looking for (.+); it can look for (.+)$/, (m) => `die Kamera sucht nicht nach ${m[1]}, sondern nur nach ${list(m[2])}`],
  [/^([\d.]+) m in one move; the limit is ([\d.]+) m along the diagonal$/, (m) => `${m[1]} m in einer Bewegung; erlaubt sind ${m[2]} m, schräg gemessen`],
  [/^(rotate_search|face_target|approach|measure_range|hover|climb_to) needs (\w+)$/, (m) => `${m[1]} braucht ${m[2]}`],
  [/^face_target needs a rotate_search with target_class (\S+|'.+') before it, to find the (.+) first$/,
    (m) => `vor face_target muss ein rotate_search mit target_class ${m[1]} stehen, damit das Ziel zuerst gefunden wird`],
  [/^(\w+) only works on a (.+) that is already roughly ahead, and a search stops with it 30-50 deg off the nose; put a face_target with target_class (.+) directly before it$/,
    (m) => `${m[1]} geht nur, wenn das Ziel (${m[2]}) schon ungefähr voraus ist, und eine Suche hält 30–50° neben der Nase an; direkt davor gehört ein face_target mit target_class ${m[3]}`],
  [/^move flies blind toward the (.+) the plan has just faced: /,
    (m) => `move fliegt blind auf das Ziel zu (${m[1]}), auf das der Plan gerade ausgerichtet hat: Es kennt die Entfernung nicht und hält nicht davor an. Zum Annähern approach mit standoff_m (Abstand zum Ziel) verwenden; es misst vor jedem Schritt die Entfernung`],
  [/^(\d+) steps; the limit is (\d+)$/, (m) => `${m[1]} Schritte; höchstens ${m[2]} sind erlaubt`],
  [/^the moves add up to ([\d.]+) m; one plan may move ([\d.]+) m in total$/, (m) => `die Bewegungen ergeben zusammen ${m[1]} m; ein Plan darf insgesamt ${m[2]} m weit fliegen`],
  [/^the plan would take about (\d+) s; the limit is (\d+) s for one battery$/, (m) => `der Plan würde etwa ${m[1]} s dauern; die Grenze für einen Akku ist ${m[2]} s`],
  [/^(.+) cannot be given to the camera: name the object in English, /, (m) => `${m[1]} kann die Kamera nicht suchen: das Objekt auf Englisch nennen, mit ein bis drei klein geschriebenen Wörtern nur aus Buchstaben, zum Beispiel „backpack“ oder „traffic cone“`],
  [/^(.+) could be anything: name the kind of object, /, (m) => `${m[1]} kann alles Mögliche sein: die Art des Objekts nennen, zum Beispiel „backpack“`],
  [/^use (.+), not (.+): the camera always looks for (.+), and two names for one kind of object /, (m) => `${m[1]} statt ${m[2]} verwenden: Die Kamera sucht immer nach ${m[3]}, und zwei Namen für dieselbe Art Objekt teilen auf, was sie sieht`],
  [/^the model's reply was cut off at the token limit \((.+)\) (while|in the middle)/,
    (m) => `die Antwort des Modells brach an der Token-Grenze (${m[1]}) ab, ${m[2] === 'while' ? 'noch beim Denken, bevor eine Antwort da war' : 'mitten in der Antwort'}. Die Grenze erhöhen (--max-tokens) oder das Denken ausschalten (--no-think).`],
  // the language model did not answer (planner.py, llm.py)
  [/^the model is listed but did not answer a test message: (.+)$/s, (m) => `das Modell ist gelistet, hat aber auf eine Testnachricht nicht geantwortet: ${trb(m[1])}`],
  [/^could not reach (\S+): (.+)\. Is the VPN up, and is the address right\?$/s, (m) => `${m[1]} ist nicht erreichbar (${m[2]}). Ist das VPN verbunden, und stimmt die Adresse?`],
  [/^(\S+) answered HTTP (\d+) \((the API key is missing|the API key is not allowed|wrong address)[^)]*\): (.*)$/s,
    (m) => `${m[1]} hat mit HTTP ${m[2]} geantwortet (${{ m: 'der API-Schlüssel fehlt oder ist falsch', n: 'der API-Schlüssel hat dafür keine Berechtigung', w: 'falsche Adresse oder falscher Modellname; die Adresse muss dort enden, wo /chat/completions beginnt' }[m[3][0] === 'w' ? 'w' : m[3].endsWith('missing') ? 'm' : 'n']}): ${m[4]}`],
  [/^(\S+) answered HTTP (\d+): (.*)$/s, (m) => `${m[1]} hat mit HTTP ${m[2]} geantwortet: ${m[3]}`],
  [/^(\S+) did not answer within ([\d.]+) s \((.+)\)$/s, (m) => `${m[1]} hat nicht innerhalb von ${m[2]} s geantwortet (${m[3]})`],
  [/^(\S+) answered, but not with JSON: /, (m) => `${m[1]} hat geantwortet, aber nicht mit JSON: Das ist wohl eine Webseite und nicht die Adresse der API`],
  [/^unexpected reply shape: (.+)$/s, (m) => `Antwort in unerwarteter Form: ${m[1]}`],
  // the stack's Python (agent.py)
  [/^could not import drone_agent from (.+?): (.+)$/s, (m) => `drone_agent ließ sich nicht aus ${m[1]} laden: ${m[2]}`],
  [/^(.+) took longer than (\d+) s to import the packages$/, (m) => `${m[1]} hat länger als ${m[2]} s gebraucht, um die Pakete zu laden`],
  [/^could not run (.+?): (.+)$/s, (m) => `${m[1]} ließ sich nicht starten: ${m[2]}`],
  [/^(\S+) did not answer: (.*)$/s, (m) => `${m[1]} hat nicht geantwortet: ${m[2]}`],
  [/^(\S+) does not exist$/, (m) => `${m[1]} gibt es nicht`],
  [/^not in Setup's classes \((.*)\)$/, (m) => `nicht in den Setup-Klassen (${m[1]})`],
  // camera calibration (camcal.py)
  [/^All (\d+) views \(the stack's choice\)$/, (m) => `Alle ${m[1]} Aufnahmen (Wahl des Stacks)`],
  [/^Without the (\d+) worst views$/, (m) => `Ohne die ${m[1]} schlechtesten Aufnahmen`],
  [/^(\d+) views(?:, (\d+) left out)?$/, (m) => `${m[1]} Aufnahmen${m[2] ? `, ${m[2]} weggelassen` : ''}`],
  [/^(.+ px), (.+ px) from centre$/, (m) => `${m[1]}, ${m[2]} von der Mitte`],
  [/^(.+) px median, (.+) px worst$/, (m) => `${m[1]} px Median, ${m[2]} px schlechteste`],
  [/^this position is already covered: /, () => 'Diese Stelle ist schon abgedeckt: Board woandershin bewegen'],
  [/^Only (\d+) usable view\(s\): /, (m) => `Nur ${m[1]} brauchbare Aufnahmen: zu wenig für ein Urteil. Mit dem Board an anderen Stellen wiederholen.`],
  [/^The camera changed size from (\S+) to (\S+)\. /, (m) => `Die Kamera hat die Größe von ${m[1]} auf ${m[2]} gewechselt. Alle Aufnahmen müssen gleich groß sein: von vorn beginnen.`],
  [/^(\d+) views left: at least (\d+) are needed, (.+) for a good fit\.$/, (m) => `${m[1]} Aufnahmen übrig: mindestens ${m[2]} sind nötig, ${m[3]} für eine gute Anpassung.`],
  [/^Calibration rejected: (.+)$/s, (m) => `Kalibrierung abgelehnt: ${m[1]}`],
  [/^The fit failed: (.+)$/s, (m) => `Anpassung fehlgeschlagen: ${m[1]}`],
  [/^That puts the wall (.+) m away, /, (m) => `Damit wäre die Wand ${m[1]} m entfernt, und das ist für einen Raum nicht glaubhaft. Die Höhen prüfen und ob der angeklickte Punkt der ist, an dem die Wand auf den Boden trifft: Er liegt tief im Bild, meist unter 0.9 der Bildhöhe.`],
  [/^(.+°) is over 45°: check the distance and the heights\.$/, (m) => `${m[1]} sind über 45°: Abstand und Höhen prüfen.`],
  [/^tilt (.+)° from (.+)$/, (m) => `Neigung ${m[1]}° aus ${m[2]}`],
  [/^(.+) is missing from this drone_agent folder\.$/, (m) => `${m[1]} fehlt in diesem drone_agent-Ordner.`],
  [/^(\S+) needs opencv-python in the dashboard's Python\.$/, (m) => `${m[1]} braucht opencv-python im Python des Dashboards.`],
  [/^Could not load (.+?): (.+)$/s, (m) => `${m[1]} ließ sich nicht laden: ${m[2]}`],
  [/^drone_agent (.+) is too old to calibrate from here \(its calibrate_camera\.py has no (.+)\)\. Use (\S+) or newer\.$/,
    (m) => `drone_agent ${m[1].replace('this version', '')} ist zu alt, um von hier aus zu kalibrieren (in calibrate_camera.py fehlt ${m[2]}). ${m[3]} oder neuer verwenden.`.replace('  ', ' ')],
  [/^drone_agent (.+) cannot work out the tilt from the floor line \(no solve_from_floor\): use (\S+) or newer, or give the distance\.$/,
    (m) => `drone_agent ${m[1].replace('this version', '')} kann die Neigung nicht aus der Bodenlinie berechnen (solve_from_floor fehlt): ${m[2]} oder neuer verwenden oder den Abstand angeben.`.replace('  ', ' ')],
  [/^(\S+) squares of (\S+) mm \((\S+) mm\) leave less than the 8 mm white border the detector needs on (\S+)\. /,
    (m) => `${m[1]} Quadrate zu ${m[2]} mm (${m[3]} mm) lassen auf ${m[4]} weniger als die 8 mm weißen Rand, die der Detektor braucht. Kleinere Quadrate oder größeres Papier verwenden.`],
  [/^calibration stopped: (.+)$/s, (m) => `Kalibrierung angehalten: ${m[1]}`],
  [/^boresight from (.+)$/, (m) => `Boresight aus ${m[1]}`],
  // parameters, logs, the link
  [/^(\d+) parameters read( from the flight controller| \(simulator\))?$/, (m) => `${m[1]} Parameter gelesen`],
  [/^(\d+) parameters read from the flight controller$/, (m) => `${m[1]} Parameter gelesen`],
  [/^no answer yet: asking again \((.+)\)$/, (m) => `noch keine Antwort: frage erneut (${m[1]})`],
  [/^(\d+) of (\d+); asking again for (\d+) of (\d+) that did not arrive$/, (m) => `${m[1]} von ${m[2]}; frage ${m[3]} von ${m[4]} fehlenden erneut an`],
  [/^read cancelled with (\d+)(?: of (\S+))? parameters$/, (m) => `Lesen abgebrochen bei ${m[1]}${m[2] ? ` von ${m[2]}` : ''} Parametern`],
  [/^(\d+) of (\d+) parameters never arrived: /, (m) => `${m[1]} von ${m[2]} Parametern kamen nie an: Die übrigen werden angezeigt, erneutes Lesen ergänzt sie`],
  [/^the flight controller now reports (\d+) parameters, not (\d+): (new ones appeared|some went away)$/,
    (m) => `Der Flugcontroller meldet jetzt ${m[1]} Parameter statt ${m[2]}: ${m[3][0] === 'n' ? 'neue sind hinzugekommen' : 'einige sind weggefallen'}.`],
  [/^(.+) changed which parameters exist(?: \(\+(\d+) more\))?$/, (m) => `${m[1]}${m[2] ? ` (+${m[2]} weitere)` : ''} hat geändert, welche Parameter es gibt.`],
  [/^the flight controller stored (.+), not (.+)\. That is usually /, (m) => `Der Flugcontroller hat ${m[1]} gespeichert, nicht ${m[2]}. Meist ist das seine eigene Grenze für diesen Parameter.`],
  [/^nothing was written: the backup could not be saved first \((.+)\)$/s, (m) => `Nichts wurde geschrieben: Die Sicherung ließ sich vorher nicht speichern (${m[1]})`],
  [/^(.+) is not a whole number, and (\S+) is (.+)$/, (m) => `${m[1]} ist keine ganze Zahl, und ${m[2]} ist vom Typ ${m[3]}`],
  [/^(.+) is not a number$/, (m) => `${m[1]} ist keine Zahl`],
  [/^(.+): (\d+) parameters described$/, (m) => `${m[1]}: ${m[2]} Parameter beschrieben`],
  [/^(.+) held no parameter definitions$/, (m) => `${m[1]} enthielt keine Parameterbeschreibungen`],
  [/^could not download the parameter definitions\. The computer running this backend needs to reach ardupilot\.org\.(.*)$/s,
    (m) => `Die Parameterbeschreibungen ließen sich nicht herunterladen. Der Computer des Backends muss ardupilot.org erreichen können.${m[1]}`],
  [/^log (\d+) is not in the list\. Refresh the list first\.$/, (m) => `Log ${m[1]} steht nicht in der Liste. Zuerst die Liste aktualisieren.`],
  [/^the flight controller reports log (\d+) as empty$/, (m) => `Der Flugcontroller meldet Log ${m[1]} als leer`],
  [/^gave up with (.+) of (.+) after (\d+) attempts at the gaps\. What arrived is kept\.$/, (m) => `Bei ${m[1]} von ${m[2]} nach ${m[3]} Versuchen für die Lücken aufgegeben. Was angekommen ist, bleibt erhalten.`],
  [/^the log arrived but could not be saved: (.+)$/s, (m) => `Das Log ist angekommen, ließ sich aber nicht speichern: ${m[1]}`],
  // changing the flight mode
  [/^the flight controller refused ([A-Z_]+)$/, (m) => `der Flugcontroller hat ${m[1]} abgelehnt`],
  [/^([A-Z_]+) not confirmed within ([\d.]+) s$/, (m) => `${m[1]} nicht innerhalb von ${m[2]} s bestätigt`],
  [/^the flight controller is not in LAND \(it is in (.+)\)$/, (m) => `der Flugcontroller ist nicht in LAND, sondern in ${m[1] === 'an unknown mode' ? 'einem unbekannten Modus' : m[1]}`],
  [/^(\S+) cannot arm, and switching to (\S+) failed: (.+)$/, (m) => `in ${m[1]} ist kein Scharfschalten möglich, und der Wechsel zu ${m[2]} ist fehlgeschlagen: ${trb(m[3])}`],
  [/^no confirmation from the flight controller after (\d+) attempts$/, (m) => `keine Bestätigung vom Flugcontroller nach ${m[1]} Versuchen`],
  [/^(\S+ \S+) of (\S+ \S+)(?: · (\S+ \S+) still missing in (\d+) piece\(s\), asking again \(pass (\d+)\))?$/,
    (m) => `${m[1]} von ${m[2]}${m[3] ? ` · ${m[3]} fehlen noch in ${m[4]} Stück(en), frage erneut an (Durchgang ${m[5]})` : ''}`],
  [/^saved as (.+)$/, (m) => `gespeichert als ${m[1]}`],
  [/^the flight controller stopped sending after (.+)\. Try again: /, (m) => `Der Flugcontroller sendet seit ${m[1]} nichts mehr. Erneut versuchen: Was angekommen ist, bleibt erhalten.`],
  [/^the drone is armed\. Disarm before (?:.+)\.$/, () => 'Die Drohne ist scharf. Zuerst entschärfen.'],
  [/^there is no (\S+) on the machine running the backend/, (m) => `${m[1]} gibt es auf dem Computer des Backends nicht`],
  [/^could not open (\S+)$/, (m) => `${m[1]} konnte nicht geöffnet werden`],
  [/^could not open (\S+): (.+)$/s, (m) => `${m[1]} konnte nicht geöffnet werden: ${m[2]}`],
  [/^could not listen on (\S+): (.+)$/s, (m) => `Empfang auf ${m[1]} ist nicht möglich: ${m[2]}`],
  [/^could not use the browser's wire: (.+)$/s, (m) => `Das Kabel am Browser ließ sich nicht benutzen: ${m[1]}`],
  [/^transcription failed: (.+)$/s, (m) => `Spracherkennung fehlgeschlagen: ${m[1]}`],
  // drones, cameras, the stack
  [/^There is already a drone called “(.+)”\.$/, (m) => `Eine Drohne namens „${m[1]}“ gibt es schon.`],
  [/^Altitude limit: between (.+) and (.+) m\.$/, (m) => `Höhengrenze: zwischen ${m[1]} und ${m[2]} m.`],
  [/^not found in (.+)$/, (m) => `nicht gefunden in ${m[1]}`],
  [/^camera (\d+) did not open$/, (m) => `Kamera ${m[1]} ließ sich nicht öffnen`],
  [/^Camera (\d+)$/, (m) => `Kamera ${m[1]}`],
  [/^The cameras belong to the computer running the backend, which runs (\w+)\. /, (m) => `Die Kameras gehören zum Computer des Backends, und auf dem läuft ${m[1]}. Gezeigt werden dessen Kameras.`],
  [/^drone_agent (\S+) at (.+)$/, (m) => `drone_agent ${m[1]} in ${m[2]}`],
  [/^virtual environment (.+)$/, (m) => `virtuelle Umgebung ${m[1]}`],
  [/^(.+)\/models answered HTTP (\d+)$/, (m) => `${m[1]}/models hat mit HTTP ${m[2]} geantwortet`],
  [/^could not reach (.+)\/models \((.+)\)\. Is the server running/s, (m) => `${m[1]}/models ist nicht erreichbar (${m[2]}). Läuft der Server, und endet die Adresse auf /v1?`],
  [/^the server is up, but has no model named '(.+?)'\. /, (m) => `Der Server läuft, hat aber kein Modell namens „${m[1]}“. Eines der gelisteten Modelle wählen (Ollama: ollama pull ${m[1]}).`],
  [/^(the (?:longest|most) approach .+) \(got (.*)\)$/, (m) => `${trb(m[1])} (eingegeben: ${m[2]})`],
  [/^(.+?) (needs an altitude limit of .+)$/, (m) => `${trb(m[1])} ${trb(m[2])}`],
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
