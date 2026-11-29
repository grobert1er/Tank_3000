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

const W = (inner) =>
  `<svg class="i wsvg" viewBox="0 0 32 32" fill="none" aria-hidden="true">${inner}</svg>`;

function rollerSvg(radius, uphill) {
  const cx = uphill ? 19.2 : 12.8;
  const cy = 23.4 - radius;
  const lugs = uphill
    ? Array.from({ length: 6 }, (_, k) => {
        const a = (k * Math.PI) / 3;
        const lx = (cx + Math.cos(a) * (radius + 0.7)).toFixed(1);
        const ly = (cy + Math.sin(a) * (radius + 0.7)).toFixed(1);
        const lr = Math.max(1.0, radius * 0.2).toFixed(1);
        return `<circle cx="${lx}" cy="${ly}" r="${lr}" fill="#c6dc5c"/>`;
      }).join('')
    : '';
  if (uphill) {
    return W(`
      <path d="M3 29L29 21" stroke="#8a9a78" stroke-width="2" stroke-linecap="round"/>
      <path d="M3.5 11.5L9 6M4.8 6H9V10.2" stroke="#c6dc5c" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      ${lugs}
      <circle cx="${cx}" cy="${cy}" r="${radius}" fill="#38bdf8" stroke="#182012" stroke-width="1.5"/>
      <circle cx="${cx}" cy="${cy}" r="${(radius * 0.42).toFixed(1)}" fill="#c6dc5c"/>
      <circle cx="${(cx - radius * 0.3).toFixed(1)}" cy="${(cy - radius * 0.3).toFixed(1)}" r="${Math.max(0.9, radius * 0.16).toFixed(1)}" fill="#f4f6ea"/>
    `);
  }
  return W(`
    <path d="M3 21L29 29" stroke="#8a9a78" stroke-width="2" stroke-linecap="round"/>
    <path d="M23 6L28.5 11.5M28.5 7.3V11.5H24.3" stroke="#ef6a3a" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="#2a3320" stroke="#f4f6ea" stroke-width="1.5"/>
    <path d="M${(cx - radius * 0.65).toFixed(1)} ${(cy + radius * 0.15).toFixed(1)}L${(cx + radius * 0.65).toFixed(1)} ${(cy - radius * 0.15).toFixed(1)}" stroke="#ef6a3a" stroke-width="${Math.max(1.8, radius * 0.34).toFixed(1)}" stroke-linecap="round"/>
    <circle cx="${(cx + radius * 0.3).toFixed(1)}" cy="${(cy - radius * 0.35).toFixed(1)}" r="${Math.max(1.1, radius * 0.22).toFixed(1)}" fill="#facc15"/>
  `);
}

// 14 unmistakable color-coded weapon icons keyed by WEAPONS[id]
const WEAPON_SVGS = {
  // 0: Small missile — compact sleek dart
  0: W(`
    <circle cx="8.5" cy="23.5" r="2.1" fill="#ef6a3a" opacity="0.85"/>
    <path d="M10.5 18L8 21.5L11.5 24L14 21.5Z" fill="#8a9a78"/>
    <path d="M23.5 8.5L13 15L17 19L23.5 8.5Z" fill="#e6ead4" stroke="#182012" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M23.5 8.5L18.5 11.7L20.3 13.5L23.5 8.5Z" fill="#ef6a3a"/>
  `),
  // 1: Missile — bold full-frame finned military rocket with bright exhaust
  1: W(`
    <path d="M4 28L9.5 19.5L12.5 22.5Z" fill="#facc15"/>
    <path d="M5.5 26.5L10 20.5L11.5 22Z" fill="#ef6a3a"/>
    <path d="M9 15L5 19L10.5 19.5Z" fill="#c6dc5c"/>
    <path d="M17 23L13 27L12.5 21.5Z" fill="#c6dc5c"/>
    <path d="M27.5 4.5C22 5.5 16.5 9 11 14.5L17.5 21C23 15.5 26.5 10 27.5 4.5Z" fill="#f4f6ea" stroke="#182012" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M14.2 11.8L20.2 17.8" stroke="#353f27" stroke-width="2.4"/>
    <path d="M27.5 4.5C24.2 5.2 21.4 6.6 19.2 8.4L23.6 12.8C25.4 10.6 26.8 7.8 27.5 4.5Z" fill="#ef6a3a"/>
  `),
  // 2: Small atom bomb — compact tactical radiation warhead
  2: W(`
    <circle cx="16" cy="16" r="11.2" stroke="#facc15" stroke-width="1.4" stroke-dasharray="3 2.5" opacity="0.85"/>
    <circle cx="16" cy="16" r="8" fill="#2a3320" stroke="#facc15" stroke-width="1.6"/>
    <path d="M16 16L13 10.8A6 6 0 0 1 19 10.8Z" fill="#facc15"/>
    <path d="M16 16L22 16A6 6 0 0 1 19 21.2Z" fill="#facc15"/>
    <path d="M16 16L13 21.2A6 6 0 0 1 10 16Z" fill="#facc15"/>
    <circle cx="16" cy="16" r="2.2" fill="#2a3320" stroke="#facc15" stroke-width="1.2"/>
  `),
  // 3: Atom bomb — massive blazing nuclear mushroom cloud
  3: W(`
    <ellipse cx="16" cy="27.2" rx="11.5" ry="2.2" fill="#ef6a3a" opacity="0.85"/>
    <path d="M12.5 27L13.6 16.5H18.4L19.5 27Z" fill="#f4f6ea" stroke="#ef6a3a" stroke-width="1.2"/>
    <ellipse cx="16" cy="21" rx="6.2" ry="1.8" stroke="#facc15" stroke-width="1.5"/>
    <path d="M5.5 14.5C5.5 8.5 10 4.5 16 4.5C22 4.5 26.5 8.5 26.5 14.5C26.5 17 24 18.5 20.5 18.5H11.5C8 18.5 5.5 17 5.5 14.5Z" fill="#ef6a3a" stroke="#facc15" stroke-width="1.5"/>
    <path d="M9 12.5C9.5 8.8 12.4 6.8 16 6.8C19.6 6.8 22.5 8.8 23 12.5C21 13.8 11 13.8 9 12.5Z" fill="#facc15"/>
  `),
  // 4: Volcano bomb — erupting volcanic cone & flying lava sparks
  4: W(`
    <path d="M4 28L11.5 14.5H20.5L28 28Z" fill="#353f27" stroke="#f4f6ea" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12.5 14.5L14.5 19.5L16 17L17.8 20L19.5 14.5Z" fill="#ef6a3a"/>
    <path d="M16 14V6M14 14L8.5 8.5M18 14L23.5 8.5" stroke="#ef6a3a" stroke-width="2" stroke-linecap="round"/>
    <circle cx="16" cy="5.2" r="2.2" fill="#facc15"/>
    <circle cx="7.5" cy="8" r="1.8" fill="#facc15"/>
    <circle cx="24.5" cy="8" r="1.8" fill="#facc15"/>
    <circle cx="11.5" cy="4.8" r="1.4" fill="#ef6a3a"/>
    <circle cx="20.5" cy="4.8" r="1.4" fill="#ef6a3a"/>
  `),
  // 5: Shower — cool sky-blue & lime 5-way airburst cluster
  5: W(`
    <path d="M16 4V11" stroke="#c6dc5c" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="16" cy="11.5" r="3.2" fill="#38bdf8" stroke="#f4f6ea" stroke-width="1.2"/>
    <path d="M16 14L6.5 23.5M16 14L11.2 25.5M16 14V26.5M16 14L20.8 25.5M16 14L25.5 23.5" stroke="#6fc3e0" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="6.5" cy="24" r="2" fill="#c6dc5c"/>
    <circle cx="11.2" cy="26" r="2" fill="#38bdf8"/>
    <circle cx="16" cy="27" r="2.1" fill="#c6dc5c"/>
    <circle cx="20.8" cy="26" r="2" fill="#38bdf8"/>
    <circle cx="25.5" cy="24" r="2" fill="#c6dc5c"/>
  `),
  // 6: Hot shower — blazing crimson & gold 7-way heavy nuke rain
  6: W(`
    <path d="M16 3.5V10.5" stroke="#facc15" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="16" cy="11" r="4.2" fill="#dc2626" stroke="#facc15" stroke-width="1.5"/>
    <path d="M16 14L5 22.5M16 14L9.2 25.5M16 14L13 27M16 14L19 27M16 14L22.8 25.5M16 14L27 22.5" stroke="#ef6a3a" stroke-width="1.9" stroke-linecap="round"/>
    <circle cx="5" cy="23" r="2.3" fill="#facc15" stroke="#dc2626" stroke-width="1"/>
    <circle cx="9.2" cy="26" r="2.3" fill="#facc15" stroke="#dc2626" stroke-width="1"/>
    <circle cx="13" cy="27.2" r="2.3" fill="#ef6a3a" stroke="#facc15" stroke-width="1"/>
    <circle cx="19" cy="27.2" r="2.3" fill="#ef6a3a" stroke="#facc15" stroke-width="1"/>
    <circle cx="22.8" cy="26" r="2.3" fill="#facc15" stroke="#dc2626" stroke-width="1"/>
    <circle cx="27" cy="23" r="2.3" fill="#facc15" stroke="#dc2626" stroke-width="1"/>
  `),
  // 7, 8, 9: V1 Downhill rollers (3 unmistakable size tiers + downhill arrow)
  7: rollerSvg(4.3, false),
  8: rollerSvg(6.3, false),
  9: rollerSvg(8.4, false),
  // 10, 11, 12: V2 Uphill rollers (3 unmistakable size tiers + sky-blue lugs + uphill arrow)
  10: rollerSvg(4.3, true),
  11: rollerSvg(6.3, true),
  12: rollerSvg(8.4, true),
  // 13: Air strike — bomber sweeping over target crosshair dropping 3 red bombs
  13: W(`
    <path d="M4 11L15 8.5L26 4.5L28 6.5L19.5 11.5L25 14.5L22.5 16L15.5 13L9 15.5L7.5 14L11 11.5L4 12.2Z" fill="#f4f6ea" stroke="#182012" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M10.5 18V22M16 17V21.5M21.5 18V22" stroke="#ef6a3a" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="16" cy="26" r="4.2" stroke="#f0675a" stroke-width="1.6"/>
    <path d="M16 20.5V23M16 29V31M10.5 26H13M19 26H21.5" stroke="#f0675a" stroke-width="1.4" stroke-linecap="round"/>
  `),
};

// Icon for a weapon entry of WEAPONS (constants.js)
export function weaponIcon(w) {
  if (w && WEAPON_SVGS[w.id]) return WEAPON_SVGS[w.id];
  const kind = w?.kind || 'missile';
  if (kind === 'roller') return rollerSvg(6.3, Boolean(w?.uphill));
  if (kind === 'astrike') return WEAPON_SVGS[13];
  if (kind === 'funky') return WEAPON_SVGS[4];
  if (kind === 'mirv') return WEAPON_SVGS[5];
  if (kind === 'death') return WEAPON_SVGS[6];
  return WEAPON_SVGS[1];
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
