// Olive Ops UI icon set (24x24 stroke icons, currentColor) and small gauge helpers shared by the HUD and the shop.

const P = (d) =>
  `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const IC = {
  play: P('<path d="M7 4l13 8-13 8z"/>'),
  pause: P('<path d="M8 5v14M16 5v14"/>'),
  home: P('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'),
  online: P('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  save: P('<path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6"/>'),
  sound: P('<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  mute: P('<path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6"/>'),
  keys: P('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>'),
  full: P('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  heart: P('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  fuel: P('<rect x="4" y="5" width="11" height="16" rx="2"/><path d="M7 9h5M15 9l4 3v7a1.5 1.5 0 0 1-3 0v-3"/>'),
  wrench: P('<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2z"/>'),
  chute: P('<path d="M3 11a9 7 0 0 1 18 0zM3 11l9 8 9-8M9 11l3 8 3-8"/>'),
  shield: P('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
  tele: P('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>'),
  wind: P('<path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h8"/>'),
  coin: P('<circle cx="12" cy="12" r="9"/><path d="M15 9h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9M12 6v2M12 16v2"/>'),
  missile: P('<path d="M3 12l4-4h11l3 4-3 4H7zM7 8L4 5M7 16l-3 3"/>'),
  angle: P('<path d="M4 20h16M4 20L16 6M10 20a6 6 0 0 0-1.8-4.3"/>'),
  timer: P('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'),
  crown: P('<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  left: P('<path d="M15 5l-7 7 7 7"/>'),
  right: P('<path d="M9 5l7 7-7 7"/>'),
  arrow: P('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  power: P('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'),
  check: P('<path d="M5 12l5 5 9-10"/>'),
  atom: P('<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="3.5"/><ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(120 12 12)"/>'),
  ball: P('<circle cx="12" cy="12" r="8"/><path d="M6 9a8 8 0 0 0 12 0"/>'),
  shower: P('<path d="M12 3v6M6 9l6 3 6-3M6 15v.01M10 18v.01M14 18v.01M18 15v.01"/>'),
  volcano: P('<path d="M3 20l6-9h6l6 9zM10 7l2-4 2 4M9 11l1-3M15 11l-1-3"/>'),
  plane: P('<path d="M3 13l18-7-5 14-4-6zM12 14l9-8"/>'),
  up: P('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  burst: P('<path d="M12 2l2 6 6-2-3 5 5 3-6 1 1 6-5-4-5 4 1-6-6-1 5-3-3-5 6 2z"/>'),
  target: P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  dig: P('<path d="M3 20h18M6 20a6 6 0 0 1 12 0M12 4v8M9 9l3 3 3-3"/>'),
  flag: P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  skull: P('<path d="M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14zM9 12h.01M15 12h.01M10 20v-2M14 20v-2"/>'),
  pack: P('<path d="M12 3l8 4-8 4-8-4zM4 12l8 4 8-4M4 17l8 4 8-4"/>'),
  roll: P('<circle cx="9" cy="14" r="6"/><path d="M15 8h6M18 5l3 3-3 3"/>'),
  climb: P('<path d="M3 20l8-10 4 5 6-8M17 7h4v4"/>'),
  split: P('<path d="M12 3v7M12 10l-6 6M12 10l6 6M12 10v8"/>'),
  engine: P('<rect x="4" y="8" width="13" height="10" rx="2"/><path d="M17 11h3v4h-3M8 8V5h5v3M2 12h2"/>'),
  star: P('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  sync: P('<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4"/>'),
  fast: P('<path d="M3 6l8 6-8 6zM12 6l8 6-8 6z"/>'),
  bot: P('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>'),
  human: P('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  back: P('<path d="M19 12H5M11 18l-6-6 6-6"/>'),
  link: P('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>'),
  upload: P('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'),
  trash: P('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'),
};

// Icon for a weapon entry of WEAPONS (constants.js)
export function weaponIcon(w) {
  const kind = w?.kind || 'missile';
  if (kind === 'roller') return IC.ball;
  if (kind === 'astrike') return IC.plane;
  if (kind === 'funky') return IC.volcano;
  if (kind === 'mirv' || kind === 'death') return IC.shower;
  if (w.id === 2 || w.id === 3) return IC.atom;
  return IC.missile;
}

// Icon for a special entry of SPECIALS (constants.js)
export function specialIcon(id) {
  return [IC.chute, IC.wrench, IC.fuel, IC.shield, IC.shield, IC.shield, IC.shield, IC.tele,
    IC.heart, IC.shield, IC.engine, IC.climb][id] || IC.up;
}

// Horizontal gauge: value 0..1 with a fill colour
export function bar(v, col, cls = '') {
  const pct = Math.max(0, Math.min(1, v)) * 100;
  return `<span class="bar ${cls}"><i style="width:${pct.toFixed(1)}%;background:${col}"></i></span>`;
}

// Level pips (n of max)
export function pips(n, max = 5) {
  let h = '';
  for (let i = 0; i < max; i++) h += `<i class="${i < n ? 'on' : ''}"></i>`;
  return `<span class="pips">${h}</span>`;
}

// Thousands with a thin space, no currency symbol (the coin icon carries the meaning)
export function fmt(n) {
  return Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' ');
}
