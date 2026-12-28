// A small inline icon set (24x24, stroke-based) so the app has no icon dependency.
const PATHS = {
  // from the front, on its landing legs, like the logo (Logo.jsx) ...
  drone: 'M1.5 6.5h8M14.5 6.5h8M5.5 6.5v4H8M18.5 6.5v4H16M9 8h6a1 1 0 0 1 1 1v2.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9.3 12.5L6.8 18M14.7 12.5l2.5 5.5M4.5 18H9M15 18h4.5',
  // ... and from above, where the arms matter
  frame: 'M5 5h3M16 5h3M5 19h3M16 19h3M6.5 6.5l3.5 3.5M17.5 6.5L14 10M6.5 17.5L10 14M17.5 17.5L14 14M10 10h4v4h-4z',
  flight: 'M2 12h4l2-5 4 10 2-5h8',
  mission: 'M4 6h11M4 12h8M4 18h11M17 15l2 2 3-4',
  setup: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  land: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  stop: 'M7 7h10v10H7z',
  send: 'M4 12l16-8-6 16-2-7-8-1z',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  camera: 'M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  battery: 'M3 8h15v8H3zM20 11v2',
  altitude: 'M12 20V4M7 9l5-5 5 5M5 20h14',
  speed: 'M12 14l4-4M4 18a9 9 0 1 1 16 0',
  gps: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  heading: 'M12 2l4 10-4-2-4 2zM12 22a8 8 0 1 0 0-16',
  link: 'M2 16a14 14 0 0 1 20 0M5.5 19.5a9 9 0 0 1 13 0M12 22h.01M8.5 12.5a14 14 0 0 1 7 0',
  brain: 'M9 4a3 3 0 0 0-3 3v.5A3 3 0 0 0 4 13a3 3 0 0 0 2 5 3 3 0 0 0 6 0V4.5A2.5 2.5 0 0 0 9 4zM15 4a3 3 0 0 1 3 3v.5a3 3 0 0 1 2 5.5 3 3 0 0 1-2 5 3 3 0 0 1-6 0',
  play: 'M7 5l12 7-12 7z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  log: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  warn: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  // a plug, not the USB trident: at 18px the trident's prongs and dot turn
  // into a squiggle, and this has to read at a glance next to "Wired"
  usb: 'M9 2v3M15 2v3M7 5h10v5a5 5 0 0 1-10 0zM12 15v7',
  // the same plug, about to go in: Connect
  plug: 'M14.5 3L11 6.5M21 9.5L17.5 13M9 5l10 10-1.8 1.8a5.8 5.8 0 0 1-8.2 0l-1.8-1.8a5.8 5.8 0 0 1 0-8.2zM8 16l-5 5',
  nolink: 'M11 6.300l1.7-1.700a4.7 4.7 0 0 1 6.7 6.700L17.7 13M13 17.700l-1.7 1.700a4.7 4.7 0 0 1-6.7-6.700L6.3 11M5 5l14 14',
  // a serial port, from the front
  port: 'M4.5 6h15a2 2 0 0 1 2 2.300l-1.3 7.900a2.2 2.2 0 0 1-2.2 1.800H6a2.2 2.2 0 0 1-2.2-1.800L2.5 8.300a2 2 0 0 1 2-2.300zM7.5 10.300h.01M12 10.300h.01M16.5 10.300h.01M9.7 14h.01M14.3 14h.01',
  // from the side, with its propeller on
  motor: 'M3 4h18M12 4v4M7 8h10a1.5 1.5 0 0 1 1.5 1.500V15h-13V9.500A1.5 1.5 0 0 1 7 8zM8 15v5M16 15v5M5 20h14',
  // a chip, and something going into it: the Firmware tab
  chip: 'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.500h3M3 14.500h3M18 9.500h3M18 14.500h3M12 9v5.500M9.7 12.300l2.3 2.3 2.3-2.3',
  // rubs everything out: Erase and flash
  eraser: 'M11.8 6.2a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8l-6.8 6.8H9.4l-4.2-4.2a2 2 0 0 1 0-2.8zM8.5 9.500l6.8 6.8M11.8 19.800H20',
  plane: 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  power: 'M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0',
  sliders: 'M4 7h16M4 12h16M4 17h16M9 5v4M16 10v4M7 15v4',
  chevron: 'M9 6l6 6-6 6',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  bluetooth: 'M7 7.5l10 9-5 4.5V3l5 4.5-10 9',
  radio: 'M12 12.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M8.2 14.8a5 5 0 0 1 0-7.6M15.8 7.2a5 5 0 0 1 0 7.6M5.4 17.6a9 9 0 0 1 0-13.2M18.6 4.4a9 9 0 0 1 0 13.2M12 13v8',
  shield: 'M12 3l7 3v5c0 4.4-2.9 8.3-7 10-4.1-1.7-7-5.6-7-10V6z',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M15.5 8.5l-2 5-5 2 2-5z',
  home: 'M4 11l8-7 8 7M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9',
  wrench: 'M15.5 3.5a5 5 0 0 0-6 6L4 15v5h5l5.5-5.5a5 5 0 0 0 6-6l-3 3-3-1-1-3z',
  download: 'M12 4v10M8 10l4 4 4-4M5 19h14',
  upload: 'M12 20V10M8 14l4-4 4 4M5 5h14',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7M8 13h8v7',
  undo: 'M4 10h9a5 5 0 1 1 0 10H9M4 10l4-4M4 10l4 4',
  // sensors, for the Status tab
  gyro: 'M12 3a9 9 0 1 1-6.4 2.6M5.6 2.2v3.4H9M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  accel: 'M4 12h14M14 8l4 4-4 4M4 7h6M4 17h6',
  baro: 'M4 16a8 8 0 1 1 16 0M12 16l3.5-4.5M3 20h18',
  eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 12s2-3 5-3 5 3 5 3-2 3-5 3-5-3-5-3z',
  ruler: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  horizon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.4 13.6l17.2-3.2M12 3v2.5',
  fan: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 10c0-4 1-7 4-7 0 3-2 5-4 7M14 12c4 0 7 1 7 4-3 0-5-2-7-4M12 14c0 4-1 7-4 7 0-3 2-5 4-7M10 12c-4 0-7-1-7-4 3 0 5 2 7 4',
}

export default function Icon({ name, size = 18, strokeWidth = 1.8, className, title }) {
  const d = PATHS[name] || PATHS.drone
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={d} />
    </svg>
  )
}
