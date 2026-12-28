// German for the interface, keyed by the English text in the components
// (see index.js). Missing entries show in English. Keep {names} as they are.
// Sections follow the folders under src/.
export default {
  // ── layout: arm switch
  "NO LINK": "KEIN LINK",
  "DISARMING…": "ENTSCHÄRFE…",
  "ARMING…": "SCHÄRFE…",
  "CONFIRM DISARM": "ENTSCHÄRFEN?",
  "CONFIRM ARM": "SCHARF?",
  "ARMED": "SCHARF",
  "DISARMED": "UNSCHARF",
  "mission in control": "Mission steuert",
  "click again to send": "erneut klicken",
  "click to disarm": "zum Entschärfen",
  "click to arm": "zum Scharfschalten",
  "No fresh heartbeat from the flight controller": "Kein aktueller Heartbeat vom Flugcontroller",
  "A mission is running: the stack arms and disarms. Use Stop or Emergency Land.": "Eine Mission läuft: Der Stack schaltet selbst scharf und unscharf. Stopp oder Notlandung verwenden.",
  "Armed. Click, then click again within 4 s, to disarm (refused by the FC while flying).": "Scharf. Klicken und innerhalb von 4 s erneut klicken, um zu entschärfen (im Flug lehnt der FC ab).",
  "Disarmed. Click, then click again within 4 s, to arm. Keep clear of the props.": "Unscharf. Klicken und innerhalb von 4 s erneut klicken, um scharf zu schalten. Abstand zu den Propellern halten.",
  // ── layout: connect
  "SIMULATOR": "SIMULATOR",
  "no real link": "kein echter Link",
  "CONNECTING": "VERBINDE",
  "please wait": "bitte warten",
  "CONNECT": "VERBINDEN",
  "not connected": "nicht verbunden",
  "RADIO": "FUNK",
  "connected": "verbunden",
  "waiting for drone": "warte auf Drohne",
  "this computer": "dieser Computer",
  "waiting for board": "warte auf Board",
  "WIRE": "KABEL",
  "backend port": "Backend-Port",
  "Not connected. Nothing is listening for the drone.": "Nicht verbunden. Niemand wartet auf die Drohne.",
  "The backend is running the simulator.": "Das Backend läuft im Simulator.",
  "Choose how the dashboard reaches the drone": "Wählen, wie das Dashboard die Drohne erreicht",
  "The drone is armed. Disarm before changing the link.": "Die Drohne ist scharf. Vor dem Wechsel der Verbindung entschärfen.",
  "A mission is running. Stop it before changing the link.": "Eine Mission läuft. Vor dem Wechsel der Verbindung stoppen.",
  "In use. ": "In Benutzung. ",
  "Your browser asks which port. Works even when the backend is remote.": "Der Browser fragt nach dem Port. Funktioniert auch, wenn das Backend auf einem anderen Rechner läuft.",
  "Only matters on a USB-to-serial adapter; the flight controller's own USB port ignores it.": "Nur für USB-Seriell-Adapter wichtig; der USB-Port des Flugcontrollers ignoriert sie.",
  "Choose a port…": "Port wählen…",
  "Change port": "Port wechseln",
  "Choose port": "Port wählen",
  "Back on the radio.": "Zurück auf Funk.",
  "Radio: listening on {at}.": "Funk: lauscht auf {at}.",
  "Radio: listening on {at}, nothing has arrived yet.": "Funk: lauscht auf {at}, noch nichts angekommen.",
  "USB cable on this computer ({device}).": "USB-Kabel an diesem Computer ({device}).",
  "Wire on the backend's computer: {device}.": "Kabel am Computer des Backends: {device}.",
  "Connection": "Verbindung",
  "Radio (UDP / Wi-Fi)": "Funk (UDP / WLAN)",
  "The ELRS backpack link the backend listens on.": "Die ELRS-Backpack-Verbindung, auf die das Backend lauscht.",
  "USB cable on this computer": "USB-Kabel an diesem Computer",
  "Baud rate": "Baudrate",
  "Disconnect": "Trennen",
  "Stop talking to the drone until you connect again.": "Keine Verbindung zur Drohne, bis erneut verbunden wird.",
  // ── layout: emergency land
  "SENDING LAND…": "SENDE LAND…",
  "NOT CONFIRMED: USE RADIO": "NICHT BESTÄTIGT: FUNKE NUTZEN",
  "ON THE GROUND": "AM BODEN",
  "LANDING": "LANDET",
  "LAND SENT": "LAND GESENDET",
  "EMERGENCY LAND": "NOTLANDUNG",
  "RADIO!": "FUNKE!",
  "LAND": "LANDEN",
  "Emergency landing (disabled: the drone is disarmed on the ground)": "Notlandung (aus: die Drohne steht unscharf am Boden)",
  "Emergency landing: sends LAND directly to the flight controller": "Notlandung: sendet LAND direkt an den Flugcontroller",
  "The drone is disarmed on the ground and no mission is running: nothing to land.": "Die Drohne steht unscharf am Boden und keine Mission läuft: nichts zu landen.",
  "Sends LAND directly to the flight controller. No LLM involved.": "Sendet LAND direkt an den Flugcontroller. Ohne LLM.",
  "drone disarmed: nothing to land": "Drohne unscharf: nichts zu landen",
  "no link to the drone": "keine Verbindung zur Drohne",
  // ── layout: landing banner
  "holds altitude": "hält die Höhe",
  "holds position and altitude": "hält Position und Höhe",
  "Emergency landing": "Notlandung",
  "On the ground, still in LAND": "Am Boden, noch in LAND",
  "The drone is descending in LAND. The mission is stopped.": "Die Drohne sinkt in LAND. Die Mission ist gestoppt.",
  "The drone is disarmed. LAND blocks arming: switch the mode back here or with the radio’s mode switch.": "Die Drohne ist unscharf. LAND verhindert das Scharfschalten: Modus hier oder mit dem Modusschalter der Funke zurückstellen.",
  "Switching…": "Schalte um…",
  "Cancel landing": "Landung abbrechen",
  "{target} {holds} and takes the radio sticks. Centre the throttle stick, then confirm.": "{target} {holds} und übernimmt die Sticks der Funke. Gasstick mittig stellen, dann bestätigen.",
  "Switches the flight controller from LAND to {target}; ALT_HOLD if {target} is refused": "Schaltet den Flugcontroller von LAND auf {target}; ALT_HOLD, falls {target} abgelehnt wird",
  "Switches the flight controller from LAND to {target}": "Schaltet den Flugcontroller von LAND auf {target}",
  "Confirm: switch to {target}": "Bestätigen: auf {target} schalten",
  "Switch to {target}": "Auf {target} schalten",
  "Hide this message": "Meldung ausblenden",
  "Hide (the flight controller stays in LAND)": "Ausblenden (der Flugcontroller bleibt in LAND)",
  // ── layout: params line
  "Loading parameters": "Parameter werden geladen",
  "{n} parameters loaded": "{n} Parameter geladen",
  "{have} of {n} parameters loaded": "{have} von {n} Parametern geladen",
  "The parameters could not be loaded": "Die Parameter ließen sich nicht laden",
  // ── layout: reboot
  "The flight controller is back up. Its parameters are being loaded again.": "Der Flugcontroller ist wieder da. Seine Parameter werden neu geladen.",
  "Rebooting. The link drops for a few seconds.": "Neustart. Die Verbindung bricht für einige Sekunden ab.",
  "REBOOTING": "NEUSTART…",
  "CONFIRM": "BESTÄTIGEN",
  "REBOOT": "NEUSTART",
  "disarm first": "erst entschärfen",
  "mission running": "Mission läuft",
  "waiting for the board": "warte auf das Board",
  "click again": "erneut klicken",
  "flight controller": "Flugcontroller",
  "Armed. Disarm before rebooting the flight controller.": "Scharf. Vor dem Neustart des Flugcontrollers entschärfen.",
  "A mission is running. Stop it first.": "Eine Mission läuft. Zuerst stoppen.",
  "Restart the flight controller, so parameters marked REBOOT take effect. ": "Flugcontroller neu starten, damit mit REBOOT markierte Parameter wirksam werden. ",
  "Click, then click again within 4 s.": "Klicken und innerhalb von 4 s erneut klicken.",
  "No heartbeat {s} s after the reboot. Check power and the radio.": "Kein Heartbeat {s} s nach dem Neustart. Stromversorgung und Funk prüfen.",
  // ── layout: top bar
  "Flight": "Flug",
  "Status": "Status",
  "Mission": "Mission",
  "Configure": "Konfigurieren",
  "Configure Flight Controller": "Flugcontroller konfigurieren",
  "Params": "Parameter",
  "Logs": "Logs",
  "Setup": "Setup",
  "BACKEND OFF": "BACKEND AUS",
  "UP": "AKTIV",
  "Views": "Ansichten",
  "Link": "Link",
  "Mode": "Modus",
  "Simulator": "Simulator",
  // ── backend: mission statuses
  "idle": "bereit",
  "awaiting approval": "wartet auf Freigabe",
  "starting": "startet",
  "running": "läuft",
  "landing": "landet",
  "aborting": "bricht ab",
  "complete": "abgeschlossen",
  "failed": "fehlgeschlagen",
  "aborted": "abgebrochen",
  "rejected": "abgelehnt",
  "emergency": "Notfall",
  // ── backend: checklist and what is happening now
  "Instruction given": "Anweisung gegeben",
  "Operator approves the plan": "Bediener gibt den Plan frei",
  "Detector + radio link start": "Detektor und Funkverbindung starten",
  "Take off": "Abheben",
  "Land": "Landen",
  "Operator starts the arm check": "Bediener startet den Scharfschalt-Test",
  "Arm": "Scharf schalten",
  "Disarm": "Entschärfen",
  "Operator starts the quick mission": "Bediener startet die Schnellmission",
  "Radio link start (no camera)": "Funkverbindung starten (ohne Kamera)",
  "Search": "Suchen",
  "Face": "Ausrichten",
  "Approach": "Annähern",
  "Hover": "Schweben",
  "Climb": "Steigen",
  "Move": "Bewegen",
  "Measure range": "Entfernung messen",
  "Waiting for an instruction": "Warte auf eine Anweisung",
  "Review the plan, then approve or reject it": "Plan prüfen, dann freigeben oder ablehnen",
  "Plan rejected. Nothing was sent to the drone.": "Plan abgelehnt. Nichts wurde an die Drohne gesendet.",
  "Starting the detector and the radio link": "Starte Detektor und Funkverbindung",
  "Starting run_mission.py (no camera)": "Starte run_mission.py (ohne Kamera)",
  "Arming": "Schalte scharf",
  "Disarming": "Entschärfe",
  "Stopping: the stack is landing": "Stoppe: der Stack landet",
  "EMERGENCY LANDING": "NOTLANDUNG",
  "Checking that the stack's Python can load the detector": "Prüfe, ob das Python des Stacks den Detektor laden kann",
  "Waiting until the parameters have arrived": "Warte, bis die Parameter angekommen sind",
  "Taking off": "Hebe ab",
  "Airborne": "In der Luft",
  "Landing": "Landet",
  "Landed": "Gelandet",
  "Arm check complete: armed and disarmed": "Scharfschalt-Test abgeschlossen: scharf und wieder entschärft",
  "The flight controller disarmed by itself during the idle": "Der Flugcontroller hat sich im Leerlauf selbst entschärft",
  "Emergency land during the arm check: LAND disarms it on the ground": "Notlandung während des Scharfschalt-Tests: LAND entschärft am Boden",
  "Arm check stopped by the operator: disarmed": "Scharfschalt-Test vom Bediener gestoppt: entschärft",
  "drone_agent folder not set (Setup > Mission)": "drone_agent-Ordner nicht gesetzt (Setup > Mission)",
  "the camera is not open: pick it in Setup": "die Kamera ist nicht geöffnet: im Setup wählen",
  "no camera selected (Setup)": "keine Kamera gewählt (Setup)",
  "Emergency landing: mission stopped": "Notlandung: Mission gestoppt",
  "Mission complete": "Mission abgeschlossen",
  "Stopped by the operator; the stack landed": "Vom Bediener gestoppt; der Stack ist gelandet",
  "Stopped by the operator before the start": "Vom Bediener vor dem Start gestoppt",
  "Mission complete (simulator)": "Mission abgeschlossen (Simulator)",
  "Emergency landing (simulator)": "Notlandung (Simulator)",
  "Stopped (simulator)": "Gestoppt (Simulator)",
  "camera mission (no LLM)": "Kamera-Mission (ohne LLM)",
  "quick mission (no LLM)": "Schnellmission (ohne LLM)",
  "simulator (no LLM)": "Simulator (ohne LLM)",
  // ── backend: quick and camera missions
  "Arm check (no takeoff)": "Scharfschalt-Test (ohne Abheben)",
  "Arms the motors for 5 s at idle, then disarms. Nothing takes off.": "Schaltet scharf, lässt die Motoren 5 s im Leerlauf laufen und entschärft wieder. Nichts hebt ab.",
  "Hover at 1 m": "Schweben auf 1 m",
  "Takes off to 1.0 m, holds position for 10 s, then lands.": "Hebt auf 1.0 m ab, hält 10 s die Position und landet.",
  "Hover at 1 m and turn 360°": "Schweben auf 1 m und 360° drehen",
  "Takes off to 1.0 m, hovers 3 s, turns a full circle on the spot (the stack's yaw rate, about 20°/s), hovers 3 s, then lands.": "Hebt auf 1.0 m ab, schwebt 3 s, dreht sich einmal ganz auf der Stelle (Gierrate des Stacks, etwa 20°/s), schwebt 3 s und landet.",
  "perception is off (Setup > Mission)": "Objekterkennung ist aus (Setup > Mission)",
  // ── common
  "About {what}": "Über {what}",
  "this field": "dieses Feld",
  "Close": "Schließen",
  // ── flight: video, compass, telemetry
  "E": "O",
  "Heading {deg} degrees": "Kurs {deg} Grad",
  "unknown": "unbekannt",
  "Camera handed to the mission": "Kamera an die Mission übergeben",
  "No video": "Kein Video",
  "The mission's detector has the capture device; the feed returns after landing.": "Der Detektor der Mission hat das Aufnahmegerät; das Bild kommt nach der Landung zurück.",
  "Pick the capture card in Setup > Camera.": "Capture-Karte unter Setup > Kamera wählen.",
  "LIVE": "LIVE",
  "NO SIGNAL": "KEIN SIGNAL",
  "Live FPV video": "Live-FPV-Video",
  "{s} s old": "{s} s alt",
  "Telemetry": "Telemetrie",
  "Battery": "Akku",
  "Altitude": "Höhe",
  "rangefinder": "Entfernungssensor",
  "Speed": "Tempo",
  "vertical {v}": "vertikal {v}",
  "no GPS": "kein GPS",
  "no fix": "kein Fix",
  "2D fix": "2D-Fix",
  "3D fix": "3D-Fix",
  "static": "statisch",
  "{n} sats": "{n} Sat.",
  "Heading": "Kurs",
  "roll": "Roll",
  "pitch": "Nick",
  "CONNECTED": "VERBUNDEN",
  "backend not reachable": "Backend nicht erreichbar",
  "heartbeat {s} ago": "Heartbeat vor {s}",
  "no heartbeat yet": "noch kein Heartbeat",
  "mission on link": "Mission an der Verbindung",
  // ── mission: logs
  "All": "Alle",
  "Stack": "Stack",
  "Operator": "Bediener",
  "Planner": "Planer",
  "Safety": "Sicherheit",
  "FC": "FC",
  "Export": "Exportieren",
  "follow": "mitlaufen",
  "Nothing from the flight controller on this link.": "Nichts vom Flugcontroller über diese Verbindung.",
  "stops ArduPilot sending status messages here — mode changes and pre-arm reasons are dropped before they leave the board. Clear it in": "verhindert, dass ArduPilot hier Statusmeldungen sendet – Moduswechsel und Pre-Arm-Gründe werden verworfen, bevor sie das Board verlassen. Zurücksetzen unter",
  "Ports": "Ports",
  ", then reboot.": ", dann neu starten.",
  "No mode change or pre-arm message has arrived in {s} s, and none of the MAVLink option bits explain it. Check that the link is MAVLink 2 end to end.": "Seit {s} s ist kein Moduswechsel und keine Pre-Arm-Meldung angekommen, und keines der MAVLink-Optionsbits erklärt das. Prüfen, ob die Verbindung durchgehend MAVLink 2 ist.",
  "Checking which parameter is blocking them…": "Prüfe, welcher Parameter sie blockiert…",
  "No log lines yet.": "Noch keine Logzeilen.",
  "Show the log": "Log anzeigen",
  // ── mission: progress
  "Idle": "Bereit",
  "Awaiting approval": "Wartet auf Freigabe",
  "Rejected": "Abgelehnt",
  "Starting": "Startet",
  "Running": "Läuft",
  "Stopping": "Stoppt",
  "Complete": "Abgeschlossen",
  "Failed": "Fehlgeschlagen",
  "Stopped": "Gestoppt",
  "On the ground": "Am Boden",
  "In the air": "In der Luft",
  "No mission yet.": "Noch keine Mission.",
  "Now": "Jetzt",
  "{done} of {n} steps done": "{done} von {n} Schritten erledigt",
  "Stop mission (the stack lands)": "Mission stoppen (der Stack landet)",
  "Flight log:": "Fluglog:",
  "Flown with:": "Geflogen mit:",
  "steps up to {m} m": "Schritte bis {m} m",
  "no step limit": "Schrittzahl unbegrenzt",
  "at most 1 step": "höchstens 1 Schritt",
  "at most {n} steps": "höchstens {n} Schritte",
  "no travel limit but the geofence": "Weg nur durch den Geofence begrenzt",
  "at most {m} m in all": "insgesamt höchstens {m} m",
  "not watched in flight": "im Flug nicht überwacht",
  "Steps stopped in flight": "Im Flug angehaltene Schritte",
  "Stopped mid-step": "Im Schritt angehalten",
  "Too close": "Zu nah",
  "Off the nose": "Nicht voraus",
  "Off course": "Kurs daneben",
  "No range": "Keine Entfernung",
  "step {n}": "Schritt {n}",
  // ── mission: plan review
  "“{text}”": "„{text}“",
  "Review the plan": "Plan prüfen",
  "Plan": "Plan",
  "no LLM": "ohne LLM",
  "{n} try": "{n} Versuch",
  "automatic, about 0.8 m": "automatisch, etwa 0.8 m",
  "automatic": "automatisch",
  "The model says this cannot be done": "Laut Modell nicht machbar",
  "No usable plan": "Kein brauchbarer Plan",
  "The reply did not pass the checks.": "Die Antwort hat die Prüfungen nicht bestanden.",
  "steps up to <b>{m} m</b>": "Schritte bis <b>{m} m</b>",
  "at most <b>1 step</b>": "höchstens <b>1 Schritt</b>",
  "at most <b>{n} steps</b>": "höchstens <b>{n} Schritte</b>",
  "steps: <b>no limit</b>": "Schritte: <b>unbegrenzt</b>",
  "≈ {s} s in the air": "≈ {s} s in der Luft",
  "looks for: {what}": "sucht: {what}",
  "also watches for: {what}": "achtet auch auf: {what}",
  "Reject": "Ablehnen",
  "Approve & fly": "Freigeben & fliegen",
  "Approving runs exactly these steps through the flight stack, which checks them again and enforces every safety limit.": "Bei Freigabe laufen genau diese Schritte durch den Flug-Stack, der sie erneut prüft und jede Sicherheitsgrenze durchsetzt.",
  "get closer, not nearer than 2 m": "näher heran, aber nicht näher als 2 m",
  // ── mission: planner
  "Look for a person and get closer to them, but not nearer than two metres": "Suche eine Person und fliege näher heran, aber nicht näher als zwei Meter",
  "Hover for ten seconds": "Zehn Sekunden schweben",
  "Turn around slowly and find a chair": "Langsam umdrehen und einen Stuhl finden",
  "Climb to one metre, then hover for five seconds": "Auf einen Meter steigen, dann fünf Sekunden schweben",
  "Mission planner": "Missionsplaner",
  "What should the drone do?": "Was soll die Drohne tun?",
  "Instruction for the drone": "Anweisung für die Drohne",
  "No speech recognition available": "Keine Spracherkennung verfügbar",
  "Speak the instruction (browser speech: audio may go to an online service; Whisper on the backend keeps it local, Setup › Voice)": "Anweisung sprechen (Browser-Spracherkennung: Audio kann an einen Online-Dienst gehen; Whisper im Backend bleibt lokal, Setup › Sprache)",
  "Speak the instruction ({engine})": "Anweisung sprechen ({engine})",
  "Listening…": "Höre zu…",
  "Transcribing…": "Transkribiere…",
  "Show the plan for approval (Ctrl+Enter)": "Plan zur Freigabe anzeigen (Strg+Enter)",
  "Planning {s} s": "Plane {s} s",
  "Nothing flies until you approve the plan.": "Nichts fliegt, bevor der Plan freigegeben ist.",
  "plans.": "plant.",
  // ── mission: quick and camera missions
  "a mission is running": "eine Mission läuft",
  "no link to the flight controller": "keine Verbindung zum Flugcontroller",
  "the drone is armed: disarm it first": "die Drohne ist scharf: zuerst entschärfen",
  "Quick missions": "Schnellmissionen",
  "Quick mission": "Schnellmission",
  "Choose a mission…": "Mission wählen…",
  "{label} (not available)": "{label} (nicht verfügbar)",
  "Choose a mission first": "Zuerst eine Mission wählen",
  "Not now: {why}": "Gerade nicht: {why}",
  "No LLM, no camera.": "Ohne LLM, ohne Kamera.",
  "Execute": "Ausführen",
  "Mission with camera": "Mission mit Kamera",
  "Show the plan for approval": "Plan zur Freigabe anzeigen",
  // ── toasts
  "Settings saved": "Einstellungen gespeichert",
  "Plan approved: mission starting": "Plan freigegeben: Mission startet",
  "Plan rejected": "Plan abgelehnt",
  "Stop sent: the stack is landing": "Stopp gesendet: der Stack landet",
  "Nothing sent: the drone is disarmed on the ground and no mission is running.": "Nichts gesendet: die Drohne steht unscharf am Boden und keine Mission läuft.",
  "Armed. Keep clear of the props.": "Scharf. Abstand zu den Propellern halten.",
  "Disarmed": "Entschärft",
  "Planning failed: {why}": "Planung fehlgeschlagen: {why}",
  "EMERGENCY LAND: flight controller in {mode}": "NOTLANDUNG: Flugcontroller in {mode}",
  "LAND sent but not confirmed: {why}": "LAND gesendet, aber nicht bestätigt: {why}",
  "take over with the radio": "mit der Funke übernehmen",
  "EMERGENCY LAND FAILED: {why}": "NOTLANDUNG FEHLGESCHLAGEN: {why}",
  "Armed (mode {mode}). Keep clear of the props.": "Scharf (Modus {mode}). Abstand zu den Propellern halten.",
  "Quick mission started: {label}": "Schnellmission gestartet: {label}",
  "Not started: {why}": "Nicht gestartet: {why}",
  "Cancel failed: {why}": "Abbrechen fehlgeschlagen: {why}",
  "Landing cancelled: flight controller in {mode}. Fly it with the radio; the mission stays stopped.": "Landung abgebrochen: Flugcontroller in {mode}. Mit der Funke fliegen; die Mission bleibt gestoppt.",
  "Flight controller back in {mode}: it can be armed again.": "Flugcontroller wieder in {mode}: kann wieder scharf geschaltet werden.",
  "Still in LAND: {why}. Use the radio's mode switch.": "Noch in LAND: {why}. Modusschalter der Funke benutzen.",
  "mode change not confirmed": "Moduswechsel nicht bestätigt",
  "Ctrl": "Strg",
  // ── verbs
  "Plan|verb": "Planen",
  // ── layout: bottom bar
  "Configure|short": "Konfig",
  // ── status: attitude
  "Attitude": "Fluglage",
  "Pitch": "Nick",
  "Roll": "Roll",
  "front {deg}°": "vorne {deg}°",
  "Back to north away from you": "Zurück: Norden zeigt von dir weg",
  "Turn the view so the drone's nose points away from you. Only the picture changes.": "Ansicht drehen, sodass die Nase der Drohne von dir weg zeigt. Nur das Bild ändert sich.",
  "Reset front": "Vorne zurücksetzen",
  "Armed": "Scharf",
  "Waiting for attitude": "Warte auf Fluglage",
  "No drone": "Keine Drohne",
  "Velocity": "Geschwindigkeit",
  "Terrain": "Gelände",
  "not ready": "nicht bereit",
  "no position": "keine Position",
  "doubtful": "fraglich",
  // ── logs: page
  "Flight controller logs": "Logs des Flugcontrollers",
  "Filter review": "Filterprüfung",
  "Log pages": "Log-Seiten",
  "Logs: {why}": "Logs: {why}",
  "1 log on the flight controller.": "1 Log auf dem Flugcontroller.",
  "{n} logs on the flight controller.": "{n} Logs auf dem Flugcontroller.",
  "The flight controller listed no logs.": "Der Flugcontroller hat keine Logs gelistet.",
  "Erase sent. The flight controller now lists {n} log(s).": "Löschen gesendet. Der Flugcontroller listet jetzt {n} Log(s).",
  // ── configure: page
  "Parameters: {why}": "Parameter: {why}",
  "a mission is flying on this link": "eine Mission fliegt über diese Verbindung",
  "the drone is armed. Parameters are written on the ground: disarm first.": "die Drohne ist scharf. Parameter werden am Boden geschrieben: zuerst entschärfen.",
  "a parameter read is running": "Parameter werden gerade gelesen",
  "no parameters have been read yet": "es wurden noch keine Parameter gelesen",
  "no fresh heartbeat, so whether the drone is armed is unknown": "kein aktueller Heartbeat, daher ist unbekannt, ob die Drohne scharf ist",
  " The flight controller now reports {after} parameters, not {before} — read the list again.": " Der Flugcontroller meldet jetzt {after} statt {before} Parameter – Liste erneut lesen.",
  "Nothing was written: {why}": "Nichts wurde geschrieben: {why}",
  "Frame type": "Rahmentyp",
  "Accelerometer": "Beschleunigungssensor",
  "Compass": "Kompass",
  "RC input": "RC-Eingang",
  "Motors": "Motoren",
  "Auto tuning": "Autotuning",
  "EKF": "EKF",
  "Fail safe": "Failsafe",
  "1 parameter written and read back.": "1 Parameter geschrieben und zurückgelesen.",
  "{n} parameters written and read back.": "{n} Parameter geschrieben und zurückgelesen.",
  " {n} take effect after a reboot — use REBOOT in the top bar.": " {n} wirken erst nach einem Neustart – NEUSTART oben in der Leiste verwenden.",
  "{n} of {asked} written. {bad} not written: {list}": "{n} von {asked} geschrieben. {bad} nicht geschrieben: {list}",
  "Configure sections": "Bereiche der Konfiguration",
  "Configure flight controller": "Flugcontroller konfigurieren",
  "Last write: {n} written": "Letztes Schreiben: {n} geschrieben",
  ", {n} refused": ", {n} abgelehnt",
  // ── params: page
  "1 parameter written and read back from the flight controller.": "1 Parameter geschrieben und vom Flugcontroller zurückgelesen.",
  "{n} parameters written and read back from the flight controller.": "{n} Parameter geschrieben und vom Flugcontroller zurückgelesen.",
  " {n} of them take effect after a reboot — use REBOOT in the top bar.": " {n} davon wirken erst nach einem Neustart – NEUSTART oben in der Leiste verwenden.",
  "{n} of {asked} written. {bad} not written; each row says why.": "{n} von {asked} geschrieben. {bad} nicht geschrieben; jede Zeile nennt den Grund.",
  // ── status: sensors
  "Drone attitude: roll {r}°, pitch {p}°, heading {h}°": "Fluglage der Drohne: Roll {r}°, Nick {p}°, Kurs {h}°",
  "Flight display: roll {r}°, pitch {p}°, heading {h}°, speed {v} m/s, height {a} m, climb {c} m/s": "Fluganzeige: Roll {r}°, Nick {p}°, Kurs {h}°, Geschwindigkeit {v} m/s, Höhe {a} m, Steigen {c} m/s",
  "No attitude from the drone yet": "Noch keine Fluglage von der Drohne",
  "Gyro": "Gyroskop",
  "Barometer": "Barometer",
  "GPS": "GPS",
  "Optical flow": "Optischer Fluss",
  "External vision": "Externe Vision",
  "Rangefinder": "Entfernungssensor",
  "AHRS": "AHRS",
  "RC receiver": "RC-Empfänger",
  "Battery monitor": "Akkuüberwachung",
  "Motor outputs": "Motorausgänge",
  "Logging": "Logging",
  "Pre-arm checks": "Pre-Arm-Prüfungen",
  "No data": "Keine Daten",
  "Not fitted": "Nicht verbaut",
  "Disabled": "Deaktiviert",
  "Passing": "Bestanden",
  "Failing": "Fehlgeschlagen",
  "Healthy": "In Ordnung",
  "No 3D fix": "Kein 3D-Fix",
  "Unhealthy": "Gestört",
  "no SYS_STATUS yet": "noch kein SYS_STATUS",
  "yes": "ja",
  "no": "nein",
  "present {a} · enabled {b} · healthy {c}": "vorhanden {a} · aktiviert {b} · in Ordnung {c}",
  "No drone connected: these are the last states it reported.": "Keine Drohne verbunden: das sind die zuletzt gemeldeten Zustände.",
  "Waiting for the flight controller's sensor report (SYS_STATUS, once a second).": "Warte auf den Sensorbericht des Flugcontrollers (SYS_STATUS, einmal pro Sekunde).",
  "Last report {s} s ago. A running mission turns SYS_STATUS off to keep the radio link free.": "Letzter Bericht vor {s} s. Eine laufende Mission schaltet SYS_STATUS ab, um die Funkverbindung frei zu halten.",
  "Sensors": "Sensoren",
  "Flight systems": "Flugsysteme",
  // ── status: vehicle
  "Vehicle": "Fahrzeug",
  "Current": "Strom",
  "Radio link": "Funkverbindung",
  "Remote RSSI": "RSSI Gegenstelle",
  "Receiver RSSI": "RSSI Empfänger",
  "Packets": "Pakete",
  "Heartbeat": "Heartbeat",
  "backend off": "Backend aus",
  "{s} s ago": "vor {s} s",
  "live": "live",
  "none yet": "noch keiner",
  "Via": "Über",
  "wire {device}": "Kabel {device}",
  "Fix": "Fix",
  "Satellites": "Satelliten",
  "Position": "Position",
  "Height": "Höhe über Grund",
  "EKF altitude": "EKF-Höhe",
  "Ground speed": "Grundgeschwindigkeit",
  "Flight controller": "Flugcontroller",
  "Board": "Board",
  "Firmware": "Firmware",
  "State": "Zustand",
  "disarmed": "unscharf",

  // ── layout/ThemeToggle
  'Switch to {other} theme': 'Zum {other} Design wechseln',

  // ── setup/CameraSetupPanel
  'The number is what you pass as --camera N. macOS lists its cameras in a different order from these numbers, and an iPhone (Continuity Camera) takes a number too, so press Probe and pick the capture card by its picture.':
    'Die Nummer ist der Wert für --camera N. macOS listet seine Kameras in anderer Reihenfolge als diese Nummern, und auch ein iPhone (Kontinuitätskamera) belegt eine Nummer: Suchen drücken und die Capture-Karte am Bild erkennen.',
  'The number is N of /dev/videoN. A USB card makes two nodes; use the first. Laptop cameras can take several numbers.':
    'Die Nummer ist das N aus /dev/videoN. Eine USB-Karte legt zwei Knoten an; den ersten nehmen. Laptop-Kameras können mehrere Nummern belegen.',
  'Windows lists cameras by DirectShow index without names: press Probe and pick the capture card by its picture.':
    'Windows listet Kameras nach DirectShow-Index ohne Namen: Suchen drücken und die Capture-Karte am Bild erkennen.',
  'Camera {index}: {error}': 'Kamera {index}: {error}',
  'Camera {index} selected: use --camera {index}':
    'Kamera {index} gewählt: --camera {index} verwenden',
  'OS & camera': 'Betriebssystem & Kamera',
  'Probe': 'Suchen',
  'Detected': 'Erkannt',
  '(backend computer, where the camera is plugged in)':
    '(Computer des Backends, an dem die Kamera steckt)',
  '(from the browser)': '(vom Browser)',
  'Operating system': 'Betriebssystem',
  'Camera {index}': 'Kamera {index}',
  'does not open': 'lässt sich nicht öffnen',
  'opens, but no picture': 'öffnet, aber ohne Bild',
  'In use': 'In Benutzung',
  'Use': 'Verwenden',
  'No cameras found. Plug in the capture card and press Probe.':
    'Keine Kameras gefunden. Capture-Karte einstecken und Suchen drücken.',
  'macOS reports: <b>{v}</b>. That list is not in the same order as the numbers, so go by the pictures.':
    'macOS meldet: <b>{v}</b>. Diese Liste hat eine andere Reihenfolge als die Nummern, also nach den Bildern gehen.',
  'Camera {index} preview': 'Vorschau von Kamera {index}',
  'Select a camera to preview it': 'Kamera wählen, um eine Vorschau zu sehen',
  'no camera open': 'keine Kamera geöffnet',
  'Close': 'Schließen',
  'Open the camera at the size the intrinsics file was calibrated at':
    'Kamera in der Größe öffnen, in der die Intrinsics-Datei kalibriert wurde',
  'asks for {v}×{v2} ({v3})': 'fordert {v}×{v2} an ({v3})',
  'The camera gives {width}×{height} but {v}×{v2} was asked for: the stack will refuse to fly with these intrinsics. Pick another size the card supports, or recalibrate.':
    'Die Kamera liefert {width}×{height}, angefordert waren aber {v}×{v2}: Mit diesen Intrinsics wird der Stack nicht fliegen. Eine andere Größe wählen, die die Karte unterstützt, oder neu kalibrieren.',
  'Capture width': 'Aufnahmebreite',
  'Capture height': 'Aufnahmehöhe',
  'Apply size': 'Größe anwenden',

  // ── setup/DronesPanel
  'What this drone is called here. Only the dashboard uses the name.':
    'Wie diese Drohne hier heißt. Nur das Dashboard verwendet den Namen.',
  'A label for the aircraft, passed as <code>--airframe</code> and written into every flight log (e.g. <code>3.5in-cinewhoop</code>).':
    'Eine Bezeichnung für das Fluggerät, übergeben als <code>--airframe</code> und in jedes Fluglog geschrieben (z. B. <code>3.5in-cinewhoop</code>).',
  'The stack does not tune itself from it. It keeps the logs apart: hover throttle, climb authority and sensors differ between frames, so a figure measured on one does not carry over to another.':
    'Der Stack stellt sich nicht danach ein. Die Bezeichnung hält die Logs auseinander: Schwebegas, Steigreserve und Sensoren unterscheiden sich je nach Rahmen, ein auf einem Rahmen gemessener Wert gilt also nicht für einen anderen.',
  'This drone\'s <b>camera calibration</b>: a JSON file made through the whole video path (camera, VTX, receiver, capture card), passed as <code>--intrinsics</code>. Make one with the camera button on the drone, or with <code>tools/calibrate_camera.py</code>.':
    'Die <b>Kamerakalibrierung</b> dieser Drohne: eine JSON-Datei, erstellt über den ganzen Videoweg (Kamera, VTX, Empfänger, Capture-Karte), übergeben als <code>--intrinsics</code>. Erstellen mit dem Kameraknopf an der Drohne oder mit <code>tools/calibrate_camera.py</code>.',
  'It holds the lens model (fisheye or pinhole), the focal lengths and image centre (<code>fx fy cx cy</code>), the distortion (<code>k1</code>–<code>k4</code>), the size it was calibrated at (<code>width_px</code> × <code>height_px</code>), how far the camera points up (<code>tilt_up_deg</code>) and where the forward rangefinder points in the image (<code>boresight</code>).':
    'Sie enthält das Linsenmodell (Fisheye oder Lochkamera), die Brennweiten und die Bildmitte (<code>fx fy cx cy</code>), die Verzeichnung (<code>k1</code>–<code>k4</code>), die Größe bei der Kalibrierung (<code>width_px</code> × <code>height_px</code>), wie weit die Kamera nach oben zeigt (<code>tilt_up_deg</code>) und wohin der vordere Entfernungssensor im Bild zeigt (<code>boresight</code>).',
  'The stack uses it to turn pixels into bearings and distances; the dashboard opens the camera at its size. Give the path relative to the drone_agent folder. Files found there are suggested.':
    'Der Stack rechnet damit Pixel in Winkel und Entfernungen um; das Dashboard öffnet die Kamera in dieser Größe. Den Pfad relativ zum drone_agent-Ordner angeben. Dort gefundene Dateien werden vorgeschlagen.',
  'The ceiling the stack enforces, in metres above the take-off point (<code>--alt-max</code>). Setpoints above it are clamped, and going clearly over it aborts the flight and lands.':
    'Die Obergrenze, die der Stack durchsetzt, in Metern über dem Startpunkt (<code>--alt-max</code>). Sollwerte darüber werden begrenzt; wird sie deutlich überschritten, bricht der Flug ab und die Drohne landet.',
  'Size it to the room. The stack\'s default is 1.2 m for a 2.5 m ceiling, because the 2.2″ overshot clamped setpoints by up to 0.85 m.':
    'An den Raum anpassen. Der Standard des Stacks ist 1.2 m bei 2.5 m Deckenhöhe, weil der 2.2″ begrenzte Sollwerte um bis zu 0.85 m überschoss.',
  'On if this drone carries the forward-facing <b>MT-15</b> rangefinder; the stack then reads it (<code>--forward-rf</code>).':
    'Einschalten, wenn diese Drohne den nach vorn gerichteten Entfernungssensor <b>MT-15</b> trägt; der Stack liest ihn dann aus (<code>--forward-rf</code>).',
  'It is a 1–2° beam that measures the distance to what the camera is centred on. Leave it off for a drone without one.':
    'Er hat einen Strahl von 1–2° und misst die Entfernung zu dem, was in der Bildmitte der Kamera liegt. Bei einer Drohne ohne diesen Sensor ausgeschaltet lassen.',
  ', {tilt_up_deg}° up': ', {tilt_up_deg}° nach oben',
  'Required': 'Erforderlich',
  'Letters, digits, . _ - + only, no spaces':
    'Nur Buchstaben, Ziffern und . _ - +, keine Leerzeichen',
  'Must be a .json file': 'Muss eine .json-Datei sein',
  'Between {v} and {v2} m': 'Zwischen {v} und {v2} m',
  'Add a drone': 'Drohne hinzufügen',
  'Edit “{name}”': '„{name}“ bearbeiten',
  'Name': 'Name',
  'e.g. 5″ freestyle': 'z. B. 5″ Freestyle',
  'Airframe (--airframe)': 'Airframe (--airframe)',
  'Camera calibration file (--intrinsics)': 'Kamerakalibrierung (--intrinsics)',
  'Altitude limit (--alt-max, m)': 'Höhengrenze (--alt-max, m)',
  'Forward MT-15 fitted': 'Vorderer MT-15 verbaut',
  'Forward rangefinder': 'Vorderer Entfernungssensor',
  'Notes': 'Notizen',
  'e.g. MTF-01P flow + downward rangefinder, 4S 650 mAh':
    'z. B. MTF-01P Flow + Entfernungssensor nach unten, 4S 650 mAh',
  'Cancel': 'Abbrechen',
  'Add drone': 'Drohne hinzufügen',
  'Save changes': 'Änderungen speichern',
  'Drones: {message}': 'Drohnen: {message}',
  'Flying with {name}': 'Es wird mit {name} geflogen',
  'Added {name}': '{name} hinzugefügt',
  'Saved {name}': '{name} gespeichert',
  'Deleted {name}': '{name} gelöscht',
  'Drones': 'Drohnen',
  'Loading…': 'Lädt…',
  'No drones yet. Add one to set the airframe, camera file and altitude limit for your flights.':
    'Noch keine Drohnen. Eine hinzufügen, um Airframe, Kameradatei und Höhengrenze für die Flüge festzulegen.',
  'Change the drone after the mission': 'Drohne nach der Mission wechseln',
  'Fly with {name}': 'Mit {name} fliegen',
  '{airframe} · ceiling {alt_max} m{v}': '{airframe} · Höhengrenze {alt_max} m{v}',
  ' · forward MT-15': ' · vorderer MT-15',
  'Calibrate the camera of {name}': 'Kamera von {name} kalibrieren',
  'Calibrate after the mission: it has the camera':
    'Nach der Mission kalibrieren: sie benutzt die Kamera',
  'Calibrate camera': 'Kamera kalibrieren',
  'Edit {name}': '{name} bearbeiten',
  'Edit after the mission': 'Nach der Mission bearbeiten',
  'Edit': 'Bearbeiten',
  'Delete {name}': '{name} löschen',
  'Delete after the mission': 'Nach der Mission löschen',
  'Delete': 'Löschen',
  'Delete <b>{name}</b>?{v} The calibration file is not touched.':
    '<b>{name}</b> löschen?{v} Die Kalibrierungsdatei bleibt unberührt.',
  ' It is in use: its values stay until you pick another drone.':
    ' Sie ist in Benutzung: ihre Werte gelten, bis eine andere Drohne gewählt wird.',
  'Keep': 'Behalten',
  'No drone selected: flights use {airframe}, {v}, ceiling {alt_max} m. Pick one above.':
    'Keine Drohne gewählt: Flüge verwenden {airframe}, {v}, Höhengrenze {alt_max} m. Oben eine wählen.',
  'no camera file': 'keine Kameradatei',

  // ── setup/LinkPanel
  'Only matters on a USB-to-serial adapter wired to one of the board\'s own UARTs, where it has to match that port\'s SERIALn_BAUD. The flight controller’s own USB port ignores it.':
    'Nur wichtig bei einem USB-Seriell-Adapter an einem UART des Boards; dort muss sie zum SERIALn_BAUD dieses Ports passen. Der USB-Port des Flugcontrollers ignoriert sie.',
  'Link: {message}': 'Verbindung: {message}',
  'Connected over {target}. The drone will reappear in a second or two.':
    'Verbunden über {target}. Die Drohne erscheint in ein bis zwei Sekunden wieder.',
  'Could not connect: {message}': 'Verbindung fehlgeschlagen: {message}',
  'Back to the radio.': 'Zurück auf Funk.',
  'Could not switch back: {message}': 'Zurückschalten fehlgeschlagen: {message}',
  'The backend is running the simulator, so there is no real link to choose. Start it without <mono>DRONE_SIM=1</mono> to talk to an aircraft.':
    'Das Backend läuft im Simulator, es gibt also keine echte Verbindung zu wählen. Ohne <mono>DRONE_SIM=1</mono> starten, um mit einem Fluggerät zu sprechen.',
  'Rescan': 'Neu suchen',
  'Not connected': 'Nicht verbunden',
  'USB on this computer — {device}': 'USB an diesem Computer – {device}',
  'Wired — {device}': 'Kabel – {device}',
  'Radio — listening on {v}': 'Funk – lauscht auf {v}',
  'Nothing is listening for the drone. Use Connect in the top bar, or pick a port below.':
    'Derzeit lauscht nichts auf die Drohne. Oben in der Leiste Verbinden benutzen oder unten einen Port wählen.',
  'Relayed by this browser. Closing the tab or unplugging the cable puts the backend back on the radio.':
    'Wird von diesem Browser weitergeleitet. Wird der Tab geschlossen oder das Kabel gezogen, geht das Backend zurück auf Funk.',
  '{baud} baud. The radio comes back the moment you disconnect, and whenever the backend restarts.':
    '{baud} Baud. Der Funk kommt zurück, sobald getrennt wird, und bei jedem Neustart des Backends.',
  'The drone is sending from {drone_addr}.': 'Die Drohne sendet von {drone_addr}.',
  'Nothing has arrived yet. The drone appears here on its own once it starts sending.':
    'Noch nichts angekommen. Die Drohne erscheint hier von selbst, sobald sie sendet.',
  'The radio needs nothing: it is how the backend starts and what it returns to. Connect a wire when you want speed — a parameter table that takes twenty seconds over ELRS takes about one over USB — or when the aircraft is on the bench with no radio link at all.':
    'Der Funk braucht nichts: damit startet das Backend, und dorthin kehrt es zurück. Ein Kabel lohnt sich für die Geschwindigkeit – eine Parametertabelle, die über ELRS zwanzig Sekunden braucht, dauert über USB etwa eine – oder wenn das Fluggerät ganz ohne Funkverbindung auf der Werkbank steht.',
  'Serial port': 'Serieller Port',
  'Ports on the machine running the backend, not this browser.':
    'Ports am Computer des Backends, nicht an dem dieses Browsers.',
  'No serial ports found. Plug the flight controller in and rescan.':
    'Keine seriellen Ports gefunden. Flugcontroller einstecken und neu suchen.',
  'The flight controller\'s USB port appears here as soon as it is plugged in — on macOS as <code>cu.usbmodem…</code>, on Linux as <code>ttyACM0</code>, on Windows as a <code>COM</code> port.':
    'Der USB-Port des Flugcontrollers erscheint hier, sobald er eingesteckt ist – unter macOS als <code>cu.usbmodem…</code>, unter Linux als <code>ttyACM0</code>, unter Windows als <code>COM</code>-Port.',
  'These are the <b>backend\'s</b> ports. If you are looking at this dashboard from a tablet while the backend runs on a laptop, it is the laptop that needs the cable.':
    'Das sind die Ports des <b>Backends</b>. Wird dieses Dashboard auf einem Tablet angesehen, während das Backend auf einem Laptop läuft, gehört das Kabel an den Laptop.',
  'Other — type the path': 'Anderer – Pfad eingeben',
  'Path': 'Pfad',
  'Anything the backend can open. On Linux prefer a /dev/serial/by-id name: it stays the same when the cable is replugged, where ttyACM0 does not.':
    'Alles, was das Backend öffnen kann. Unter Linux besser einen Namen aus /dev/serial/by-id nehmen: Er bleibt beim Neueinstecken gleich, ttyACM0 nicht.',
  'The scan above only shows what the system advertises as a serial port, and that is not everything: <code>/dev/serial/by-id/*</code> symlinks, ports behind unusual drivers and virtual ports are all perfectly usable and none of them appear.':
    'Die Suche oben zeigt nur, was das System als seriellen Port meldet, und das ist nicht alles: Symlinks unter <code>/dev/serial/by-id/*</code>, Ports mit ungewöhnlichen Treibern und virtuelle Ports sind brauchbar, erscheinen aber nicht.',
  'Whatever is typed here is simply opened. If it is not a serial port, the error says so.':
    'Was hier eingegeben wird, wird einfach geöffnet. Ist es kein serieller Port, sagt das die Fehlermeldung.',
  'A flight controller\'s USB socket is a <b>CDC-ACM</b> device — a serial port emulated over USB. There is no UART behind it to configure, so the number is handed over and ignored; the link runs at USB speed whatever it says.':
    'Die USB-Buchse eines Flugcontrollers ist ein <b>CDC-ACM</b>-Gerät – ein über USB nachgebildeter serieller Port. Dahinter steckt kein UART, der einzustellen wäre: Die Zahl wird übergeben und ignoriert, die Verbindung läuft immer mit USB-Geschwindigkeit.',
  'It is real on a USB-to-serial adapter wired to one of the board\'s own UARTs. There it has to match that port\'s <code>SERIALn_BAUD</code>, and 921600 is the fastest ArduPilot offers as standard.':
    'Wichtig ist sie bei einem USB-Seriell-Adapter an einem UART des Boards. Dort muss sie zum <code>SERIALn_BAUD</code> dieses Ports passen; 921600 ist das Schnellste, was ArduPilot standardmäßig anbietet.',
  '{b} — default': '{b} – Standard',
  'Plugged in over USB{v}': 'Über USB angeschlossen{v}',
  ', reported by {manufacturer}': ', gemeldet von {manufacturer}',
  '. The baud rate above will be ignored.': '. Die Baudrate oben wird ignoriert.',
  'Not a USB device, so this is a UART behind an adapter — the baud rate matters here.':
    'Kein USB-Gerät, also ein UART hinter einem Adapter – hier ist die Baudrate wichtig.',
  'This port is also <mono>{stable}</mono>, which is the name that survives replugging.':
    'Dieser Port heißt auch <mono>{stable}</mono>; dieser Name bleibt beim Neueinstecken gleich.',
  'Disconnect, back to the radio': 'Trennen, zurück auf Funk',
  'Connect over the wire': 'Über das Kabel verbinden',
  'Connect to the radio': 'Mit dem Funk verbinden',

  // ── setup/LlmConfigPanel
  'Language model': 'Sprachmodell',
  'Save': 'Speichern',
  'OpenAI-compatible address up to /v1 (Ollama: http://localhost:11434/v1)':
    'OpenAI-kompatible Adresse bis /v1 (Ollama: http://localhost:11434/v1)',
  'e.g. gpt-oss:20b, qwen3:8b': 'z. B. gpt-oss:20b, qwen3:8b',
  'API key': 'API-Schlüssel',
  'A key is stored; leave empty to keep it':
    'Ein Schlüssel ist gespeichert; leer lassen, um ihn zu behalten',
  'Only for servers that need one': 'Nur für Server, die einen brauchen',
  'Timeout (s)': 'Zeitlimit (s)',
  'Max tokens': 'Max. Tokens',
  'Thinking off (--no-think)': 'Denken aus (--no-think)',
  'JSON mode': 'JSON-Modus',
  'Test connection': 'Verbindung testen',
  'Connected · list {list_ms} ms · answer {chat_ms} ms':
    'Verbunden · Liste {list_ms} ms · Antwort {chat_ms} ms',
  'Models on the server (click to use):': 'Modelle auf dem Server (zum Verwenden klicken):',

  // ── setup/MissionSettingsPanel
  '0.2 to 3.0 m, or empty for the default': '0.2 bis 3.0 m, oder leer für den Standardwert',
  'A whole number, 0 or more, or empty for the default':
    'Eine ganze Zahl ab 0, oder leer für den Standardwert',
  '0 or more, or empty for the default': '0 oder mehr, oder leer für den Standardwert',
  'Not saved: check the approach step fields':
    'Nicht gespeichert: Felder der Annäherungsschritte prüfen',
  'Not saved: {message}': 'Nicht gespeichert: {message}',
  'Flight stack & mission': 'Flug-Stack & Mission',
  'Checking for drone_agent…': 'Suche drone_agent…',
  'Drone': 'Drohne',
  'none selected': 'keine gewählt',
  '(none)': '(keine)',
  'set in Drones above': 'oben unter Drohnen eingestellt',
  'drone_agent folder': 'drone_agent-Ordner',
  'The folder with run_mission.py (e.g. ~/Dev/RemoteFly)':
    'Der Ordner mit run_mission.py (z. B. ~/Dev/RemoteFly)',
  'Python for run_mission.py': 'Python für run_mission.py',
  'Using {path} ({how}). Leave empty for auto: a .venv next to the stack.':
    'Verwendet {path} ({how}). Leer lassen für automatisch: ein .venv neben dem Stack.',
  'Leave empty for auto': 'Leer lassen für automatisch',
  'auto': 'automatisch',
  'Check': 'Prüfen',
  'ready to fly with the detector': 'bereit zum Fliegen mit dem Detektor',
  'can fly, but cannot load the detector': 'kann fliegen, aber den Detektor nicht laden',
  'missing packages': 'Pakete fehlen',
  'Perception': 'Objekterkennung',
  'YOLOE (camera on)': 'YOLOE (Kamera an)',
  'Off (no detection plans)': 'Aus (keine Pläne mit Erkennung)',
  'Camera for the detector': 'Kamera für den Detektor',
  'Shared keeps the live feed on screen during the mission':
    'Geteilt bleibt das Live-Bild während der Mission auf dem Bildschirm',
  'Shared from the dashboard': 'Vom Dashboard geteilt',
  'Hand the device to the mission': 'Gerät an die Mission übergeben',
  'Detector device (--device)': 'Gerät für den Detektor (--device)',
  'CPU (default)': 'CPU (Standard)',
  'Always look for (--classes)': 'Immer suchen nach (--classes)',
  'Obstacles for move, and targets like anything else':
    'Hindernisse für Bewegungen, und Ziele wie alles andere',
  'drone_agent {v} plans only for these; from 0.42 a plan can name any object':
    'drone_agent {v} plant nur für diese; ab 0.42 kann ein Plan jedes Objekt nennen',
  'A plan may look for': 'Ein Plan darf suchen nach',
  'These, and any object the instruction names':
    'Diesen und jedem Objekt, das die Anweisung nennt',
  'Nothing else (--only-classes, as before 0.42)': 'Nichts anderem (--only-classes, wie vor 0.42)',
  'Nothing else: this drone_agent is older than 0.42':
    'Nichts anderem: dieser drone_agent ist älter als 0.42',
  'Any object': 'Jedem Objekt',
  'Only the classes above': 'Nur den Klassen oben',
  'Target class (--target-class)': 'Zielklasse (--target-class)',
  'Target height (m)': 'Zielhöhe (m)',
  'Approach steps': 'Annäherungsschritte',
  'The drone flies to a target in steps and stops after each one to measure how far it still is. A bigger step is not faster, it only stops less often. A step that is about to end too close is stopped in flight. A step size or a number of steps in the instruction wins over these. Empty: drone_agent\'s own values, shown in grey.':
    'Die Drohne fliegt in Schritten auf ein Ziel zu und hält nach jedem an, um die verbleibende Entfernung zu messen. Ein größerer Schritt ist nicht schneller, sie hält nur seltener an. Ein Schritt, der zu nah enden würde, wird im Flug angehalten. Eine Schrittweite oder Schrittzahl in der Anweisung hat Vorrang. Leer: die eigenen Werte von drone_agent, grau angezeigt.',
  'Needs drone_agent 0.43 or later; {version} flies with its own values':
    'Braucht drone_agent 0.43 oder neuer; {version} fliegt mit eigenen Werten',
  'Longest step (m)': 'Längster Schritt (m)',
  'Bigger is not faster: it stops to measure less often':
    'Größer ist nicht schneller: es wird nur seltener gemessen',
  'Most steps': 'Höchstzahl Schritte',
  '0 = no limit': '0 = unbegrenzt',
  'Most travel, all steps (m)': 'Längster Weg, alle Schritte (m)',
  '0 = no limit, the geofence still applies': '0 = unbegrenzt, der Geofence gilt trotzdem',
  'Extra run_mission arguments': 'Zusätzliche Argumente für run_mission',
  'Parameter descriptions': 'Parameterbeschreibungen',
  'Params shows every parameter the flight controller reports. Point this at the apm.pdef.xml that came with the firmware and each one gets the firmware\'s own description, unit, range and options; left empty, the built-in descriptions cover the parameters this aircraft is tuned on. Nothing is downloaded.':
    'Parameter zeigt jeden Parameter, den der Flugcontroller meldet. Mit dem Pfad zur apm.pdef.xml der Firmware bekommt jeder die Beschreibung, Einheit, den Bereich und die Optionen der Firmware (auf Englisch); leer gelassen, decken die eingebauten Beschreibungen die Parameter ab, auf die dieses Fluggerät abgestimmt ist. Nichts wird heruntergeladen.',
  'Path to apm.pdef.xml, or empty for the built-in descriptions':
    'Pfad zur apm.pdef.xml, oder leer für die eingebauten Beschreibungen',
  '(built-in)': '(eingebaut)',
  'MAVLink listen address': 'MAVLink-Empfangsadresse',
  'Where the ELRS backpack sends (UDP)': 'Wohin der ELRS-Backpack sendet (UDP)',
  'Mission relay port': 'Relay-Port der Mission',
  'run_mission.py connects to udpin:127.0.0.1:PORT':
    'run_mission.py verbindet sich mit udpin:127.0.0.1:PORT',
  'Ask the FC for telemetry when idle (low rates)':
    'FC im Leerlauf nach Telemetrie fragen (niedrige Raten)',
  'The listen address takes effect after restarting the backend.':
    'Die Empfangsadresse gilt erst nach einem Neustart des Backends.',

  // ── setup/VoiceSettingsPanel
  'Voice instructions': 'Sprachanweisungen',
  'Active engine: <b>{v}</b>{v2}. Spoken text only fills the instruction box; you still press Plan and Approve.':
    'Aktive Engine: <b>{v}</b>{v2}. Gesprochener Text füllt nur das Anweisungsfeld; Planen und Freigeben bleiben Handarbeit.',
  ' (on the backend: {v})': ' (im Backend: {v})',
  ' (none on the backend: the browser is used)': ' (keine im Backend: der Browser wird benutzt)',
  'Engine': 'Engine',
  'Auto': 'Automatisch',
  'faster-whisper (local, backend)': 'faster-whisper (lokal, Backend)',
  'OpenAI-compatible STT server': 'OpenAI-kompatibler STT-Server',
  'Browser': 'Browser',
  'Whisper model': 'Whisper-Modell',
  'STT server address': 'Adresse des STT-Servers',
  '…/v1 with /audio/transcriptions, e.g. a local whisper server':
    '…/v1 mit /audio/transcriptions, z. B. ein lokaler Whisper-Server',
  'STT model': 'STT-Modell',
  'Language': 'Sprache',

  // ── config/FrameDiagram
  'no layout': 'keine Anordnung',
  'frame class {frameClass} type {frameType}': 'Rahmenklasse {frameClass}, Typ {frameType}',
  'motor {m}': 'Motor {m}',
  'CW': 'CW',
  'CCW': 'CCW',

  // ── config/frames
  'Plus, reversed': 'Plus, umgekehrt',
  'Clockwise X': 'Im Uhrzeigersinn X',
  'I (sideways H)': 'I (H quer)',
  'Plus, no yaw torque': 'Plus, ohne Giermoment',
  'X, no yaw torque': 'X, ohne Giermoment',
  'BetaFlight X, reversed': 'BetaFlight X, umgekehrt',
  'X8 co-rotating': 'X8 gleichläufig',
  'X8 co-rotating, CW order': 'X8 gleichläufig, CW-Reihenfolge',

  // ── config/motors
  'step {seq} could not be used': 'Schritt {seq} war nicht verwendbar',
  'motor {clicked} was picked twice': 'Motor {clicked} wurde zweimal gewählt',
  'no output found for motor {v}': 'kein Ausgang gefunden für Motor {v}',

  // ── config/ParamField
  '<mono>{spellings}</mono> — not on this firmware':
    '<mono>{spellings}</mono> – nicht in dieser Firmware',
  'was <mono>{v}</mono>': 'war <mono>{v}</mono>',
  'needs a reboot': 'braucht einen Neustart',
  'Bit {n}': 'Bit {n}',

  // ── config/QuadPose
  'Level, right way up': 'Waagerecht, richtig herum',
  'On its left side': 'Auf der linken Seite',
  'On its right side': 'Auf der rechten Seite',
  'Nose down': 'Nase nach unten',
  'Nose up': 'Nase nach oben',
  'Upside down, on its back': 'Kopfüber, auf dem Rücken',
  'Flat on the bench, camera facing away from you, props clear of the edge.':
    'Flach auf die Werkbank, Kamera von dir weg, Propeller frei über der Kante.',
  'Lay it on its left-hand arms, nose still pointing the same way.':
    'Auf die linken Arme legen, die Nase zeigt weiter in dieselbe Richtung.',
  'Lay it on its right-hand arms, nose still pointing the same way.':
    'Auf die rechten Arme legen, die Nase zeigt weiter in dieselbe Richtung.',
  'Stand it on the camera end, tail straight up.':
    'Auf das Kameraende stellen, Heck senkrecht nach oben.',
  'Stand it on the tail end, camera straight up.':
    'Auf das Heck stellen, Kamera senkrecht nach oben.',
  'Turn it fully over so it rests on the tops of its motors.':
    'Ganz umdrehen, sodass sie oben auf ihren Motoren liegt.',

  // ── config/SensorTrace
  'waiting for readings…': 'warte auf Messwerte…',
  '{label} trace': 'Verlauf {label}',

  // ── config/useSensors
  'Sensor readings: {message}': 'Sensorwerte: {message}',

  // ── logs/FcLogList
  'no time recorded': 'keine Zeit aufgezeichnet',
  'about {v} s': 'etwa {v} s',
  'about {v} min': 'etwa {v} min',
  'about {v} hours': 'etwa {v} Stunden',
  'A mission is flying on this link.': 'Eine Mission fliegt über diese Verbindung.',
  'Logs on the flight controller': 'Logs auf dem Flugcontroller',
  'Refresh': 'Aktualisieren',
  'Read the list': 'Liste lesen',
  'Erase all {length}?': 'Alle {length} löschen?',
  'Erase all': 'Alle löschen',
  'These are the flight controller\'s own <mono>.bin</mono> logs — the IMU, estimator and vibration data the ground-station log does not carry, and what the analysis tools read.':
    'Das sind die <mono>.bin</mono>-Logs des Flugcontrollers selbst – mit den IMU-, Schätzer- und Vibrationsdaten, die das Log der Bodenstation nicht enthält und die die Analysewerkzeuge lesen.',
  'They come down the same radio the drone flies on, 90 bytes at a time. Expect {v} per megabyte: for a whole flight, the SD card is faster. Short logs are fine over the air.':
    'Sie kommen über denselben Funk, über den die Drohne fliegt, 90 Bytes auf einmal. Pro Megabyte mit {v} rechnen: Für einen ganzen Flug ist die SD-Karte schneller. Kurze Logs gehen gut über Funk.',
  'The flight controller listed none.': 'Der Flugcontroller hat keine gelistet.',
  '{length} {length#log/logs}': '{length} {length#Log/Logs}',
  'measured {rate_text}': 'gemessen {rate_text}',
  'roughly 1 kB/s on this radio': 'etwa 1 kB/s über diesen Funk',
  'fetched': 'geholt',
  'Stop': 'Stopp',
  'Again': 'Erneut',
  'Fetch': 'Holen',
  'A stopped transfer keeps what arrived: fetching the same log again carries on from the gaps rather than starting over.':
    'Eine gestoppte Übertragung behält, was angekommen ist: Dasselbe Log erneut zu holen füllt die Lücken, statt von vorn zu beginnen.',

  // ── logs/LogTransfer
  'Transfer': 'Übertragung',
  'Nothing is being fetched.': 'Es wird nichts geholt.',
  'Log {log_id}': 'Log {log_id}',
  'Rate': 'Rate',
  'of <mono>{size_text}</mono>{v}': 'von <mono>{size_text}</mono>{v}',
  ' · {v} left': ' · noch {v}',

  // ── logs/SavedLogs
  'Fetched logs': 'Geholte Logs',
  'None yet.': 'Noch keine.',
  'On the backend in <mono>{dir}</mono>': 'Im Backend unter <mono>{dir}</mono>',

  // ── params/ParamFiles
  '{count} parameter descriptions from ArduPilot.':
    '{count} Parameterbeschreibungen von ArduPilot.',
  'Could not get the descriptions: {message}':
    'Beschreibungen konnten nicht geladen werden: {message}',
  '{length} {length#difference/differences} from {from} staged. Nothing is written until you confirm.':
    '{length} {length#Unterschied/Unterschiede} aus {from} vorgemerkt. Geschrieben wird erst nach der Bestätigung.',
  '{from} matches the drone: nothing to change.':
    '{from} stimmt mit der Drohne überein: nichts zu ändern.',
  'Parameter files': 'Parameterdateien',
  'Save all to a file': 'Alle in eine Datei speichern',
  'Compare a file…': 'Datei vergleichen…',
  'Get descriptions': 'Beschreibungen laden',
  '{described} of {count} parameters described{v}':
    '{described} von {count} Parametern beschrieben{v}',
  ' · from ArduPilot': ' · von ArduPilot',
  ' · Get descriptions downloads ArduPilot’s own, for all of them':
    ' · „Beschreibungen laden“ holt die von ArduPilot für alle (englisch)',
  '<b>{from}</b>: {read} read, {length} different, {unchanged} already matching{v}':
    '<b>{from}</b>: {read} gelesen, {length} abweichend, {unchanged} bereits gleich{v}',
  ', {length} not on this flight controller': ', {length} nicht auf diesem Flugcontroller',
  '…and {v} more, all staged below': '…und {v} weitere, alle unten vorgemerkt',
  'Not on this flight controller, so skipped: <mono>{v}</mono>{v2}':
    'Nicht auf diesem Flugcontroller, daher übersprungen: <mono>{v}</mono>{v2}',
  'Lines that are not a parameter: <mono>{v}</mono>':
    'Zeilen, die kein Parameter sind: <mono>{v}</mono>',
  'Automatic backups': 'Automatische Sicherungen',
  'Every write saves the whole table first. To undo one, compare its backup and write the differences back.':
    'Vor jedem Schreiben wird die ganze Tabelle gesichert. Zum Rückgängigmachen die Sicherung vergleichen und die Unterschiede zurückschreiben.',
  'No backups yet: nothing has been written from here.':
    'Noch keine Sicherungen: von hier wurde noch nichts geschrieben.',
  'Compare': 'Vergleichen',
  'In <mono>{dir}</mono>': 'Unter <mono>{dir}</mono>',

  // ── params/ParamGroups
  'Groups': 'Gruppen',
  'All parameters': 'Alle Parameter',
  'Changed, not written': 'Geändert, nicht geschrieben',

  // ── params/paramlib
  'not a number': 'keine Zahl',
  '{v} takes whole numbers': '{v} nimmt nur ganze Zahlen',
  'this parameter': 'dieser Parameter',
  'outside the documented {v} to {v2}': 'außerhalb des dokumentierten Bereichs {v} bis {v2}',
  '{v} — not in the list': '{v} – nicht in der Liste',

  // ── params/ParamRow
  'What {name} does': 'Was {name} bewirkt',
  '{name}: no description': '{name}: keine Beschreibung',
  'reboot': 'Neustart',
  ', takes effect after a reboot': ', wirkt erst nach einem Neustart',
  'back to {v}': 'zurück auf {v}',
  '{name} bits': 'Bits von {name}',
  'Bit {bit}': 'Bit {bit}',
  'No description for this one. ArduPilot publishes one for every parameter — Parameter files › Get descriptions brings them in.':
    'Keine Beschreibung vorhanden. ArduPilot veröffentlicht für jeden Parameter eine – Parameterdateien › Beschreibungen laden holt sie.',
  'on the drone': 'auf der Drohne',
  'type': 'Typ',
  'documented range': 'dokumentierter Bereich',
  'group': 'Gruppe',
  'index': 'Index',
  'after writing': 'nach dem Schreiben',
  'reboot the flight controller': 'Flugcontroller neu starten',
  'note': 'Hinweis',
  'read-only in the firmware': 'in der Firmware schreibgeschützt',
  'ArduPilot\'s documentation for this parameter': 'ArduPilots Dokumentation zu diesem Parameter',

  // ── params/ParamsStatus
  'NOT READ': 'NICHT GELESEN',
  'Re-read': 'Neu lesen',
  'Read': 'Lesen',
  'Table': 'Tabelle',
  'of <mono>{count}</mono>': 'von <mono>{count}</mono>',
  'parameters{v}{v2}': 'Parameter{v}{v2}',
  ' · read at {v}': ' · gelesen um {v}',
  ' · some never arrived; read again to fill them in':
    ' · einige kamen nie an; erneut lesen, um sie zu ergänzen',
  'A mission is flying on this link. Parameters are read and written between flights.':
    'Eine Mission fliegt über diese Verbindung. Parameter werden zwischen den Flügen gelesen und geschrieben.',

  // ── params/NoTable
  'The parameters are loaded by themselves as soon as a drone is connected.':
    'Die Parameter werden von selbst geladen, sobald eine Drohne verbunden ist.',
  'The parameters are being loaded from the drone.': 'Die Parameter werden von der Drohne geladen.',
  'The drone is armed. Its parameters are loaded as soon as it is disarmed.':
    'Die Drohne ist scharf. Ihre Parameter werden geladen, sobald sie unscharf ist.',
  'The parameters could not be loaded: {why}': 'Die Parameter ließen sich nicht laden: {why}',
  'The parameters have not been loaded.': 'Die Parameter wurden nicht geladen.',
  'Read from the drone': 'Von der Drohne lesen',

  // ── params/ParamTable
  'Parameters': 'Parameter',
  'name or description': 'Name oder Beschreibung',
  'Search parameters': 'Parameter durchsuchen',
  'Clear the search': 'Suche leeren',
  '{total} parameters': '{total} Parameter',
  '{length} of {total}': '{length} von {total}',
  ' · showing {length}, narrow the search': ' · {length} angezeigt, Suche eingrenzen',
  'Nothing here matches': 'Nichts gefunden für',

  // ── params/PendingBar
  '<b>{n}</b> {n#change/changes} ready': '<b>{n}</b> {n#Änderung/Änderungen} bereit',
  ' · the whole table is saved to a backup file first':
    ' · vorher wird die ganze Tabelle in eine Sicherungsdatei gespeichert',
  ' · nothing has been sent to the drone': ' · es wurde noch nichts an die Drohne gesendet',
  ' · {length} {length#needs/need} a reboot':
    ' · {length} {length#braucht/brauchen} einen Neustart',
  ' · {length} outside the documented range': ' · {length} außerhalb des dokumentierten Bereichs',
  'Discard': 'Verwerfen',
  'Write {n} to the drone': '{n} auf die Drohne schreiben',
  'Review {n} {n#change/changes}': '{n} {n#Änderung/Änderungen} prüfen',

  // ── params/StaleBanner
  'The parameter list is out of date.': 'Die Parameterliste ist veraltet.',
  'Read it again so the values and the list of parameters both match the flight controller.':
    'Erneut lesen, damit Werte und Liste wieder zum Flugcontroller passen.',
  'The list is loaded again as soon as the drone is connected.':
    'Die Liste wird neu geladen, sobald die Drohne verbunden ist.',
  'The list is loaded again as soon as the drone is disarmed.':
    'Die Liste wird neu geladen, sobald die Drohne unscharf ist.',
  'The list is being loaded again.': 'Die Liste wird neu geladen.',
  'The aircraft has a different set of parameters than the one on screen.':
    'Das Fluggerät hat andere Parameter als die auf dem Bildschirm.',

  // ── config/sections/AccelSection
  'Calibration: {message}': 'Kalibrierung: {message}',
  'No link to the drone.': 'Keine Verbindung zur Drohne.',
  'The drone is armed — disarm before calibrating.':
    'Die Drohne ist scharf – vor dem Kalibrieren entschärfen.',
  'Board orientation': 'Einbaulage des Boards',
  'How the flight controller is mounted in the frame. Every attitude the drone reports is turned by this, so a wrong value makes the accelerometer calibration, the compass and the EKF wrong together — and it is the one setting a finished drone gives no way to check by eye.':
    'Wie der Flugcontroller im Rahmen sitzt. Jede Fluglage, die die Drohne meldet, wird danach gedreht; ein falscher Wert verfälscht Beschleunigungssensor-Kalibrierung, Kompass und EKF gemeinsam – und es ist die eine Einstellung, die man an einer fertigen Drohne nicht mit dem Auge prüfen kann.',
  'Takes effect after a reboot.': 'Wirkt erst nach einem Neustart.',
  'Calibrate': 'Kalibrieren',
  'On the bench, propellers off, nothing touching the drone.<b> Level</b> trims the attitude where the drone stands now — a minute\'s work after moving the flight controller.<b> Accelerometer</b> measures all three axes through six positions, and is the one to run on a new build.':
    'Auf der Werkbank, Propeller ab, nichts berührt die Drohne.<b> Waagerecht</b> richtet die Fluglage dort aus, wo die Drohne gerade steht – eine Minute Arbeit nach dem Versetzen des Flugcontrollers.<b> Beschleunigungssensor</b> misst alle drei Achsen in sechs Lagen und gehört zu jedem Neubau.',
  'Level': 'Waagerecht',
  'Calibrate level': 'Waagerechte kalibrieren',
  'Calibrate accelerometer': 'Beschleunigungssensor kalibrieren',
  'Inertial sensors': 'Inertialsensoren',
  '{v}Live readings, asked for only while this page is open. On a still bench the accelerometer should sit at about −9.8 m/s² on one axis and near zero on the other two, and all three gyro traces should sit on the line.':
    '{v}Live-Werte, nur angefordert, solange diese Seite offen ist. Auf ruhiger Werkbank sollte der Beschleunigungssensor auf einer Achse bei etwa −9.8 m/s² und auf den anderen beiden nahe null liegen; alle drei Gyroskop-Kurven sollten auf der Linie liegen.',
  '{length} {length#IMU/IMUs} reporting. ': '{length} {length#IMU meldet/IMUs melden} sich. ',
  'Asking the flight controller for live sensor readings…':
    'Fordere Live-Sensorwerte vom Flugcontroller an…',
  'IMUs': 'IMUs',
  'IMU {v}': 'IMU {v}',
  'Gyroscope': 'Gyroskop',
  'Used by the EKF': 'Vom EKF benutzt',
  'Calibrated': 'Kalibriert',
  'not yet': 'noch nicht',
  'At temperature': 'Bei Temperatur',
  'Offsets': 'Offsets',
  'Scale': 'Skalierung',
  'Level calibration saved': 'Waagerecht-Kalibrierung gespeichert',
  'Level calibration failed': 'Waagerecht-Kalibrierung fehlgeschlagen',
  'Levelling…': 'Richte waagerecht aus…',
  'Hold the drone still and level.': 'Drohne ruhig und waagerecht halten.',
  'Calibration saved': 'Kalibrierung gespeichert',
  'All six positions accepted.': 'Alle sechs Lagen angenommen.',
  'Calibration failed': 'Kalibrierung fehlgeschlagen',
  'Start again, and keep the drone still in each position until it has been accepted.':
    'Von vorn beginnen und die Drohne in jeder Lage ruhig halten, bis sie angenommen ist.',
  'Waiting for the flight controller…': 'Warte auf den Flugcontroller…',
  'The board will ask for the first position in a moment.':
    'Das Board fragt gleich nach der ersten Lage.',
  'Hold it still, then confirm. Nothing is measured until you do.':
    'Ruhig halten, dann bestätigen. Vorher wird nichts gemessen.',
  'It is in position': 'Sie ist in Position',
  'Board orientation staged as {label}. Write it with the bar at the bottom, then reboot.':
    'Einbaulage als {label} vorgemerkt. Mit der Leiste unten schreiben, dann neu starten.',
  'Not sure which?': 'Nicht sicher, welche?',
  'Measure it': 'Messen',
  'Currently {v}. Hold the drone in two or three attitudes and the readings will say which one it is really in.':
    'Aktuell: {v}. Die Drohne in zwei oder drei Lagen halten, dann zeigen die Messwerte die tatsächliche.',
  'Hold the drone {hint}, and keep it still.': 'Die Drohne {hint} halten und nicht bewegen.',
  'Waiting for readings…': 'Warte auf Messwerte…',
  'Steady — take the reading.': 'Ruhig – jetzt messen.',
  'Still moving. Rest it on the bench if you can.':
    'Noch in Bewegung. Wenn möglich auf der Werkbank ablegen.',
  'Take reading {v} of {length}': 'Messung {v} von {length} aufnehmen',
  'No orientation fits': 'Keine Einbaulage passt',
  'Another attitude': 'Weitere Lage',
  'Already correct': 'Bereits richtig',
  'Measured': 'Gemessen',
  '{v} Fits to within {v2}°.': '{v} Passt auf {v2}° genau.',
  'The readings match AHRS_ORIENTATION as it is set — nothing to change.':
    'Die Messwerte stimmen mit dem eingestellten AHRS_ORIENTATION überein – nichts zu ändern.',
  'AHRS_ORIENTATION says {v}; the readings say otherwise.':
    'AHRS_ORIENTATION steht auf {v}; die Messwerte sagen etwas anderes.',
  'Use {label}': '{label} verwenden',
  'Leave it': 'So lassen',

  // ── config/sections/CompassSection
  'turn a full circle, holding it flat': 'flach halten und einmal ganz herum drehen',
  'point the nose at the floor, turn a full circle':
    'Nase zum Boden richten und einmal ganz herum drehen',
  'On its side': 'Auf der Seite',
  'rest it on one side, turn a full circle': 'auf eine Seite legen und einmal ganz herum drehen',
  'Upside down': 'Kopfüber',
  'turn it over and circle once more': 'umdrehen und noch einmal ganz herum',
  'Compass calibration: {message}': 'Kompasskalibrierung: {message}',
  'Offsets saved. Reboot the flight controller to use them.':
    'Offsets gespeichert. Flugcontroller neu starten, um sie zu verwenden.',
  'Calibrate compasses': 'Kompasse kalibrieren',
  'Turn the drone through as much of a sphere as you can manage while this runs: a full circle held level, then nose down, then on one side, then upside down. Keep it clear of steel benches, speakers, phones and the battery lead — the board is measuring the whole magnetic field it sits in, wiring included.':
    'Die Drohne währenddessen durch möglichst viele Richtungen einer Kugel drehen: einmal ganz herum waagerecht, dann mit der Nase nach unten, dann auf einer Seite, dann kopfüber. Abstand halten zu Stahltischen, Lautsprechern, Handys und dem Akkukabel – das Board misst das gesamte Magnetfeld um sich herum, samt Verkabelung.',
  'Start compass calibration': 'Kompasskalibrierung starten',
  'Save the offsets': 'Offsets speichern',
  'Compasses': 'Kompasse',
  '{v}Live field readings, asked for only while this page is open. Turning the drone should move all three traces smoothly; a step or a spike that happens when something near the drone is switched on is interference, and no calibration will fix it.':
    '{v}Live-Feldwerte, nur angefordert, solange diese Seite offen ist. Beim Drehen der Drohne sollten sich alle drei Kurven gleichmäßig bewegen; ein Sprung oder eine Spitze beim Einschalten von etwas in der Nähe ist eine Störung, und die behebt keine Kalibrierung.',
  '{length} {length#compass/compasses} reporting. ':
    '{length} {length#Kompass meldet/Kompasse melden} sich. ',
  'Asking the flight controller for live compass readings…':
    'Fordere Live-Kompasswerte vom Flugcontroller an…',
  'Compass {v}': 'Kompass {v}',
  'Magnetic field': 'Magnetfeld',
  'Compass settings': 'Kompasseinstellungen',
  'Use compass 1': 'Kompass 1 verwenden',
  'Use compass 2': 'Kompass 2 verwenden',
  'Use compass 3': 'Kompass 3 verwenden',
  'Auto-fix orientation': 'Ausrichtung automatisch korrigieren',
  'Lets a calibration correct an externally mounted compass that is rotated.':
    'Erlaubt einer Kalibrierung, einen extern verbauten, verdrehten Kompass zu korrigieren.',
  'Largest allowed offset': 'Größter erlaubter Offset',
  'A calibration that needs offsets bigger than this is refused rather than saved.':
    'Eine Kalibrierung, die größere Offsets braucht, wird abgelehnt statt gespeichert.',
  'In-flight learning': 'Lernen im Flug',
  'Calibration finished': 'Kalibrierung abgeschlossen',
  'Calibration stopped': 'Kalibrierung gestoppt',
  'Calibrating — {pct}%': 'Kalibriere – {pct}%',
  'Progress': 'Fortschritt',
  'Fitness': 'Güte',
  'Fitness under about 15 is good; over 30 usually means something magnetic or current-carrying is too close to the sensor, and no amount of turning will fix that.':
    'Eine Güte unter etwa 15 ist gut; über 30 heißt meist, dass etwas Magnetisches oder Stromführendes zu nah am Sensor ist, und daran ändert kein Drehen etwas.',
  'waiting to start': 'wartet auf Start',
  'collecting': 'sammelt Daten',
  'refining': 'verfeinert',
  'wrong orientation': 'falsche Ausrichtung',
  'field out of range': 'Feld außerhalb des Bereichs',
  'Mounting': 'Einbau',
  'external': 'extern',
  'on the board': 'auf dem Board',
  'Field strength': 'Feldstärke',

  // ── config/sections/EkfSection
  'None': 'Keine',
  'Beacon': 'Funkbake',
  'GPS with compass fallback': 'GPS, ersatzweise Kompass',
  'Horizontal position': 'Horizontale Position',
  'Horizontal velocity': 'Horizontale Geschwindigkeit',
  'Vertical velocity': 'Vertikale Geschwindigkeit',
  'Estimator sources': 'Quellen des Schätzers',
  'Where EKF3 takes each piece of its estimate from. Source set 1 is what the aircraft flies on; sets 2 and 3 are alternatives an RC switch can select mid-flight. Indoors this aircraft flies set 1 on optical flow and the rangefinder, with no GPS at all.':
    'Woher EKF3 die einzelnen Teile seiner Schätzung nimmt. Mit Quellensatz 1 fliegt das Fluggerät normalerweise; die Sätze 2 und 3 sind Alternativen, auf die ein RC-Schalter im Flug umschalten kann. In Innenräumen fliegt dieses Fluggerät mit Satz 1 auf optischem Fluss und Entfernungssensor, ganz ohne GPS.',
  'Estimator options': 'Optionen des Schätzers',
  'Estimator': 'Schätzer',
  'EKF3 enabled': 'EKF3 aktiviert',
  'IMUs used': 'Benutzte IMUs',
  'Optical flow used for': 'Optischer Fluss benutzt für',
  'Rangefinder as height below': 'Entfernungssensor als Höhe unterhalb von',
  'Accel bias learning rate': 'Lernrate Beschleunigungs-Bias',
  'How fast the estimator may learn that an accelerometer reads light. Too slow and vibration is integrated as real motion.':
    'Wie schnell der Schätzer lernen darf, dass ein Beschleunigungssensor zu wenig anzeigt. Zu langsam, und Vibration wird als echte Bewegung integriert.',
  'Source options': 'Quellenoptionen',
  'Fuse all velocities': 'Alle Geschwindigkeiten fusionieren',
  'GPS checks before use': 'GPS-Prüfungen vor der Nutzung',
  'All bits clear means fly without GPS, which is the indoor configuration.':
    'Alle Bits aus heißt Fliegen ohne GPS, die Einstellung für Innenräume.',
  'Noise and gates': 'Rauschen und Gates',
  'How much the estimator trusts each measurement, and how far from its own prediction a reading may sit before it is thrown away.':
    'Wie sehr der Schätzer jeder Messung vertraut und wie weit ein Wert von seiner Vorhersage abweichen darf, bevor er verworfen wird.',
  'Flow noise': 'Rauschen Fluss',
  'Flow gate': 'Gate Fluss',
  'Flow delay': 'Verzögerung Fluss',
  'Rangefinder noise': 'Rauschen Entfernungssensor',
  'Rangefinder gate': 'Gate Entfernungssensor',
  'Rangefinder speed limit': 'Tempolimit Entfernungssensor',
  'Accelerometer noise': 'Rauschen Beschleunigungssensor',
  'Gyro noise': 'Rauschen Gyroskop',
  'Barometer noise': 'Rauschen Barometer',

  // ── config/sections/FailsafeSection
  'SmartRTL, else RTL': 'SmartRTL, sonst RTL',
  'SmartRTL, else Land': 'SmartRTL, sonst Landen',
  'Terminate': 'Motoren aus',
  'Auto DO_LAND_START, else RTL': 'Auto DO_LAND_START, sonst RTL',
  'Always RTL': 'Immer RTL',
  'Continue mission in AUTO, else RTL': 'Mission in AUTO fortsetzen, sonst RTL',
  'Always Land': 'Immer landen',
  'Brake, else Land': 'Bremsen, sonst Landen',
  'Continue mission in AUTO': 'Mission in AUTO fortsetzen',
  'Land even in Stabilize': 'Auch in Stabilize landen',
  'Switch to AltHold': 'Auf AltHold wechseln',
  'Continue in AUTO on RC failsafe': 'Bei RC-Failsafe in AUTO weiterfliegen',
  'Continue in AUTO on GCS failsafe': 'Bei GCS-Failsafe in AUTO weiterfliegen',
  'Continue in GUIDED on RC failsafe': 'Bei RC-Failsafe in GUIDED weiterfliegen',
  'Continue landing on any failsafe': 'Bei jedem Failsafe weiter landen',
  'Continue in pilot modes on GCS failsafe': 'Bei GCS-Failsafe in Pilotenmodi weiterfliegen',
  'Release gripper': 'Greifer öffnen',
  'Radio and ground station': 'Funk und Bodenstation',
  'The radio is the primary safety device on this aircraft. Whatever else is set here, the transmitter has to be able to take it back.':
    'Die Funke ist die wichtigste Sicherheitseinrichtung dieses Fluggeräts. Was auch immer hier eingestellt ist: Der Sender muss jederzeit übernehmen können.',
  'On radio loss': 'Bei Funkverlust',
  'Throttle PWM counting as lost': 'Gas-PWM, die als Verlust gilt',
  'On ground-station loss': 'Bei Verlust der Bodenstation',
  'The dashboard sends a heartbeat every second, so this is what happens if the laptop or its WiFi dies.':
    'Das Dashboard sendet jede Sekunde einen Heartbeat; das hier passiert also, wenn der Laptop oder sein WLAN ausfällt.',
  'On a bad estimate': 'Bei schlechter Schätzung',
  'How bad counts as bad': 'Ab wann sie als schlecht gilt',
  'Disarm on a crash': 'Nach einem Absturz entschärfen',
  'Failsafe options': 'Failsafe-Optionen',
  'Capacity': 'Kapazität',
  'Voltage multiplier': 'Spannungsfaktor',
  'Amps per volt': 'Ampere pro Volt',
  'Low voltage': 'Niedrige Spannung',
  'On low battery': 'Bei niedrigem Akku',
  'Critical voltage': 'Kritische Spannung',
  'On critical battery': 'Bei kritischem Akku',
  'Low capacity': 'Niedrige Kapazität',
  'Return to launch': 'Rückkehr zum Start',
  'RTL altitude': 'RTL-Höhe',
  'Final altitude': 'Endhöhe',
  'Pause before descending': 'Pause vor dem Sinken',
  'RTL speed': 'RTL-Geschwindigkeit',
  'Altitude reference': 'Höhenbezug',
  'Fence and arming': 'Fence und Scharfschalten',
  'The fence is what stops this aircraft leaving the room, and the arming checks are what stop it taking off with a known problem.':
    'Der Fence verhindert, dass dieses Fluggerät den Raum verlässt; die Pre-Arm-Prüfungen verhindern, dass es mit einem bekannten Problem startet.',
  'Fence enabled': 'Fence aktiviert',
  'On reaching the fence': 'Beim Erreichen des Fence',
  'Ceiling': 'Obergrenze',
  'Radius': 'Radius',
  'Margin': 'Abstand',
  'Auto-disarm after': 'Automatisch entschärfen nach',
  'Which fences': 'Welche Fences',
  'Maximum altitude': 'Maximale Höhe',
  'Circle': 'Kreis',
  'Minimum altitude': 'Minimale Höhe',
  'Bit 0 runs all of them. Clearing bits lets the aircraft arm with a known problem.':
    'Bit 0 führt alle aus. Gelöschte Bits lassen das Fluggerät mit einem bekannten Problem scharf schalten.',

  // ── config/sections/FrameSection
  'Frame class': 'Rahmenklasse',
  'How many motors the aircraft has and how they are arranged. Changing it rebuilds the whole mixer, so it needs a reboot before the aircraft will fly on it.':
    'Wie viele Motoren das Fluggerät hat und wie sie angeordnet sind. Eine Änderung baut den ganzen Mixer neu auf; vor dem Fliegen ist daher ein Neustart nötig.',
  '{motors} motors': '{motors} Motoren',
  'FRAME_CLASS is {v}, which this page does not configure — a helicopter, tailsitter or scripting frame. Use the Params tab for those.':
    'FRAME_CLASS ist {v}; das konfiguriert diese Seite nicht – ein Helikopter, Tailsitter oder Scripting-Rahmen. Dafür den Tab Parameter verwenden.',
  'A tricopter has one layout, and its yaw comes from the tail servo rather than from propeller torque, so FRAME_TYPE is ignored.':
    'Ein Tricopter hat nur eine Anordnung, und sein Gieren kommt vom Heckservo statt vom Drehmoment der Propeller; FRAME_TYPE wird daher ignoriert.',
  'The motor layout within that class. The numbers are the motor numbers ArduPilot uses, and the arrows are which way each propeller turns.':
    'Die Motoranordnung innerhalb dieser Klasse. Die Zahlen sind ArduPilots Motornummern, die Pfeile zeigen die Drehrichtung der Propeller.',
  'Type {t}': 'Typ {t}',
  'ArduPilot does not build FRAME_TYPE {type} for this class. Pick one of the layouts above.':
    'ArduPilot kennt FRAME_TYPE {type} für diese Klasse nicht. Eine der Anordnungen oben wählen.',
  'These diagrams come from ArduPilot\'s own motor table, so they are what the firmware expects. Whether this aircraft is wired that way is what Motors → Motor test is for.':
    'Diese Bilder stammen aus ArduPilots eigener Motortabelle, zeigen also, was die Firmware erwartet. Ob dieses Fluggerät so verkabelt ist, prüft Motoren → Motortest.',

  // ── config/sections/MotorDirection
  'Channel {v}': 'Kanal {v}',
  'Motor direction': 'Drehrichtung der Motoren',
  'A motor turning the wrong way is the other classic reason an aircraft flips on takeoff. ArduPilot can reverse one without touching the wiring: it sends the reverse command to the ESC over DShot at startup. Tick the motors that spin the wrong way, write the change, then <b>reboot the flight controller</b> — the command only goes out at boot, so nothing changes until it does.':
    'Ein falsch drehender Motor ist der andere klassische Grund, warum sich ein Fluggerät beim Abheben überschlägt. ArduPilot kann ihn ohne Umlöten umkehren: Beim Start sendet es den Umkehrbefehl per DShot an den ESC. Die falsch drehenden Motoren ankreuzen, die Änderung schreiben und dann <b>den Flugcontroller neu starten</b> – der Befehl geht nur beim Start hinaus, vorher ändert sich nichts.',
  '<mono>SERVO_BLH_RVMASK</mono> is not in the parameter table, so this firmware has no DShot ESC support built in. Use ESC passthrough below and set the direction in the ESC.':
    '<mono>SERVO_BLH_RVMASK</mono> steht nicht in der Parametertabelle, diese Firmware hat also keine DShot-ESC-Unterstützung. Unten ESC-Passthrough verwenden und die Richtung im ESC einstellen.',
  '<mono>MOT_PWM_TYPE</mono> is {pwm}, which is not DShot. ArduPilot masks the reversal down to the digital outputs, so ticking a motor here would have no effect. Either set the ESC protocol to DShot600 on the ESC protocol panel above, or use ESC passthrough below.':
    '<mono>MOT_PWM_TYPE</mono> ist {pwm}, und das ist kein DShot. ArduPilot wendet die Umkehr nur auf digitale Ausgänge an, ein Häkchen hier hätte also keine Wirkung. Entweder oben das ESC-Protokoll auf DShot600 stellen oder unten ESC-Passthrough verwenden.',
  'Done': 'Fertig',
  'Guided reverse': 'Geführt umkehren',
  'Click a motor on the diagram to flip it. The arrow shows which way it will turn.':
    'Einen Motor im Bild anklicken, um ihn umzukehren. Der Pfeil zeigt, wie herum er drehen wird.',
  'Or pick the motors off the frame diagram instead of the table.':
    'Oder die Motoren im Rahmenbild statt in der Tabelle wählen.',
  'Spin a motor, watch which way the bell turns, and click it here if it is wrong. The arrows redraw as you go, so the diagram always shows what the aircraft will actually do once this is written and the board has restarted.':
    'Einen Motor drehen lassen, auf die Richtung der Glocke achten und ihn hier anklicken, wenn sie falsch ist. Die Pfeile werden sofort neu gezeichnet; das Bild zeigt also immer, was das Fluggerät nach dem Schreiben und dem Neustart tut.',
  'reversed': 'umgekehrt',
  'Spin motor {m} from the diagram': 'Motor {m} im Bild drehen lassen',
  'Spin': 'Drehen',
  'Once this is written, <b>reboot the flight controller</b> — the reverse command is only sent to the ESCs at startup, so until then the motors keep turning the way they do now. The REBOOT button is in the top bar.':
    'Nach dem Schreiben <b>den Flugcontroller neu starten</b> – der Umkehrbefehl geht nur beim Start an die ESCs, bis dahin drehen die Motoren wie bisher. Der Knopf NEUSTART ist oben in der Leiste.',
  'Motor': 'Motor',
  'Output': 'Ausgang',
  'Frame wants': 'Rahmen erwartet',
  'Reversed': 'Umgekehrt',
  'unassigned': 'nicht zugewiesen',
  'Reverse motor {m}': 'Motor {m} umkehren',
  'Spin motor {m}': 'Motor {m} drehen lassen',
  'Pick a frame on the Frame page first — the motor list comes from it.':
    'Zuerst auf der Seite Rahmentyp einen Rahmen wählen – von dort kommt die Motorliste.',
  '“Frame wants” is the direction ArduPilot\'s layout expects for that position; an arrow shows where a tick would leave it. The bits are output channels, so a motor has to be assigned to a channel on the Motor outputs panel before it can be reversed.':
    '„Rahmen erwartet“ ist die Richtung, die ArduPilots Anordnung für diese Position vorsieht; ein Pfeil zeigt, wohin ein Häkchen sie ändern würde. Die Bits stehen für Ausgangskanäle; ein Motor muss also unter Motorausgänge einem Kanal zugewiesen sein, bevor er umgekehrt werden kann.',
  'Reversed channels (raw mask)': 'Umgekehrte Kanäle (Rohmaske)',
  'The same setting as the rows above, by output channel. Reboot required.':
    'Dieselbe Einstellung wie in den Zeilen oben, nach Ausgangskanal. Neustart nötig.',
  'ESC passthrough': 'ESC-Passthrough',
  'The other way to fix a direction: hand the ESCs through to a configurator — BLHeliSuite, ESC Configurator, AM32 — over the USB link, and set the direction in the ESC itself, where it survives without any flight-controller parameter. Use this when the ESCs are not on DShot, or when you want to change anything else in them.':
    'Der andere Weg, eine Richtung zu korrigieren: die ESCs über USB an ein Konfigurationsprogramm durchreichen – BLHeliSuite, ESC Configurator, AM32 – und die Richtung im ESC selbst einstellen, wo sie ohne Parameter im Flugcontroller erhalten bleibt. Sinnvoll, wenn die ESCs nicht mit DShot laufen oder noch etwas anderes daran geändert werden soll.',
  'Propellers off, and the flight controller cannot fly while passthrough is on.':
    'Propeller ab; solange Passthrough an ist, kann der Flugcontroller nicht fliegen.',
  'The ESCs need battery power for the configurator to reach them, and the autopilot hands the signal wires over for as long as passthrough is enabled. Turn it off and reboot before flying.':
    'Die ESCs brauchen Akkustrom, damit das Programm sie erreicht, und der Autopilot gibt die Signalleitungen ab, solange Passthrough aktiv ist. Vor dem Fliegen ausschalten und neu starten.',
  'Passthrough on all motors': 'Passthrough auf allen Motoren',
  '0: Off': '0: Aus',
  '1: On': '1: Ein',
  'Enables passthrough on every multicopter motor output at once. This is the switch to use unless you need one specific channel.':
    'Schaltet Passthrough auf allen Motorausgängen des Multicopters zugleich ein. Das ist der richtige Schalter, solange kein bestimmter Kanal gebraucht wird.',
  'Passthrough port': 'Passthrough-Port',
  'Which MAVLink link carries the passthrough. The USB connection is the normal choice — not the radio.':
    'Welche MAVLink-Verbindung das Passthrough überträgt. Normal ist die USB-Verbindung – nicht der Funk.',
  'Passthrough channels': 'Passthrough-Kanäle',
  'Specific output channels, for when the automatic switch above is not what you want.':
    'Bestimmte Ausgangskanäle, wenn der automatische Schalter oben nicht passt.',
  'No <mono>SERVO_BLH_*</mono> parameters in the table. If it is complete, this firmware was built without BLHeli passthrough.':
    'Keine <mono>SERVO_BLH_*</mono>-Parameter in der Tabelle. Ist sie vollständig, wurde diese Firmware ohne BLHeli-Passthrough gebaut.',

  // ── config/sections/MotorsSection
  '0: Disabled': '0: Deaktiviert',
  'Mapping not applied: {v}. Run it again.': 'Zuordnung nicht übernommen: {v}. Bitte wiederholen.',
  'The outputs already match the wiring. Nothing to change.':
    'Die Ausgänge passen bereits zur Verkabelung. Nichts zu ändern.',
  '{length} {length#output/outputs} staged. Review and write them below.':
    '{length} {length#Ausgang/Ausgänge} vorgemerkt. Unten prüfen und schreiben.',
  'The drone is armed. Disarm before testing motors.':
    'Die Drohne ist scharf. Vor dem Motortest entschärfen.',
  'ESC protocol': 'ESC-Protokoll',
  'DShot600 for most modern ESCs; DShot300 is the safer choice on long wires.':
    'DShot600 für die meisten modernen ESCs; bei langen Leitungen ist DShot300 die sicherere Wahl.',
  'Spin when armed': 'Leerlaufdrehzahl',
  'Throttle the motors idle at once armed.':
    'Gas, mit dem die Motoren nach dem Scharfschalten im Leerlauf drehen.',
  'Minimum in flight': 'Minimum im Flug',
  'Thrust curve': 'Schubkurve',
  'Lower for small, fast propellers.': 'Niedriger für kleine, schnelle Propeller.',
  'Bidirectional DShot': 'Bidirektionales DShot',
  'ESC RPM back over the signal wire. It feeds the harmonic notch, which is the main cure for vibration reaching the estimator.':
    'ESC-Drehzahl über die Signalleitung zurück. Sie speist den harmonischen Notch, das wichtigste Mittel gegen Vibration im Schätzer.',
  'Which output channel drives which motor. ArduPilot numbers motors by the frame, not by the board — so this is the translation between the two, and getting it wrong is the classic reason an aircraft flips on takeoff.':
    'Welcher Ausgangskanal welchen Motor antreibt. ArduPilot nummeriert Motoren nach dem Rahmen, nicht nach dem Board – das hier übersetzt zwischen beiden, und ein Fehler dabei ist der klassische Grund für einen Überschlag beim Abheben.',
  'Function': 'Funktion',
  'ArduPilot\'s layout for this frame. Motor numbers and directions as the firmware expects them.':
    'ArduPilots Anordnung für diesen Rahmen. Motornummern und Richtungen, wie die Firmware sie erwartet.',
  'Motor test': 'Motortest',
  'Take every propeller off first.': 'Zuerst alle Propeller abnehmen.',
  'A motor test arms the motors and turns off the throttle, GCS and estimator failsafes for as long as it runs. That is ArduPilot\'s own behaviour, not this dashboard\'s.':
    'Ein Motortest schaltet die Motoren scharf und setzt für seine Dauer die Failsafes für Gas, Bodenstation und Schätzer aus. Das macht ArduPilot selbst, nicht dieses Dashboard.',
  'Propellers are off': 'Propeller sind ab',
  'The motors are armed because the test is running — ArduPilot arms them for its duration and disarms when it ends. Stop ends it now.':
    'Die Motoren sind scharf, weil der Test läuft – ArduPilot schaltet sie für seine Dauer scharf und entschärft am Ende. Stopp beendet ihn sofort.',
  'Throttle': 'Gas',
  'For': 'Dauer',
  'Guided mapping': 'Geführte Zuordnung',
  'Spin one motor and watch which propeller turns. It should be the one the diagram numbers the same.':
    'Einen Motor drehen lassen und schauen, welcher Propeller sich dreht. Es sollte der mit derselben Nummer im Bild sein.',
  'Spin, then <b>click the propeller that actually turned</b> on the diagram. If the wiring is already right it will be motor {v}.':
    'Drehen lassen, dann im Bild <b>den Propeller anklicken, der sich wirklich gedreht hat</b>. Stimmt die Verkabelung schon, ist es Motor {v}.',
  'Nothing is written until the run finishes and you confirm the staged changes.':
    'Geschrieben wird erst, wenn der Durchlauf fertig ist und die vorgemerkten Änderungen bestätigt sind.',

  // ── config/sections/PortsSection
  'InvertRX': 'RX invertieren',
  'InvertTX': 'TX invertieren',
  'HalfDuplex': 'Halbduplex',
  'SwapTXRX': 'TX/RX tauschen',
  'Don’t forward MAVLink': 'MAVLink nicht weiterleiten',
  'DisableFIFO': 'FIFO aus',
  'Ignore streamrate': 'Streamrate ignorieren',
  'Accept unsigned MAVLink2': 'Unsigniertes MAVLink2 annehmen',
  'Forward packets failing CRC': 'Pakete mit CRC-Fehler weiterleiten',
  'What is connected': 'Was angeschlossen ist',
  'Press a port on the flight controller to choose the device that is plugged into it. Its protocol, baud rate and options are filled in for you, and nothing is sent until you write the changes.':
    'Einen Port am Flugcontroller anklicken und das dort eingesteckte Gerät wählen. Protokoll, Baudrate und Optionen werden ausgefüllt; gesendet wird erst beim Schreiben der Änderungen.',
  'Every port by hand': 'Alle Ports von Hand',
  'The same ports as plain settings. These take effect after a reboot — the flight controller sets the port up at startup.{v}{v2} Turning a port into or out of MAVLink here renumbers the ones after it and leaves their MAVLink settings behind; the picture above moves them along.':
    'Dieselben Ports als einfache Einstellungen. Sie wirken erst nach einem Neustart – der Flugcontroller richtet die Ports beim Start ein.{v}{v2} Wird ein Port hier auf MAVLink oder davon weg gestellt, ändern sich die Nummern der folgenden, und deren MAVLink-Einstellungen bleiben zurück; das Bild oben nimmt sie mit.',
  ' This firmware has MAVn_OPTIONS, so the MAVLink-specific settings live there rather than in the port options.':
    ' Diese Firmware hat MAVn_OPTIONS, die MAVLink-Einstellungen stehen also dort statt in den Port-Optionen.',
  ' SERIAL0 is the USB console and is MAVLink, so it takes MAV1 — which is why the first MAVLink port below is MAV2.':
    ' SERIAL0 ist die USB-Konsole und spricht MAVLink, belegt also MAV1 – deshalb ist der erste MAVLink-Port unten MAV2.',
  'No SERIALn parameters in the table. Read the parameters again.':
    'Keine SERIALn-Parameter in der Tabelle. Die Parameter erneut lesen.',
  'Protocol': 'Protokoll',
  'Port options': 'Port-Optionen',
  'MAVLink options': 'MAVLink-Optionen',
  'Only on this MAVLink channel. On 4.7 and later these moved out of the port options.':
    'Nur auf diesem MAVLink-Kanal. Ab 4.7 stehen diese nicht mehr in den Port-Optionen.',
  '<mono>{mavName}</mono> is not there until the flight controller has restarted with this protocol.':
    '<mono>{mavName}</mono> gibt es erst, wenn der Flugcontroller mit diesem Protokoll neu gestartet ist.',

  // ── config/sections/RcSection
  'Yaw': 'Gier',
  'RC channels': 'RC-Kanäle',
  'Input': 'Eingang',
  'NO DATA': 'KEINE DATEN',
  'No RC input. The transmitter has to be on and bound, and the flight controller has to be sending RC_CHANNELS.':
    'Kein RC-Eingang. Der Sender muss an und gebunden sein, und der Flugcontroller muss RC_CHANNELS senden.',
  'Flight modes': 'Flugmodi',
  'Mode channel': 'Moduskanal',
  'Channel {n}': 'Kanal {n}',
  'now reading {modePwm}': 'aktuell {modePwm}',
  'Mode {i}': 'Modus {i}',
  'Channel functions': 'Kanalfunktionen',
  'What each auxiliary switch does. The full option list comes from the firmware\'s own parameter definitions — press <em>Get descriptions</em> on the Params tab if these are plain numbers.':
    'Was jeder Zusatzschalter tut. Die vollständige Liste kommt aus den Parameterdefinitionen der Firmware – im Tab Parameter <em>Beschreibungen laden</em> drücken, wenn hier nur Zahlen stehen.',

  // ── config/sections/TuneSection
  'Enter the propeller diameter in inches.': 'Propellerdurchmesser in Zoll eingeben.',
  '{length} parameters staged. Review and write them below.':
    '{length} Parameter vorgemerkt. Unten prüfen und schreiben.',
  'Starting tune': 'Start-Tuning',
  'A first set of gains from the propeller size and the battery, the way ArduPilot\'s tuning guide derives them. It is what to fly the first hover on — not a tune. Fly it, then let AUTOTUNE do the rest.':
    'Ein erster Satz Reglerwerte aus Propellergröße und Akku, abgeleitet wie in ArduPilots Tuning-Anleitung. Gedacht für das erste Schweben – kein fertiges Tuning. Damit fliegen, den Rest macht AUTOTUNE.',
  'Propeller size': 'Propellergröße',
  'inches': 'Zoll',
  'Battery cells': 'Akkuzellen',
  'Chemistry': 'Zellchemie',
  'Calculate': 'Berechnen',
  '{length} parameters would change. Nothing is staged until you apply them.':
    '{length} Parameter würden sich ändern. Vorgemerkt wird erst beim Übernehmen.',
  'Stage these': 'Vormerken',
  'Rate controllers': 'Ratenregler',
  'The inner loop: how hard the aircraft works to hold the rotation rate it has been asked for.':
    'Die innere Schleife: wie stark das Fluggerät arbeitet, um die geforderte Drehrate zu halten.',
  'Angle, height and filters': 'Winkel, Höhe und Filter',
  'Roll angle gain': 'Verstärkung Rollwinkel',
  'Pitch angle gain': 'Verstärkung Nickwinkel',
  'Yaw angle gain': 'Verstärkung Gierwinkel',
  'Height position gain': 'Verstärkung Höhenposition',
  'Climb rate gain': 'Verstärkung Steigrate',
  'Vertical accel P': 'Vertikalbeschleunigung P',
  'Vertical accel I': 'Vertikalbeschleunigung I',
  'Horizontal position gain': 'Verstärkung Horizontalposition',
  'Horizontal velocity P': 'Horizontalgeschwindigkeit P',
  'Horizontal velocity I': 'Horizontalgeschwindigkeit I',
  'Horizontal velocity D': 'Horizontalgeschwindigkeit D',
  'Gyro low-pass': 'Gyroskop-Tiefpass',
  'Accel low-pass': 'Beschleunigungs-Tiefpass',
  'Hover throttle': 'Schwebegas',

  // ── config/ports/DevicePicker
  'What is connected to SERIAL{n}': 'Was an SERIAL{n} angeschlossen ist',
  'What is connected to <mono>SERIAL{n}</mono>?':
    'Was ist an <mono>SERIAL{n}</mono> angeschlossen?',
  'Now: <b>{name}</b>, {v} at {v2} baud.{v3}': 'Jetzt: <b>{name}</b>, {v} mit {v2} Baud.{v3}',
  ' MAVLink does not say what is at the other end, so pick it below if it is one of these.':
    ' MAVLink verrät nicht, was am anderen Ende ist; unten auswählen, wenn es eines davon ist.',
  'This looks like <b>{name}</b> from its settings. The flight controller cannot tell for certain: if it is something else, pick that instead.':
    'Den Einstellungen nach sieht das nach <b>{name}</b> aus. Sicher weiß es der Flugcontroller nicht: Ist es etwas anderes, stattdessen das wählen.',
  'Devices': 'Geräte',
  'What is the receiver set to? <em>Needed</em>':
    'Worauf ist der Empfänger eingestellt? <em>Nötig</em>',
  'Usually {v} for this device.': 'Üblich sind {v} für dieses Gerät.',
  'Set both to what the sensor sends, as its manual or its own setup program says.{v}':
    'Beides so einstellen, wie der Sensor sendet – laut Anleitung oder eigenem Einrichtungsprogramm.{v}',
  ' “Don’t forward MAVLink” is switched on with it, so the sensor’s messages stay on this port.':
    ' „MAVLink nicht weiterleiten“ wird mit eingeschaltet, damit die Nachrichten des Sensors auf diesem Port bleiben.',
  'Set {v}': 'Setzen: {v}',
  '{v} to {v2}': '{v} auf {v2}',
  'This changes {length} {length#parameter/parameters}': 'Das ändert {length} Parameter',
  'MAVLink ports are numbered in order, so {v}. Their settings move with them.':
    'MAVLink-Ports werden der Reihe nach nummeriert: {v}. Ihre Einstellungen ziehen mit um.',
  'SERIAL{port} becomes MAV{to} (was MAV{from})': 'SERIAL{port} wird MAV{to} (war MAV{from})',
  '<b>After the reboot:</b> {v}. These do not exist until the flight controller has restarted with this port as MAVLink. The parameters are loaded again then, and this port will offer to finish.':
    '<b>Nach dem Neustart:</b> {v}. Diese gibt es erst, wenn der Flugcontroller mit diesem Port als MAVLink neu gestartet ist. Dann werden die Parameter neu geladen, und dieser Port bietet an, die Einrichtung abzuschließen.',
  'Already set up': 'Bereits eingerichtet',
  'Show it as {name}': 'Als {name} anzeigen',
  'Update SERIAL{n}': 'SERIAL{n} aktualisieren',
  'Connect to SERIAL{n}': 'An SERIAL{n} anschließen',
  'Remove device': 'Gerät entfernen',
  'Something else? Set the protocol by hand': 'Etwas anderes? Protokoll von Hand einstellen',

  // ── config/ports/devices
  'Volz servo': 'Volz-Servo',
  'SBus servo': 'SBus-Servo',
  'ESC telemetry': 'ESC-Telemetrie',
  'Devo telemetry': 'Devo-Telemetrie',
  'OpticalFlow': 'Optischer Fluss',
  'RobotisServo': 'Robotis-Servo',
  'NMEA output': 'NMEA-Ausgang',
  'WindVane': 'Windfahne',
  'Crossfire VTX': 'Crossfire-VTX',
  'Winch': 'Winde',
  'AirSpeed': 'Fahrtmesser',
  'MAVLink High Latency': 'MAVLink mit hoher Latenz',
  'IMU data': 'IMU-Daten',
  'i-BUS telemetry': 'i-BUS-Telemetrie',
  'Protocol {p}': 'Protokoll {p}',
  'ExpressLRS receiver': 'ExpressLRS-Empfänger',
  'Control and telemetry on one link.': 'Steuerung und Telemetrie über eine Verbindung.',
  'Stick control, the usual setup.': 'Knüppelsteuerung, der übliche Aufbau.',
  'Optical flow + rangefinder': 'Optischer Fluss + Entfernungssensor',
  'External VIO': 'Externe VIO',
  'Bluetooth module': 'Bluetooth-Modul',
  'MAVLink device': 'MAVLink-Gerät',
  'MSP device': 'MSP-Gerät',
  'SERIAL{twin} is RCIN already, and the firmware accepts only one. Remove the device on SERIAL{twin}, or this receiver is ignored.':
    'SERIAL{twin} ist bereits RCIN, und die Firmware nimmt nur einen an. Das Gerät an SERIAL{twin} entfernen, sonst wird dieser Empfänger ignoriert.',
  'The firmware sets the speed itself for CRSF, whatever the baud rate says.':
    'Bei CRSF stellt die Firmware die Geschwindigkeit selbst ein, egal was die Baudrate sagt.',
  'The receiver and the transmitter have to be set to MAVLink as well, in the ExpressLRS Lua script.':
    'Empfänger und Sender müssen im ExpressLRS-Lua-Skript ebenfalls auf MAVLink gestellt sein.',
  'The module needs the same baud rate. A new HC-05 or HC-06 has 9600, one that is built into the board 115200.':
    'Das Modul braucht dieselbe Baudrate. Ein neues HC-05 oder HC-06 hat 9600, ein auf dem Board eingebautes 115200.',
  'VTX_ENABLE is 0, so the flight controller does not talk to the VTX.':
    'VTX_ENABLE ist 0, der Flugcontroller spricht also nicht mit dem VTX.',
  'The firmware always talks to Tramp at 9600, whatever the baud rate says.':
    'Mit Tramp spricht die Firmware immer mit 9600, egal was die Baudrate sagt.',
  'No OSD is set to DisplayPort, so the goggles show no flight data.':
    'Kein OSD steht auf DisplayPort, die Brille zeigt also keine Flugdaten.',
  'FLOW_TYPE is {type}. It has to be {need} for a flow sensor on {v}.':
    'FLOW_TYPE ist {type}. Für einen Flow-Sensor über {v} muss es {need} sein.',
  'FLOW_TYPE is {type}. On this protocol it has to be 4 (CXOF) or 8 (UPFLOW), whichever the sensor is. Set it in Params.':
    'FLOW_TYPE ist {type}. Bei diesem Protokoll muss es 4 (CXOF) oder 8 (UPFLOW) sein, je nach Sensor. Unter Parameter einstellen.',
  'No rangefinder has type {need}, which is the one for {v}.':
    'Kein Entfernungssensor hat Typ {need}, der zu {v} gehört.',
  'RNGFND1_TYPE has to match the sensor (20 for a TFmini, for example). Set it in Params.':
    'RNGFND1_TYPE muss zum Sensor passen (zum Beispiel 20 für einen TFmini). Unter Parameter einstellen.',
  'GPS1_TYPE is 0, so the GPS is not read.': 'GPS1_TYPE ist 0, das GPS wird also nicht gelesen.',
  'SERIAL{v} is a GPS already, and GPS2_TYPE is 0, so only one of them is read.':
    'SERIAL{v} ist bereits ein GPS, und GPS2_TYPE ist 0; es wird also nur eines davon gelesen.',
  'There is no VISO_TYPE on this drone: its firmware was built without external vision, so positions sent to this port are ignored.':
    'Auf dieser Drohne gibt es kein VISO_TYPE: Die Firmware wurde ohne externe Vision gebaut, Positionen an diesem Port werden also ignoriert.',
  'VISO_TYPE has to be 1 (MAVLink) before external vision is used.':
    'VISO_TYPE muss 1 (MAVLink) sein, bevor externe Vision benutzt wird.',

  // ── config/ports/PortsVisual
  'no speed': 'keine Baudrate',
  '{speed} baud': '{speed} Baud',
  'SERIAL{n} is shown as {name}. Nothing had to change.':
    'SERIAL{n} wird als {name} angezeigt. Es musste nichts geändert werden.',
  '{name} taken off SERIAL{n}: protocol None, options 0. Write it with the bar at the bottom, then reboot.{v}{v2}':
    '{name} von SERIAL{n} entfernt: Protokoll aus, Optionen 0. Mit der Leiste unten schreiben, dann neu starten.{v}{v2}',
  ' If this dashboard reaches the drone through SERIAL{n}, the link is gone after that, and only USB gets you back in.':
    ' Erreicht dieses Dashboard die Drohne über SERIAL{n}, ist die Verbindung danach weg, und nur USB führt zurück.',
  'Not written yet': 'Noch nicht geschrieben',
  'Reboot to finish': 'Neustart zum Abschluss',
  'Finish setup': 'Fertig einrichten',
  'The flight controller and what is connected to it':
    'Der Flugcontroller und was daran angeschlossen ist',
  'Remove {name} from SERIAL{n}': '{name} von SERIAL{n} entfernen',
  'Remove this device': 'Dieses Gerät entfernen',
  'The picture shows the first {MAX_SHOWN} of {length} ports. The rest are in the list below.':
    'Das Bild zeigt die ersten {MAX_SHOWN} von {length} Ports. Der Rest steht in der Liste unten.',
  'nothing connected': 'nichts angeschlossen',
  'removed, not written yet': 'entfernt, noch nicht geschrieben',
  'empty': 'leer',
  'Bluetooth module, off': 'Bluetooth-Modul, aus',

  // ── camcal/CalVideo
  'The drone\'s camera': 'Die Kamera der Drohne',
  'No camera open': 'Keine Kamera geöffnet',
  'No board in view': 'Kein Board im Bild',
  'Board found': 'Board gefunden',
  'camera horizon: the mark goes here': 'Kamerahorizont: hierhin gehört die Marke',
  'wall meets floor': 'Wand trifft Boden',
  'Click where the wall meets the floor': 'Anklicken, wo die Wand auf den Boden trifft',

  // ── camcal/CameraCalWizard
  'Prepare': 'Vorbereiten',
  'Lens': 'Linse',
  'Tilt': 'Neigung',
  'Save|step': 'Speichern',
  'the middle': 'zur Mitte',
  'Back to Setup': 'Zurück zum Setup',
  'No clear line where the wall meets the floor: click it on the picture.':
    'Keine klare Linie, wo die Wand auf den Boden trifft: im Bild anklicken.',
  'Saved {file}': '{file} gespeichert',
  'Camera calibration': 'Kamerakalibrierung',
  'Steps': 'Schritte',
  'This drone has no calibration file yet: the stack would assume a field of view.':
    'Diese Drohne hat noch keine Kalibrierungsdatei: Der Stack würde ein Sichtfeld annehmen.',
  '{file} is set but cannot be read.': '{file} ist eingestellt, lässt sich aber nicht lesen.',
  'Now using <code>{file}</code>: {model}{v}{v2}{v3}{v4}{v5}.':
    'Aktuell <code>{file}</code>: {model}{v}{v2}{v3}{v4}{v5}.',
  ', {hfov_deg}° wide': ', {hfov_deg}° breit',
  ', tilted {tilt_up_deg}° up': ', {tilt_up_deg}° nach oben geneigt',
  'Inner corners: 2–30 each way, different each way.':
    'Innenecken: 2–30 je Richtung, in beiden Richtungen verschieden.',
  'Square size: 5–200 mm.': 'Quadratgröße: 5–200 mm.',
  'No camera is open.': 'Keine Kamera ist geöffnet.',
  'A mission has the camera.': 'Eine Mission benutzt die Kamera.',
  'A mission is flying: calibrate after the landing.':
    'Eine Mission fliegt: nach der Landung kalibrieren.',
  'What this does': 'Was das hier macht',
  'Measures this drone\'s lens: how wide it sees and how it bends straight lines, so the stack turns pixels into the right directions; then how far the camera points up. You hold a printed checkerboard in front of the drone\'s camera; views are taken by themselves whenever the board is still somewhere new.':
    'Misst die Linse dieser Drohne: wie breit sie sieht und wie sie gerade Linien biegt, damit der Stack Pixel in die richtigen Richtungen umrechnet; danach, wie weit die Kamera nach oben zeigt. Dazu ein gedrucktes Schachbrett vor die Kamera der Drohne halten; Aufnahmen entstehen von selbst, sobald das Board an einer neuen Stelle ruhig ist.',
  '1 · The picture': '1 · Das Bild',
  'Camera {index}: {width}×{height}, {fps} fps. The file will be for this size.':
    'Kamera {index}: {width}×{height}, {fps} fps. Die Datei gilt für diese Größe.',
  'No camera is open. Choose the capture card in Setup → Camera.':
    'Keine Kamera ist geöffnet. Die Capture-Karte unter Setup → Kamera wählen.',
  'It must be the drone\'s own picture through the whole video path (camera, VTX, receiver, capture card), not the laptop camera: the card can crop or scale, and that changes the answer. Power the drone and check that the picture is its camera.':
    'Es muss das eigene Bild der Drohne über den ganzen Videoweg sein (Kamera, VTX, Empfänger, Capture-Karte), nicht die Laptop-Kamera: Die Karte kann beschneiden oder skalieren, und das ändert das Ergebnis. Drohne einschalten und prüfen, ob das Bild von ihrer Kamera stammt.',
  'Simulator: a board is drawn through a known lens, so the result can be checked against it.':
    'Simulator: Ein Board wird durch eine bekannte Linse gezeichnet, das Ergebnis lässt sich also damit vergleichen.',
  '2 · The board': '2 · Das Board',
  'Paper': 'Papier',
  'Inner corners': 'Innenecken',
  'Inner corners across': 'Innenecken waagerecht',
  'Inner corners down': 'Innenecken senkrecht',
  'Square (mm)': 'Quadrat (mm)',
  'Inner corners are where four squares meet: a board of {v}×{v2} squares has {v3}×{v4}. Measure a printed square and enter it: it is written into the file.':
    'Innenecken sind die Punkte, an denen vier Quadrate zusammentreffen: Ein Board mit {v}×{v2} Quadraten hat {v3}×{v4}. Ein gedrucktes Quadrat messen und eintragen: Der Wert kommt in die Datei.',
  'Download the board ({v} PDF)': 'Board herunterladen ({v}-PDF)',
  'Print at 100 % (“actual size”, not “fit to page”) on matte paper, and mount it <b>flat</b> on foam board or a clipboard: a curled sheet bends the lines the fit is measuring.':
    'Mit 100 % drucken („Tatsächliche Größe“, nicht „An Seite anpassen“), auf mattem Papier, und <b>eben</b> auf Schaumplatte oder Klemmbrett befestigen: Ein gewelltes Blatt verbiegt die Linien, die gemessen werden.',
  'A calibration of {drone_name} is {status}: starting here discards it.':
    'Eine Kalibrierung von {drone_name} ist noch offen ({status}): Ein Start hier verwirft sie.',
  'Start capturing': 'Aufnahme starten',
  '2 · Lens: show it the board': '2 · Linse: das Board zeigen',
  'Fitting both lens models to {n} views…': 'Passe beide Linsenmodelle an {n} Aufnahmen an…',
  'Paused{v}. {n} views kept.': 'Pausiert{v}. {n} Aufnahmen behalten.',
  'Looking for the board': 'Suche das Board',
  '<b>{n}</b> / {target} views': '<b>{n}</b> / {target} Aufnahmen',
  'Next: move it to {next} of the picture.': 'Als Nächstes: {next} des Bildes bewegen.',
  'How to hold it': 'So wird es gehalten',
  'Keep the <b>whole board</b> in the picture, and hold it <b>completely still</b> until the view is taken: an analog picture smears a board that is still drifting.':
    'Das <b>ganze Board</b> im Bild lassen und <b>völlig ruhig</b> halten, bis die Aufnahme gemacht ist: Ein analoges Bild verschmiert ein Board, das sich noch bewegt.',
  'Cover the <b>whole picture</b>, corners and edges included: that is where the lens bends most.':
    'Das <b>ganze Bild</b> abdecken, samt Ecken und Rändern: Dort biegt die Linse am stärksten.',
  '<b>Tilt</b> it 30–45° in some views, and vary the distance. Twenty views of a flat board straight on fit badly.':
    'In einigen Aufnahmen um 30–45° <b>neigen</b> und den Abstand ändern. Zwanzig Aufnahmen eines Boards genau von vorn ergeben eine schlechte Anpassung.',
  'Take the board where it is now, even if a view near it was taken':
    'Das Board dort aufnehmen, wo es jetzt ist, auch wenn es in der Nähe schon eine Aufnahme gibt',
  'Take this view': 'Diese Aufnahme machen',
  'Pause': 'Pause',
  'Resume': 'Fortsetzen',
  'Fit with the views so far': 'Mit den bisherigen Aufnahmen anpassen',
  'At least {min_views} views': 'Mindestens {min_views} Aufnahmen',
  'Fit now{v}': 'Jetzt anpassen{v}',
  'Start over': 'Von vorn beginnen',
  'Change the board': 'Board ändern',
  'Views in each part of the picture': 'Aufnahmen in jedem Bildbereich',
  '{v} {v2}: {n} {n#view/views}': '{v} {v2}: {n} {n#Aufnahme/Aufnahmen}',
  'Views taken': 'Gemachte Aufnahmen',
  'View {v}': 'Aufnahme {v}',
  ' · by hand': ' · von Hand',
  'left out': 'weggelassen',
  'Put view {v} back in': 'Aufnahme {v} wieder verwenden',
  'Leave view {v} out of the fit': 'Aufnahme {v} aus der Anpassung weglassen',
  'Good': 'Gut',
  'Acceptable': 'Akzeptabel',
  'Recapture': 'Neu aufnehmen',
  'Usable': 'Brauchbar',
  'Poor': 'Schlecht',
  'Not enough views': 'Zu wenige Aufnahmen',
  'picked by the check': 'von der Prüfung gewählt',
  'Its views\' lines: {v} px median, {v2} px worst':
    'Linien der eigenen Aufnahmen: {v} px Median, {v2} px schlechteste',
  '· new views: <b>{v}</b>': '· neue Aufnahmen: <b>{v}</b>',
  'too few': 'zu wenige',
  '{median_px} px median': '{median_px} px Median',
  '3 · Two fits: the check decides': '3 · Zwei Anpassungen: die Prüfung entscheidet',
  'Views {v} bend the board\'s lines far more than the rest. The stack named them but kept them, because its rule compares only the <em>median</em> bend, which a few bad views barely move. So there is a second fit without them. The straightness check below, on six <b>new</b> views, picks the one that leaves the lines straighter; you can also pick by hand.':
    'Die Aufnahmen {v} verbiegen die Linien des Boards weit stärker als der Rest. Der Stack hat sie genannt, aber behalten, weil seine Regel nur den <em>Median</em> der Biegung vergleicht, den wenige schlechte Aufnahmen kaum verschieben. Deshalb gibt es eine zweite Anpassung ohne sie. Die Geradheitsprüfung unten nimmt mit sechs <b>neuen</b> Aufnahmen diejenige, die die Linien gerader lässt; von Hand wählen geht auch.',
  'The one chosen: {label}': 'Die gewählte: {label}',
  '3 · Check the result': '3 · Ergebnis prüfen',
  '{width_px}×{height_px}, fitted on {used} of {views} views{v}.':
    '{width_px}×{height_px}, angepasst mit {used} von {views} Aufnahmen{v}.',
  ' ({dropped} left out)': ' ({dropped} weggelassen)',
  'Now ({file})': 'Jetzt ({file})',
  'New': 'Neu',
  'Model': 'Modell',
  'Field of view': 'Sichtfeld',
  'Reprojection': 'Reprojektion',
  'Size': 'Größe',
  'Near the edge of the picture (0.95 of the way across) this lens sees {calibrated}° to the side; assuming an ordinary 90° lens would say {assumed}°.':
    'Nahe am Bildrand (0.95 des Weges) sieht diese Linse {calibrated}° zur Seite; mit einer gewöhnlichen 90°-Linse gerechnet wären es {assumed}°.',
  'Straightness check{v}': 'Geradheitsprüfung{v}',
  ' (decides between the two)': ' (entscheidet zwischen beiden)',
  ' (recommended)': ' (empfohlen)',
  'Six <b>new</b> views, not used in the fit: the board\'s lines must come out straight once the lens is undone. This is the strongest check there is.':
    'Sechs <b>neue</b> Aufnahmen, die nicht in die Anpassung eingingen: Die Linien des Boards müssen gerade werden, sobald die Linse herausgerechnet ist. Eine strengere Prüfung gibt es nicht.',
  ' Lines bow {median_px} px median, {worst_px} px worst ({median_deg}° / {worst_deg}°).':
    ' Linien biegen sich um {median_px} px im Median, im schlechtesten Fall um {worst_px} px ({median_deg}° / {worst_deg}°).',
  '{v} leaves the new views straighter, so it is the one chosen.':
    '{v} lässt die neuen Aufnahmen gerader und ist deshalb gewählt.',
  'Stop the check': 'Prüfung stoppen',
  'Check again': 'Erneut prüfen',
  'Check with 6 new views': 'Mit 6 neuen Aufnahmen prüfen',
  'Leave views out': 'Aufnahmen weglassen',
  'Each view under the picture shows how bent its lines stay under this fit. A view far worse than the rest is a bad picture (a board still moving, or curled), not a bad lens: click it to leave it out, then fit again.':
    'Jede Aufnahme unter dem Bild zeigt, wie krumm ihre Linien mit dieser Anpassung bleiben. Eine, die weit schlechter ist als der Rest, ist eine schlechte Aufnahme (Board in Bewegung oder gewellt), keine schlechte Linse: anklicken, um sie wegzulassen, dann neu anpassen.',
  'Undo': 'Rückgängig',
  'Fit again without {v}': 'Neu anpassen ohne {v}',
  'Fit again with every view': 'Mit allen Aufnahmen neu anpassen',
  'At least {min_views} views have to stay in.':
    'Mindestens {min_views} Aufnahmen müssen bleiben.',
  'What the fit printed': 'Ausgabe der Anpassung',
  'Continue to the tilt': 'Weiter zur Neigung',
  '4 · Tilt': '4 · Neigung',
  'This drone_agent cannot measure the tilt (its lens model has no _camera_angles). Use 0.25 or newer, or skip this step.':
    'Dieser drone_agent kann die Neigung nicht messen (seinem Linsenmodell fehlt _camera_angles). 0.25 oder neuer verwenden oder diesen Schritt überspringen.',
  'Back': 'Zurück',
  'Continue without it': 'Ohne weiter',
  '4 · Tilt: how far the camera points up': '4 · Neigung: wie weit die Kamera nach oben zeigt',
  'An FPV camera is mounted nose-up, and the checkerboard cannot see that: it was wherever you held it. A wall can. Two heights and one click; the distance to the wall comes out of the picture.':
    'Eine FPV-Kamera ist mit der Nase nach oben montiert, und das Schachbrett kann das nicht zeigen: Es war einfach dort, wo es gehalten wurde. Eine Wand kann es. Zwei Höhen und ein Klick; der Abstand zur Wand ergibt sich aus dem Bild.',
  '{file} has {old}° now.': 'In {file} stehen jetzt {old}°.',
  'Simulator: a wall {wall_m} m away, the lens {camera_height_m} m up and tilted {tilt_deg}°; the yellow note is on its horizon at {mark_height_m} m.':
    'Simulator: Wand in {wall_m} m Abstand, Linse auf {camera_height_m} m Höhe und um {tilt_deg}° geneigt; der gelbe Zettel klebt auf ihrem Horizont bei {mark_height_m} m.',
  'Do this, in order': 'In dieser Reihenfolge',
  '<b>Set the drone level</b> on the floor or a table, facing a flat wall 1.5–4 m away, square to it. Leave it there until the end.':
    '<b>Die Drohne waagerecht</b> auf den Boden oder einen Tisch stellen, gerade vor eine ebene Wand in 1.5–4 m Abstand. Bis zum Ende dort stehen lassen.',
  '<b>The red line is the camera\'s horizon.</b> Slide a sticky note up or down the wall until it sits on the red line where it crosses the dashed centre line. Measure its height above the floor.':
    '<b>Die rote Linie ist der Horizont der Kamera.</b> Einen Haftzettel an der Wand verschieben, bis er auf der roten Linie sitzt, dort wo sie die gestrichelte Mittellinie kreuzt. Seine Höhe über dem Boden messen.',
  'Height of the mark (H)': 'Höhe der Marke (H)',
  'Height of the mark in metres': 'Höhe der Marke in Metern',
  '<b>Measure the lens</b>: its height above the same floor.':
    '<b>Die Linse messen</b>: ihre Höhe über demselben Boden.',
  'Height of the lens (C)': 'Höhe der Linse (C)',
  'Height of the lens in metres': 'Höhe der Linse in Metern',
  '<b>Click the picture where the wall meets the floor</b>, on the dashed centre line. Zoom the page if it helps; the arrows move it one pixel.':
    '<b>Im Bild anklicken, wo die Wand auf den Boden trifft</b>, auf der gestrichelten Mittellinie. Bei Bedarf die Seite vergrößern; die Pfeile verschieben um ein Pixel.',
  'row <code>{v}</code> of {h} (<code>{v2}</code>)':
    'Zeile <code>{v}</code> von {h} (<code>{v2}</code>)',
  'not clicked yet': 'noch nicht angeklickt',
  'One pixel up': 'Ein Pixel nach oben',
  'One pixel down': 'Ein Pixel nach unten',
  'Find it for me': 'Automatisch finden',
  '<b>Measure the distance</b> from the lens to the wall, level with the floor.':
    '<b>Den Abstand</b> von der Linse zur Wand waagerecht messen.',
  'Distance to the wall (D)': 'Abstand zur Wand (D)',
  'Distance to the wall in metres': 'Abstand zur Wand in Metern',
  'Click the wall–floor line instead (usually more accurate)':
    'Stattdessen die Linie zwischen Wand und Boden anklicken (meist genauer)',
  'I would rather measure the distance to the wall': 'Lieber den Abstand zur Wand messen',
  'Work out the tilt': 'Neigung berechnen',
  'up': 'nach oben',
  'The wall is {v} m away. A click one pixel out would make it {v2}–{v3}°.':
    'Die Wand ist {v} m entfernt. Ein um ein Pixel verschobener Klick ergäbe {v2}–{v3}°.',
  'With the wall at {v} m.': 'Mit der Wand in {v} m Abstand.',
  'The mark is {v} m above the lens.': 'Die Marke liegt {v} m über der Linse.',
  'The numbers above changed: work it out again.':
    'Die Zahlen oben haben sich geändert: neu berechnen.',
  '{file} had {old}°.': 'In {file} standen {old}°.',
  'Forget this measurement': 'Diese Messung verwerfen',
  'Continue to save': 'Weiter zum Speichern',
  'Skip the tilt for now': 'Neigung vorerst überspringen',
  '5 · Save': '5 · Speichern',
  'Saving <b>{v}</b>: {v2}, {v3}° wide, {v4} px':
    'Gespeichert wird <b>{v}</b>: {v2}, {v3}° breit, {v4} px',
  ', tilted <b>{tilt_deg}°</b> up (measured just now)':
    ', <b>{tilt_deg}°</b> nach oben geneigt (gerade gemessen)',
  'File, in the drone_agent folder': 'Datei, im drone_agent-Ordner',
  'Letters, digits, dots, dashes and underscores, ending in .json, no folders.':
    'Buchstaben, Ziffern, Punkte, Binde- und Unterstriche, Endung .json, keine Ordner.',
  '{v} {v2} will use the new file{v3}.': '{v} {v2} benutzt dann die neue Datei{v3}.',
  'A file with this name exists: it is kept beside it as a .bak copy.':
    'Eine Datei mit diesem Namen gibt es schon: Sie bleibt als .bak-Kopie daneben erhalten.',
  'If a file with this name exists, it is kept beside it as a .bak copy.':
    'Gibt es schon eine Datei mit diesem Namen, bleibt sie als .bak-Kopie daneben erhalten.',
  ' instead of {file}': ' statt {file}',
  'Keep the camera tilt from {file} (<b>{tilt_up_deg}°</b> up).':
    'Kameraneigung aus {file} behalten (<b>{tilt_up_deg}°</b> nach oben).',
  'Not measured in the Tilt step. The tilt is how the camera is mounted, not the lens, so the old one carries over; without one, every angle is in the camera\'s own frame.':
    'Im Schritt Neigung nicht gemessen. Die Neigung gehört zum Einbau der Kamera, nicht zur Linse, die alte gilt also weiter; ohne sie beziehen sich alle Winkel auf die Kamera selbst.',
  'No tilt: every angle will be in the camera\'s own frame. The Tilt step measures it.':
    'Keine Neigung: Alle Winkel beziehen sich auf die Kamera selbst. Der Schritt Neigung misst sie.',
  'Keep the rangefinder boresight from {file}.':
    'Boresight des Entfernungssensors aus {file} behalten.',
  'Where the forward lidar points in the picture: a property of the mount too.':
    'Wohin der vordere Lidar im Bild zeigt: ebenfalls eine Eigenschaft des Einbaus.',
  'Not checked with new views yet. You can save anyway; the check is in step 3.':
    'Noch nicht mit neuen Aufnahmen geprüft. Speichern geht trotzdem; die Prüfung ist in Schritt 3.',
  'This fit was marked <b>Recapture</b>{v}. Bearings from it can be degrees out.':
    'Diese Anpassung wurde mit <b>Neu aufnehmen</b> bewertet{v}. Winkel daraus können um Grade danebenliegen.',
  ' by the straightness check': ' durch die Geradheitsprüfung',
  'Save it anyway': 'Trotzdem speichern',
  'Better: go back to step 3, leave the worst views out or recapture.':
    'Besser: zurück zu Schritt 3, die schlechtesten Aufnahmen weglassen oder neu aufnehmen.',
  'Save and use for {v}': 'Speichern und für {v} verwenden',
  'Saved': 'Gespeichert',
  '<code>{file}</code> is {v}\'s camera file now{v2}.':
    '<code>{file}</code> ist jetzt die Kameradatei von {v}{v2}.',
  ': {model}, {hfov_deg}° wide, {reproj_err_px} px':
    ': {model}, {hfov_deg}° breit, {reproj_err_px} px',
  'Tilt: {v}{v2}.': 'Neigung: {v}{v2}.',
  '{tilt_deg}° up': '{tilt_deg}° nach oben',
  'none': 'keine',
  ', measured on the wall': ', an der Wand gemessen',
  ', kept from the old file': ', aus der alten Datei übernommen',
  'Kept: {v}.': 'Übernommen: {v}.',
  'The file it replaced is kept as <code>{backup}</code>.':
    'Die ersetzte Datei bleibt als <code>{backup}</code> erhalten.',
  'Flights with this drone pass it as <code>--intrinsics</code>, and the camera opens at {v}×{v2}.':
    'Flüge mit dieser Drohne übergeben sie als <code>--intrinsics</code>, und die Kamera öffnet mit {v}×{v2}.',
  'Calibrate again': 'Erneut kalibrieren',

  // ── filter/FilterConfig
  'Double notch': 'Doppelter Notch',
  'Multi-Source': 'Mehrere Quellen',
  'Update at loop rate': 'Aktualisierung mit Loop-Rate',
  'EnableOnAllIMUs': 'Auf allen IMUs',
  'Triple notch': 'Dreifacher Notch',
  'Use min freq on RPM source failure': 'Mindestfrequenz bei Ausfall der Drehzahlquelle',
  'Quintuple notch': 'Fünffacher Notch',
  'Centre frequency, or the reference for a tracking mode':
    'Mittenfrequenz, oder der Bezugswert bei einem Nachführmodus',
  'Bandwidth. Half the centre frequency is the usual starting point':
    'Bandbreite. Die halbe Mittenfrequenz ist der übliche Ausgangspunkt',
  'Attenuation. Past about 40 dB the notch gets sharp enough to add delay':
    'Dämpfung. Über etwa 40 dB wird der Notch so schmal, dass er Verzögerung bringt',
  'Throttle at hover, for throttle tracking': 'Schwebegas, für die Nachführung nach Gas',
  'Lowest fraction of the centre frequency the notch will follow down to':
    'Kleinster Anteil der Mittenfrequenz, bis zu dem der Notch nach unten folgt',
  '{written} filter parameters written and read back. Reboot the flight controller to apply them.':
    '{written} Filterparameter geschrieben und zurückgelesen. Flugcontroller neu starten, damit sie wirken.',
  '{written} of {asked} written. Refused: {v}':
    '{written} von {asked} geschrieben. Abgelehnt: {v}',
  'Nothing was written: {message}': 'Nichts wurde geschrieben: {message}',
  'Filter configuration': 'Filterkonfiguration',
  'From the log': 'Aus dem Log',
  'Recalculate': 'Neu berechnen',
  'Change a setting, press <b>Recalculate</b>, and every graph on this page is redrawn for it — the estimated post-filter trace and the notch lines on the spectrogram both follow. When the result looks right, write it to the flight controller and reboot.':
    'Eine Einstellung ändern, <b>Neu berechnen</b> drücken, und jede Grafik dieser Seite wird dafür neu gezeichnet – die geschätzte Kurve nach dem Filter ebenso wie die Notch-Linien im Spektrogramm. Passt das Ergebnis, auf den Flugcontroller schreiben und neu starten.',
  'Loop rate': 'Loop-Rate',
  'Gyro sampled at <mono>{v} Hz</mono> in this log':
    'Gyroskop in diesem Log mit <mono>{v} Hz</mono> abgetastet',
  'Fixed': 'Fest',
  'off': 'aus',
  'Enabled': 'Aktiviert',
  'Tracking mode': 'Nachführmodus',
  'tracking': 'folgt',
  '<mono>{v} Hz</mono> over this window': '<mono>{v} Hz</mono> in diesem Fenster',
  '<mono>{length}</mono> sources': '<mono>{length}</mono> Quellen',
  'Harmonics': 'Harmonische',
  'Options': 'Optionen',
  '{v} notch{v2} per centre, {length} harmonic{v3}':
    'Notches je Mitte: {v}, Harmonische: {length}',
  'The drone is armed. Disarm before writing filter parameters.':
    'Die Drohne ist scharf. Vor dem Schreiben der Filterparameter entschärfen.',
  'Writes {length} parameters to the connected flight controller, each read back and checked. They take effect after a <b>reboot</b>.':
    'Schreibt {length} Parameter auf den verbundenen Flugcontroller, jeder wird zurückgelesen und geprüft. Sie wirken erst nach einem <b>Neustart</b>.',
  'The parameters of this drone are not loaded, so this writes every one of them and the flight controller refuses any it does not have.':
    'Die Parameter dieser Drohne sind nicht geladen; daher werden alle geschrieben, und der Flugcontroller lehnt ab, was er nicht hat.',
  'This flight controller has no': 'Dieser Flugcontroller hat nicht:',
  '{length} of them': '{length} davon',
  ', so {v} left out.': ', daher {v} weggelassen.',
  'it is': 'wird er',
  'they are': 'werden sie',
  'No flight controller connected — the graphs still work, but there is nothing to write to.':
    'Kein Flugcontroller verbunden – die Grafiken funktionieren trotzdem, aber es gibt kein Ziel zum Schreiben.',
  'Write to the flight controller': 'Auf den Flugcontroller schreiben',
  '{written} written, {refused} refused.{v}': '{written} geschrieben, {refused} abgelehnt.{v}',
  ' Reboot to apply them — the button is in the top bar.':
    ' Neu starten, damit sie wirken – der Knopf ist oben in der Leiste.',

  // ── filter/FilterReview
  'Reading the log': 'Lese das Log',
  'This log has no batch IMU data in it. Set INS_LOG_BAT_MASK and INS_LOG_BAT_OPT, then fly again — without them the log has no raw gyro samples to transform.':
    'Dieses Log enthält keine Batch-IMU-Daten. INS_LOG_BAT_MASK und INS_LOG_BAT_OPT setzen und erneut fliegen – ohne sie hat das Log keine rohen Gyroskop-Werte für die Transformation.',
  'Could not read {name}: {message}': '{name} konnte nicht gelesen werden: {message}',
  'Fetching the log': 'Hole das Log',
  'Could not fetch {name}: {message}': '{name} konnte nicht geholt werden: {message}',
  'Transforming': 'Transformiere',
  'Graphs recalculated for the new filter settings.':
    'Grafiken für die neuen Filtereinstellungen neu berechnet.',
  'Work out the notch filters on the ground. A log holds the gyro as the sensor saw it; this applies ArduPilot\'s own filter arithmetic to those samples, so you can change a setting and see what it would have done on that flight — then write the result to the aircraft. Nothing is uploaded: the log is read here.':
    'Die Notch-Filter am Boden auslegen. Ein Log enthält das Gyroskop, wie der Sensor es sah; hier wird ArduPilots eigene Filterrechnung auf diese Werte angewendet. So lässt sich eine Einstellung ändern und sehen, was sie bei diesem Flug bewirkt hätte – und das Ergebnis dann auf das Fluggerät schreiben. Nichts wird hochgeladen: Das Log wird hier gelesen.',
  'Inspired by ArduPilot\'s own': 'Angelehnt an ArduPilots eigenes Werkzeug',
  ' tool. The filter model here is built from the firmware\'s algorithms (':
    '. Das Filtermodell hier folgt den Algorithmen der Firmware (',
  '), so the numbers should agree with it.': '), die Zahlen sollten also übereinstimmen.',
  'Drop a .bin log here': 'Ein .bin-Log hier ablegen',
  'or choose one — logs are on the SD card, or pull one over the radio on the Flight controller logs page.':
    'oder eines wählen – Logs liegen auf der SD-Karte oder lassen sich auf der Seite „Logs des Flugcontrollers“ über Funk holen.',
  'Choose a file': 'Datei wählen',
  'Already downloaded:': 'Bereits heruntergeladen:',
  '{batches} sample sets': '{batches} Messreihen',
  '{length} {length#gyro/gyros}{v2}': '{length} {length#Gyroskop/Gyroskope}{v2}',
  ' of {length} IMUs': ' von {length} IMUs',
  'pre- and post-filter logged': 'vor und nach dem Filter aufgezeichnet',
  'post-filter only': 'nur nach dem Filter',
  'pre-filter only': 'nur vor dem Filter',
  '{skipped} bytes unreadable — the card was pulled mid-write':
    '{skipped} Bytes unlesbar – die Karte wurde beim Schreiben gezogen',
  ' (pre only)': ' (nur vorher)',
  'Window': 'Fenster',
  '{v} Hz per bin': '{v} Hz pro Bin',

  // ── filter/FlightData
  'Time (s)': 'Zeit (s)',
  'Attitude (°)': 'Fluglage (°)',
  'Flight data': 'Flugdaten',
  ' s analysed': ' s ausgewertet',
  'The steadiest stretch has been chosen for you — the window where the aircraft held still and the motors held their speed, which is the only part that gives a clean spectrum. Drag across the plot to move it: a takeoff, a hover and a landing averaged together are three different aircraft at once.':
    'Der ruhigste Abschnitt ist schon gewählt – das Fenster, in dem das Fluggerät stillhielt und die Motoren ihre Drehzahl hielten; nur das ergibt ein sauberes Spektrum. Zum Verschieben über die Grafik ziehen: Abheben, Schweben und Landen zusammen gemittelt sind drei verschiedene Fluggeräte auf einmal.',
  'Steadiest hover': 'Ruhigstes Schweben',
  'Whole flight': 'Ganzer Flug',

  // ── filter/ImuSpectrum
  'Pre-filter': 'Vor dem Filter',
  'Post-filter': 'Nach dem Filter',
  'Estimated post-filter': 'Nach dem Filter (geschätzt)',
  'Estimated': 'Geschätzt',
  'Frequency (RPM)': 'Frequenz (U/min)',
  'Frequency (Hz)': 'Frequenz (Hz)',
  'Amplitude (dB)': 'Amplitude (dB)',
  'Amplitude': 'Amplitude',
  'Notch {n} harmonic {h} — {count} sources, {v}–{v2} Hz':
    'Notch {n}, Harmonische {h} – {count} Quellen, {v}–{v2} Hz',
  'Notch {n} harmonic {h} @ {v} Hz': 'Notch {n}, Harmonische {h} bei {v} Hz',
  'IMU spectrum': 'IMU-Spektrum',
  '{v} windows averaged{v2}': '{v} Fenster gemittelt{v2}',
  ' · {v} Hz per bin': ' · {v} Hz pro Bin',
  'not in this log — set INS_LOG_BAT_OPT to 4 to record it':
    'nicht in diesem Log – INS_LOG_BAT_OPT auf 4 setzen, um es aufzuzeichnen',
  'needs a filter configuration': 'braucht eine Filterkonfiguration',
  '· {v} RPM': '· {v} U/min',
  'log frequency': 'Frequenz logarithmisch',
  'show RPM': 'U/min anzeigen',
  'notch bands': 'Notch-Bänder',
  'This log has no post-filter data, so only the pre-filter trace and the estimate are available. <mono>INS_LOG_BAT_OPT</mono> = 4 records both on the next flight.':
    'Dieses Log enthält keine Daten nach dem Filter; es gibt nur die Kurve vor dem Filter und die Schätzung. <mono>INS_LOG_BAT_OPT</mono> = 4 zeichnet beim nächsten Flug beides auf.',

  // ── filter/Spectrogram
  'Notch {n} · harmonic {h}{v}': 'Notch {n} · Harmonische {h}{v}',
  ' · {count} sources': ' · {count} Quellen',
  'IMU spectrogram': 'IMU-Spektrogramm',
  'Reset zoom': 'Zoom zurücksetzen',
  '{cols} columns · {bins} bins': '{cols} Spalten · {bins} Bins',
  'The motor noise moves with throttle, so it is a sloping band rather than a peak — and a dynamic notch chases it, so each line here is one notch following one motor through the flight, coloured by harmonic. A line riding the band is a notch doing its job; a line drifting beside it is one that is missing. Hover for the exact frequency and width, and <b>drag up or down to zoom</b> the frequency axis.':
    'Das Motorgeräusch wandert mit dem Gas und ist deshalb ein schräges Band statt einer Spitze – ein dynamischer Notch folgt ihm. Jede Linie hier ist ein Notch, der einem Motor durch den Flug folgt, gefärbt nach Harmonischer. Eine Linie auf dem Band ist ein Notch, der wirkt; eine Linie daneben verfehlt es. Für genaue Frequenz und Breite mit der Maus darüberfahren; <b>nach oben oder unten ziehen zoomt</b> die Frequenzachse.',
  'quiet': 'leise',
  'loud': 'laut',
  'Floor': 'Untergrenze',
  'to <mono>{hi} dB</mono>': 'bis <mono>{hi} dB</mono>',
  'transforming…': 'transformiere…',
  'Notch tracking': 'Notch-Verlauf',
  'showing <mono>{v}–{v2} Hz</mono> of <mono>{v3}</mono>':
    'zeigt <mono>{v}–{v2} Hz</mono> von <mono>{v3}</mono>',
  'Fundamental': 'Grundfrequenz',
  'Harmonic {h}': 'Harmonische {h}',

  // ── hooks/useVoiceInput
  'server · {engine}': 'Server · {engine}',
  'Nothing was recognised. Try again, closer to the microphone.':
    'Nichts erkannt. Näher am Mikrofon noch einmal versuchen.',
  'Microphone unavailable: {message}': 'Mikrofon nicht verfügbar: {message}',
  'Speech recognition: {error}': 'Spracherkennung: {error}',
  'No speech recognition available: install faster-whisper on the backend or use Chrome.':
    'Keine Spracherkennung verfügbar: faster-whisper im Backend installieren oder Chrome verwenden.',

  // ── lib/notch
  'RPM sensor': 'Drehzahlsensor',
  'ESC Telemetry': 'ESC-Telemetrie',
  'In-flight FFT': 'FFT im Flug',
  'RPM sensor 2': 'Drehzahlsensor 2',

  // ── lib/rotations
  'on a flat surface, right way up': 'waagerecht und richtig herum auf einer ebenen Fläche',
  'Left side down': 'Linke Seite unten',
  'resting on its left arms': 'auf den linken Armen liegend',
  'Right side down': 'Rechte Seite unten',
  'resting on its right arms': 'auf den rechten Armen liegend',
  'standing on its nose, tail straight up': 'auf der Nase stehend, Heck senkrecht nach oben,',
  'standing on its tail, nose straight up': 'auf dem Heck stehend, Nase senkrecht nach oben,',
  'turned fully over, on its back': 'ganz umgedreht, auf dem Rücken liegend,',
  'at least two attitudes are needed': 'mindestens zwei Lagen sind nötig',
  'none of the orientations fits these readings — was the drone held still, and in each attitude asked for?':
    'keine Einbaulage passt zu diesen Messwerten – wurde die Drohne ruhig und in jeder verlangten Lage gehalten?',

  // ── lib/webSerial
  'This browser cannot open USB ports. Use Chrome or Edge on a computer.':
    'Dieser Browser kann keine USB-Ports öffnen. Chrome oder Edge auf einem Computer verwenden.',
  'USB needs a secure page: open the dashboard over https, or on localhost.':
    'USB braucht eine sichere Seite: das Dashboard über https oder auf localhost öffnen.',
  'No port was chosen.': 'Es wurde kein Port gewählt.',
  'Could not open the port: {message}. Is another program (QGroundControl, Mission Planner) using it?':
    'Der Port konnte nicht geöffnet werden: {message}. Benutzt ihn ein anderes Programm (QGroundControl, Mission Planner)?',
  'The backend did not answer.': 'Das Backend hat nicht geantwortet.',
  'Could not reach the backend.': 'Das Backend ist nicht erreichbar.',
  'The backend refused the wire.': 'Das Backend hat das Kabel abgelehnt.',
  'The USB cable was unplugged.': 'Das USB-Kabel wurde abgezogen.',

  // ── views/FirmwareView
  'Ways to flash': 'Arten zu flashen',
  'Flash': 'Flashen',
  'Another version of ArduPilot, over USB. The settings stay, as long as the vehicle is the same.':
    'Eine andere Version von ArduPilot, über USB. Die Einstellungen bleiben, solange das Fahrzeug dasselbe ist.',
  'Flash {what}?': '{what} flashen?',
  'Erase and flash': 'Löschen und flashen',
  'Erases the whole chip, whatever is on it, and puts ArduPilot on it.': 'Löscht den ganzen Chip, egal was darauf ist, und spielt ArduPilot auf.',
  'Erase everything on the board, settings included, and flash {what}?': 'Alles auf dem Board löschen, auch die Einstellungen, und {what} flashen?',
  'Erase only': 'Nur löschen',
  'Erase': 'Löschen',
  'Erases the whole chip, whatever is on it.': 'Löscht den ganzen Chip, egal was darauf ist.',
  'Erase everything on the board, settings included?': 'Alles auf dem Board löschen, auch die Einstellungen?',
  'DFU mode: hold BOOT while plugging in USB.': 'DFU-Modus: BOOT halten und dabei USB einstecken.',
  'Boards': 'Boards',
  'Detect': 'Erkennen',
  'Loading the list…': 'Liste wird geladen…',
  'The list of ArduPilot could not be loaded. Is there internet?': 'Die Liste von ArduPilot ließ sich nicht laden. Gibt es Internet?',
  'Try again': 'Noch einmal',
  'There is no firmware for such a board.': 'Für so ein Board gibt es keine Firmware.',
  'It is one of these. Choose yours.': 'Es ist eines von diesen. Das eigene wählen.',
  'Version': 'Version',
  'Upload file': 'Datei laden',
  'Remove the file': 'Datei entfernen',
  'Downloading': 'Herunterladen',
  'Starting the bootloader': 'Bootloader starten',
  'Erasing': 'Löschen',
  'Writing': 'Schreiben',
  'Checking': 'Prüfen',
  'Please wait': 'Bitte warten',
  'Leave the board plugged in.': 'Das Board eingesteckt lassen.',
  'The board has restarted. Choose it once more.': 'Das Board ist neu gestartet. Noch einmal wählen.',
  // ── flash: what is chosen
  'This is not a firmware file for ArduPilot.': 'Das ist keine Firmware-Datei für ArduPilot.',
  'This file is damaged.': 'Diese Datei ist beschädigt.',
  'This file is not for the flash of an STM32 chip.': 'Diese Datei ist nicht für den Flash-Speicher eines STM32-Chips.',
  'There is no bootloader in this file. Use one that ends in _with_bl.hex.':
    'In dieser Datei ist kein Bootloader. Eine nehmen, die auf _with_bl.hex endet.',
  'This file has a bootloader in it. Use it with “Erase and flash”.': 'In dieser Datei ist ein Bootloader. Sie gehört zu „Löschen und flashen“.',
  'An .apj has no bootloader, and a full erase removes the one on the board. Use a file that ends in _with_bl.hex.':
    'Eine .apj hat keinen Bootloader, und der auf dem Board wird mit gelöscht. Eine Datei nehmen, die auf _with_bl.hex endet.',
  'ArduPilot has no file with a bootloader for this version.': 'Für diese Version hat ArduPilot keine Datei mit Bootloader.',
  'This browser cannot reach a board in DFU mode. Use Chrome or Edge.': 'Dieser Browser erreicht kein Board im DFU-Modus. Chrome oder Edge benutzen.',
  // ── flash: how it went
  'Done. The board starts with the new firmware.': 'Fertig. Das Board startet mit der neuen Firmware.',
  'Done. If the board does not start by itself, plug it in again.': 'Fertig. Startet das Board nicht von selbst, neu einstecken.',
  'Done. The chip is empty.': 'Fertig. Der Chip ist leer.',
  'Could not detect the flight controller': 'Der Flugcontroller wurde nicht erkannt',
  'The drone is armed. Disarm it first.': 'Die Drohne ist scharf. Zuerst entschärfen.',
  'The drone is still connected. Unplug it, then plug it in with BOOT held.':
    'Die Drohne ist noch verbunden. Ausstecken und mit gehaltenem BOOT wieder einstecken.',
  'The firmware could not be downloaded: {message}. Is there internet?': 'Die Firmware ließ sich nicht herunterladen: {message}. Gibt es Internet?',
  'This firmware is for another board.': 'Diese Firmware ist für ein anderes Board.',
  'This firmware is too large for the board.': 'Diese Firmware ist zu groß für das Board.',
  'What is on the board is not what was written. Flash it again.': 'Auf dem Board steht nicht, was geschrieben wurde. Noch einmal flashen.',
  'The board reported an error. Plug it in again and repeat it.': 'Das Board meldet einen Fehler. Neu einstecken und wiederholen.',
  'No board is plugged in.': 'Es ist kein Board eingesteckt.',
  'Firmware does not go over Bluetooth. Use the USB cable.': 'Firmware geht nicht über Bluetooth. Das USB-Kabel benutzen.',
  'Nothing answers on this port. Many boards show two: choose the other one.': 'Auf diesem Port antwortet nichts. Viele Boards zeigen zwei: den anderen wählen.',
  'There is no ArduPilot on this board. Use “Erase and flash”.': 'Auf diesem Board ist kein ArduPilot. „Löschen und flashen“ benutzen.',
  'The board does not answer.': 'Das Board antwortet nicht.',
  'The board refused to restart. Is it armed?': 'Das Board will nicht neu starten. Ist es scharf?',
  'The board did not start its bootloader. Use “Erase and flash”.': 'Das Board hat seinen Bootloader nicht gestartet. „Löschen und flashen“ benutzen.',
  'This board has a bootloader that RemoteFly does not know.': 'Den Bootloader dieses Boards kennt RemoteFly nicht.',
  'The connection to the board was lost. Is the cable plugged in?': 'Die Verbindung zum Board ist abgebrochen. Steckt das Kabel?',
  'No board in DFU mode is plugged in.': 'Es ist kein Board im DFU-Modus eingesteckt.',
  'No board in DFU mode was chosen.': 'Es wurde kein Board im DFU-Modus gewählt.',
  'The board could not be opened: {message}.': 'Das Board ließ sich nicht öffnen: {message}.',
  'The connection to the board was lost. Put it into DFU mode again and repeat it.':
    'Die Verbindung zum Board ist abgebrochen. Das Board noch einmal in den DFU-Modus bringen und wiederholen.',
  'The chip was locked. It is unlocked now. Put it into DFU mode again and repeat it.':
    'Der Chip war gesperrt und ist jetzt entsperrt. Das Board noch einmal in den DFU-Modus bringen und wiederholen.',
  'RemoteFly does not know this chip.': 'Diesen Chip kennt RemoteFly nicht.',
  'On Windows it needs the WinUSB driver first: install that with Zadig (zadig.akeo.ie).':
    'Unter Windows braucht es zuerst den WinUSB-Treiber: mit Zadig installieren (zadig.akeo.ie).',
  'On Linux your account needs the right to use it: run “echo \'SUBSYSTEM=="usb", ATTR{idVendor}=="0483", ATTR{idProduct}=="df11", TAG+="uaccess"\' | sudo tee /etc/udev/rules.d/70-dfu.rules”, then plug it in again.':
    'Unter Linux braucht das Benutzerkonto das Recht darauf: „echo \'SUBSYSTEM=="usb", ATTR{idVendor}=="0483", ATTR{idProduct}=="df11", TAG+="uaccess"\' | sudo tee /etc/udev/rules.d/70-dfu.rules“ ausführen, dann neu einstecken.',
  // ── what the backend says, and texts put together in the code
  ' or ': ' oder ',
  ' and ': ' und ',
  'light': 'hellen',
  'dark': 'dunklen',
  '{names} {n#measures/measure} the same: other names for this rotation, or a tilt too small to tell apart by hand.':
    '{names}: {n#misst/messen} dasselbe. Das sind andere Namen für diese Drehung oder eine Neigung, die sich von Hand nicht unterscheiden lässt.',
  ' and {n} more': ' und {n} weitere',
  '{bad#holds/hold} something this parameter cannot take. Fix or revert {bad#it/them} before writing.':
    '{bad#enthält einen Wert, den der Parameter nicht annimmt/enthalten Werte, die der Parameter nicht annimmt}. Vor dem Schreiben korrigieren oder zurücksetzen.',
  '{bad#holds/hold} something this parameter cannot take. Fix or revert {bad#it/them} before writing the other {n}.':
    '{bad#enthält einen Wert, den der Parameter nicht annimmt/enthalten Werte, die der Parameter nicht annimmt}. Erst korrigieren oder zurücksetzen, dann {n} weitere {n#Änderung/Änderungen} schreiben.',
  ' {n} {n#setting/settings} can only be set after the reboot: restart, and the port it belongs to will offer to finish.':
    ' {n} {n#Einstellung geht/Einstellungen gehen} erst nach dem Neustart: neu starten, dann bietet der zugehörige Port an, die Einrichtung abzuschließen.',
  '{name} on SERIAL{port}: {n} {n#change/changes} ready. Write them with the bar at the bottom, then reboot.':
    '{name} an SERIAL{port}: {n} {n#Änderung/Änderungen} bereit. Mit der Leiste unten schreiben, dann neu starten.',
  'READ': 'GELESEN',
  'INCOMPLETE': 'UNVOLLSTÄNDIG',
  'READING': 'LIEST',
  'FAILED': 'FEHLER',
  'CANCELLED': 'ABGEBROCHEN',
  'RUNNING': 'LÄUFT',
  'DONE': 'FERTIG',
  'written': 'geschrieben',
  'the left edge': 'an den linken Rand',
  'the right edge': 'an den rechten Rand',
  'the top edge': 'an den oberen Rand',
  'the bottom edge': 'an den unteren Rand',
  'the top-left corner': 'in die linke obere Ecke',
  'the top-right corner': 'in die rechte obere Ecke',
  'the bottom-left corner': 'in die linke untere Ecke',
  'the bottom-right corner': 'in die rechte untere Ecke',
  'top': 'oben',
  'middle': 'Mitte',
  'bottom': 'unten',
  'left': 'links',
  'centre': 'Mitte',
  'right': 'rechts',
  'capturing': 'Aufnahme läuft',
  'fitting': 'Anpassung läuft',
  'paused': 'pausiert',
  'fitted': 'angepasst',
  'verifying': 'Prüfung läuft',
  'error': 'Fehler',
  'Reprojection error': 'Reprojektionsfehler',
  'good': 'gut',
  'acceptable for an analog feed': 'akzeptabel für ein analoges Bild',
  'high: some views are bad, or the views do not agree':
    'hoch: Einige Aufnahmen sind schlecht oder passen nicht zusammen',
  'Principal point': 'Bildhauptpunkt',
  'a lens is rarely that far off centre: the views did not cover the frame evenly':
    'so weit außermittig ist eine Linse selten: Die Aufnahmen haben das Bild nicht gleichmäßig abgedeckt',
  'near the centre, as it should be': 'nahe der Mitte, wie es sein soll',
  'Edge linearity': 'Linearität am Rand',
  'saturated: peripheral angles will read too small':
    'gesättigt: Winkel am Rand werden zu klein angezeigt',
  'the edges are under-constrained: more views in the corners would help':
    'die Ränder sind zu wenig bestimmt: Mehr Aufnahmen in den Ecken würden helfen',
  'the model holds out to the edge of the picture': 'das Modell stimmt bis zum Bildrand',
  'Board lines after undistortion': 'Boardlinien nach der Entzerrung',
  'a straight line must stay straight; what is left is error. These are the views the fit saw: the check below uses new ones.':
    'Eine gerade Linie muss gerade bleiben; was übrig bleibt, ist Fehler. Das sind die Aufnahmen aus der Anpassung: Die Prüfung unten nimmt neue.',
  'The model explains the lens.': 'Das Modell beschreibt die Linse.',
  'Acceptable for an analog feed.': 'Akzeptabel für ein analoges Bild.',
  'The board\'s lines stay bent after undistortion. Recapture, pushing the board into the corners and tilting it 30–45°.':
    'Die Linien des Boards bleiben nach der Entzerrung krumm. Neu aufnehmen, dabei das Board in die Ecken bringen und um 30–45° neigen.',
  'looking for the board': 'Suche das Board',
  'a mission took the camera': 'Eine Mission hat die Kamera übernommen',
  'no picture from the camera': 'Kein Bild von der Kamera',
  'view taken by hand': 'Aufnahme von Hand gemacht',
  'no board in view': 'Kein Board im Bild',
  'the board is moving: hold it still': 'Das Board bewegt sich: ruhig halten',
  'view taken: move the board to another part of the picture':
    'Aufnahme gemacht: Board in einen anderen Bildbereich bewegen',
  'Only 1 usable view(s): not enough to judge. Run it again with the board in different places.':
    'Nur 1 brauchbare Aufnahme: zu wenig für ein Urteil. Mit dem Board an anderen Stellen wiederholen.',
  'Set the drone_agent folder first (Setup → Flight stack).':
    'Zuerst den drone_agent-Ordner einstellen (Setup → Flug-Stack).',
  'opencv-python is not installed in the dashboard\'s Python.':
    'opencv-python ist im Python des Dashboards nicht installiert.',
  'No such drone (it may have been deleted).':
    'Diese Drohne gibt es nicht (vielleicht wurde sie gelöscht).',
  'no such drone (it may have been deleted)':
    'Diese Drohne gibt es nicht (vielleicht wurde sie gelöscht).',
  'The board needs 2–30 inner corners each way, and a different number each way.':
    'Das Board braucht 2–30 Innenecken je Richtung, in beiden Richtungen verschieden viele.',
  'Square size: between 5 and 200 mm.': 'Quadratgröße: zwischen 5 und 200 mm.',
  'A mission has the camera: calibrate after the landing.':
    'Eine Mission benutzt die Kamera: nach der Landung kalibrieren.',
  'In the simulator, calibrate with camera 0 (the simulated feed).':
    'Im Simulator mit Kamera 0 kalibrieren (dem simulierten Bild).',
  'Inner corners: 2–30 each way, and a different number each way (a 10×7-square board has 9×6).':
    'Innenecken: 2–30 je Richtung, in beiden Richtungen verschieden viele (ein Board mit 10×7 Quadraten hat 9×6).',
  'There is no paused capture to go on with.': 'Es gibt keine pausierte Aufnahme zum Fortsetzen.',
  'Not capturing.': 'Es läuft keine Aufnahme.',
  'No board in view to take.': 'Kein Board im Bild, das sich aufnehmen ließe.',
  'Already fitting.': 'Die Anpassung läuft schon.',
  'Nothing to fit yet.': 'Noch nichts zum Anpassen.',
  'No such fit.': 'Diese Anpassung gibt es nicht.',
  'Fit a calibration first.': 'Zuerst eine Kalibrierung anpassen.',
  'Fit the lens first: the tilt is measured against it.':
    'Zuerst die Linse anpassen: Die Neigung wird mit ihr gemessen.',
  'Lens height: between 0.02 and 3 m.': 'Höhe der Linse: zwischen 0.02 und 3 m.',
  'Height of the mark: between 0.05 and 6 m.': 'Höhe der Marke: zwischen 0.05 und 6 m.',
  'Click where the wall meets the floor, or give the distance to the wall.':
    'Anklicken, wo die Wand auf den Boden trifft, oder den Abstand zur Wand angeben.',
  'The point where the wall meets the floor must be inside the picture.':
    'Der Punkt, an dem die Wand auf den Boden trifft, muss im Bild liegen.',
  'Distance to the wall: between 0.3 and 20 m.': 'Abstand zur Wand: zwischen 0.3 und 20 m.',
  'No distance puts the floor line and the mark where they are: the two heights cannot both be right, or the point clicked is not where the wall meets the floor.':
    'Kein Abstand bringt Bodenlinie und Marke dorthin, wo sie sind: Die beiden Höhen können nicht beide stimmen, oder der angeklickte Punkt ist nicht der, an dem die Wand auf den Boden trifft.',
  'Those are the three numbers out of the stack\'s documentation, not measurements. Measure your own: at 2.5 m one degree of tilt is a quarter of a metre of range.':
    'Das sind die drei Zahlen aus der Dokumentation des Stacks, keine Messwerte. Selbst messen: Bei 2.5 m Abstand macht ein Grad Neigung einen Viertelmeter Entfernung aus.',
  'That is nose-down, which is unusual for an FPV mount: check which height is which.':
    'Das wäre mit der Nase nach unten, ungewöhnlich für eine FPV-Kamera: prüfen, welche Höhe welche ist.',
  'Fit the lens first.': 'Zuerst die Linse anpassen.',
  'No picture from the camera.': 'Kein Bild von der Kamera.',
  'Nothing to save: fit a calibration first.':
    'Nichts zu speichern: zuerst eine Kalibrierung anpassen.',
  'This fit was marked Recapture. Confirm to save it anyway.':
    'Diese Anpassung wurde mit „Neu aufnehmen“ bewertet. Zum Speichern bestätigen.',
  'File name: letters, digits, dots, dashes and underscores, ending in .json, no folders (e.g. camera_3.5in_cinewhoop.json).':
    'Dateiname: Buchstaben, Ziffern, Punkte, Binde- und Unterstriche, Endung .json, keine Ordner (z. B. camera_3.5in_cinewhoop.json).',
  'A mission is flying: save the calibration after the landing.':
    'Eine Mission fliegt: die Kalibrierung nach der Landung speichern.',
  'Accelerometer calibration saved.': 'Kalibrierung des Beschleunigungssensors gespeichert.',
  'Accelerometer calibration failed.': 'Kalibrierung des Beschleunigungssensors fehlgeschlagen.',
  'Compass calibration saved. Reboot to use the new offsets.':
    'Kompasskalibrierung gespeichert. Neu starten, um die neuen Offsets zu verwenden.',
  'Compass calibration finished — accept it to save the offsets.':
    'Kompasskalibrierung abgeschlossen – annehmen, um die Offsets zu speichern.',
  'Compass calibration failed.': 'Kompasskalibrierung fehlgeschlagen.',
  'Compass calibration failed — a compass is mounted or rotated differently than its parameters say.':
    'Kompasskalibrierung fehlgeschlagen – ein Kompass ist anders eingebaut oder gedreht, als seine Parameter sagen.',
  'Compass calibration failed — the measured field strength is out of range — look for a magnet or a current near the compass.':
    'Kompasskalibrierung fehlgeschlagen – die gemessene Feldstärke liegt außerhalb des Bereichs; nach einem Magneten oder einem Strom in der Nähe des Kompasses suchen.',
  'Hold the drone still and level…': 'Drohne ruhig und waagerecht halten…',
  'Rotate the drone slowly around every axis.': 'Die Drohne langsam um jede Achse drehen.',
  'Offsets saved. Reboot to use them.': 'Offsets gespeichert. Neu starten, um sie zu verwenden.',
  'Compass calibration stopped.': 'Kompasskalibrierung gestoppt.',
  'Level calibration saved.': 'Waagerecht-Kalibrierung gespeichert.',
  'asking the flight controller for its parameter list':
    'frage den Flugcontroller nach seiner Parameterliste',
  'the link changed': 'Die Verbindung hat gewechselt.',
  'the flight controller is rebooting': 'Der Flugcontroller startet neu.',
  'the flight controller has restarted': 'Der Flugcontroller hat neu gestartet.',
  'the flight controller did not answer the parameter request. Is it connected and out of a mission?':
    'Der Flugcontroller hat auf die Parameteranfrage nicht geantwortet. Ist er verbunden und nicht in einer Mission?',
  'no parameters arrived': 'es kamen keine Parameter an',
  'no MAVLink link to the drone': 'keine MAVLink-Verbindung zur Drohne',
  'no MAVLink link to the drone: nothing to read parameters from':
    'keine MAVLink-Verbindung zur Drohne: Parameter lassen sich nicht lesen',
  'no MAVLink link to the drone: use the radio':
    'keine MAVLink-Verbindung zur Drohne: die Funke benutzen',
  'a read is already running': 'es wird bereits gelesen',
  'a write is in progress: try again in a moment':
    'es wird gerade geschrieben: gleich noch einmal versuchen',
  'another write is in progress': 'es wird bereits geschrieben',
  'nothing could be sent to the drone': 'an die Drohne konnte nichts gesendet werden',
  'not a parameter this flight controller reported':
    'diesen Parameter hat der Flugcontroller nicht gemeldet',
  'not a finite number': 'keine endliche Zahl',
  'no fresh heartbeat from the flight controller': 'kein aktueller Heartbeat vom Flugcontroller',
  'no fresh heartbeat from the flight controller, so whether it is armed is unknown':
    'kein aktueller Heartbeat vom Flugcontroller; ob er scharf ist, ist unbekannt',
  'the drone is armed. Logs are fetched on the ground: this uses the link it is flying on.':
    'Die Drohne ist scharf. Logs werden am Boden geholt: Das benutzt die Verbindung, über die sie fliegt.',
  'the drone is armed. Disarm before testing motors.':
    'Die Drohne ist scharf. Vor dem Motortest entschärfen.',
  'the drone is armed — disarm before changing how the dashboard reaches it':
    'Die Drohne ist scharf – entschärfen, bevor die Verbindung gewechselt wird.',
  'the drone is armed: disarm before rebooting':
    'Die Drohne ist scharf: vor dem Neustart entschärfen.',
  'A mission is running.': 'Eine Mission läuft.',
  'A mission is running. Stop it before rebooting.':
    'Eine Mission läuft. Vor dem Neustart stoppen.',
  'A mission is running and controls arming. Use Stop or Emergency Land.':
    'Eine Mission läuft und steuert das Scharfschalten. Stopp oder Notlandung benutzen.',
  'A mission is flying with this drone: change it after the landing.':
    'Mit dieser Drohne fliegt gerade eine Mission: nach der Landung ändern.',
  'A mission is flying: change the drone after the landing.':
    'Eine Mission fliegt: die Drohne nach der Landung wechseln.',
  'A mission is flying on this link. Read or write parameters after the landing.':
    'Eine Mission fliegt über diese Verbindung. Parameter nach der Landung lesen oder schreiben.',
  'A mission is flying on this link. Fetch logs after the landing.':
    'Eine Mission fliegt über diese Verbindung. Logs nach der Landung holen.',
  'the camera cannot be changed during a mission':
    'Die Kamera lässt sich während einer Mission nicht wechseln.',
  'the instruction is empty': 'Die Anweisung ist leer.',
  'no such quick mission': 'Diese Schnellmission gibt es nicht.',
  'no such camera mission': 'Diese Kamera-Mission gibt es nicht.',
  'too many parameters at once: 200 at most': 'zu viele Parameter auf einmal: höchstens 200',
  'read the parameters from the drone first: without them a file cannot be compared against anything':
    'Zuerst die Parameter von der Drohne lesen: Ohne sie lässt sich eine Datei nicht vergleichen.',
  'read the parameters from the drone first': 'Zuerst die Parameter von der Drohne lesen.',
  'that file is too large to be a parameter list':
    'Diese Datei ist zu groß für eine Parameterliste.',
  'no such backup': 'Diese Sicherung gibt es nicht.',
  'the request must confirm the propellers are off':
    'Es muss bestätigt sein, dass die Propeller ab sind.',
  'the backend is running the simulator': 'Das Backend läuft im Simulator.',
  'no serial port given': 'Kein serieller Port angegeben.',
  'baud must be a number': 'Die Baudrate muss eine Zahl sein.',
  'baud is out of range': 'Die Baudrate liegt außerhalb des Bereichs.',
  'could not open the port': 'Der Port konnte nicht geöffnet werden.',
  'could not list the logs': 'Die Logs konnten nicht aufgelistet werden.',
  'no such log': 'Dieses Log gibt es nicht.',
  'a log transfer is already running': 'Es wird bereits ein Log übertragen.',
  'a log transfer is running': 'Es wird gerade ein Log übertragen.',
  'the flight controller listed no logs': 'Der Flugcontroller hat keine Logs gelistet.',
  'asking for the log': 'fordere das Log an',
  'stopped. What arrived is kept.': 'Gestoppt. Was angekommen ist, bleibt erhalten.',
  'stopped. What arrived is kept: asking for this log again carries on from here.':
    'Gestoppt. Was angekommen ist, bleibt erhalten: Dasselbe Log erneut zu holen macht hier weiter.',
  'Give the drone a name.': 'Der Drohne einen Namen geben.',
  'Keep the name under 40 characters.': 'Der Name darf höchstens 40 Zeichen haben.',
  'The airframe label is needed: it goes into every flight log.':
    'Die Airframe-Bezeichnung ist nötig: Sie steht in jedem Fluglog.',
  'Airframe: letters, digits, dots, dashes and underscores, no spaces (e.g. 3.5in-cinewhoop).':
    'Airframe: Buchstaben, Ziffern, Punkte, Binde- und Unterstriche, keine Leerzeichen (z. B. 3.5in-cinewhoop).',
  'The camera file must be a .json file (e.g. camera_3inchDrone.json).':
    'Die Kameradatei muss eine .json-Datei sein (z. B. camera_3inchDrone.json).',
  'Altitude limit: give a number in metres.': 'Höhengrenze: eine Zahl in Metern angeben.',
  'no file: the stack would assume a field of view':
    'keine Datei: Der Stack würde ein Sichtfeld annehmen',
  'set the drone_agent folder first (Flight stack)':
    'zuerst den drone_agent-Ordner einstellen (Flug-Stack)',
  'too large to be a calibration file': 'zu groß für eine Kalibrierungsdatei',
  'not readable as JSON': 'nicht als JSON lesbar',
  'not a camera calibration (it has no fx)': 'keine Kamerakalibrierung (fx fehlt)',
  'no width_px/height_px: the camera cannot be opened at the calibrated size':
    'kein width_px/height_px: Die Kamera lässt sich nicht in der kalibrierten Größe öffnen',
  'Simulated FPV feed': 'Simuliertes FPV-Bild',
  'simulator': 'Simulator',
  'capture card?': 'Capture-Karte?',
  'built-in camera': 'eingebaute Kamera',
  'metadata node (no pictures)': 'Metadaten-Knoten (keine Bilder)',
  'press Probe to see its picture': 'Suchen drücken, um das Bild zu sehen',
  'opencv-python is not installed': 'opencv-python ist nicht installiert',
  'the camera stopped delivering frames': 'Die Kamera liefert keine Bilder mehr',
  'drone_agent not found: set Mission > drone_agent folder in Setup (the folder with run_mission.py)':
    'drone_agent nicht gefunden: im Setup unter Mission den drone_agent-Ordner einstellen (den Ordner mit run_mission.py)',
  'set in Setup': 'im Setup eingestellt',
  'the dashboard\'s own Python': 'das Python des Dashboards',
  'already armed': 'bereits scharf',
  'already disarmed': 'bereits unscharf',
  'the flight controller refused': 'der Flugcontroller hat abgelehnt',
  'the flight controller refused: it is flying': 'der Flugcontroller hat abgelehnt: Er fliegt',
  'no answer from the flight controller': 'keine Antwort vom Flugcontroller',
  'not confirmed: take over with the radio': 'nicht bestätigt: mit der Funke übernehmen',
  // answers to a request, and fallbacks where no reason came with it
  'not sent': 'nicht gesendet',
  'reboot refused': 'Neustart abgelehnt',
  'the read could not start': 'das Lesen konnte nicht starten',
  'no read is running': 'es wird gerade nicht gelesen',
  'nothing to cancel': 'es gibt nichts abzubrechen',
  'no changes were sent': 'es wurden keine Änderungen gesendet',
  'download failed': 'Herunterladen fehlgeschlagen',
  'could not listen again': 'der Funk-Empfang ließ sich nicht wieder starten',
  'could not start': 'der Start war nicht möglich',
  'nothing to stop': 'es gibt nichts zu stoppen',
  'nothing is being fetched': 'es wird nichts geholt',
  'not erased': 'nicht gelöscht',
  'pyserial is not installed on the machine running the backend. Install it with: pip install pyserial':
    'pyserial ist auf dem Computer des Backends nicht installiert. Installieren mit: pip install pyserial',
  'no speech-to-text engine on the server; the browser\'s is used':
    'keine Spracherkennung auf dem Server; die des Browsers wird benutzt',
  'built-in descriptions for the parameters this aircraft is tuned on; others show their group and value':
    'eingebaute Beschreibungen für die Parameter, mit denen dieses Fluggerät eingestellt wird; andere zeigen Gruppe und Wert',
  'fitting the lens model': 'Linsenmodell wird angepasst',
  // approving a plan, starting a mission
  'that plan is not the one waiting for approval': 'dieser Plan wartet nicht auf Freigabe',
  'this plan cannot be flown (it failed the checks or was refused)':
    'dieser Plan kann nicht geflogen werden (Prüfung nicht bestanden oder abgelehnt)',
  'no heartbeat from the flight controller: check the link': 'kein Heartbeat vom Flugcontroller: Verbindung prüfen',
  'the drone is already armed: land and disarm it first': 'die Drohne ist bereits scharf: zuerst landen und entschärfen',
  'hold position at 1 m': 'Position auf 1 m halten',
  'settle at 1 m': 'auf 1 m zur Ruhe kommen',
  'turn a full circle on the spot': 'einmal ganz auf der Stelle drehen',
  'hold before landing': 'vor der Landung schweben',
  // the approach fields in Setup
  'the longest approach step must be between 0.2 and 3.0 m': 'der längste Annäherungsschritt muss zwischen 0.2 und 3.0 m liegen',
  'the most approach steps must be a whole number, 0 (no limit) or more':
    'die Höchstzahl der Annäherungsschritte muss eine ganze Zahl sein, 0 (unbegrenzt) oder mehr',
  'the most approach travel must be 0 (no limit) or more metres':
    'der längste Weg aller Annäherungsschritte muss 0 (unbegrenzt) oder mehr Meter sein',
  // why a plan did not pass the stack's checks
  'the reply must be one JSON object': 'die Antwort muss ein einzelnes JSON-Objekt sein',
  'no JSON object in the reply': 'kein JSON-Objekt in der Antwort',
  '"steps" must be a list': '„steps“ muss eine Liste sein',
  '"cannot_do" must be a string': '„cannot_do“ muss ein Text sein',
  'no steps and no "cannot_do": give one or the other': 'weder Schritte noch „cannot_do“: Eines von beiden muss da sein',
  'both steps and "cannot_do" were given: if any part of the instruction cannot be done, return no steps':
    'Schritte und „cannot_do“ zugleich: Geht ein Teil der Anweisung nicht, darf der Plan keine Schritte haben',
  'params must be an object': 'params muss ein Objekt sein',
  'move needs forward_m and/or right_m': 'move braucht forward_m und/oder right_m',
  'Flight|chip': 'Flug-',
}
