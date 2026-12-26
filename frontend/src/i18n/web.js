// What the version without a backend says differently, in both languages.
//
// The key is the English text in the component, as in de.js. `en` replaces it
// where that text talks about the backend, a mission or the slow radio; without
// `en` the text exists only in this version, and `de` is its translation.
export default {
  // ── the connection
  'BACKEND OFF': { en: 'LOADING', de: 'LÄDT' },
  'backend off': { en: 'loading', de: 'lädt' },
  'Radio link': { en: 'Connection', de: 'Verbindung' },
  'Not connected.': { de: 'Nicht verbunden.' },
  'Connect the drone by USB or radio': { de: 'Die Drohne über USB oder Funk verbinden' },
  'The flight controller, or an external ELRS module (460800 baud). Your browser asks which port.':
    { de: 'Der Flugcontroller oder ein externes ELRS-Modul (460800 Baud). Der Browser fragt nach dem Port.' },
  'The port is open ({device}), nothing has arrived yet.': { de: 'Der Port ist offen ({device}), noch nichts angekommen.' },
  'Nothing arrives on this USB port. Click USB at the top for help.':
    { de: 'Auf diesem USB-Port kommt nichts an. Oben auf USB klicken, dort steht Hilfe.' },
  'Nothing arrives on this port. Many flight controllers show two: choose the other one. On a USB-to-serial adapter, check the baud rate.':
    { de: 'Auf diesem Port kommt nichts an. Viele Flugcontroller zeigen zwei: den anderen wählen. Bei einem USB-Seriell-Adapter die Baudrate prüfen.' },
  'The USB cable was unplugged. Plug it in again and the connection comes back by itself.':
    { de: 'Das USB-Kabel wurde abgezogen. Wieder einstecken, dann kommt die Verbindung von selbst zurück.' },
  'The USB cable was unplugged. Plug it in again, or choose another port.':
    { de: 'Das USB-Kabel wurde abgezogen. Wieder einstecken oder einen anderen Port wählen.' },
  'The flight controller is restarting. If it does not come back, choose the port again.':
    { de: 'Der Flugcontroller startet neu. Kommt er nicht zurück, den Port erneut wählen.' },
  'No heartbeat {s} s after the reboot. Check the USB cable, or choose the port again.':
    { de: 'Kein Heartbeat {s} s nach dem Neustart. Das USB-Kabel prüfen oder den Port erneut wählen.' },
  'The page could not be loaded completely. Reload it.':
    { de: 'Die Seite wurde nicht vollständig geladen. Neu laden.' },
  'No answer. Use the radio, then reload this page.':
    { de: 'Keine Antwort. Die Funke benutzen, danach diese Seite neu laden.' },
  'no answer from the port': { de: 'keine Antwort vom Port' },
  'On Linux your account also needs the right to use serial ports: run “sudo usermod -aG dialout $USER”, then log in again.':
    { de: 'Unter Linux braucht das Benutzerkonto außerdem das Recht auf serielle Ports: „sudo usermod -aG dialout $USER“ ausführen, dann neu anmelden.' },

  // ── the radio and its helper
  'Radio (ELRS over Wi-Fi)': { de: 'Funk (ELRS über WLAN)' },
  'Through a small helper program on this computer.': { de: 'Über ein kleines Hilfsprogramm auf diesem Computer.' },
  'helper stopped': { de: 'Hilfsprogramm aus' },
  'The radio helper has stopped. Start it again and the connection comes back by itself.':
    { de: 'Das Hilfsprogramm für den Funk läuft nicht mehr. Neu starten, dann kommt die Verbindung von selbst zurück.' },
  'Nothing arrives from the drone. Click RADIO at the top for help.':
    { de: 'Von der Drohne kommt nichts an. Oben auf FUNK klicken, dort steht Hilfe.' },
  'ELRS module at {at}.': { de: 'ELRS-Modul unter {at}.' },
  'The ELRS module answers, but nothing comes from the drone. Is it switched on?':
    { de: 'Das ELRS-Modul antwortet, aber von der Drohne kommt nichts. Ist sie eingeschaltet?' },
  'Nothing arrives from the ELRS module.': { de: 'Vom ELRS-Modul kommt nichts an.' },
  'Is this computer in its Wi-Fi? “ExpressLRS TX Backpack …”, password “expresslrs”.':
    { de: 'Ist dieser Computer in dessen WLAN? „ExpressLRS TX Backpack …“, Passwort „expresslrs“.' },
  'Is Link Mode set to MAVLink in the ELRS Lua script, and Backpack → Telemetry to WiFi?':
    { de: 'Steht im ELRS-Lua-Skript „Link Mode“ auf MAVLink und „Backpack → Telemetry“ auf WiFi?' },
  'Does the firewall let Python through?': { de: 'Lässt die Firewall Python durch?' },
  'Listening for the ELRS module, nothing has arrived yet.': { de: 'Lauscht auf das ELRS-Modul, noch nichts angekommen.' },

  'Connect by radio': { de: 'Über Funk verbinden' },
  'A web page cannot receive the Wi-Fi data of an ELRS module. A small helper program on this computer passes it on, to this page only.':
    { de: 'Eine Webseite kann die WLAN-Daten eines ELRS-Moduls nicht empfangen. Ein kleines Hilfsprogramm auf diesem Computer reicht sie weiter, nur an diese Seite.' },
  'Your computer': { de: 'Dieser Computer' },
  'Download the helper': { de: 'Das Hilfsprogramm herunterladen' },
  'Start it and leave its window open': { de: 'Starten und das Fenster offen lassen' },
  'Double-click the file. If Windows asks about the firewall, allow access.':
    { de: 'Die Datei doppelklicken. Fragt Windows nach der Firewall, den Zugriff zulassen.' },
  'Windows does not know the file? Install Python from the Microsoft Store first.':
    { de: 'Windows kennt die Datei nicht? Zuerst Python aus dem Microsoft Store installieren.' },
  'Open a terminal, paste this line and press Enter:': { de: 'Ein Terminal öffnen, diese Zeile einfügen und Enter drücken:' },
  'If the Mac offers to install developer tools, accept: Python is part of them.':
    { de: 'Bietet der Mac an, Entwicklertools zu installieren, zustimmen: Python gehört dazu.' },
  'Copy': { de: 'Kopieren' },
  'Copied': { de: 'Kopiert' },
  'Join the Wi-Fi of the ELRS module': { de: 'Mit dem WLAN des ELRS-Moduls verbinden' },
  'Its name is “ExpressLRS TX Backpack …”, the password “expresslrs”. This page goes on working without internet.':
    { de: 'Es heißt „ExpressLRS TX Backpack …“, das Passwort ist „expresslrs“. Diese Seite läuft ohne Internet weiter.' },
  'It is not there? In the ELRS Lua script, set Link Mode to MAVLink and Backpack → Telemetry to WiFi.':
    { de: 'Es ist nicht da? Im ELRS-Lua-Skript „Link Mode“ auf MAVLink und „Backpack → Telemetry“ auf WiFi stellen.' },
  'Connect': { de: 'Verbinden' },
  'Your browser asks once whether this page may access other apps on this device. Allow it.':
    { de: 'Der Browser fragt einmal, ob diese Seite auf andere Apps auf diesem Gerät zugreifen darf. Das zulassen.' },
  'Waiting for the helper. The page connects by itself as soon as it runs.':
    { de: 'Warte auf das Hilfsprogramm. Sobald es läuft, verbindet sich die Seite von selbst.' },
  'If nothing happens although the helper is running: this browser may block the way to it. Use Chrome or Edge.':
    { de: 'Tut sich nichts, obwohl das Hilfsprogramm läuft: Dieser Browser sperrt womöglich den Weg dorthin. Chrome oder Edge verwenden.' },
  'No helper is needed for an external ELRS module on a USB cable: choose USB and 460800 baud.':
    { de: 'Ein externes ELRS-Modul am USB-Kabel braucht kein Hilfsprogramm: USB und 460800 Baud wählen.' },

  'Open RemoteFly in a window of its own': { de: 'RemoteFly in einem eigenen Fenster öffnen' },

  // why there is no radio (engine/radioPort.js, api/client.web.js)
  'The radio helper is not running on this computer.': { de: 'Das Hilfsprogramm für den Funk läuft auf diesem Computer nicht.' },
  'The helper that is running is too old. Close and delete it, then download it here again and start that one.':
    { de: 'Das laufende Hilfsprogramm ist zu alt. Es schließen und löschen, dann hier neu herunterladen und dieses starten.' },
  'The helper that is running was downloaded from another website. Close and delete it, then download it here again and start that one.':
    { de: 'Das laufende Hilfsprogramm stammt von einer anderen Webseite. Es schließen und löschen, dann hier neu herunterladen und dieses starten.' },
  'Another page on this computer is using the radio. Close it, or disconnect it there.':
    { de: 'Eine andere Seite auf diesem Computer benutzt den Funk. Sie schließen oder dort trennen.' },
  'Another program on this computer is using the radio: QGroundControl, Mission Planner, or RemoteFly with Auto-Flight. Close it.':
    { de: 'Ein anderes Programm auf diesem Computer benutzt den Funk: QGroundControl, Mission Planner oder RemoteFly mit Auto-Flight. Es schließen.' },
  'The browser blocks the way to the helper. Click the icon left of the address and switch on “Apps on device”.':
    { de: 'Der Browser sperrt den Weg zum Hilfsprogramm. Auf das Symbol links neben der Adresse klicken und „Apps auf dem Gerät“ einschalten.' },

  // ── landing
  'The drone is descending in LAND. The mission is stopped.':
    { en: 'The drone is descending in LAND.', de: 'Die Drohne sinkt in LAND.' },
  'The drone is disarmed on the ground and no mission is running: nothing to land.':
    { en: 'The drone is disarmed on the ground: nothing to land.', de: 'Die Drohne steht unscharf am Boden: nichts zu landen.' },
  'Sends LAND directly to the flight controller. No LLM involved.':
    { en: 'Sends LAND directly to the flight controller.', de: 'Sendet LAND direkt an den Flugcontroller.' },
  'Nothing sent: the drone is disarmed on the ground and no mission is running.':
    { en: 'Nothing sent: the drone is disarmed on the ground.', de: 'Nichts gesendet: die Drohne steht unscharf am Boden.' },
  'Landing cancelled: flight controller in {mode}. Fly it with the radio; the mission stays stopped.':
    { en: 'Landing cancelled: flight controller in {mode}. Fly it with the radio.',
      de: 'Landung abgebrochen: Flugcontroller in {mode}. Mit der Funke fliegen.' },

  // ── status
  'Last report {s} s ago. A running mission turns SYS_STATUS off to keep the radio link free.':
    { en: 'Last report {s} s ago.', de: 'Letzter Bericht vor {s} s.' },

  // ── parameters
  'This tab configures the flight controller by changing its parameters, so it needs the parameter table first. Reading it takes a while over this radio.':
    { en: 'This tab configures the flight controller by changing its parameters, so it needs the parameter table first. Reading it takes a few seconds over USB, and longer over the radio.',
      de: 'Dieser Tab konfiguriert den Flugcontroller über seine Parameter und braucht daher zuerst die Parametertabelle. Das Lesen dauert über USB einige Sekunden, über Funk länger.' },
  'Nothing has been read yet. The whole table comes down the telemetry link, which takes a while on this radio.':
    { en: 'Nothing has been read yet.', de: 'Noch nichts gelesen.' },
  "The flight controller's parameters are not here yet. Reading them asks for the whole table over the telemetry link; it takes a while on this radio and can be stopped at any time.":
    { en: "The flight controller's parameters are not here yet. Reading them takes a few seconds over USB, and longer over the radio.",
      de: 'Die Parameter des Flugcontrollers sind noch nicht da. Das Lesen dauert über USB einige Sekunden, über Funk länger.' },
  'Every write saves the whole table first. To undo one, compare its backup and write the differences back.':
    { en: 'Every write saves the whole table first, in this browser. To undo one, compare its backup and write the differences back.',
      de: 'Vor jedem Schreiben wird die ganze Tabelle in diesem Browser gesichert. Zum Rückgängigmachen die Sicherung vergleichen und die Unterschiede zurückschreiben.' },

  'the flight controller did not answer the parameter request. Is it connected?':
    { de: 'Der Flugcontroller hat auf die Anfrage nach den Parametern nicht geantwortet. Ist er verbunden?' },
  'could not download the parameter definitions. This computer needs to reach ardupilot.org.':
    { de: 'Die Parameterbeschreibungen ließen sich nicht herunterladen. Dieser Computer muss ardupilot.org erreichen können.' },

  // ── logs
  'They come down the same radio the drone flies on, 90 bytes at a time. Expect {v} per megabyte: for a whole flight, the SD card is faster. Short logs are fine over the air.':
    { en: 'Expect {v} per megabyte on this connection. For a whole flight, the SD card is often faster.',
      de: 'Bei dieser Verbindung pro Megabyte mit {v} rechnen. Für einen ganzen Flug ist die SD-Karte oft schneller.' },
  'roughly 1 kB/s on this radio': { en: 'estimated', de: 'geschätzt' },
  'Kept in this browser. Save a log as a file to use it elsewhere.':
    { de: 'In diesem Browser gespeichert. Ein Log als Datei sichern, um es anderswo zu benutzen.' },
  'Delete?': { de: 'Löschen?' },
  'or choose one — logs are on the SD card, or pull one over the radio on the Flight controller logs page.':
    { en: 'or choose one — logs are on the SD card, or fetch one on the Flight controller logs page.',
      de: 'oder eines wählen – Logs liegen auf der SD-Karte oder lassen sich auf der Seite „Logs des Flugcontrollers“ holen.' },
}
