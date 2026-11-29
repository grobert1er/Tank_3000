// Entry point: Full-viewport HiDPI Olive Ops canvas, Fullscreen mode, 25Hz simulation loop,
// unified HTML/CSS HUD & Armory Shop, Local Setup, Mid-Game Saves, and Online/LAN Lobby

import {
  STAGE_W, STAGE_H, FPS, FRAME_MS,
  PLAYER_COLORS, AI_DIFFICULTIES, AI_DIFFICULTY_LABELS,
  WEAPONS, SPECIALS, SHIELD_TIERS, getMaxPower,
  MAX_UPGRADE_LEVEL, REPAIR_HEAL_AMOUNT, ENERGY_UPGRADE_STEP,
  ROUND_BASE_STIPEND, ROUND_WIN_BONUS,
} from './constants.js';
import { IC, weaponIcon, specialIcon, bar, pips, fmt } from './ui/icons.js';
import { VectorRenderer } from './renderer.js';
import { SoundManager } from './audio.js';
import { TankGame } from './game.js';
import { NetworkClient, getLastRoomSession } from './network.js';

const COLOR_HEX = PLAYER_COLORS.map((c) => '#' + c.toString(16).padStart(6, '0'));

function hexIntToCss(col) {
  return '#' + ((col ?? 0x333333) >>> 0).toString(16).padStart(6, '0');
}

// Olive Ops icons for the weapon selector, weapon drawer and shop
function getWeaponSvg(w) {
  return weaponIcon(w);
}

function getSpecialSvg(id) {
  return specialIcon(id);
}

// UI zoom: the HUD is laid out on a 1280x800 logical canvas; short phone screens (landscape) scale on height.
function uiZoomFor(w, h) {
  if (h < 500) return h / 600;
  return Math.min(1.25, Math.max(0.6, Math.min(w / 1280, h / 800)));
}

// Weapon stats shown as gauges, derived directly from the unified WEAPONS damage/blast/crater specs
function weaponStats(w) {
  let barDmg = w.dmg || 24;
  let dmgLabel = String(barDmg);
  let dmgTip = `Direct-hit damage (${barDmg})`;
  if (w.kind === 'funky') {
    barDmg = Math.round(w.dmg + (w.subCount || 5) * (w.subDmg || 24) * 0.6);
    dmgLabel = `${w.dmg}+`;
    dmgTip = `${w.dmg} direct + ${w.subCount}×${w.subDmg} magma bombs`;
  } else if (w.subCount && w.subDmg) {
    barDmg = Math.round(w.subDmg * Math.min(w.subCount, 3.6));
    dmgLabel = `${w.subCount}×${w.subDmg}`;
    dmgTip = `${w.subCount} warheads × ${w.subDmg} direct damage each`;
  }
  return {
    dmg: barDmg,
    dmgLabel,
    dmgTip,
    blast: Math.round(w.f6w),
    crater: Math.round(w.par1),
  };
}
const WEAPON_STAT_MAX = WEAPONS.reduce((m, w) => {
  const st = weaponStats(w);
  return { dmg: Math.max(m.dmg, st.dmg), blast: Math.max(m.blast, st.blast), crater: Math.max(m.crater, st.crater) };
}, { dmg: 1, blast: 1, crater: 1 });

// Gauge rows (icon, 0..1 fill, colour, label, tooltip)
function weaponStatRows(w) {
  const st = weaponStats(w);
  return [
    [IC.burst, st.dmg / WEAPON_STAT_MAX.dmg, 'var(--fire-500)', st.dmgLabel, st.dmgTip],
    [IC.target, st.blast / WEAPON_STAT_MAX.blast, 'var(--gold-500)', st.blast, 'Blast width'],
    [IC.dig, st.crater / WEAPON_STAT_MAX.crater, 'var(--olive-200)', st.crater, 'Crater depth'],
  ];
}

// Weapon behaviour badges (only behaviours that exist in the code)
function weaponTraits(w) {
  const t = [];
  if (w.kind === 'roller') t.push([w.uphill ? IC.climb : IC.roll, w.uphill ? 'Rolls uphill' : 'Rolls downhill']);
  if (w.kind === 'funky' || w.kind === 'mirv' || w.kind === 'death') t.push([IC.split, 'Splits into sub-munitions']);
  if (w.kind === 'astrike') t.push([IC.plane, 'Air strike']);
  return t;
}

// Permanent upgrades: value at a given level, from the real formulas
// energy (game.js _prepareRoundData): max HP = 100 + ENERGY_UPGRADE_STEP * level
// armor (tank.js damage): damage taken x 100 / (100 + 20 * level) -> shown as % blocked
// engine (tank.js move): fuel per step = 1 / (level + 1) -> shown as range multiplier x(level + 1)
// hill move (tank.js move): climb = 0.5 + level -> shown as climb height
const UPGRADE_VALUE = {
  8: (lv) => ({ icon: IC.heart, text: String(100 + lv * ENERGY_UPGRADE_STEP) }),
  9: (lv) => ({ icon: IC.shield, text: `-${Math.round(100 - 10000 / (100 + 20 * lv))}%` }),
  10: (lv) => ({ icon: IC.fuel, text: `×${lv + 1}` }),
  11: (lv) => ({ icon: IC.climb, text: String(0.5 + lv) }),
};

const MAX_SHIELD_ENERGY = SHIELD_TIERS[4].maxEnergy;

// Effect chip of a consumable special (real values only)
function specialEffect(i) {
  const s = SPECIALS[i];
  if (s.shieldMax) return { icon: IC.shield, text: String(s.shieldMax), frac: s.shieldMax / MAX_SHIELD_ENERGY };
  if (i === 1) return { icon: IC.heart, text: `+${REPAIR_HEAL_AMOUNT}` };
  return null;
}

// Angle dial ticks (every 30 degrees) drawn once
function buildDialTicks() {
  const g = document.getElementById('dial-ticks');
  if (!g) return;
  let h = '';
  for (let i = 0; i <= 6; i++) {
    const a = (Math.PI * i) / 6;
    const x1 = 84 + 72 * Math.cos(a), y1 = 96 - 72 * Math.sin(a);
    const x2 = 84 + 78 * Math.cos(a), y2 = 96 - 78 * Math.sin(a);
    h += `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
  }
  g.innerHTML = h;
}

// Count a number up/down in an element over ~450 ms
function tweenNumber(el, from, to, ms = 450, format = fmt) {
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = format(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function boot() {
  const viewportRoot = document.getElementById('viewport-root');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // Floating menu utility bar
  const menuUtilBar = document.getElementById('menu-util-bar');
  const btnMenuHome = document.getElementById('btn-menu-home');
  const btnMenuResync = document.getElementById('btn-menu-resync');
  const btnMenuSaves = document.getElementById('btn-menu-saves');
  const btnMenuMute = document.getElementById('btn-menu-mute');
  const btnMenuControls = document.getElementById('btn-menu-controls');
  const btnMenuFullscreen = document.getElementById('btn-menu-fullscreen');

  // Screen overlays
  const screenTitle = document.getElementById('screen-title');
  const bootStatus = document.getElementById('boot-status');
  const btnTitleLocal = document.getElementById('btn-title-local');
  const btnTitleOnline = document.getElementById('btn-title-online');
  const btnTitleContinue = document.getElementById('btn-title-continue');
  const titleContinueSub = document.getElementById('title-continue-sub');
  const btnTitleSaves = document.getElementById('btn-title-saves');
  const btnTitleControls = document.getElementById('btn-title-controls');

  const screenLocalSetup = document.getElementById('screen-local-setup');
  const btnSetupBack = document.getElementById('btn-setup-back');
  const setupTerrainEl = document.getElementById('setup-terrain');
  const setupPresetEl = document.getElementById('setup-preset');
  const setupTimerEl = document.getElementById('setup-timer');
  const setupPlayersList = document.getElementById('setup-players-list');
  const btnSetupAddPlayer = document.getElementById('btn-setup-add-player');
  const btnSetupStart = document.getElementById('btn-setup-start');

  // Battle HUD elements
  const hudBattle = document.getElementById('hud-battle');
  const hudPlayerDot = document.getElementById('hud-player-dot');
  const hudPlayerName = document.getElementById('hud-player-name');
  const hudHpFill = document.getElementById('hud-hp-fill');
  const hudHpText = document.getElementById('hud-hp-text');
  const hudShieldChip = document.getElementById('hud-shield-chip');
  const hudShieldVal = document.getElementById('hud-shield-val');
  const hudCash = document.getElementById('hud-cash');
  const btnHudMenu = document.getElementById('btn-hud-menu');
  const btnHudSaves = document.getElementById('btn-hud-saves');
  const btnHudOnline = document.getElementById('btn-hud-online');
  const btnHudControls = document.getElementById('btn-hud-controls');
  const btnHudMute = document.getElementById('btn-hud-mute');
  const btnResync = document.getElementById('btn-resync');
  const btnFastForward = document.getElementById('btn-fast-forward');
  const btnAwayBot = document.getElementById('btn-away-bot');
  const hudRound = document.getElementById('hud-round');
  const hudWindArrow = document.getElementById('hud-wind-arrow');
  const hudWindVal = document.getElementById('hud-wind-val');
  const hudTimerBadge = document.getElementById('hud-timer-badge');
  const hudSdBadge = document.getElementById('hud-sd-badge');
  const hudFfBadge = document.getElementById('hud-ff-badge');
  const hudBanner = document.getElementById('hud-banner');
  const hudScoreboard = document.getElementById('hud-scoreboard');
  const btnFullscreen = document.getElementById('btn-fullscreen');

  // Bottom Command Dock & Popovers
  const commandDock = document.getElementById('command-dock');
  const weaponDrawer = document.getElementById('weapon-drawer');
  const weaponDrawerGrid = document.getElementById('weapon-drawer-grid');
  const shieldPopover = document.getElementById('shield-popover');
  const shieldPopoverNote = document.getElementById('shield-popover-note');
  const shieldPopoverList = document.getElementById('shield-popover-list');
  const btnDriveLeft = document.getElementById('btn-drive-left');
  const dockFuelVal = document.getElementById('dock-fuel-val');
  const btnDriveRight = document.getElementById('btn-drive-right');
  const dockAngleVal = document.getElementById('dock-angle-val');
  const dockAngleSlider = document.getElementById('dock-angle-slider');
  const dockPowerVal = document.getElementById('dock-power-val');
  const dockMaxpowCap = document.getElementById('dock-maxpow-cap');
  const dockPowerSlider = document.getElementById('dock-power-slider');
  const dockPowerLock = document.getElementById('dock-power-lock');
  const btnWeaponPrev = document.getElementById('btn-weapon-prev');
  const btnWeaponDrawer = document.getElementById('btn-weapon-drawer');
  const dockWeaponIcon = document.getElementById('dock-weapon-icon');
  const dockWeaponName = document.getElementById('dock-weapon-name');
  const dockWeaponAmmo = document.getElementById('dock-weapon-ammo');
  const btnWeaponNext = document.getElementById('btn-weapon-next');
  const btnSpRepair = document.getElementById('btn-sp-repair');
  const spRepairCnt = document.getElementById('sp-repair-cnt');
  const btnSpPara = document.getElementById('btn-sp-para');
  const spParaCnt = document.getElementById('sp-para-cnt');
  const btnSpShield = document.getElementById('btn-sp-shield');
  const spShieldCnt = document.getElementById('sp-shield-cnt');
  const btnSpTele = document.getElementById('btn-sp-tele');
  const spTeleCnt = document.getElementById('sp-tele-cnt');
  const btnFire = document.getElementById('btn-fire');
  const hudHpGhost = document.getElementById('hud-hp-ghost');
  const hudFuelFill = document.getElementById('hud-fuel-fill');
  const hudShieldFill = document.getElementById('hud-shield-fill');
  const hudTimerVal = document.getElementById('hud-timer-val');
  const hudTimerArc = document.getElementById('hud-timer-arc');
  const hudSdVal = document.getElementById('hud-sd-val');
  const hudWstats = document.getElementById('hud-wstats');
  const statsPanel = document.querySelector('.stats-panel');
  const btnHudPause = document.getElementById('btn-hud-pause');
  const screenPause = document.getElementById('screen-pause');
  const btnPauseResume = document.getElementById('btn-pause-resume');
  const btnPauseFull = document.getElementById('btn-pause-full');
  const pauseNote = document.getElementById('pause-note');
  const roundEndEl = document.getElementById('round-end');
  const reHead = document.getElementById('re-head');
  const reRows = document.getElementById('re-rows');
  const angleDial = document.getElementById('angle-dial');
  const dialArc = document.getElementById('dial-arc');
  const dialNeedle = document.getElementById('dial-needle');
  const powerRing = document.getElementById('power-ring');
  const powerTrack = document.getElementById('power-track');
  const powArc = document.getElementById('pow-arc');
  const powLock = document.getElementById('pow-lock');
  const powThumb = document.getElementById('pow-thumb');
  const powerStepBtns = Array.from(powerRing.querySelectorAll('[data-pwr-step]'));
  const shopRoundNum = document.getElementById('shop-round-num');
  const shopNextCap = document.getElementById('shop-next-cap');
  const shopUpgradesList = document.getElementById('shop-upgrades-list');
  const shopWeaponsCount = document.getElementById('shop-weapons-count');
  const shopCashBox = document.getElementById('shop-cash');

  // Armory Shop elements
  const screenShop = document.getElementById('screen-shop');
  const shopPlayerDot = document.getElementById('shop-player-dot');
  const shopPlayerName = document.getElementById('shop-player-name');
  const shopRoundBadge = document.getElementById('shop-round-badge');
  const shopCashVal = document.getElementById('shop-cash-val');
  const shopToast = document.getElementById('shop-toast');
  const shopWeaponsList = document.getElementById('shop-weapons-list');
  const shopSpecialsList = document.getElementById('shop-specials-list');
  const shopScoreboard = document.getElementById('shop-scoreboard');
  const btnShopNext = document.getElementById('btn-shop-next');

  // Modals
  const controlsModal = document.getElementById('controls-modal');
  const lobbyModal = document.getElementById('lobby-modal');
  const savesModal = document.getElementById('saves-modal');
  const savesStatus = document.getElementById('saves-status');
  const saveNameInput = document.getElementById('save-name-input');
  const btnSaveNow = document.getElementById('btn-save-now');
  const saveNowHint = document.getElementById('save-now-hint');
  const savesListEl = document.getElementById('saves-list');
  const btnImportSave = document.getElementById('btn-import-save');
  const importSaveFile = document.getElementById('import-save-file');

  const lobbyEntry = document.getElementById('lobby-entry');
  const lobbyRoom = document.getElementById('lobby-room');
  const lobbyErr = document.getElementById('lobby-error');
  const inputName = document.getElementById('lobby-name');
  const inputCode = document.getElementById('lobby-code');
  const selectTransport = document.getElementById('lobby-transport');
  const lobbyHint = document.getElementById('lobby-hint');
  const btnCreateRoom = document.getElementById('btn-create-room');
  const btnJoinRoom = document.getElementById('btn-join-room');
  const roomCodeDisp = document.getElementById('room-code-display');
  const roomSlotsEl = document.getElementById('room-slots');
  const roomTerrainEl = document.getElementById('room-terrain');
  const roomPresetEl = document.getElementById('room-preset');
  const roomTimerEl = document.getElementById('room-timer');
  const btnLobbyLoadSave = document.getElementById('btn-lobby-load-save');
  const lobbySaveBanner = document.getElementById('lobby-save-banner');
  const lobbySaveTitle = document.getElementById('lobby-save-title');
  const lobbySaveSub = document.getElementById('lobby-save-sub');
  const btnClearLobbySave = document.getElementById('btn-clear-lobby-save');
  const btnAddBot = document.getElementById('btn-add-bot');
  const btnStartOnline = document.getElementById('btn-start-online');
  const btnCopyInvite = document.getElementById('btn-copy-invite');

  document.querySelectorAll('[data-ic]').forEach((el) => {
    el.outerHTML = IC[el.dataset.ic] || '';
  });
  buildDialTicks();

  // ==================== FULL-VIEWPORT HiDPI CANVAS MAPPING ====================

  let vp = {
    cssW: window.innerWidth || 1280,
    cssH: window.innerHeight || 720,
    dpr: window.devicePixelRatio || 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    viewBounds: { left: 0, right: STAGE_W, top: 0, bottom: STAGE_H },
  };

  function computeViewport() {
    const cssW = Math.max(320, viewportRoot.clientWidth || window.innerWidth);
    const cssH = Math.max(240, viewportRoot.clientHeight || window.innerHeight);
    const dpr = window.devicePixelRatio || 1;

    // UI zoom (logical 1280x800 design, phones in landscape scale on height) and HUD safe areas
    const uiZoom = uiZoomFor(cssW, cssH);
    document.documentElement.style.setProperty('--z', String(uiZoom));
    viewportRoot.classList.toggle('compact', cssH / uiZoom < 700);
    const narrow = cssW / uiZoom < 1200;
    viewportRoot.classList.toggle('narrow', narrow);
    document.documentElement.style.setProperty('--lw', `${cssW / uiZoom}px`);
    document.documentElement.style.setProperty('--lh', `${cssH / uiZoom}px`);
    // Narrow screens: the item keys leave the bottom-left cluster and sit under the stats panel
    const itemKeys = document.querySelector('.itm');
    const itemsHome = narrow ? document.querySelector('.hud-tl') : document.querySelector('.hud-bl');
    if (itemKeys && itemsHome && itemKeys.parentElement !== itemsHome) itemsHome.appendChild(itemKeys);
    const topSafe = Math.round(Math.min(60, cssH * 0.07));
    const botSafe = Math.round(Math.min(cssH * 0.2, 124 * uiZoom));
    const availW = Math.max(280, cssW - 16);
    const availH = Math.max(200, cssH - topSafe - botSafe);

    const scale = Math.min(availW / STAGE_W, availH / STAGE_H);
    const offsetX = (cssW - STAGE_W * scale) / 2;
    const offsetY = topSafe + (availH - STAGE_H * scale) / 2;

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    vp = {
      cssW,
      cssH,
      dpr,
      scale,
      offsetX,
      offsetY,
      viewBounds: {
        left: -offsetX / scale,
        right: (cssW - offsetX) / scale,
        top: -offsetY / scale,
        bottom: (cssH - offsetY) / scale,
      },
    };
  }

  window.addEventListener('resize', computeViewport);
  new ResizeObserver(computeViewport).observe(viewportRoot);
  computeViewport();

  // ==================== FULLSCREEN SUPPORT ====================

  function syncFullscreenButtons() {
    const isFs = Boolean(document.fullscreenElement);
    const title = isFs ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)';
    for (const b of [btnMenuFullscreen, btnFullscreen, btnPauseFull]) {
      b.title = title;
      b.classList.toggle('is-on', isFs);
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  btnMenuFullscreen.addEventListener('click', toggleFullscreen);
  btnFullscreen.addEventListener('click', toggleFullscreen);
  btnPauseFull.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    syncFullscreenButtons();
    computeViewport();
  });
  syncFullscreenButtons();

  // ==================== LOAD AUDIO & ASSETS ====================

  bootStatus.hidden = false;
  bootStatus.textContent = 'Loading audio assets...';
  const renderer = new VectorRenderer();
  const data = await renderer.load('assets/game-assets.json');
  const sound = new SoundManager();
  await sound.loadAll(data.sounds || {});
  bootStatus.hidden = true;

  let game = null;
  let net = null;

  // ==================== MID-GAME SAVE STORAGE ====================

  const AUTOSAVE_KEY = 'tank3000_autosave_v1';
  const SAVES_KEY = 'tank3000_saves_v1';
  const MAX_MANUAL_SAVES = 10;

  function readAutoSave() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeAutoSave(save) {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(save));
      refreshTitleContinueBtn();
    } catch (err) {
      console.warn('Auto-save failed:', err);
    }
  }

  function readManualSaves() {
    try {
      const raw = localStorage.getItem(SAVES_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function writeManualSaves(arr) {
    try {
      localStorage.setItem(SAVES_KEY, JSON.stringify(arr.slice(0, MAX_MANUAL_SAVES)));
    } catch (err) {
      console.warn('Save storage failed:', err);
    }
  }

  function refreshTitleContinueBtn() {
    const auto = readAutoSave();
    if (auto && Array.isArray(auto.playerData) && auto.playerData.length >= 2) {
      btnTitleContinue.hidden = false;
      const names = auto.playerData.map((p) => p.name).join(' vs ');
      titleContinueSub.textContent = `Round ${auto.gameRound || 1} (${auto.scene === 'shop' ? 'Shop' : 'Battle'}) · ${names}`;
    } else {
      btnTitleContinue.hidden = true;
    }
  }

  // ==================== LOCAL SETUP ROSTER STATE ====================

  let setupPlayers = [
    { name: 'Player 1', col: PLAYER_COLORS[0], type: 'tank', dif: 'normal' },
    { name: 'Commander AI', col: PLAYER_COLORS[2], type: 'ai', dif: 'normal' },
  ];

  function renderLocalSetupPlayers() {
    setupPlayersList.innerHTML = '';
    setupPlayers.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'setup-player-row';

      const badge = document.createElement('span');
      badge.className = 'setup-badge';
      badge.textContent = `P${idx + 1}`;

      const nameInp = document.createElement('input');
      nameInp.type = 'text';
      nameInp.className = 'setup-name-input';
      nameInp.maxLength = 14;
      nameInp.value = p.name;
      nameInp.placeholder = `Player ${idx + 1}`;
      nameInp.addEventListener('input', () => {
        p.name = nameInp.value;
      });

      const colors = document.createElement('div');
      colors.className = 'slot-colors';
      PLAYER_COLORS.forEach((colInt, ci) => {
        const takenBy = setupPlayers.find((other, oIdx) => oIdx !== idx && other.col === colInt);
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'color-dot' + (p.col === colInt ? ' active' : '') + (takenBy ? ' taken' : '');
        dot.style.background = COLOR_HEX[ci];
        dot.disabled = Boolean(takenBy);
        dot.title = takenBy ? `Taken by ${takenBy.name || 'another player'}` : 'Choose tank color';
        dot.addEventListener('click', () => {
          if (setupPlayers.some((other, oIdx) => oIdx !== idx && other.col === colInt)) return;
          p.col = colInt;
          sound.play(121, { volume: 0.5 });
          renderLocalSetupPlayers();
        });
        colors.appendChild(dot);
      });

      const toggle = document.createElement('div');
      toggle.className = 'type-toggle';
      const btnHuman = document.createElement('button');
      btnHuman.type = 'button';
      btnHuman.textContent = 'Human';
      btnHuman.className = p.type === 'tank' ? 'active' : '';
      btnHuman.addEventListener('click', () => {
        p.type = 'tank';
        if (p.name.startsWith('Bot ') || p.name === 'Commander AI') p.name = `Player ${idx + 1}`;
        renderLocalSetupPlayers();
      });
      const btnAi = document.createElement('button');
      btnAi.type = 'button';
      btnAi.textContent = 'AI';
      btnAi.className = p.type === 'ai' ? 'active' : '';
      btnAi.addEventListener('click', () => {
        p.type = 'ai';
        if (p.name === `Player ${idx + 1}`) p.name = `Bot ${idx + 1}`;
        renderLocalSetupPlayers();
      });
      toggle.append(btnHuman, btnAi);

      const right = document.createElement('div');
      right.className = 'slot-right';
      if (p.type === 'ai') {
        const sel = document.createElement('select');
        sel.className = 'setup-dif-select';
        AI_DIFFICULTIES.forEach((d) => {
          const opt = document.createElement('option');
          opt.value = d;
          opt.textContent = AI_DIFFICULTY_LABELS[d];
          if (p.dif === d) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', () => { p.dif = sel.value; });
        right.appendChild(sel);
      }

      if (setupPlayers.length > 2) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn-mini';
        rm.textContent = '×';
        rm.title = 'Remove player';
        rm.addEventListener('click', () => {
          setupPlayers.splice(idx, 1);
          renderLocalSetupPlayers();
        });
        right.appendChild(rm);
      }

      row.append(badge, nameInp, colors, toggle, right);
      setupPlayersList.appendChild(row);
    });
    btnSetupAddPlayer.disabled = setupPlayers.length >= 5;
  }

  // ==================== ONLINE LOBBY RENDERING ====================

  function showLobbyError(msg) {
    lobbyErr.textContent = msg || '';
    lobbyErr.hidden = !msg;
  }

  function renderLobby(lobby) {
    showLobbyError('');
    lobbyEntry.hidden = true;
    lobbyRoom.hidden = false;
    roomCodeDisp.textContent = lobby.code;
    roomTerrainEl.value = String(lobby.krajina);
    roomTerrainEl.disabled = !lobby.isHost;
    roomPresetEl.value = lobby.preset || 'balanced';
    roomPresetEl.disabled = !lobby.isHost || Boolean(lobby.loadedSaveInfo);
    roomTimerEl.value = String(lobby.turnTimer || 0);
    roomTimerEl.disabled = !lobby.isHost;
    btnLobbyLoadSave.hidden = !lobby.isHost;

    if (lobby.loadedSaveInfo) {
      lobbySaveBanner.hidden = false;
      lobbySaveTitle.textContent = `Resuming Save · Round ${lobby.loadedSaveInfo.round} (${lobby.loadedSaveInfo.scene === 'shop' ? 'Shop' : 'Battle'})`;
      lobbySaveSub.textContent = (lobby.loadedSaveInfo.players || [])
        .map((p) => `${p.name}: ${p.score}`)
        .join(' · ');
      btnClearLobbySave.hidden = !lobby.isHost;
    } else {
      lobbySaveBanner.hidden = true;
    }

    btnAddBot.hidden = !lobby.isHost || Boolean(lobby.loadedSaveInfo) || lobby.slots.length >= 5;
    btnStartOnline.hidden = !lobby.isHost;
    btnStartOnline.textContent = lobby.loadedSaveInfo ? 'Resume Match' : 'Start Match';
    btnStartOnline.disabled = lobby.slots.length < 2;

    let activeEditIdx = null;
    let activeEditVal = null;
    let activeSelStart = null;
    let activeSelEnd = null;
    if (document.activeElement && document.activeElement.classList?.contains('slot-name-input')) {
      activeEditIdx = Number(document.activeElement.dataset.slotIdx);
      activeEditVal = document.activeElement.value;
      activeSelStart = document.activeElement.selectionStart;
      activeSelEnd = document.activeElement.selectionEnd;
    }

    roomSlotsEl.innerHTML = '';
    let refocusInput = null;

    lobby.slots.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'slot-row' + (s.isMe ? ' is-me' : '');

      const badge = document.createElement('span');
      badge.className = 'slot-badge';
      badge.textContent = s.kind === 'human' ? (s.isHost ? 'HOST' : 'P' + s.slot) : 'BOT';

      const canEditName = s.isMe || (lobby.isHost && s.kind === 'ai');
      let nameNode;
      if (canEditName) {
        const nameWrap = document.createElement('div');
        nameWrap.className = 'slot-name-edit';

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'slot-name-input';
        inp.maxLength = 14;
        inp.dataset.slotIdx = String(idx);
        inp.value = activeEditIdx === idx && activeEditVal !== null ? activeEditVal : s.name;
        inp.title = s.isMe ? 'Edit your player name' : 'Edit bot name';
        inp.setAttribute('aria-label', s.isMe ? 'Your player name' : `Bot ${s.slot} name`);

        let debounceTimer = null;
        const commitRename = (allowRestore = true) => {
          if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
          }
          const nextName = inp.value.trim().slice(0, 14);
          if (!nextName) {
            if (allowRestore) inp.value = s.name;
            return;
          }
          if (nextName === s.name) return;
          if (s.isMe) {
            inputName.value = nextName;
            net.updateProfile({ name: nextName });
          } else if (lobby.isHost && s.kind === 'ai') {
            net.hostConfig('set_bot_name', { index: idx, name: nextName });
          }
        };

        inp.addEventListener('input', () => {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => commitRename(false), 350);
        });
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            commitRename(true);
            inp.blur();
          } else if (ev.key === 'Escape') {
            if (debounceTimer) clearTimeout(debounceTimer);
            inp.value = s.name;
            inp.blur();
          }
        });
        inp.addEventListener('blur', () => commitRename(true));

        nameWrap.appendChild(inp);
        if (s.isMe) {
          const youTag = document.createElement('span');
          youTag.className = 'you-tag';
          youTag.textContent = '(You)';
          nameWrap.appendChild(youTag);
        }
        nameNode = nameWrap;
        if (activeEditIdx === idx) refocusInput = inp;
      } else {
        const nameEl = document.createElement('span');
        nameEl.className = 'slot-name';
        nameEl.textContent = s.name;
        nameNode = nameEl;
      }

      const swatches = document.createElement('div');
      swatches.className = 'slot-colors';
      PLAYER_COLORS.forEach((colInt, ci) => {
        const takenBy = lobby.slots.find((other, oIdx) => oIdx !== idx && other.col === colInt);
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'color-dot' + (s.col === colInt ? ' active' : '') + (takenBy ? ' taken' : '');
        sw.style.background = COLOR_HEX[ci];
        const canEditColor = s.isMe || (lobby.isHost && s.kind === 'ai');
        sw.disabled = !canEditColor || Boolean(takenBy);
        sw.title = takenBy
          ? `Taken by ${takenBy.name || 'another player'}`
          : (canEditColor ? 'Choose tank color' : '');
        sw.addEventListener('click', () => {
          if (takenBy) return;
          if (s.isMe) net.updateProfile({ col: colInt });
          else if (lobby.isHost && s.kind === 'ai') net.hostConfig('set_slot_col', { index: idx, col: colInt });
        });
        swatches.appendChild(sw);
      });

      const rightEl = document.createElement('div');
      rightEl.className = 'slot-right';
      if (s.kind === 'ai') {
        const sel = document.createElement('select');
        sel.className = 'dif-select';
        sel.disabled = !lobby.isHost;
        AI_DIFFICULTIES.forEach((d) => {
          const opt = document.createElement('option');
          opt.value = d;
          opt.textContent = AI_DIFFICULTY_LABELS[d];
          if (s.dif === d) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', () => net.hostConfig('set_bot_dif', { index: idx, dif: sel.value }));
        rightEl.appendChild(sel);

        if (lobby.isHost && !lobby.loadedSaveInfo && lobby.slots.length > 2) {
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'btn-mini';
          rm.textContent = '×';
          rm.title = 'Remove Bot';
          rm.addEventListener('click', () => net.hostConfig('remove_slot', { index: idx }));
          rightEl.appendChild(rm);
        }
      } else {
        const isAway = s.connected === false;
        const tag = document.createElement('span');
        tag.className = 'slot-status' + (isAway ? ' reconnecting' : '');
        tag.textContent = isAway ? 'Away' : 'Online';
        rightEl.appendChild(tag);

        if (isAway && lobby.isHost && !s.isHost && lobby.slots.length > 2) {
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'btn-mini';
          rm.textContent = '×';
          rm.title = 'Remove away player';
          rm.addEventListener('click', () => net.hostConfig('remove_slot', { index: idx }));
          rightEl.appendChild(rm);
        }
      }

      row.append(badge, nameNode, swatches, rightEl);
      roomSlotsEl.appendChild(row);
    });

    if (refocusInput) {
      refocusInput.focus();
      if (activeSelStart !== null && activeSelEnd !== null) {
        try { refocusInput.setSelectionRange(activeSelStart, activeSelEnd); } catch {}
      }
    }
  }

  // ==================== NETWORK CLIENT & CONTEXTUAL BUTTONS ====================

  let stepSimulation = () => {};
  let currentAwaySlots = [];
  let onlineStatusBanner = '';

  function refreshAwayButton() {
    if (game && game.mode === 'online' && game.isHost && currentAwaySlots.length > 0) {
      const target = currentAwaySlots[0];
      btnAwayBot.innerHTML = `${IC.human}${IC.arrow}${IC.bot}`;
      btnAwayBot.title = `${target.name} away → Bot`;
      btnAwayBot.dataset.slot = String(target.slot);
      btnAwayBot.hidden = false;
    } else {
      btnAwayBot.hidden = true;
    }
  }

  function refreshResyncButtons() {
    const show = Boolean(game && game.mode === 'online' && (game.scene === 'battle' || game.scene === 'shop'));
    const title = game?.isHost
      ? 'Broadcast authoritative state snapshot to all connected players'
      : 'Re-pull full match state from the host (or reconnect if disconnected)';

    btnResync.hidden = !(show && game.scene === 'battle');
    btnResync.title = title;

    btnMenuResync.hidden = !(show && game.scene === 'shop');
    btnMenuResync.title = title;
  }

  function handleResyncClick() {
    if (!game || game.mode !== 'online') return;
    if (game.isHost) {
      net.sendAction({
        type: 'state_sync',
        forceImmediate: true,
        ...game.buildSyncSnapshot(),
      });
      game.showToast('Synced all players!', '#16a34a', 45);
    } else {
      onlineStatusBanner = `Resyncing ${net.roomCode || ''}...`;
      net.requestSync();
    }
  }

  btnResync.addEventListener('click', handleResyncClick);
  btnMenuResync.addEventListener('click', handleResyncClick);

  btnAwayBot.addEventListener('click', () => {
    const slotNum = Number(btnAwayBot.dataset.slot || 0);
    if (slotNum > 0) net.replaceAwayWithBot(slotNum);
  });

  btnFastForward.addEventListener('click', () => {
    if (!game) return;
    game.setFastForward(!game.fastForward);
  });

  net = new NetworkClient({
    onConnectionChange: (ok) => {
      if (!ok && game && game.mode === 'online') {
        onlineStatusBanner = `Reconnecting to ${net.roomCode || 'room'}...`;
      } else if (ok) {
        onlineStatusBanner = '';
      }
    },
    onAwaySlotsChange: (awayList) => {
      currentAwaySlots = awayList || [];
      refreshAwayButton();
    },
    onReconnecting: (isReconnecting) => {
      onlineStatusBanner = isReconnecting ? `Reconnecting to ${net.roomCode || 'room'}...` : '';
    },
    onLobbyState: (lobby) => {
      renderLobby(lobby);
    },
    onLeftRoom: () => {
      lobbyRoom.hidden = true;
      lobbyEntry.hidden = false;
      currentAwaySlots = [];
      onlineStatusBanner = '';
      refreshAwayButton();
      refreshResyncButtons();
    },
    onMatchStart: (msg) => {
      lobbyModal.hidden = true;
      savesModal.hidden = true;
      onlineStatusBanner = '';
      game.startOnlineMatch({
        seed: msg.seed,
        krajina: msg.krajina,
        preset: msg.preset,
        turnTimer: msg.turnTimer,
        savedState: msg.savedState || null,
        players: msg.players,
        mySlot: msg.mySlot,
        isHost: msg.isHost,
      });
      refreshAwayButton();
      refreshResyncButtons();
    },
    onRejoinedMatch: (msg) => {
      lobbyModal.hidden = true;
      savesModal.hidden = true;
      game.mode = 'online';
      game.mySlot = msg.mySlot;
      game.isHost = Boolean(msg.isHost);
      onlineStatusBanner = `Rejoined ${msg.code || ''} · Syncing...`;
      refreshAwayButton();
      refreshResyncButtons();
    },
    onPeerReclaimed: ({ slot, name }) => {
      stepSimulation(performance.now());
      if (game && game.mode === 'online' && slot >= 1 && slot <= game.playerData.length) {
        game.playerData[slot - 1].type = 'tank';
        if (game.tanks[slot - 1]) {
          game.tanks[slot - 1].type = 'tank';
          game.tanks[slot - 1].firstFrame = true;
        }
        game.showToast(`${name || game.playerData[slot - 1].name} rejoined!`, '#16a34a', 55);
      }
    },
    onRemoteAim: (payload) => {
      stepSimulation(performance.now());
      game.applyRemoteAim(payload);
    },
    onRemoteAction: (payload) => {
      stepSimulation(performance.now());
      if (payload?.type === 'state_sync') onlineStatusBanner = '';
      game.applyRemoteAction(payload);
    },
    onShopStatus: ({ ready, total }) => {
      game.onlineReadyStatus = `Waiting (${ready}/${total})`;
    },
    onNextRound: ({ seed }) => {
      stepSimulation(performance.now());
      game.startOnlineNextRound(seed);
    },
    onPeerRejoined: ({ sendSnapshot }) => {
      if (game && game.mode === 'online' && game.isHost) {
        sendSnapshot({
          type: 'state_sync',
          forceImmediate: true,
          ...game.buildSyncSnapshot(),
        });
      }
    },
    onPeerLeft: ({ slot, isHost }) => {
      stepSimulation(performance.now());
      if (game && game.mode === 'online') {
        game.isHost = Boolean(isHost);
        if (slot >= 1 && slot <= game.playerData.length) {
          game.playerData[slot - 1].type = 'ai';
          if (game.tanks[slot - 1]) {
            game.tanks[slot - 1].type = 'ai';
            game.tanks[slot - 1].dif = 'normal';
            game.tanks[slot - 1].firstFrame = true;
          }
        }
      }
    },
    onError: (message) => showLobbyError(message),
  });

  // ==================== MID-GAME SAVES MODAL ====================

  function showSavesStatus(msg, isErr = false) {
    savesStatus.textContent = msg || '';
    savesStatus.className = 'info-banner' + (isErr ? ' err' : '');
    savesStatus.hidden = !msg;
  }

  function formatSaveTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function exportSaveFile(save) {
    const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tank3000-round${save.gameRound || 1}-${(save.id || 'save').slice(-6)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  let savesOpenedFromLobby = false;

  function resumeSaveEntry(save) {
    try {
      if (savesOpenedFromLobby && net.lobby && net.lobby.isHost && !net.lobby.inMatch) {
        net.hostConfig('set_loaded_save', { save });
        savesModal.hidden = true;
        lobbyModal.hidden = false;
        savesOpenedFromLobby = false;
        return;
      }

      if (game.mode === 'online' && game.isHost) {
        if (save.playerData.length !== game.playerData.length) {
          showSavesStatus(
            `This save has ${save.playerData.length} players, while your current online match has ${game.playerData.length}. Leave to the Online Lobby and use "Load Save" to resume it with friends.`,
            true
          );
          return;
        }
        game.loadSaveData(save, { mode: 'online', mySlot: game.mySlot, isHost: true });
        net.sendAction({
          type: 'state_sync',
          forceImmediate: true,
          ...game.buildSyncSnapshot(),
        });
        savesModal.hidden = true;
        return;
      }

      if (net.roomCode) net.leaveRoom();
      lobbyModal.hidden = true;
      savesModal.hidden = true;
      game.loadSaveData(save, { mode: 'local' });
    } catch (err) {
      showSavesStatus(err?.message || 'Could not load save.', true);
    }
  }

  function renderSavesModal() {
    showSavesStatus('');
    const inOnlineLobbyHost = savesOpenedFromLobby && net.lobby && net.lobby.isHost && !net.lobby.inMatch;
    const inOnlineGuest = game.mode === 'online' && !game.isHost;
    const canSaveNow = game.canSaveGame() && !inOnlineLobbyHost;

    btnSaveNow.disabled = !canSaveNow;
    saveNameInput.disabled = !canSaveNow;
    if (inOnlineLobbyHost) {
      saveNowHint.textContent = 'Select a saved match below to load it into your online lobby so friends can join and resume together.';
    } else if (canSaveNow) {
      saveNowHint.textContent = `Ready to save Round ${game.gameRound} (${game.scene === 'shop' ? 'Shop' : 'Battle'}). Auto-save also updates every turn.`;
    } else {
      saveNowHint.textContent = 'Start a match (or wait for the current shot/explosion to finish) to create a new save.';
    }

    savesListEl.innerHTML = '';
    const auto = readAutoSave();
    const manuals = readManualSaves();
    const allEntries = [];
    if (auto) allEntries.push({ isAuto: true, save: auto });
    for (const s of manuals) allEntries.push({ isAuto: false, save: s });

    if (!allEntries.length) {
      const empty = document.createElement('div');
      empty.className = 'saves-empty';
      empty.textContent = 'No saved matches yet. Start playing to auto-save every turn, or import a .json save file.';
      savesListEl.appendChild(empty);
      return;
    }

    const actionLabel = inOnlineLobbyHost
      ? 'Load in Room'
      : (game.mode === 'online' && game.isHost ? 'Sync Restore' : 'Resume');

    allEntries.forEach(({ isAuto, save }) => {
      const card = document.createElement('div');
      card.className = 'save-card' + (isAuto ? ' autosave' : '');

      const meta = document.createElement('div');
      meta.className = 'save-meta';

      const title = document.createElement('div');
      title.className = 'save-title';
      const titleText = document.createElement('span');
      titleText.textContent = isAuto ? 'Auto-Save' : (save.label || `Round ${save.gameRound || 1}`);
      title.appendChild(titleText);

      const roundTag = document.createElement('span');
      roundTag.className = 'save-tag';
      roundTag.textContent = `R${save.gameRound || 1} · ${save.scene === 'shop' ? 'Shop' : 'Battle'}`;
      title.appendChild(roundTag);

      if (save.balancePreset === 'classic') {
        const modeTag = document.createElement('span');
        modeTag.className = 'save-tag classic';
        modeTag.textContent = 'Classic';
        title.appendChild(modeTag);
      }

      const sub = document.createElement('div');
      sub.className = 'save-sub';
      const scoreSummary = (save.playerData || [])
        .map((p) => `${p.name} (${Math.round(p.total_score || 0)})`)
        .join(' · ');
      const when = formatSaveTime(save.savedAt);
      sub.textContent = when ? `${when} — ${scoreSummary}` : scoreSummary;

      meta.append(title, sub);

      const actions = document.createElement('div');
      actions.className = 'save-actions';

      const btnRes = document.createElement('button');
      btnRes.type = 'button';
      btnRes.className = 'pc-btn primary sm';
      btnRes.textContent = actionLabel;
      if (inOnlineGuest) {
        btnRes.title = 'Resuming will leave your current online room and continue locally';
      }
      btnRes.addEventListener('click', () => resumeSaveEntry(save));
      actions.appendChild(btnRes);

      const btnExp = document.createElement('button');
      btnExp.type = 'button';
      btnExp.className = 'pc-btn ghost sm';
      btnExp.textContent = 'Export';
      btnExp.addEventListener('click', () => exportSaveFile(save));
      actions.appendChild(btnExp);

      if (!isAuto) {
        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'btn-mini';
        btnDel.textContent = '×';
        btnDel.title = 'Delete save';
        btnDel.addEventListener('click', () => {
          const next = readManualSaves().filter((x) => x.id !== save.id);
          writeManualSaves(next);
          renderSavesModal();
        });
        actions.appendChild(btnDel);
      }

      card.append(meta, actions);
      savesListEl.appendChild(card);
    });
  }

  // ==================== INSTANTIATE TANKGAME ====================

  let weaponDrawerOpen = false;
  let shieldPopoverOpen = false;

  function closePopovers() {
    weaponDrawerOpen = false;
    shieldPopoverOpen = false;
    weaponDrawer.hidden = true;
    shieldPopover.hidden = true;
  }

  game = new TankGame(renderer, sound, {
    onOnlineAim: (payload) => net.sendAim(payload),
    onOnlineAction: (payload) => net.sendAction(payload),
    onOnlineShopBuy: ({ slot, kind, index }) => net.sendShopBuy(slot, kind, index),
    onOnlineShopReady: () => net.sendShopReady(),
    onAutoSave: (save) => writeAutoSave(save),
    onStatusChange: () => {
      closePopovers();
      refreshResyncButtons();
      refreshAwayButton();
      refreshTitleContinueBtn();
      lastShopSig = '';
      lastDrawerSig = '';
      lastShieldSig = '';
      lastScoreSig = '';
    },
  });

  window.__TANK3000__ = { game, renderer, sound, net };
  renderLocalSetupPlayers();
  refreshTitleContinueBtn();

  // ==================== POPOVER & SHOP RENDERERS ====================

  let lastDrawerSig = '';
  let lastShieldSig = '';
  let lastScoreSig = '';
  let lastShopSig = '';

  function renderWeaponDrawer(t) {
    if (!t) return;
    const pd = t.data;
    const sig = `${t.tankNumber}|${pd.cur_gun}|${pd.guns.join(',')}`;
    if (sig === lastDrawerSig) return;
    lastDrawerSig = sig;

    weaponDrawerGrid.innerHTML = '';
    const ownedWeapons = WEAPONS.filter((w, idx) => (idx === 0 ? 99 : pd.guns[idx]) > 0);
    const cols = Math.max(1, Math.min(5, ownedWeapons.length));
    weaponDrawerGrid.style.setProperty('--wcols', String(cols));

    ownedWeapons.forEach((w) => {
      const idx = w.id;
      const count = idx === 0 ? 99 : pd.guns[idx];
      let tagHtml = '';
      if (w.kind === 'roller') {
        tagHtml = w.uphill
          ? '<span class="wopt-tag is-up" title="Rolls uphill">↗ V2</span>'
          : '<span class="wopt-tag" title="Rolls downhill">↘ V1</span>';
      } else if (w.kind === 'mirv') {
        tagHtml = '<span class="wopt-tag is-up" title="Splits into 5">×5</span>';
      } else if (w.kind === 'death') {
        tagHtml = '<span class="wopt-tag is-hot" title="Splits into 7 mini-nukes">×7</span>';
      } else if (w.kind === 'funky') {
        tagHtml = '<span class="wopt-tag is-hot" title="Erupts 5 magma bombs">+5</span>';
      } else if (w.kind === 'astrike') {
        tagHtml = '<span class="wopt-tag is-hot" title="Delayed 5-bomb air strike">AIR</span>';
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'weapon-option' + (pd.cur_gun === idx ? ' is-selected' : '');
      btn.title = w.name;
      btn.innerHTML = `${tagHtml}${getWeaponSvg(w)}<span class="wopt-name"></span><b class="num">${idx === 0 ? '∞' : count}</b>`;
      btn.querySelector('.wopt-name').textContent = w.name;
      btn.addEventListener('click', () => {
        game.selectWeapon(idx);
        closePopovers();
      });
      weaponDrawerGrid.appendChild(btn);
    });
  }

  function renderShieldPopover(t) {
    if (!t) return;
    const pd = t.data;
    const sig = `${t.tankNumber}|${t.shActive}|${t.shieldUsedThisRound}|${pd.specials.slice(3, 7).join(',')}`;
    if (sig === lastShieldSig) return;
    lastShieldSig = sig;

    shieldPopoverNote.textContent = t.shieldUsedThisRound ? '0' : (t.shActive ? String(Math.round(t.shieldEnergy)) : '1');
    shieldPopoverNote.title = t.shieldUsedThisRound ? 'Used this round' : (t.shActive ? 'Active shield energy' : '1 per round');

    shieldPopoverList.innerHTML = '';
    const tierNames = ['', 'Weak', 'Standard', 'Strong', 'Super'];
    for (let tier = 1; tier <= 4; tier++) {
      const info = SHIELD_TIERS[tier];
      const count = pd.specials[info.specialIdx] || 0;
      const disabled = count <= 0 || t.shActive || t.shieldUsedThisRound;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shield-tier-btn';
      btn.disabled = disabled;
      btn.title = `${tierNames[tier]} shield`;
      btn.innerHTML = `${IC.shield}${bar(info.maxEnergy / MAX_SHIELD_ENERGY, 'var(--olive-200)')}<span class="num">${info.maxEnergy}</span><b class="num">${count}</b>`;
      btn.addEventListener('click', () => {
        game.activateShield(tier);
        closePopovers();
      });
      shieldPopoverList.appendChild(btn);
    }

    if (t.shActive) {
      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = 'shield-off-btn';
      offBtn.title = 'Disable active shield';
      offBtn.innerHTML = `${IC.shield}${IC.close}`;
      offBtn.addEventListener('click', () => {
        game.disableShield();
        closePopovers();
      });
      shieldPopoverList.appendChild(offBtn);
    }
  }

  // Live scoreboard: colour dot, HP gauge, score (names live on the tank labels)
  function renderScoreboard() {
    const activeNum = game.activeTank ? game.activeTank.tankNumber : 0;
    const ranked = [...game.playerData].sort((a, b) => b.total_score - a.total_score || a.t_num - b.t_num);
    const sig = ranked.map((p) => `${p.t_num}:${Math.round(p.total_score)}:${p.live ? 1 : 0}:${p.t_num === activeNum ? 1 : 0}:${Math.round(p.energy)}`).join('|');
    if (sig === lastScoreSig) return;
    lastScoreSig = sig;

    hudScoreboard.innerHTML = '';
    for (const p of ranked) {
      const row = document.createElement('div');
      const hp = p.live ? Math.max(0, p.energy) / Math.max(1, p.max_energy) : 0;
      row.className = 'sb-row' + (p.t_num === activeNum ? ' is-active' : '') + (!p.live ? ' is-dead' : '');
      row.title = p.name;
      row.innerHTML = `<span class="dot" style="background:${hexIntToCss(p.col)}"></span>${bar(hp, hp > 0.25 ? 'var(--lime-500)' : 'var(--red-500)')}${IC.star}<span class="num">${fmt(p.total_score)}</span>`;
      hudScoreboard.appendChild(row);
    }
  }

  // Purchase feedback: card flash, "+N" pop, coins flying to the cash box, cash counter
  function animatePurchase(card, pack, cashFrom, cashTo) {
    if (!card) return;
    card.classList.remove('bought');
    void card.offsetWidth;
    card.classList.add('bought');
    const plus = document.createElement('span');
    plus.className = 'buy-pop num';
    plus.textContent = `+${pack}`;
    card.appendChild(plus);
    setTimeout(() => plus.remove(), 900);
    const from = card.getBoundingClientRect();
    const to = shopCashBox.getBoundingClientRect();
    for (let k = 0; k < 5; k++) {
      const coin = document.createElement('span');
      coin.className = 'fly-coin';
      coin.innerHTML = IC.coin;
      coin.style.left = `${to.left + to.width * 0.25}px`;
      coin.style.top = `${to.top + to.height * 0.25}px`;
      document.body.appendChild(coin);
      const dx = from.left + from.width / 2 - to.left - to.width * 0.25;
      const dy = from.top + from.height / 2 - to.top - to.height * 0.25;
      coin.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(1.1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 0 },
      ], { duration: 520, delay: k * 60, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'both' }).onfinish = () => coin.remove();
    }
    shopCashBox.classList.remove('spend');
    void shopCashBox.offsetWidth;
    shopCashBox.classList.add('spend');
    tweenNumber(shopCashVal, cashFrom, cashTo, 500);
  }

  function shopCard(kind, i, pd, locked) {
    const isW = kind === 'weapon';
    const it = isW ? WEAPONS[i] : SPECIALS[i];
    const owned = isW ? pd.guns[i] : (pd.specials[i] || 0);
    const afford = !locked && pd.score >= it.price;
    const card = document.createElement('div');
    card.className = 'it' + (afford ? '' : ' poor') + (owned > 0 ? ' has' : '');
    card.dataset.key = `${kind}:${i}`;
    card.title = it.name;
    let body = '';
    if (isW) {
      body = `<div class="st">${weaponStatRows(it).map(([ic, v, col, val, tip]) => `<span title="${tip}">${ic}</span>${bar(v, col)}<span class="num">${val}</span>`).join('')}</div>`;
    } else {
      const eff = specialEffect(i);
      if (eff) body = `<div class="st one"><span>${eff.icon}</span>${eff.frac ? bar(eff.frac, 'var(--olive-200)') : '<span></span>'}<span class="num">${eff.text}</span></div>`;
    }
    const traits = isW ? weaponTraits(it).map(([ic, tip]) => `<span title="${tip}">${ic}</span>`).join('') : '';
    card.innerHTML = `
      <div class="hd"><span class="pic">${isW ? getWeaponSvg(it) : getSpecialSvg(i)}${owned > 0 ? `<b class="own num">${owned}</b>` : ''}</span>
        <span class="nm"></span><span class="pk num" title="Pack size">${IC.pack}${it.pack}</span></div>
      ${body}
      <div class="ft"><span class="tr">${traits}</span>
        <button type="button" class="pbtn num"${afford ? '' : ' disabled'}>${IC.coin}${fmt(it.price)}</button></div>`;
    card.querySelector('.nm').textContent = it.name;
    card.querySelector('.pbtn').addEventListener('click', () => {
      const before = pd.score;
      if (game.applyShopPurchase(game.shopCur, kind, i)) {
        lastShopSig = '';
        renderShop();
        const fresh = screenShop.querySelector(`[data-key="${kind}:${i}"]`);
        animatePurchase(fresh, it.pack, before, pd.score);
      }
    });
    return card;
  }

  function upgradeRow(i, pd, locked) {
    const s = SPECIALS[i];
    const lv = pd.specials[i] || 0;
    const maxed = lv >= (s.maxLevel || MAX_UPGRADE_LEVEL);
    const afford = !locked && !maxed && pd.score >= s.price;
    const cur = UPGRADE_VALUE[i](lv);
    const next = maxed ? null : UPGRADE_VALUE[i](lv + 1);
    const row = document.createElement('div');
    row.className = 'r' + (maxed ? ' max' : '');
    row.dataset.key = `special:${i}`;
    row.title = s.name;
    row.innerHTML = `<span class="ic2">${getSpecialSvg(i)}</span>
      <div class="lv">${pips(lv, s.maxLevel || MAX_UPGRADE_LEVEL)}<span class="num">${lv}/${s.maxLevel || MAX_UPGRADE_LEVEL}<span class="gain">${cur.icon}${cur.text}${next ? `${IC.right}<b>${next.text}</b>` : ''}</span></span></div>
      ${maxed ? `<span class="maxb">${IC.check}</span>` : `<button type="button" class="pbtn num"${afford ? '' : ' disabled'}>${IC.coin}${fmt(s.price)}</button>`}`;
    const btn = row.querySelector('.pbtn');
    if (btn) {
      btn.addEventListener('click', () => {
        const before = pd.score;
        if (game.applyShopPurchase(game.shopCur, 'special', i)) {
          lastShopSig = '';
          renderShop();
          animatePurchase(screenShop.querySelector(`[data-key="special:${i}"]`), 1, before, pd.score);
        }
      });
    }
    return row;
  }

  function renderShop() {
    if (game.scene !== 'shop') return;
    const pd = game.playerData[game.shopCur - 1];
    if (!pd) return;

    const caption = game.getShopButtonCaption();
    const locked = game.mode === 'online' && game.onlineReadySent;
    const toastTxt = game.bannerToast ? game.bannerToast.text : '';
    const sig = [game.gameRound, game.shopCur, Math.round(pd.score), pd.guns.join(','), pd.specials.join(','), caption, locked ? 1 : 0, toastTxt].join('|');
    if (sig === lastShopSig) return;
    lastShopSig = sig;

    shopPlayerDot.style.background = hexIntToCss(pd.col);
    shopPlayerName.textContent = pd.name;
    shopRoundNum.textContent = String(game.gameRound);
    shopCashVal.textContent = fmt(pd.score);

    if (toastTxt) {
      shopToast.hidden = false;
      shopToast.textContent = toastTxt;
    } else {
      shopToast.hidden = true;
    }

    shopWeaponsList.innerHTML = '';
    for (let i = 1; i < WEAPONS.length; i++) shopWeaponsList.appendChild(shopCard('weapon', i, pd, locked));
    shopWeaponsCount.textContent = String(WEAPONS.length - 1);

    shopUpgradesList.innerHTML = '';
    shopSpecialsList.innerHTML = '';
    for (let i = 0; i < SPECIALS.length; i++) {
      if (SPECIALS[i].maxLevel) shopUpgradesList.appendChild(upgradeRow(i, pd, locked));
      else shopSpecialsList.appendChild(shopCard('special', i, pd, locked));
    }

    const ranked = [...game.playerData].sort((a, b) => b.total_score - a.total_score || a.t_num - b.t_num);
    shopScoreboard.innerHTML = '';
    for (const p of ranked) {
      const chip = document.createElement('span');
      chip.className = 'sc' + (p.t_num === pd.t_num ? ' is-current' : '');
      chip.title = p.name;
      chip.innerHTML = `<span class="dot" style="background:${hexIntToCss(p.col)}"></span>${IC.star}<span class="num">${fmt(p.total_score)}</span>`;
      shopScoreboard.appendChild(chip);
    }

    shopNextCap.textContent = caption.replace(/[→›]/g, '').trim();
    btnShopNext.title = caption;
    btnShopNext.disabled = locked;
  }

  // Round end overlay: winner (crown) or draw, payouts, ranking with score and cash
  let lastRoundEndSig = '';
  function syncRoundEnd() {
    const show = Boolean(game.roundEndPending || (game.roundTransitioning && game.aliveCount < 2));
    roundEndEl.hidden = !show;
    if (!show) {
      lastRoundEndSig = '';
      return;
    }
    const survivor = game.tanks.find((tk) => tk.data.live && tk.data.energy > 0) || null;
    const ranked = [...game.playerData].sort((a, b) => b.total_score - a.total_score || a.t_num - b.t_num);
    const sig = `${survivor ? survivor.tankNumber : 0}|${ranked.map((p) => `${p.t_num}:${Math.round(p.total_score)}:${Math.round(p.score)}`).join(',')}`;
    if (sig === lastRoundEndSig) return;
    lastRoundEndSig = sig;
    if (survivor) {
      reHead.innerHTML = `<span class="crown">${IC.crown}</span><span class="dot xl" style="background:${hexIntToCss(survivor.data.col)}"></span><span class="disp re-name"></span><span class="re-gain num">${IC.coin}+${fmt(ROUND_WIN_BONUS)}</span>`;
      reHead.querySelector('.re-name').textContent = survivor.data.name;
    } else {
      reHead.innerHTML = `<span class="crown draw">${IC.flag}</span><span class="disp re-name">=</span>`;
    }
    reRows.innerHTML = '';
    ranked.forEach((p, idx) => {
      const row = document.createElement('div');
      const isWin = survivor && survivor.data === p;
      row.className = 'rr' + (isWin ? ' top' : '') + (!p.live ? ' dead' : '');
      row.style.animationDelay = `${120 + idx * 90}ms`;
      row.innerHTML = `<span class="rk disp">${idx + 1}</span><span class="dot" style="background:${hexIntToCss(p.col)}"></span><span class="n"></span>
        <span class="c">${p.live ? IC.heart : IC.skull}</span><span class="c num">${IC.star}${fmt(p.total_score)}</span><span class="c num gold">${IC.coin}${fmt(p.score)}</span>`;
      row.querySelector('.n').textContent = p.name;
      reRows.appendChild(row);
    });
    const stip = document.createElement('div');
    stip.className = 're-foot num';
    stip.innerHTML = `${IC.coin}+${fmt(ROUND_BASE_STIPEND)}${IC.human}`;
    stip.title = 'Round stipend for every player';
    reRows.appendChild(stip);
  }

  // ==================== REACTIVE FRAME UI SYNC ====================

  let lastScene = '';
  let lastFfVis = null;
  let lastFfOn = null;
  let draggingAngleSlider = false;
  let draggingPowerSlider = false;

  function syncUI() {
    const sc = game.scene;
    if (sc !== lastScene) {
      lastScene = sc;
      screenTitle.hidden = sc !== 'menu1';
      screenLocalSetup.hidden = sc !== 'menu2';
      hudBattle.hidden = sc !== 'battle';
      screenShop.hidden = sc !== 'shop';
      menuUtilBar.hidden = sc === 'battle';
      btnMenuHome.hidden = !(sc === 'shop');
      viewportRoot.dataset.scene = sc;
      if (sc !== 'battle') setPaused(false);
      btnMenuSaves.hidden = !(sc === 'shop');
      refreshResyncButtons();
    }

    if (sc === 'shop') {
      renderShop();
      return;
    }

    if (sc !== 'battle') return;

    syncRoundEnd();

    const t = game.activeTank || game.nextTank || game.tanks[0];
    if (!t) return;
    const pd = t.data;
    const localCtrl = game.canLocalControl();
    const maxPow = getMaxPower(pd.energy);

    // Top-left stats panel: name, cash, HP / fuel / shield gauges with values
    hudPlayerDot.style.background = hexIntToCss(pd.col);
    if (hudPlayerName.textContent !== pd.name) hudPlayerName.textContent = pd.name;
    const hpPct = Math.max(0, Math.min(100, (pd.energy / Math.max(1, pd.max_energy)) * 100));
    hudHpFill.style.width = `${hpPct}%`;
    hudHpFill.style.background = hpPct > 25 ? 'var(--lime-500)' : 'var(--red-500)';
    const hpNow = Math.round(pd.energy);
    if (hudLast.tank === t.tankNumber && hpNow < hudLast.hp) {
      // Hit: the ghost bar keeps the old width then drains, the panel shakes, the value flashes red
      hudHpGhost.style.transition = 'none';
      hudHpGhost.style.width = `${Math.min(100, (hudLast.hp / Math.max(1, pd.max_energy)) * 100)}%`;
      void hudHpGhost.offsetWidth;
      hudHpGhost.style.transition = '';
      hudHpGhost.style.width = `${hpPct}%`;
      statsPanel.classList.remove('hit');
      void statsPanel.offsetWidth;
      statsPanel.classList.add('hit');
    } else if (hudLast.tank !== t.tankNumber) {
      hudHpGhost.style.transition = 'none';
      hudHpGhost.style.width = `${hpPct}%`;
    }
    hudHpText.textContent = String(hpNow);
    hudFuelFill.style.width = `${Math.max(0, Math.min(100, (pd.fuel / Math.max(100, pd.specials[2] || 100)) * 100))}%`;
    dockFuelVal.textContent = String(Math.round(pd.fuel));

    if (t.shActive && t.shieldEnergy > 0) {
      hudShieldChip.hidden = false;
      hudShieldVal.textContent = `${Math.round(t.shieldEnergy)}`;
      hudShieldFill.style.width = `${Math.max(0, Math.min(100, (t.shieldEnergy / Math.max(1, t.shieldMax)) * 100))}%`;
    } else {
      hudShieldChip.hidden = true;
    }
    const cashNow = Math.round(pd.score);
    if (hudLast.tank === t.tankNumber && cashNow !== hudLast.cash) {
      tweenNumber(hudCash, hudLast.cash, cashNow, 450);
    } else if (hudLast.tank !== t.tankNumber) {
      hudCash.textContent = fmt(cashNow);
    }
    hudLast = { tank: t.tankNumber, hp: hpNow, cash: cashNow };

    // Top-center: round, wind arrow (direction + length), timer ring, sudden death, 4x
    hudRound.textContent = String(game.gameRound);
    const wind = Math.round(game.terrain.vitr);
    hudWindVal.textContent = String(Math.abs(wind));
    hudWindArrow.classList.toggle('left', wind < -1);
    hudWindArrow.classList.toggle('calm', Math.abs(wind) <= 1);
    hudWindArrow.style.width = `${Math.round(22 + Math.min(1, Math.abs(wind) / 60) * 18)}px`;

    if (game.turnTimerSec > 0 && game.activeTank && game.activeTank.type === 'tank' && game.activeTank.playing) {
      const secs = Math.max(0, Math.ceil(game.turnTicksLeft / FPS));
      hudTimerBadge.hidden = false;
      hudTimerVal.textContent = String(secs);
      const frac = Math.max(0, Math.min(1, game.turnTicksLeft / Math.max(1, game.turnTimerSec * FPS)));
      hudTimerArc.style.strokeDasharray = `${(88 * frac).toFixed(1)} 88`;
      hudTimerBadge.classList.toggle('urgent', secs <= 5);
    } else {
      hudTimerBadge.hidden = true;
    }

    const dmgMult = game.getDamageMultiplier();
    if (dmgMult > 1) {
      hudSdBadge.hidden = false;
      hudSdVal.textContent = `${dmgMult.toFixed(1)}×`;
    } else {
      hudSdBadge.hidden = true;
    }

    const canShowFf = game.isBotsOnlyAlive() && (game.mode === 'local' || game.isHost);
    const ffOn = Boolean(game.fastForward && canShowFf);
    hudFfBadge.hidden = !ffOn;
    if (canShowFf !== lastFfVis) {
      lastFfVis = canShowFf;
      btnFastForward.hidden = !canShowFf;
    }
    if (ffOn !== lastFfOn) {
      lastFfOn = ffOn;
      btnFastForward.title = ffOn ? '4× speed on' : 'Skip bots (4×)';
      btnFastForward.classList.toggle('is-on', ffOn);
    }

    // Event / targeting / waiting banner (hidden while the round-end card is up)
    let bannerText = '';
    let bannerColor = 'var(--olive-400)';
    if (!roundEndEl.hidden) {
      bannerText = '';
    } else if (game.teleport && !game.teleport.picked && game.canLocalControlSpecialOverlay()) {
      bannerText = 'TELEPORT · Click anywhere on the map';
      bannerColor = 'var(--sky-500)';
    } else if (game.airStrike && !game.airStrike.launched && game.canLocalControlSpecialOverlay()) {
      bannerText = 'AIR STRIKE · Click target (← / → flips)';
      bannerColor = 'var(--red-500)';
    } else if (onlineStatusBanner) {
      bannerText = onlineStatusBanner;
      bannerColor = 'var(--gold-500)';
    } else if (game.bannerToast) {
      bannerText = game.bannerToast.text;
      bannerColor = game.bannerToast.color || 'var(--olive-400)';
    } else if (game.mode === 'online' && game.activeTank && game.activeTank.playing) {
      const isMine = game.activeTank.type === 'tank' && game.activeTank.tankNumber === game.mySlot;
      if (!isMine) {
        bannerText = `${pd.name} …`;
        bannerColor = 'var(--olive-400)';
      }
    }

    if (bannerText) {
      hudBanner.hidden = false;
      if (hudBanner.textContent !== bannerText) hudBanner.textContent = bannerText;
      hudBanner.style.borderColor = bannerColor;
    } else {
      hudBanner.hidden = true;
    }

    // Top-right scoreboard
    renderScoreboard();

    // Bottom clusters dim when shots fly or on a remote turn
    commandDock.classList.toggle('is-dimmed', !localCtrl);
    if (!localCtrl && (weaponDrawerOpen || shieldPopoverOpen)) {
      closePopovers();
    }

    btnDriveLeft.disabled = !localCtrl || pd.fuel <= 0;
    btnDriveRight.disabled = !localCtrl || pd.fuel <= 0;

    // Angle dial: arc from 0 deg (right) to the current angle, needle, value
    const ang = Math.round(t.rotace);
    dockAngleVal.textContent = `${ang}°`;
    if (!draggingAngleSlider) dockAngleSlider.value = String(ang);
    const arad = (Math.PI * (180 - Math.max(0, Math.min(180, ang)))) / 180;
    const ax = 84 + 66 * Math.cos(arad), ay = 96 - 66 * Math.sin(arad);
    // 0 deg points left (barrel drawn towards -x), 90 up, 180 right
    dialArc.setAttribute('d', ang >= 180 ? 'M18 96A66 66 0 0 1 150 96' : `M18 96A66 66 0 0 1 ${ax.toFixed(1)} ${ay.toFixed(1)}`);
    dialArc.style.display = ang <= 0 ? 'none' : '';
    dialNeedle.setAttribute('x2', (84 + 20 * Math.cos(arad)).toFixed(1));
    dialNeedle.setAttribute('y2', (96 - 20 * Math.sin(arad)).toFixed(1));

    // Linear power gauge: fill bar, thumb marker, and hatched locked cap zone above maxPow
    const pow = Math.round(t.power);
    dockPowerVal.textContent = String(pow);
    dockMaxpowCap.textContent = `/ ${maxPow}`;
    dockMaxpowCap.classList.toggle('is-capped', maxPow < 100);
    if (!draggingPowerSlider) dockPowerSlider.value = String(pow);
    const powPct = Math.max(0, Math.min(100, pow));
    powArc.style.width = `${powPct}%`;
    powThumb.style.left = `${powPct}%`;
    if (maxPow < 100) {
      powLock.hidden = false;
      powLock.style.width = `${Math.max(0, 100 - maxPow)}%`;
    } else {
      powLock.hidden = true;
    }
    for (const sb of powerStepBtns) {
      const delta = Number(sb.dataset.pwrStep || 0);
      sb.disabled = !localCtrl || (delta < 0 ? pow <= 0 : pow >= maxPow);
    }
    btnFire.style.setProperty('--charge', String(pow / 100));

    // Weapon selector: icon + ammo badge, stat gauges with real values
    const curW = WEAPONS[pd.cur_gun] || WEAPONS[0];
    dockWeaponName.textContent = curW.name;
    btnWeaponDrawer.title = curW.name;
    dockWeaponAmmo.textContent = pd.cur_gun === 0 ? '∞' : String(pd.guns[pd.cur_gun] ?? 0);
    if (dockWeaponIcon.dataset.wid !== String(curW.id)) {
      dockWeaponIcon.dataset.wid = String(curW.id);
      dockWeaponIcon.innerHTML = getWeaponSvg(curW);
      hudWstats.innerHTML = weaponStatRows(curW).map(([ic, v, col, val, tip]) => `<span title="${tip}">${ic}</span>${bar(v, col)}<span class="num">${val}</span>`).join('');
      btnWeaponDrawer.classList.remove('swap');
      void btnWeaponDrawer.offsetWidth;
      btnWeaponDrawer.classList.add('swap');
    }

    // Item keys: counts and enabled states
    spRepairCnt.textContent = String(pd.specials[1] || 0);
    btnSpRepair.disabled = !localCtrl || pd.specials[1] <= 0 || pd.energy >= pd.max_energy;

    spParaCnt.textContent = String(pd.specials[0] || 0);
    btnSpPara.disabled = !localCtrl || pd.specials[0] <= 0;
    btnSpPara.classList.toggle('is-armed', Boolean(t.par && pd.specials[0] > 0));

    const totalShields = (pd.specials[3] || 0) + (pd.specials[4] || 0) + (pd.specials[5] || 0) + (pd.specials[6] || 0);
    spShieldCnt.textContent = String(totalShields);
    btnSpShield.disabled = !localCtrl || (!t.shActive && (totalShields <= 0 || t.shieldUsedThisRound));
    btnSpShield.classList.toggle('is-armed', Boolean(t.shActive));

    spTeleCnt.textContent = String(pd.specials[7] || 0);
    btnSpTele.disabled = !localCtrl || pd.specials[7] <= 0;

    btnFire.disabled = !localCtrl || paused;

    if (weaponDrawerOpen) renderWeaponDrawer(t);
    if (shieldPopoverOpen) renderShieldPopover(t);
  }

  // ==================== COMMAND DOCK INTERACTIONS ====================

  // Hold-to-drive buttons
  function bindHoldDrive(btn, dir) {
    const start = (ev) => {
      ev.preventDefault();
      sound.unlock();
      game.setFuelMove(dir);
    };
    const stop = () => game.setFuelMove(0);
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('pointercancel', stop);
  }
  bindHoldDrive(btnDriveLeft, -1);
  bindHoldDrive(btnDriveRight, 1);

  dockAngleSlider.addEventListener('pointerdown', () => { draggingAngleSlider = true; sound.unlock(); });
  dockAngleSlider.addEventListener('pointerup', () => { draggingAngleSlider = false; });
  dockAngleSlider.addEventListener('change', () => { draggingAngleSlider = false; });
  dockAngleSlider.addEventListener('input', () => {
    game.setAngle(Number(dockAngleSlider.value));
  });

  dockPowerSlider.addEventListener('pointerdown', () => { draggingPowerSlider = true; sound.unlock(); });
  dockPowerSlider.addEventListener('pointerup', () => { draggingPowerSlider = false; });
  dockPowerSlider.addEventListener('change', () => { draggingPowerSlider = false; });
  dockPowerSlider.addEventListener('input', () => {
    const t = game.activeTank;
    const cap = t ? getMaxPower(t.data.energy) : 100;
    const v = Math.min(cap, Number(dockPowerSlider.value));
    dockPowerSlider.value = String(v);
    game.setPower(v);
  });

  // ==================== OLIVE OPS HUD INTERACTIONS ====================

  let hudLast = { tank: -1, hp: 0, cash: 0 };

  // Pause: freezes local matches; online matches keep running (overlay only)
  let paused = false;
  function setPaused(on) {
    paused = Boolean(on) && game.scene === 'battle';
    screenPause.hidden = !paused;
    pauseNote.hidden = !(paused && game.mode === 'online');
    if (paused) {
      closePopovers();
      game.clearKeys();
    }
  }
  btnHudPause.addEventListener('click', () => { sound.unlock(); setPaused(true); });
  btnPauseResume.addEventListener('click', () => setPaused(false));
  screenPause.addEventListener('pointerdown', (ev) => { if (ev.target === screenPause) setPaused(false); });

  // Angle dial: drag around the hub sets the angle (0 = left, 90 = up, 180 = right); wheel nudges it
  function angleFromPointer(ev) {
    const r = angleDial.getBoundingClientRect();
    const cx = r.left + r.width * (84 / 168);
    const cy = r.top + r.height * (96 / 118);
    const a = Math.atan2(cy - ev.clientY, ev.clientX - cx);
    let deg = 180 - (a * 180) / Math.PI;
    if (deg > 270) deg -= 360;
    return Math.round(Math.max(0, Math.min(180, deg)));
  }
  function setAngleFromUi(v) {
    dockAngleSlider.value = String(v);
    game.setAngle(v);
  }
  angleDial.addEventListener('pointerdown', (ev) => {
    if (!game.canLocalControl()) return;
    sound.unlock();
    draggingAngleSlider = true;
    angleDial.setPointerCapture(ev.pointerId);
    setAngleFromUi(angleFromPointer(ev));
  });
  angleDial.addEventListener('pointermove', (ev) => {
    if (draggingAngleSlider && angleDial.hasPointerCapture(ev.pointerId)) setAngleFromUi(angleFromPointer(ev));
  });
  const endAngleDrag = () => { draggingAngleSlider = false; };
  angleDial.addEventListener('pointerup', endAngleDrag);
  angleDial.addEventListener('pointercancel', endAngleDrag);
  angleDial.addEventListener('wheel', (ev) => {
    if (!game.canLocalControl()) return;
    ev.preventDefault();
    setAngleFromUi(Math.max(0, Math.min(180, Number(dockAngleSlider.value) + (ev.deltaY < 0 ? 1 : -1))));
  }, { passive: false });

  // Linear power gauge: click/drag directly on the horizontal track, nudge via -5/-1/+1/+5 or wheel
  function setPowerFromUi(v) {
    const t = game.activeTank;
    const cap = t ? getMaxPower(t.data.energy) : 100;
    const val = Math.max(0, Math.min(cap, Math.round(v)));
    dockPowerSlider.value = String(val);
    game.setPower(val);
  }
  function powerFromTrackPointer(ev) {
    const r = powerTrack.getBoundingClientRect();
    if (r.width <= 0) return Number(dockPowerSlider.value) || 0;
    const frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    return frac * 100;
  }
  powerTrack.addEventListener('pointerdown', (ev) => {
    if (!game.canLocalControl()) return;
    sound.unlock();
    draggingPowerSlider = true;
    powerTrack.classList.add('is-dragging');
    powerTrack.setPointerCapture(ev.pointerId);
    setPowerFromUi(powerFromTrackPointer(ev));
  });
  powerTrack.addEventListener('pointermove', (ev) => {
    if (draggingPowerSlider && powerTrack.hasPointerCapture(ev.pointerId)) {
      setPowerFromUi(powerFromTrackPointer(ev));
    }
  });
  const endPowerDrag = () => {
    draggingPowerSlider = false;
    powerTrack.classList.remove('is-dragging');
  };
  powerTrack.addEventListener('pointerup', endPowerDrag);
  powerTrack.addEventListener('pointercancel', endPowerDrag);

  // Precision -5 / -1 / +1 / +5 buttons with smooth press-and-hold repeat
  let pwrRepeatDelay = null;
  let pwrRepeatTick = null;
  const stopPwrRepeat = () => {
    clearTimeout(pwrRepeatDelay);
    clearInterval(pwrRepeatTick);
    pwrRepeatDelay = null;
    pwrRepeatTick = null;
  };
  for (const sb of powerStepBtns) {
    const delta = Number(sb.dataset.pwrStep || 0);
    const applyStep = () => {
      if (!game.canLocalControl()) return stopPwrRepeat();
      const cur = game.activeTank ? game.activeTank.power : Number(dockPowerSlider.value);
      setPowerFromUi(cur + delta);
    };
    sb.addEventListener('pointerdown', (ev) => {
      if (sb.disabled || !game.canLocalControl()) return;
      ev.preventDefault();
      sound.unlock();
      stopPwrRepeat();
      applyStep();
      pwrRepeatDelay = setTimeout(() => {
        pwrRepeatTick = setInterval(applyStep, 75);
      }, 280);
    });
    sb.addEventListener('pointerup', stopPwrRepeat);
    sb.addEventListener('pointerleave', stopPwrRepeat);
    sb.addEventListener('pointercancel', stopPwrRepeat);
  }
  window.addEventListener('blur', stopPwrRepeat);

  powerRing.addEventListener('wheel', (ev) => {
    if (!game.canLocalControl()) return;
    ev.preventDefault();
    const step = ev.shiftKey ? 5 : 1;
    const cur = game.activeTank ? game.activeTank.power : Number(dockPowerSlider.value);
    setPowerFromUi(cur + (ev.deltaY < 0 ? step : -step));
  }, { passive: false });

  // FIRE press: squash + bounce, orange shock wave, short flash (variant 4B glow button)
  function animateFirePress() {
    btnFire.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(.86, .8)', offset: 0.25 },
      { transform: 'scale(1.08)', offset: 0.6 },
      { transform: 'scale(1)' },
    ], { duration: 380, easing: 'cubic-bezier(.3,.7,.4,1.3)' });
    const wave = document.createElement('span');
    wave.className = 'fire-wave';
    btnFire.appendChild(wave);
    wave.animate([
      { transform: 'scale(.9)', opacity: 0.85 },
      { transform: 'scale(1.9)', opacity: 0 },
    ], { duration: 520, easing: 'ease-out' }).onfinish = () => wave.remove();
  }


  btnWeaponPrev.addEventListener('click', () => { sound.unlock(); game.cycleWeapon(-1); });
  btnWeaponNext.addEventListener('click', () => { sound.unlock(); game.cycleWeapon(1); });

  btnWeaponDrawer.addEventListener('click', () => {
    sound.unlock();
    if (!game.canLocalControl()) return;
    shieldPopoverOpen = false;
    shieldPopover.hidden = true;
    weaponDrawerOpen = !weaponDrawerOpen;
    weaponDrawer.hidden = !weaponDrawerOpen;
    if (weaponDrawerOpen) {
      lastDrawerSig = '';
      renderWeaponDrawer(game.activeTank);
    }
  });

  btnSpRepair.addEventListener('click', () => { sound.unlock(); game.useRepair(); });
  btnSpPara.addEventListener('click', () => { sound.unlock(); game.toggleParachute(); });
  btnSpTele.addEventListener('click', () => { sound.unlock(); closePopovers(); game.beginTeleport(); });
  btnSpShield.addEventListener('click', () => {
    sound.unlock();
    if (!game.canLocalControl()) return;
    weaponDrawerOpen = false;
    weaponDrawer.hidden = true;
    shieldPopoverOpen = !shieldPopoverOpen;
    shieldPopover.hidden = !shieldPopoverOpen;
    if (shieldPopoverOpen) {
      lastShieldSig = '';
      renderShieldPopover(game.activeTank);
    }
  });

  btnFire.addEventListener('click', () => {
    sound.unlock();
    closePopovers();
    if (btnFire.disabled) return;
    animateFirePress();
    game.fireCurrentTank();
  });

  btnShopNext.addEventListener('click', () => {
    sound.unlock();
    game.shopNext();
  });

  // ==================== TITLE & LOCAL SETUP BUTTONS ====================

  btnTitleLocal.addEventListener('click', () => {
    sound.unlock();
    game.openLocalSetup();
  });

  btnTitleOnline.addEventListener('click', () => {
    sound.unlock();
    showLobbyError('');
    savesModal.hidden = true;
    lobbyModal.hidden = false;
  });

  btnTitleContinue.addEventListener('click', () => {
    sound.unlock();
    const auto = readAutoSave();
    if (auto) resumeSaveEntry(auto);
  });

  const openSavesModal = () => {
    sound.unlock();
    savesOpenedFromLobby = false;
    renderSavesModal();
    savesModal.hidden = false;
  };
  btnTitleSaves.addEventListener('click', openSavesModal);
  btnMenuSaves.addEventListener('click', openSavesModal);
  btnHudSaves.addEventListener('click', openSavesModal);

  const toggleControlsModal = () => {
    controlsModal.hidden = !controlsModal.hidden;
  };
  btnTitleControls.addEventListener('click', toggleControlsModal);
  btnMenuControls.addEventListener('click', toggleControlsModal);
  btnHudControls.addEventListener('click', toggleControlsModal);

  const toggleSoundMute = () => {
    const muted = sound.toggleMute();
    for (const b of [btnMenuMute, btnHudMute]) {
      b.innerHTML = muted ? IC.mute : IC.sound;
      b.classList.toggle('active-muted', muted);
    }
  };
  btnMenuMute.addEventListener('click', toggleSoundMute);
  btnHudMute.addEventListener('click', toggleSoundMute);

  const returnToTitle = () => {
    net.leaveRoom();
    lobbyModal.hidden = true;
    savesModal.hidden = true;
    closePopovers();
    setPaused(false);
    game.resetToTitle();
  };
  btnMenuHome.addEventListener('click', returnToTitle);
  btnHudMenu.addEventListener('click', returnToTitle);
  btnHudOnline.addEventListener('click', () => {
    sound.unlock();
    showLobbyError('');
    savesModal.hidden = true;
    lobbyModal.hidden = false;
  });

  // Local Setup controls
  btnSetupBack.addEventListener('click', () => game.resetToTitle());

  setupTerrainEl.addEventListener('change', () => {
    game.setTitlePreviewBiome(Number(setupTerrainEl.value));
  });

  btnSetupAddPlayer.addEventListener('click', () => {
    if (setupPlayers.length >= 5) return;
    const n = setupPlayers.length + 1;
    const usedCols = new Set(setupPlayers.map((p) => p.col));
    const freeCol = PLAYER_COLORS.find((c) => !usedCols.has(c)) ?? PLAYER_COLORS[(n - 1) % PLAYER_COLORS.length];
    setupPlayers.push({ name: `Bot ${n}`, col: freeCol, type: 'ai', dif: 'normal' });
    renderLocalSetupPlayers();
  });

  btnSetupStart.addEventListener('click', () => {
    sound.unlock();
    game.startLocalMatch({
      krajina: Number(setupTerrainEl.value),
      preset: setupPresetEl.value,
      turnTimer: Number(setupTimerEl.value),
      players: setupPlayers,
    });
  });

  // ==================== ONLINE INVITE URL & LOBBY WIRING ====================

  const urlParams = new URLSearchParams(location.search);
  const urlMode = urlParams.get('mode');
  if (urlMode === 'ws' || urlMode === 'p2p') {
    selectTransport.value = urlMode;
    net.setTransport(urlMode);
  }
  function updateTransportHint() {
    net.setTransport(selectTransport.value);
    if (selectTransport.value === 'p2p') {
      lobbyHint.innerHTML =
        '<strong>Online P2P</strong> connects browsers directly via WebRTC — works on GitHub Pages, Netlify, Cloudflare Pages, or locally with zero backend server. Create a room and send the invite link or 4-letter code to friends.';
    } else {
      lobbyHint.innerHTML =
        '<strong>Local / LAN Server</strong> connects via WebSocket to <code>python server.py</code> running on your network. Best for offline LAN play.';
    }
  }
  selectTransport.addEventListener('change', updateTransportHint);
  updateTransportHint();

  const urlRoom = urlParams.get('room');
  const lastRoom = getLastRoomSession();
  if (urlRoom) {
    inputCode.value = urlRoom.toUpperCase();
    if (lastRoom?.name) inputName.value = lastRoom.name;
    lobbyModal.hidden = false;
  } else if (lastRoom) {
    if (lastRoom.code) inputCode.value = lastRoom.code;
    if (lastRoom.name) inputName.value = lastRoom.name;
  }

  btnLobbyLoadSave.addEventListener('click', () => {
    savesOpenedFromLobby = true;
    renderSavesModal();
    savesModal.hidden = false;
  });

  btnClearLobbySave.addEventListener('click', () => {
    net.hostConfig('clear_loaded_save');
  });

  btnSaveNow.addEventListener('click', () => {
    if (!game.canSaveGame()) {
      showSavesStatus('Wait until the current shot finishes before saving.', true);
      return;
    }
    const save = game.buildSaveData(saveNameInput.value.trim());
    const list = readManualSaves();
    list.unshift(save);
    writeManualSaves(list);
    saveNameInput.value = '';
    renderSavesModal();
    showSavesStatus(`Saved "${save.label}"!`);
  });

  btnImportSave.addEventListener('click', () => {
    importSaveFile.value = '';
    importSaveFile.click();
  });

  importSaveFile.addEventListener('change', async () => {
    const file = importSaveFile.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.playerData) || parsed.playerData.length < 2) {
        throw new Error('Not a valid Tank 3000 save file.');
      }
      parsed.id = `save-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      parsed.savedAt = parsed.savedAt || Date.now();
      const list = readManualSaves();
      list.unshift(parsed);
      writeManualSaves(list);
      renderSavesModal();
      showSavesStatus(`Imported "${parsed.label || file.name}"!`);
    } catch (err) {
      showSavesStatus(err?.message || 'Could not import save file.', true);
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => {
      const modal = el.closest('.modal-backdrop');
      if (modal) {
        modal.hidden = true;
        if (modal === savesModal) savesOpenedFromLobby = false;
      } else {
        controlsModal.hidden = true;
        lobbyModal.hidden = true;
        savesModal.hidden = true;
        savesOpenedFromLobby = false;
      }
    });
  });

  function setLobbyBusy(busy) {
    btnCreateRoom.disabled = busy;
    btnJoinRoom.disabled = busy;
    selectTransport.disabled = busy;
  }

  btnCreateRoom.addEventListener('click', async () => {
    showLobbyError('');
    setLobbyBusy(true);
    try {
      net.setTransport(selectTransport.value);
      await net.createRoom(inputName.value.trim() || 'Player 1');
    } catch (err) {
      showLobbyError(err?.message || 'Could not create room.');
    } finally {
      setLobbyBusy(false);
    }
  });

  btnJoinRoom.addEventListener('click', async () => {
    showLobbyError('');
    const code = inputCode.value.trim().toUpperCase();
    if (!code) {
      showLobbyError('Enter a 4-character room code.');
      return;
    }
    setLobbyBusy(true);
    try {
      net.setTransport(selectTransport.value);
      await net.joinRoom(code, inputName.value.trim() || 'Player');
    } catch (err) {
      showLobbyError(err?.message || `Could not join room '${code}'.`);
    } finally {
      setLobbyBusy(false);
    }
  });

  document.getElementById('btn-leave-room').addEventListener('click', () => {
    net.leaveRoom();
    lobbyRoom.hidden = true;
    lobbyEntry.hidden = false;
  });

  roomTerrainEl.addEventListener('change', () => {
    net.hostConfig('set_krajina', { krajina: Number(roomTerrainEl.value) });
  });

  roomPresetEl.addEventListener('change', () => {
    net.hostConfig('set_preset', { preset: roomPresetEl.value });
  });

  roomTimerEl.addEventListener('change', () => {
    net.hostConfig('set_turn_timer', { turnTimer: Number(roomTimerEl.value) });
  });

  btnAddBot.addEventListener('click', () => net.hostConfig('add_bot'));
  btnStartOnline.addEventListener('click', () => {
    if (document.activeElement && document.activeElement.classList?.contains('slot-name-input')) {
      document.activeElement.blur();
    }
    net.startMatch();
  });

  btnCopyInvite.addEventListener('click', () => {
    const modeSuffix = net.transport === 'ws' ? '&mode=ws' : '';
    const url = `${location.origin}${location.pathname}?room=${net.roomCode || ''}${modeSuffix}`;
    navigator.clipboard?.writeText(url).then(() => {
      btnCopyInvite.textContent = 'Copied!';
      setTimeout(() => { btnCopyInvite.textContent = 'Copy Invite Link'; }, 1500);
    }).catch(() => {});
  });

  // ==================== CANVAS POINTER & KEYBOARD INPUT ====================

  function toStageCoords(ev) {
    const rect = canvas.getBoundingClientRect();
    const sx = (ev.clientX - rect.left - vp.offsetX) / vp.scale;
    const sy = (ev.clientY - rect.top - vp.offsetY) / vp.scale;
    return [sx, sy];
  }

  function updateCanvasCursor() {
    if (game.cursorHidden) canvas.style.cursor = 'none';
    else if (game.draggingAngle) canvas.style.cursor = 'grabbing';
    else if (game.hoveringTankAim) canvas.style.cursor = 'grab';
    else canvas.style.cursor = 'default';
  }

  canvas.addEventListener('pointermove', (ev) => {
    if (paused) return;
    const [sx, sy] = toStageCoords(ev);
    game.handleMouseMove(sx, sy);
    updateCanvasCursor();
  });

  canvas.addEventListener('pointerdown', (ev) => {
    if (paused) return;
    if (weaponDrawerOpen || shieldPopoverOpen) {
      closePopovers();
    }
    const [sx, sy] = toStageCoords(ev);
    game.handleMouseDown(sx, sy);
    if (game.draggingAngle) {
      canvas.setPointerCapture?.(ev.pointerId);
    }
    updateCanvasCursor();
  });

  canvas.addEventListener('pointerup', (ev) => {
    const [sx, sy] = toStageCoords(ev);
    game.handleMouseUp(sx, sy);
    updateCanvasCursor();
  });

  canvas.addEventListener('pointercancel', () => {
    if (game.draggingAngle) {
      game.draggingAngle = false;
      game.sound.stop(346);
      updateCanvasCursor();
    }
  });

  window.addEventListener('keydown', (ev) => {
    const inTextField =
      document.activeElement &&
      ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);

    if (ev.code === 'Escape') {
      if (!controlsModal.hidden) { controlsModal.hidden = true; return; }
      if (!savesModal.hidden) { savesModal.hidden = true; savesOpenedFromLobby = false; return; }
      if (!lobbyModal.hidden) { lobbyModal.hidden = true; return; }
      if (weaponDrawerOpen || shieldPopoverOpen) { closePopovers(); return; }
      if (game.scene === 'battle') { ev.preventDefault(); setPaused(!paused); return; }
    }

    if (!lobbyModal.hidden || !controlsModal.hidden || !savesModal.hidden || inTextField) return;
    if (paused && ev.code !== 'KeyF') return;

    // Dedicated Fullscreen hotkey ('F')
    if (ev.code === 'KeyF' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.preventDefault();
      toggleFullscreen();
      return;
    }

    game.handleKeyDown(ev);
  });

  window.addEventListener('keyup', (ev) => {
    game.handleKeyUp(ev);
  });

  window.addEventListener('blur', () => game.clearKeys());

  // ==================== FIXED 25Hz GAME LOOP (WITH ONLINE BACKGROUND SYNC) ====================

  let lastTime = performance.now();
  let acc = 0;

  stepSimulation = function (now) {
    const elapsed = now - lastTime;
    if (elapsed <= 0) return;
    lastTime = now;
    if (paused && game.mode !== 'online') {
      acc = 0;
      return;
    }
    const isOnline = game.mode === 'online';
    const speedMult = game.getSimSpeed();
    const maxDt = isOnline ? 30000 : 120;
    const maxSteps = isOnline ? 750 * speedMult : 5 * speedMult;
    acc += Math.min(maxDt, elapsed) * speedMult;
    let steps = 0;
    while (acc >= FRAME_MS && steps < maxSteps) {
      game.tick(vp.viewBounds);
      acc -= FRAME_MS;
      steps++;
      if (speedMult > 1 && game.getSimSpeed() === 1) {
        acc = 0;
        break;
      }
    }
    if (acc >= FRAME_MS * maxSteps) acc = 0;
  };

  // Unthrottled Web Worker ticker keeps online simulation (25Hz), host bots,
  // and WebRTC heartbeats running indefinitely even while tab is in the background.
  const onBackgroundTick = () => {
    net.backgroundHeartbeatTick();
    if (document.hidden && game.mode === 'online') {
      stepSimulation(performance.now());
    }
  };
  try {
    const workerSrc = `setInterval(() => postMessage(1), ${Math.round(FRAME_MS)});`;
    const blob = new Blob([workerSrc], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const bgWorker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);
    bgWorker.onmessage = onBackgroundTick;
  } catch {
    setInterval(onBackgroundTick, 100);
  }

  const onTabResume = () => {
    if (!document.hidden) {
      stepSimulation(performance.now());
      net.handleVisibilityResume();
      refreshAwayButton();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      onTabResume();
    } else {
      game.clearKeys();
    }
  });
  window.addEventListener('focus', onTabResume);
  window.addEventListener('online', onTabResume);
  window.addEventListener('pagehide', (ev) => {
    if (!ev.persisted) {
      net.notifyTabClosing();
    }
  });

  function loop(now) {
    stepSimulation(now);
    syncUI();

    // Full-viewport HiDPI render (centered 550x400 arena + edge-to-edge world)
    ctx.setTransform(
      vp.scale * vp.dpr,
      0,
      0,
      vp.scale * vp.dpr,
      vp.offsetX * vp.dpr,
      vp.offsetY * vp.dpr
    );
    ctx.imageSmoothingEnabled = game.quality !== 'LOW';
    game.render(ctx, vp.viewBounds);

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

boot().catch((err) => {
  console.error('Boot error:', err);
  const el = document.getElementById('boot-status');
  if (el) {
    el.hidden = false;
    el.textContent = 'Load error: ' + err.message;
  }
});
