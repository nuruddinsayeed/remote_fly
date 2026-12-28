// What the version without a backend says differently on a phone or a tablet,
// where it is an app (lib/shell.web.js) and not a page in a browser on a
// computer. As in web.js: the key is the English text in the component.
export default {
  // ── the connection
  'USB cable on this computer': { en: 'USB cable', de: 'USB-Kabel' },
  'USB cable on this computer ({device}).': { en: 'USB cable ({device}).', de: 'USB-Kabel ({device}).' },
  'The flight controller, or an external ELRS module (460800 baud). Your browser asks which port.':
    { en: 'Plug the flight controller in, or an external ELRS module (460800 baud). If nothing appears here, search for “OTG” in the phone\'s settings.',
      de: 'Den Flugcontroller einstecken oder ein externes ELRS-Modul (460800 Baud). Erscheint hier nichts, in den Einstellungen des Telefons nach „OTG“ suchen.' },
  'Port': { de: 'Port' },
  'Could not open the port: {message}. Is another program (QGroundControl, Mission Planner) using it?':
    { en: 'Could not open the port: {message}. Is another app using it?',
      de: 'Der Port ließ sich nicht öffnen: {message}. Benutzt ihn eine andere App?' },
  'it is not plugged in any more': { de: 'er ist nicht mehr eingesteckt' },
  'Android did not get your permission to use this port.':
    { de: 'Ohne deine Erlaubnis lässt Android die App nicht an diesen Port.' },
  'Nothing arrives on this USB port. Click USB at the top for help.':
    { en: 'Nothing arrives on this USB port. Tap the USB symbol at the top for help.',
      de: 'Auf diesem USB-Port kommt nichts an. Oben auf das USB-Symbol tippen, dort steht Hilfe.' },

  'A flight controller with a Bluetooth module.': { de: 'Ein Flugcontroller mit Bluetooth-Modul.' },
  'Looking for devices': { de: 'Sucht nach Geräten' },
  'Connecting': { de: 'Verbindet' },
  'paired': { de: 'gekoppelt' },
  'Not in the list? Switch the board on. On a MicoAir743 a blue light shows that Bluetooth is on: if it is dark, hold BOOT for two seconds.':
    { de: 'Nicht in der Liste? Das Board einschalten. Beim MicoAir743 zeigt ein blaues Licht, dass Bluetooth an ist: Ist es dunkel, BOOT zwei Sekunden halten.' },
  'Only paired devices are listed. Pair the board in the Bluetooth settings of Android first, or let the app use the location: without it, older Androids do not search.':
    { de: 'Hier stehen nur gekoppelte Geräte. Das Board zuerst in den Bluetooth-Einstellungen von Android koppeln oder der App den Standort erlauben: Ohne ihn suchen ältere Androids nicht.' },
  'This device has no Bluetooth.': { de: 'Dieses Gerät hat kein Bluetooth.' },
  'Bluetooth is switched off.': { de: 'Bluetooth ist ausgeschaltet.' },
  'Android keeps Bluetooth from this app. Allow “Nearby devices” in the settings of the app.':
    { de: 'Android lässt die App nicht an Bluetooth. In den Einstellungen der App „Geräte in der Nähe“ erlauben.' },
  'Nothing arrives over Bluetooth. Click BLUETOOTH at the top for help.':
    { en: 'Nothing arrives over Bluetooth. Tap the Bluetooth symbol at the top for help.',
      de: 'Über Bluetooth kommt nichts an. Oben auf das Bluetooth-Symbol tippen, dort steht Hilfe.' },

  'Through a small helper program on this computer.':
    { en: 'In the Wi-Fi of the ELRS module, “ExpressLRS TX Backpack\u00a0…”.',
      de: 'Im WLAN des ELRS-Moduls, „ExpressLRS TX Backpack\u00a0…“.' },
  'Nothing arrives from the drone. Click RADIO at the top for help.':
    { en: 'Nothing arrives from the drone. Tap the radio symbol at the top for help.',
      de: 'Von der Drohne kommt nichts an. Oben auf das Funksymbol tippen, dort steht Hilfe.' },
  'Is this computer in its Wi-Fi? “ExpressLRS TX Backpack …”, password “expresslrs”.':
    { en: 'Join its Wi-Fi: “ExpressLRS TX Backpack …”, password “expresslrs”. Stay in it when Android says that it has no internet.',
      de: 'Mit seinem WLAN verbinden: „ExpressLRS TX Backpack …“, Passwort „expresslrs“. Dabei bleiben, wenn Android meldet, dass es kein Internet hat.' },
  'Wi-Fi settings': { de: 'WLAN-Einstellungen' },
  'Another app is using the radio, for example QGroundControl. Close it.':
    { de: 'Eine andere App benutzt den Funk, zum Beispiel QGroundControl. Sie schließen.' },
  'Android keeps the radio from this app. Allow “Nearby devices” in the settings of the app.':
    { de: 'Android lässt die App nicht an den Funk. In den Einstellungen der App „Geräte in der Nähe“ erlauben.' },

  // ── buttons
  'click to arm': { en: 'tap to arm' },
  'click to disarm': { en: 'tap to disarm' },
  'click again to send': { en: 'tap again to send', de: 'erneut tippen' },
  'click again': { en: 'tap again', de: 'erneut tippen' },

  // ── the app
  'Stay in the app: in the background, Android soon stops the connection.':
    { de: 'In der App bleiben: Im Hintergrund beendet Android die Verbindung bald.' },
  'The page could not be loaded completely. Reload it.':
    { en: 'The app did not start completely. Close it and open it again.',
      de: 'Die App ist nicht vollständig gestartet. Schließen und neu öffnen.' },
  'No answer. Use the radio, then reload this page.':
    { en: 'No answer. Use the radio, then close the app and open it again.',
      de: 'Keine Antwort. Die Funke benutzen, danach die App schließen und neu öffnen.' },

  // ── parameters and logs
  'Every write saves the whole table first. To undo one, compare its backup and write the differences back.':
    { en: 'Every write saves the whole table first, in this app. To undo one, compare its backup and write the differences back.',
      de: 'Vor jedem Schreiben wird die ganze Tabelle in dieser App gesichert. Zum Rückgängigmachen die Sicherung vergleichen und die Unterschiede zurückschreiben.' },
  'Kept in this browser. Save a log as a file to use it elsewhere.':
    { en: 'Kept in this app. Save a log as a file to use it elsewhere.',
      de: 'In dieser App gespeichert. Ein Log als Datei sichern, um es anderswo zu benutzen.' },
  'Drop a .bin log here': { en: 'Open a .bin log', de: 'Ein .bin-Log öffnen' },
  'or choose one — logs are on the SD card, or pull one over the radio on the Flight controller logs page.':
    { en: 'They are on the SD card. Or fetch one on the Flight controller logs page.',
      de: 'Sie liegen auf der SD-Karte. Oder eines auf der Seite „Logs des Flugcontrollers“ holen.' },
}
