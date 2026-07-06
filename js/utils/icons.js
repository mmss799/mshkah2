// Local icon set, hand-authored in the Lucide visual style (stroke-only,
// stroke-width 1.6) so the app never depends on a CDN fetch at runtime —
// per Constraint 1 (100% offline after install), icon fonts/sprites loaded
// from a remote host at runtime are not acceptable, even for a "just icons"
// dependency. If a future phase wants the full Lucide set, vendor the SVGs
// into this file / an icons folder rather than linking a CDN.

const svg = (inner, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;

export const icons = {
  home: svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9"/>'),
  book: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  heart: svg('<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5a5.5 5.5 0 0 0-10 3.5C2 11 4 13 5 14l7 7Z"/>'),
  checkSquare: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m9 12 2 2 4-4"/>'),
  menu: svg('<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>'),
  chevronLeft: svg('<path d="m15 18-6-6 6-6"/>'), // "back" in RTL points right visually via mirroring at usage site
  chevronRight: svg('<path d="m9 18 6-6-6-6"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="M6 6l12 12"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.3 17.7-1.4 1.4"/><path d="m19.1 4.9-1.4 1.4"/>'),
  pin: svg('<path d="M12 17v5"/><path d="M9 10.5V6a3 3 0 0 1 6 0v4.5"/><path d="M5 10.5h14l-1.6 5.4a2 2 0 0 1-1.9 1.4H8.5a2 2 0 0 1-1.9-1.4Z"/>'),
  logOut: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>'),
  sparkle: svg('<path d="M12 3v4"/><path d="M12 17v4"/><path d="M3 12h4"/><path d="M17 12h4"/><path d="m6 6 2.5 2.5"/><path d="M15.5 15.5 18 18"/><path d="m18 6-2.5 2.5"/><path d="M8.5 15.5 6 18"/>'),
  moonStar: svg('<path d="M12 3a7 7 0 1 0 8.5 8.5A7.5 7.5 0 0 1 12 3Z"/><path d="M19 3v3"/><path d="M17.5 4.5h3"/>'),
  bookmark: svg('<path d="M6 3h12v18l-6-4-6 4Z"/>'),
  rotateCcw: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>'),
  layers: svg('<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>'),
  compass: svg('<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2 6.4-6.4 2 2-6.4 6.4-2Z"/>'),
  construction: svg('<rect x="2" y="6" width="20" height="8" rx="1"/><path d="M17 14v7"/><path d="M7 14v7"/><path d="M17 3v3"/><path d="M7 3v3"/><path d="M10 14 2.3 6.3"/><path d="m14 6 7.7 7.7"/>'),
  folderHeart: svg('<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>'),
  listChecks: svg('<path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="m3 15 2 2 4-4"/><path d="M13 16h8"/>'),

  // --- Phase 2 additions ---
  gripVertical: svg('<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>'),
  slidersHorizontal: svg('<path d="M21 5H14"/><path d="M10 5H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 19h-6"/><path d="M11 19H3"/><circle cx="12" cy="5" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="15" cy="19" r="2"/>'),
  filter: svg('<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3Z"/>'),
  arrowUpDown: svg('<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>'),
  star: svg('<path d="M11.5 3.5 14 9l6 .9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3 9.9 9 9Z"/>'),
  starFilled: svg('<path d="M11.5 3.5 14 9l6 .9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3 9.9 9 9Z" fill="currentColor" stroke="none"/>'),
  highlighter: svg('<path d="m9 11 6 6"/><path d="m4 20 2.5-1 8.6-8.6a2 2 0 0 0 0-2.8l-1.7-1.7a2 2 0 0 0-2.8 0L2 14.5 1 20l3-.5Z"/><path d="m14.5 6.5 3 3"/>'),
  stickyNote: svg('<path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5Z"/><path d="M15 3v5a1 1 0 0 0 1 1h5"/>'),
  share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 3.9"/><path d="m15.4 6.6-6.8 3.9"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
  plus: svg('<path d="M12 5v14"/><path d="M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  eyeOff: svg('<path d="M10.7 5.1A9.6 9.6 0 0 1 12 5c5.5 0 9 5.5 9 7a12.6 12.6 0 0 1-2 2.9M6.6 6.6C4 8.3 2 11.2 2 12c0 1.5 3.5 7 10 7a9.4 9.4 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 1 0 4.2 4.2"/><path d="M2 2l20 20"/>'),
  alertTriangle: svg('<path d="M10.3 3.3 1.8 18a1.6 1.6 0 0 0 1.4 2.4h17.6a1.6 1.6 0 0 0 1.4-2.4L13.7 3.3a1.6 1.6 0 0 0-2.8 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  info: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'),
  bookOpen: svg('<path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2Z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7Z"/>'),
  chevronDown: svg('<path d="m6 9 6 6 6-6"/>'),
  helpCircle: svg('<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4"/><path d="M12 17h.01"/>'),
  type: svg('<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>'),
  clock: svg('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
  arrowRight: svg('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'),
  arrowLeft: svg('<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>'),

  // --- Phase 3 additions ---
  // Consistency Candle (شمعة الاستمرارية) glyph — a small warm candle/flame
  // motif per spec's explicit "think a small glowing candle icon, not a
  // bright arcade-style streak counter" instruction. Hand-authored (no
  // stock "fire" icon reused) to keep the manuscript-aesthetic silhouette:
  // a simple stick + rounded flame, not a blazing bonfire.
  candle: svg('<path d="M12 3c-1.5 2-1.5 3.3 0 5 1.5-1.7 1.5-3 0-5Z" fill="currentColor" stroke="none"/><path d="M9 10h6v9a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-9Z"/><path d="M9 13h6"/>'),
  calendarDays: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4"/><path d="M8 3v4"/><path d="M3 11h18"/><path d="M8 15h.01"/><path d="M12 15h.01"/><path d="M16 15h.01"/>'),
  chevronsUpDown: svg('<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>'),
};

export function iconMarkup(name, cls = '') {
  const s = icons[name] || icons.sparkle;
  if (!cls) return s;
  return s.replace('<svg ', `<svg class="${cls}" `);
}
