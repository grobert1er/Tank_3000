// 5-difficulty fair-play AI artillery controller:
// uses the exact same integer controls, movement speed, turn timer, shop prices,
// and human-like ballistic estimation + follow-up bracketing (no aimbot or hidden lookahead).

import {
  STAGE_W, STAGE_H, WEAPONS, SPECIALS, SHIELD_TIERS, SOUNDS,
  MAX_UPGRADE_LEVEL, getMaxPower,
} from './constants.js';

// Fair human-like difficulty profiles:
// - Cold shots against a new/moved target require visual range & wind estimation
// - Consecutive shots at a stationary target tighten via bracketing down to a human precision floor
// - Moving with Fuel, Teleporting, or strong wind shifts reset/loosen ranging lock
const DIFFICULTY_PROFILE = {
  Very_easy: {
    rotScatter: 12.0,
    powScatter: 13.0,
    minRotFloor: 4.5,
    minPowFloor: 5.0,
    windErrPct: 0.45,
    followUpDecay: 0.86,
    airStrikeJitter: 45,
    useRepairThresh: 0.35,
    maxRepairsPerTurn: 1,
    shieldChance: 0.15,
    shieldHpThresh: 0.5,
    useSpecialWeaponsChance: 0.35,
    useTeleport: false,
    useRollers: false,
    smartTarget: false,
    selfSafeCheck: false,
    shopSpendRatio: 0.45,
    shopMaxTier: 1,
  },
  easy: {
    rotScatter: 8.0,
    powScatter: 9.0,
    minRotFloor: 3.0,
    minPowFloor: 3.5,
    windErrPct: 0.30,
    followUpDecay: 0.78,
    airStrikeJitter: 28,
    useRepairThresh: 0.45,
    maxRepairsPerTurn: 1,
    shieldChance: 0.35,
    shieldHpThresh: 0.65,
    useSpecialWeaponsChance: 0.55,
    useTeleport: false,
    useRollers: true,
    smartTarget: false,
    selfSafeCheck: true,
    shopSpendRatio: 0.65,
    shopMaxTier: 2,
  },
  normal: {
    rotScatter: 5.5,
    powScatter: 6.5,
    minRotFloor: 2.0,
    minPowFloor: 2.2,
    windErrPct: 0.18,
    followUpDecay: 0.68,
    airStrikeJitter: 16,
    useRepairThresh: 0.6,
    maxRepairsPerTurn: 2,
    shieldChance: 0.65,
    shieldHpThresh: 0.8,
    useSpecialWeaponsChance: 0.78,
    useTeleport: false,
    useRollers: true,
    smartTarget: true,
    selfSafeCheck: true,
    shopSpendRatio: 0.8,
    shopMaxTier: 3,
  },
  hard: {
    rotScatter: 3.8,
    powScatter: 4.5,
    minRotFloor: 1.2,
    minPowFloor: 1.4,
    windErrPct: 0.11,
    followUpDecay: 0.56,
    airStrikeJitter: 9,
    useRepairThresh: 0.72,
    maxRepairsPerTurn: 2,
    shieldChance: 0.85,
    shieldHpThresh: 0.92,
    useSpecialWeaponsChance: 0.9,
    useTeleport: true,
    useRollers: true,
    smartTarget: true,
    selfSafeCheck: true,
    shopSpendRatio: 0.95,
    shopMaxTier: 4,
  },
  very_hard: {
    rotScatter: 2.5,
    powScatter: 3.0,
    minRotFloor: 0.9,
    minPowFloor: 1.0,
    windErrPct: 0.06,
    followUpDecay: 0.46,
    airStrikeJitter: 4,
    useRepairThresh: 0.78,
    maxRepairsPerTurn: 2,
    shieldChance: 0.92,
    shieldHpThresh: 0.98,
    useSpecialWeaponsChance: 0.96,
    useTeleport: true,
    useRollers: true,
    smartTarget: true,
    selfSafeCheck: true,
    shopSpendRatio: 1.0,
    shopMaxTier: 5,
  },
};

function getProfile(dif) {
  return DIFFICULTY_PROFILE[dif] || DIFFICULTY_PROFILE.normal;
}

// ==================== BALLISTIC ARC ESTIMATOR (INTEGER CONTROLS ONLY) ====================

function simulateTrajectory(tank, target, game, rotace, power, opts = {}) {
  const terrain = game.terrain;
  const tanks = game.tanks;
  const vitr = opts.assumedVitr !== undefined ? opts.assumedVitr : terrain.vitr;
  const tx = opts.aimX !== undefined ? opts.aimX : target.x;
  const ty = opts.aimY !== undefined ? opts.aimY : target.y;
  const muzzle = tank.getMuzzlePos ? tank.getMuzzlePos(rotace) : { x: tank.x, y: tank.y - 1 };
  const x0 = muzzle.x;
  const y0 = muzzle.y;
  const parentRot = rotace - 90;
  const uhel = -parentRot + 90;
  let vox = Math.cos((Math.PI / 180) * uhel) * power;
  const voy = Math.sin(0.017 * uhel) * power;
  const gHalf = 9.81 / 2;

  let selfProtect = true;
  let t = 0;

  for (let step = 0; step < 260; step++) {
    const x = x0 + vox * t;
    const y = y0 - voy * t + gHalf * t * t;

    if (x < 0 || x > STAGE_W || y > STAGE_H) {
      return {
        hit: false,
        oob: true,
        direct: false,
        hitTarget: false,
        selfHit: false,
        x,
        y,
        t,
        voy,
        dist: Math.hypot(x - tx, y - ty),
        selfDist: Math.hypot(x - tank.x, y - tank.y),
      };
    }

    // Tank collision check
    for (let i = 0; i < tanks.length; i++) {
      const other = tanks[i];
      if (!other.data.live || other.data.energy <= 0) continue;
      if (other.tankNumber !== tank.tankNumber) {
        if (other.hitTestProjectile(x, y, 1.5, 1.5)) {
          const isTarget = opts.aimX === undefined && other.tankNumber === target.tankNumber;
          return {
            hit: true,
            oob: false,
            direct: isTarget,
            hitTarget: isTarget,
            hitEnemy: true,
            selfHit: false,
            x,
            y,
            t,
            voy,
            dist: isTarget ? 0 : Math.hypot(x - tx, y - ty),
            selfDist: Math.hypot(x - tank.x, y - tank.y),
          };
        }
      } else if (!selfProtect && other.hitTestProjectile(x, y, 1.5, 1.5)) {
        return {
          hit: true,
          oob: false,
          direct: false,
          hitTarget: false,
          selfHit: true,
          x,
          y,
          t,
          voy,
          dist: Math.hypot(x - tx, y - ty),
          selfDist: 0,
        };
      }
    }

    if (selfProtect && !tank.hitTestProjectile(x, y, 1.5, 1.5)) {
      selfProtect = false;
    }

    // Terrain impact
    if (x >= 0 && x < STAGE_W && terrain.hitPoint(x, y, 1.5)) {
      const dist = Math.hypot(x - tx, y - ty);
      const selfDist = Math.hypot(x - tank.x, y - tank.y);
      return {
        hit: true,
        oob: false,
        direct: dist <= 9,
        hitTarget: dist <= 14,
        hitEnemy: dist <= 14,
        selfHit: selfDist <= 10,
        x,
        y,
        t,
        voy,
        dist,
        selfDist,
      };
    }

    vox += vitr / 600;
    t += 0.1;
  }

  return {
    hit: false,
    oob: true,
    direct: false,
    hitTarget: false,
    selfHit: false,
    x: x0,
    y: y0,
    t,
    voy,
    dist: 999,
    selfDist: 999,
  };
}

// Human-like slope check for rollers: look at visible hillsides adjacent to the target
// rather than running a hidden pixel-by-pixel roller physics simulation.
function findHumanRollerAimPoint(target, terrain, uphill) {
  const tx = Math.round(target.x);
  const ty = terrain.topY(tx);
  let bestSpot = null;
  let bestSlope = 0;

  for (const side of [-1, 1]) {
    for (const off of [24, 38, 52]) {
      const sx = Math.max(18, Math.min(STAGE_W - 18, tx + side * off));
      const sy = terrain.topY(sx);
      if (sy > STAGE_H - 25) continue;
      // Downhill roller (V1): wants landing spot HIGHER (smaller Y) than target with continuous downhill slope
      // Uphill roller (V2): wants landing spot LOWER (larger Y) than target with continuous uphill slope
      const deltaY = uphill ? (sy - ty) : (ty - sy);
      if (deltaY < 8) continue;

      // Verify the visible midpoint sits along the slope (no tall blocking ridge in between)
      const midY = terrain.topY(Math.round((tx + sx) * 0.5));
      const blocked = uphill
        ? midY > Math.max(ty, sy) + 6
        : midY < Math.min(ty, sy) - 6;
      if (blocked) continue;

      if (deltaY > bestSlope) {
        bestSlope = deltaY;
        bestSpot = { x: sx, y: sy };
      }
    }
  }
  return bestSpot;
}

// Find integer (rotace, power) solution using strictly whole-integer angles & powers (same grid as humans!)
export function solveBallisticShot(tank, target, game, opts = {}) {
  const maxPow = Math.max(1, getMaxPower(tank.data.energy));
  const minSafeSelf = opts.minSafeSelf ?? 18;
  const requireApexSplit = Boolean(opts.requireApexSplit);
  const aimX = opts.aimX !== undefined ? opts.aimX : target.x;
  const targetRight = aimX >= tank.x;
  const vitr = opts.assumedVitr !== undefined ? opts.assumedVitr : game.terrain.vitr;

  // Build candidate angle range (allow firing slightly against steep winds)
  const rotMin = targetRight ? (vitr > 20 ? 72 : 91) : 2;
  const rotMax = targetRight ? 178 : (vitr < -20 ? 108 : 89);

  const scoreCandidate = (sim, rot) => {
    if (sim.selfHit) return 10000 + sim.dist;
    let s = sim.dist;
    if (sim.selfDist < minSafeSelf) {
      s += (minSafeSelf - sim.selfDist) * 25 + 400;
    }
    if (sim.oob) s += 300;
    if (requireApexSplit) {
      const splitT = Math.max(0.6, ((sim.voy || 0) + 2.5) / 9.81);
      if (sim.t < splitT + 0.35 || (sim.voy || 0) < 10) {
        s += 250;
      }
    }
    if (sim.direct && sim.hitTarget) {
      s = -100 + Math.abs(rot - (targetRight ? 132 : 48)) * 0.02 - Math.min(40, sim.selfDist) * 0.05;
    }
    return s;
  };

  const powStart = maxPow < 8 ? 1 : 8;
  const powStep = maxPow < 8 ? 1 : 5;
  const topSeeds = [];
  for (let rot = rotMin; rot <= rotMax; rot += 3) {
    for (let pow = powStart; pow <= maxPow; pow += powStep) {
      const sim = simulateTrajectory(tank, target, game, rot, pow, opts);
      const sc = scoreCandidate(sim, rot);
      if (topSeeds.length < 6 || sc < topSeeds[topSeeds.length - 1].sc) {
        topSeeds.push({ rot, pow, sim, sc });
        topSeeds.sort((a, b) => a.sc - b.sc);
        if (topSeeds.length > 6) topSeeds.pop();
      }
    }
  }

  let best = topSeeds[0];
  if (!best) {
    const fbRot = targetRight ? 135 : 45;
    const fbPow = Math.min(maxPow, 50);
    const fbSim = simulateTrajectory(tank, target, game, fbRot, fbPow, opts);
    best = { rot: fbRot, pow: fbPow, sim: fbSim, sc: scoreCandidate(fbSim, fbRot) };
  }

  // Strictly integer local refinement (matches human 1-deg / 1-power discrete controls; zero sub-integer precision)
  const visited = new Set();
  for (let si = 0; si < topSeeds.length; si++) {
    const seed = topSeeds[si];
    const r0 = Math.max(1, seed.rot - 3);
    const r1 = Math.min(179, seed.rot + 3);
    const p0 = Math.max(1, seed.pow - 6);
    const p1 = Math.min(maxPow, seed.pow + 6);
    for (let rot = r0; rot <= r1; rot++) {
      for (let pow = p0; pow <= p1; pow++) {
        const key = rot * 200 + pow;
        if (visited.has(key)) continue;
        visited.add(key);
        const sim = simulateTrajectory(tank, target, game, rot, pow, opts);
        const sc = scoreCandidate(sim, rot);
        if (sc < best.sc) {
          best = { rot, pow, sim, sc };
        }
      }
    }
  }

  return best;
}

// ==================== TARGETING, SPECIALS & WEAPON SELECTION ====================

export function aiSelectTarget(tank, game) {
  const prof = getProfile(tank.dif);
  const candidates = game.tanks.filter(
    (other) => other.tankNumber !== tank.tankNumber && other.data.live && other.data.energy > 0
  );
  if (!candidates.length) {
    tank.target = null;
    return null;
  }

  if (!prof.smartTarget) {
    let best = candidates[0];
    let bestD = Math.abs(tank.x - best.x);
    for (const c of candidates) {
      const d = Math.abs(tank.x - c.x);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    tank.target = best;
    return best;
  }

  // Smart threat, leader bounty & finish-off scoring for Normal / Hard / Very Hard
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    const dist = Math.abs(tank.x - c.x);
    let score = 200 - dist * 0.25;
    if (!c.shActive && c.data.energy <= 45) score += 90;
    else if (!c.shActive && c.data.energy <= 75) score += 35;
    if (game.isScoreLeader?.(c.tankNumber)) score += 55;
    score += Math.min(50, (c.data.total_score || 0) / 800);
    if (tank.target && tank.target.tankNumber === c.tankNumber) score += 20;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  tank.target = best;
  return best;
}

function findBestTeleportSpot(tank, game) {
  const terrain = game.terrain;
  const strikes = game.pendingStrikes || [];
  let bestX = tank.x;
  let bestScore = -Infinity;
  for (let x = 45; x <= STAGE_W - 45; x += 15) {
    const topY = terrain.topY(x);
    if (topY > STAGE_H - 35 || topY < 75) continue;
    // Stay well clear of any pending Air Strike target zone
    if (strikes.some((s) => Math.abs(x - s.targetX) < 85)) continue;
    let minEnemyDist = 999;
    for (const other of game.tanks) {
      if (other.tankNumber === tank.tankNumber || !other.data.live) continue;
      minEnemyDist = Math.min(minEnemyDist, Math.abs(x - other.x));
    }
    if (minEnemyDist < 55) continue;
    const leftY = terrain.topY(x - 10);
    const rightY = terrain.topY(x + 10);
    const pitPenalty = Math.max(0, (topY - leftY)) + Math.max(0, (topY - rightY));
    const sc = (STAGE_H - topY) * 1.1 - pitPenalty * 2.5 + Math.min(180, minEnemyDist) * 0.4;
    if (sc > bestScore) {
      bestScore = sc;
      bestX = x;
    }
  }
  return { x: bestX, y: Math.max(70, terrain.topY(bestX) - 6) };
}

function aiUseDefensiveSpecials(tank, game, prof) {
  const pd = tank.data;
  const strikes = game.pendingStrikes || [];
  const threatenedStrike = strikes.find((s) => Math.abs(s.targetX - tank.x) < 75) || null;

  // 1. Ensure parachute is enabled if owned
  if (pd.specials[0] > 0 && !tank.par) {
    game.toggleParachute(false, true);
  }

  // 2. Use Repair Kits when damaged (or braced for incoming Air Strike)
  const repairThresh = threatenedStrike ? Math.max(0.85, prof.useRepairThresh) : prof.useRepairThresh;
  if (pd.specials[1] > 0 && pd.energy < pd.max_energy * repairThresh) {
    let used = 0;
    while (
      used < prof.maxRepairsPerTurn &&
      pd.specials[1] > 0 &&
      pd.energy < pd.max_energy - 4 &&
      pd.energy < pd.max_energy * Math.min(0.95, repairThresh + 0.2)
    ) {
      game.useRepair(false, true);
      used++;
    }
  }

  // 3. Activate an owned Shield if unshielded, allowed this round, and threatened
  if (!tank.shActive && !tank.shieldUsedThisRound) {
    const shouldShield = threatenedStrike
      ? prof.shopMaxTier >= 2
      : (pd.energy <= pd.max_energy * prof.shieldHpThresh && (game.aiRng || game.rng).nextFloat() < prof.shieldChance);
    if (shouldShield) {
      const tiers = prof.shopMaxTier >= 4 ? [4, 3, 2, 1] : prof.shopMaxTier >= 3 ? [3, 2, 1, 4] : [1, 2, 3, 4];
      for (const tier of tiers) {
        const spec = SHIELD_TIERS[tier];
        if (spec && pd.specials[spec.specialIdx] > 0) {
          game.activateShield(tier, false, true);
          break;
        }
      }
    }
  }

  return threatenedStrike;
}

function aiPickWeaponAndPlan(tank, target, game, prof, threatenedStrike, assumedVitr) {
  const guns = tank.data.guns;
  const rng = game.aiRng || game.rng;

  // If standing directly inside an incoming Air Strike flare zone, escape via Teleport (if owned)!
  if (threatenedStrike && prof.useTeleport && tank.data.specials[7] > 0) {
    const spot = findBestTeleportSpot(tank, game);
    if (Math.abs(spot.x - threatenedStrike.targetX) >= 80) {
      return { action: 'teleport', spot };
    }
  }

  const baseSol = solveBallisticShot(tank, target, game, {
    minSafeSelf: prof.selfSafeCheck ? 20 : 0,
    assumedVitr,
  });

  const blocked = !baseSol.sim.hitTarget && baseSol.sim.dist > 32;
  const distToTarget = Math.hypot(tank.x - target.x, tank.y - target.y);

  // Check if trapped in a crater/pit -> Teleport to high ground (Hard / Very Hard)
  if (prof.useTeleport && blocked && tank.data.specials[7] > 0 && baseSol.sim.selfDist < 40) {
    const spot = findBestTeleportSpot(tank, game);
    if (Math.abs(spot.x - tank.x) > 45) {
      return { action: 'teleport', spot };
    }
  }

  const wantSpecial = rng.nextFloat() < prof.useSpecialWeaponsChance;

  // Air Strike (13): call in delayed strike against shielded, dug-in, or blocked targets
  if (wantSpecial && guns[13] > 0 && (blocked || target.shActive || target.data.energy >= 65)) {
    const jitter = prof.airStrikeJitter > 0 ? (rng.nextFloat() * 2 - 1) * prof.airStrikeJitter : 0;
    return {
      action: 'astrike',
      gun: 13,
      targetX: Math.max(25, Math.min(STAGE_W - 25, Math.round(target.x + jitter))),
      uhel: target.x >= tank.x ? 0 : 180,
    };
  }

  // Don't waste heavy ordnance on a low-HP unshielded target when basic ammo finishes them cleanly
  if (!target.shActive && baseSol.sim.hitTarget) {
    if (target.data.energy <= 22) {
      return { action: 'fire', gun: 0, sol: baseSol };
    }
    if (target.data.energy <= 40 && guns[1] > 0 && (!prof.selfSafeCheck || baseSol.sim.selfDist >= 22)) {
      return { action: 'fire', gun: 1, sol: baseSol };
    }
  }

  if (wantSpecial) {
    if (prof.useRollers) {
      const rollerOrder = [
        { id: 9, uphill: false, safe: 55 },
        { id: 12, uphill: true, safe: 55 },
        { id: 8, uphill: false, safe: 38 },
        { id: 11, uphill: true, safe: 38 },
        { id: 7, uphill: false, safe: 22 },
        { id: 10, uphill: true, safe: 22 },
      ];
      for (const r of rollerOrder) {
        if (guns[r.id] <= 0) continue;
        if (prof.selfSafeCheck && distToTarget < r.safe) continue;
        if (!blocked && rng.nextFloat() > 0.35) continue;
        // Human-like slope read: pick a visible slope leading toward the target (no hidden roller oracle)
        const slopeSpot = findHumanRollerAimPoint(target, game.terrain, r.uphill);
        if (!slopeSpot) continue;
        const rSol = solveBallisticShot(tank, target, game, {
          aimX: slopeSpot.x,
          aimY: slopeSpot.y,
          assumedVitr,
          minSafeSelf: prof.selfSafeCheck ? r.safe : 0,
        });
        if (rSol.sim.dist <= 22 && (!prof.selfSafeCheck || rSol.sim.selfDist >= r.safe)) {
          return { action: 'fire', gun: r.id, sol: rSol };
        }
      }
    }

    // Shower (5) & Hot Shower (6): apex-splitting works at any distance
    const showerIds = target.shActive || target.data.energy >= 65 ? [6, 5] : [5, 6];
    for (const sid of showerIds) {
      if (guns[sid] <= 0) continue;
      if (prof.selfSafeCheck && distToTarget < 55) continue;
      const shSol = solveBallisticShot(tank, target, game, {
        minSafeSelf: prof.selfSafeCheck ? 38 : 0,
        requireApexSplit: true,
        assumedVitr,
      });
      if (shSol.sim.dist <= 28 && (shSol.sim.voy || 0) >= 10) {
        return { action: 'fire', gun: sid, sol: shSol };
      }
    }

    const blastOrder = [
      { id: 3, safe: 88, preferHeavy: true },  // Atom bomb
      { id: 2, safe: 52, preferHeavy: false }, // Small atom bomb
      { id: 4, safe: 42, preferHeavy: false }, // Volcano bomb
      { id: 1, safe: 22, preferHeavy: false }, // Missile
    ];

    const nearbyEnemies = game.tanks.filter(
      (o) => o.data.live && o.tankNumber !== tank.tankNumber && Math.abs(o.x - target.x) < 75
    ).length;

    for (const b of blastOrder) {
      if (guns[b.id] <= 0) continue;
      if (prof.selfSafeCheck && baseSol.sim.selfDist < b.safe) continue;
      if (b.preferHeavy && !target.shActive && target.data.energy < 60 && nearbyEnemies < 2) {
        continue;
      }
      const sol =
        prof.selfSafeCheck && baseSol.sim.selfDist < b.safe
          ? solveBallisticShot(tank, target, game, { minSafeSelf: b.safe, assumedVitr })
          : baseSol;
      if (!prof.selfSafeCheck || sol.sim.selfDist >= b.safe) {
        return { action: 'fire', gun: b.id, sol };
      }
    }
  }

  if (guns[1] > 0 && (!prof.selfSafeCheck || baseSol.sim.selfDist >= 22)) {
    return { action: 'fire', gun: 1, sol: baseSol };
  }
  return { action: 'fire', gun: 0, sol: baseSol };
}

// ==================== BETWEEN-ROUND AI SHOPPING (SAME RIGHTS & PRICES AS HUMANS) ====================

export function aiBuyInShop(slot, game) {
  const pd = game.playerData[slot - 1];
  if (!pd || pd.type !== 'ai') return;
  const prof = getProfile(pd.dif);
  const rng = game.aiRng || game.rng;
  const tier = prof.shopMaxTier || 3;

  const startingCash = pd.score;
  const minReserve = Math.round(startingCash * (1 - prof.shopSpendRatio));

  const tryBuy = (kind, index) => {
    const item = kind === 'weapon' ? WEAPONS[index] : SPECIALS[index];
    if (!item || item.price <= 0) return false;
    if (kind === 'special' && item.maxLevel && pd.specials[index] >= item.maxLevel) return false;
    if (pd.score < item.price) return false;
    return game.applyShopPurchase(slot, kind, index, false, true);
  };

  let purchases = 0;
  const maxPurchases = 8;

  // 1. Core bread-and-butter ammo first: ensure at least one pack of Missiles if running low
  if (pd.guns[1] <= 2 && pd.score >= WEAPONS[1].price && purchases < maxPurchases) {
    if (tryBuy('weapon', 1)) purchases++;
  }

  // 2. Survivability essentials (strictly capped — never hoard consumables)
  const paraTarget = tier >= 4 ? 2 : 1;
  if (pd.specials[0] < paraTarget && pd.score >= SPECIALS[0].price && purchases < maxPurchases) {
    if (tryBuy('special', 0)) purchases++;
  }
  const repairTarget = tier >= 4 ? 3 : 2;
  if (pd.specials[1] < repairTarget && pd.score >= SPECIALS[1].price && purchases < maxPurchases) {
    if (tryBuy('special', 1)) purchases++;
  }
  if (pd.specials[2] < 80 && pd.score >= SPECIALS[2].price && purchases < maxPurchases) {
    if (tryBuy('special', 2)) purchases++;
  }

  // Helper counts for arsenal balance
  const countMid = () => (pd.guns[2] || 0) + (pd.guns[4] || 0) + (pd.guns[5] || 0);
  const countHeavy = () => (pd.guns[3] || 0) + (pd.guns[6] || 0) + (pd.guns[13] || 0);
  const countRollers = () =>
    (pd.guns[7] || 0) + (pd.guns[8] || 0) + (pd.guns[9] || 0) +
    (pd.guns[10] || 0) + (pd.guns[11] || 0) + (pd.guns[12] || 0);

  // 3. Shields (buy 1 when below target, keeping enough budget for rockets first)
  const shieldTarget = tier >= 4 ? 2 : 1;
  const totalShields = pd.specials[3] + pd.specials[4] + pd.specials[5] + pd.specials[6];
  if (totalShields < shieldTarget && purchases < maxPurchases) {
    const ammoReserve = (countMid() + countHeavy() < 2) ? 5000 : 0;
    const shieldPref =
      tier >= 5 ? [6, 5, 4, 3] :
      tier >= 4 ? [5, 4, 3] :
      tier >= 3 ? [4, 3] : [3];
    for (const sIdx of shieldPref) {
      if (pd.score >= SPECIALS[sIdx].price + ammoReserve) {
        if (tryBuy('special', sIdx)) {
          purchases++;
          break;
        }
      }
    }
  }

  // 4. Role-based, stock-capped, diverse weapon buying (priority BEFORE luxury upgrades!)
  const roleCatalog = [
    // Mid-tier reliable AoE & clusters
    { id: 2, role: 'mid',    minTier: 2, cap: tier >= 4 ? 3 : 2, weight: 48 }, // Small atom bomb
    { id: 5, role: 'mid',    minTier: 3, cap: 2,                 weight: 44 }, // Shower
    { id: 4, role: 'mid',    minTier: 1, cap: 2,                 weight: 38 }, // Volcano bomb
    // Heavy finishers (Normal+ gets Atom bomb; Hard+ adds Air strike; Very Hard adds Hot shower)
    { id: 3,  role: 'heavy', minTier: 3, cap: tier >= 4 ? 2 : 1, weight: tier >= 4 ? 68 : 52 }, // Atom bomb
    { id: 13, role: 'heavy', minTier: 4, cap: tier >= 5 ? 2 : 1, weight: 62 }, // Air strike
    { id: 6,  role: 'heavy', minTier: 5, cap: 2,                 weight: 70 }, // Hot shower
    // Tactical rollers (ONLY eligible if prof.useRollers is true!)
    { id: 7,  role: 'roller', minTier: 2, maxTier: 2, cap: 2, weight: 24 }, // Small ball (Easy only)
    { id: 8,  role: 'roller', minTier: 3, maxTier: 3, cap: 2, weight: 24 }, // Ball (Normal)
    { id: 11, role: 'roller', minTier: 3,             cap: 2, weight: 30 }, // Ball V2 (uphill)
    { id: 12, role: 'roller', minTier: 4,             cap: 2, weight: 34 }, // Large ball V2 (uphill)
    { id: 9,  role: 'roller', minTier: 4,             cap: 1, weight: 26 }, // Large ball
  ];

  const midCapTotal = tier <= 1 ? 3 : tier === 2 ? 4 : tier === 3 ? 5 : 6;
  const heavyCapTotal = tier <= 2 ? 0 : tier === 3 ? 1 : tier === 4 ? 3 : 4;
  const rollerCapTotal = prof.useRollers ? (tier >= 4 ? 3 : 2) : 0;

  // Buy at most 1 survivability upgrade before remaining weapons ONLY when already holding a heavy weapon (on tier 4+) or healthy mid stock (on tier 3)
  const canPreUpgrade = tier === 3
    ? (countMid() >= 3)
    : (tier >= 4 && (countHeavy() >= 1 || pd.score >= WEAPONS[3].price + 5000));
  if (canPreUpgrade && purchases < maxPurchases) {
    const armLv = pd.specials[9] || 0;
    const engLv = pd.specials[8] || 0;
    const order = armLv <= engLv ? [9, 8] : [8, 9];
    for (const uIdx of order) {
      if ((pd.specials[uIdx] || 0) >= MAX_UPGRADE_LEVEL) continue;
      if (pd.score < SPECIALS[uIdx].price + 2000) continue;
      if (pd.score - SPECIALS[uIdx].price < minReserve && tier < 4) continue;
      if (tryBuy('special', uIdx)) {
        purchases++;
        break;
      }
    }
  }

  let savingForHeavy = false;
  let safety = 0;
  while (purchases < maxPurchases && pd.score >= 2000 && safety++ < 20) {
    if (pd.score <= minReserve) break;

    const midOwned = countMid();
    const heavyOwned = countHeavy();
    const rollerOwned = countRollers();

    // Smart saving: Hard/Very Hard saves mid-sized leftover cash for next round's Heavy ordnance
    // once they already hold a healthy tactical loadout.
    if (
      tier >= 4 &&
      heavyOwned === 0 &&
      midOwned >= 3 &&
      pd.guns[1] >= 3 &&
      pd.score >= 6500 &&
      pd.score < WEAPONS[3].price
    ) {
      savingForHeavy = true;
      break;
    }

    let bestWid = -1;
    let bestScore = -Infinity;

    for (const entry of roleCatalog) {
      if (tier < entry.minTier) continue;
      if (entry.maxTier !== undefined && tier > entry.maxTier) continue;
      if (entry.role === 'roller' && !prof.useRollers) continue;

      const w = WEAPONS[entry.id];
      if (!w || w.price <= 0 || pd.score < w.price) continue;

      const owned = pd.guns[entry.id] || 0;
      if (owned >= entry.cap) continue;
      if (entry.role === 'mid' && midOwned >= midCapTotal) continue;
      if (entry.role === 'heavy' && heavyOwned >= heavyCapTotal) continue;
      if (entry.role === 'roller' && rollerOwned >= rollerCapTotal) continue;

      // Diversity-first score: strongly prefer filling empty weapon slots over stacking duplicates
      let sc = entry.weight;
      if (owned === 0) sc += 28;
      else sc -= owned * 18;
      // Prefer uphill V2 rollers slightly on mountainous terrain (krajina === 1)
      if (entry.role === 'roller' && w.uphill && game.terrain?.krajina === 1) sc += 8;
      sc += rng.nextFloat() * 14;

      if (sc > bestScore) {
        bestScore = sc;
        bestWid = entry.id;
      }
    }

    if (bestWid < 0) break;
    if (tryBuy('weapon', bestWid)) {
      purchases++;
    } else {
      break;
    }
  }

  // 5. Spend surplus cash on remaining upgrades or Teleport once weapons are stocked (never raid heavy-weapon savings!)
  if (!savingForHeavy && tier >= 3 && purchases < maxPurchases) {
    const armLv = pd.specials[9] || 0;
    const engLv = pd.specials[8] || 0;
    const order = armLv <= engLv ? [9, 8] : [8, 9];
    for (const uIdx of order) {
      if ((pd.specials[uIdx] || 0) >= MAX_UPGRADE_LEVEL) continue;
      if (pd.score < SPECIALS[uIdx].price) continue;
      if (pd.score - SPECIALS[uIdx].price < minReserve && tier < 4) continue;
      if (tryBuy('special', uIdx)) {
        purchases++;
        break;
      }
    }
    if (prof.useTeleport && pd.specials[7] < 1 && pd.score >= SPECIALS[7].price + 4000 && purchases < maxPurchases) {
      if (tryBuy('special', 7)) purchases++;
    }
  }
}

// ==================== HUMAN-PACED INTEGER AIMING & MAIN AI TICK ====================

export function aiPrepareShot(tank, game) {
  let prep = true;
  // Strict whole-integer targets (exact same 0..180 deg and 0..maxPow grid as humans)
  const targetRot = Math.max(0, Math.min(180, Math.round(tank.pRotace)));
  const maxPow = Math.max(0, getMaxPower(tank.data.energy));
  const targetPow = Math.max(0, Math.min(maxPow, Math.round(tank.pPower)));

  const curRot = Math.round(tank.rotace);
  const diffRot = Math.abs(curRot - targetRot);
  if (diffRot > 0) {
    const step = Math.min(diffRot, diffRot > 18 ? 3 : 2);
    tank.rotace = targetRot < curRot ? curRot - step : curRot + step;
    prep = false;
    game.sound.play(SOUNDS.TURRET_MOVE, { volume: 0.35, noMultiple: true });
  } else {
    tank.rotace = targetRot;
    game.sound.stop(SOUNDS.TURRET_MOVE);
  }

  const curPow = Math.round(tank.power);
  const diffPow = Math.abs(curPow - targetPow);
  if (diffPow > 0) {
    const stepPow = Math.min(diffPow, 2);
    tank.power = targetPow < curPow ? curPow - stepPow : curPow + stepPow;
    prep = false;
  } else {
    tank.power = targetPow;
  }

  return prep;
}

export function tickAI(tank, game) {
  if (!tank.playing || tank.type !== 'ai' || !tank.data.live || tank.data.energy <= 0) return;

  const prof = getProfile(tank.dif);

  // Phase 1: Turn start — use defensive specials and decide whether to drive out of an Air Strike flare FIRST
  if (tank.firstFrame) {
    tank._aiTurnFrames = 0;
    tank._aiPhase = 'plan';
    tank.pMove = false;
    tank.firstFrame = false;

    const threatenedStrike = aiUseDefensiveSpecials(tank, game, prof);
    tank._aiThreatenedStrike = threatenedStrike;

    // Escape Air Strike via Teleport (consumes turn, exact same rule as human)
    if (threatenedStrike && prof.useTeleport && tank.data.specials[7] > 0) {
      const spot = findBestTeleportSpot(tank, game);
      if (Math.abs(spot.x - threatenedStrike.targetX) >= 80) {
        game.beginTeleport(false, true);
        if (game.teleport) {
          tank.firstFrame = true;
          game.teleport.cursorX = spot.x;
          game.teleport.cursorY = spot.y;
          game._aiPendingTeleport = { x: spot.x, y: spot.y, delay: 10 };
          return;
        }
      }
    }

    // Or drive out of the Air Strike zone using Fuel FIRST, then aim from the new position!
    if (threatenedStrike && tank.data.fuel > 10 && prof.shopMaxTier >= 2) {
      const escapeDir = tank.x >= threatenedStrike.targetX ? 1 : -1;
      const targetEscX = Math.max(30, Math.min(STAGE_W - 30, threatenedStrike.targetX + escapeDir * 78));
      if (Math.abs(targetEscX - tank.x) > 10) {
        tank.pX = targetEscX;
        tank.pMove = true;
        tank._aiPhase = 'move';
        return;
      }
    }
  }

  tank._aiTurnFrames = (tank._aiTurnFrames || 0) + 1;

  // Phase 1b: Sequential driving (never drives & aims simultaneously; pays exact human fuel/hill rules)
  if (tank._aiPhase === 'move') {
    const canMove =
      tank.pMove &&
      tank.data.fuel > 0 &&
      Math.abs(tank.pX - tank.x) > 1.5 &&
      tank._aiTurnFrames < 55;
    if (canMove) {
      const prevX = tank.x;
      const moved = tank.pX < tank.x
        ? (tank.x > 10 && tank.left ? tank.moveLeft(game.tanks) : false)
        : (tank.x < STAGE_W - 10 && tank.right ? tank.moveRight(game.tanks) : false);
      if (moved && Math.abs(tank.x - prevX) >= 0.05) {
        return; // Keep driving next tick before aiming
      }
    }
    tank.pMove = false;
    tank.moving = false;
    tank._aiPhase = 'plan';
  }

  // Phase 2: Estimate shot from current position with human-like wind & range estimation + bracketing
  if (tank._aiPhase === 'plan') {
    const prevTargetNum = tank.target?.tankNumber ?? 0;
    const target = aiSelectTarget(tank, game);
    if (!target) return;

    // Reset ranging lock if target changed, moved noticeably with Fuel/Teleport, or bot itself moved
    const targetMoved =
      tank.aiLastTargetX === undefined ||
      Math.hypot(target.x - tank.aiLastTargetX, target.y - tank.aiLastTargetY) > 18;
    const selfMoved =
      tank.aiLastSelfX === undefined ||
      Math.abs(tank.x - tank.aiLastSelfX) > 14;
    if (target.tankNumber !== prevTargetNum || targetMoved || selfMoved) {
      tank.aiConsecShots = 0;
    } else {
      tank.aiConsecShots = (tank.aiConsecShots || 0) + 1;
    }

    // Strong wind shift loosens ranging lock (just like a human re-estimating wind!)
    const curWind = game.terrain.vitr;
    const windShift = tank.aiLastWind !== undefined ? Math.abs(curWind - tank.aiLastWind) : 0;
    if (windShift > 12) {
      tank.aiConsecShots = Math.max(0, (tank.aiConsecShots || 0) - 1);
    }

    const aiRng = game.aiRng || game.rng;
    const decay = Math.pow(prof.followUpDecay, tank.aiConsecShots || 0);
    // Human wind judgment error (shrinks on follow-ups, rebounds if wind shifted)
    const windDecay = windShift > 12 ? 1.0 : Math.max(0.35, decay);
    const windNoise = (aiRng.nextFloat() * 2 - 1) * Math.max(4, Math.abs(curWind)) * prof.windErrPct * windDecay;
    const assumedVitr = curWind + windNoise;

    const plan = aiPickWeaponAndPlan(tank, target, game, prof, tank._aiThreatenedStrike, assumedVitr);

    if (plan.action === 'teleport') {
      game.beginTeleport(false, true);
      if (game.teleport) {
        tank.firstFrame = true;
        game.teleport.cursorX = plan.spot.x;
        game.teleport.cursorY = plan.spot.y;
        game._aiPendingTeleport = { x: plan.spot.x, y: plan.spot.y, delay: 10 };
        return;
      }
    }

    if (plan.action === 'astrike') {
      game.selectWeapon(plan.gun, false, true);
      tank.lastWind = curWind;
      tank.aiLastWind = curWind;
      tank.aiLastTargetX = target.x;
      tank.aiLastTargetY = target.y;
      tank.aiLastSelfX = tank.x;
      game.fireCurrentTank();
      if (game.airStrike) {
        tank.firstFrame = true;
        game.airStrike.uhel = plan.uhel;
        game.airStrike.cursorX = plan.targetX;
        game.airStrike.cursorY = 110;
        game._aiPendingAirStrike = { x: plan.targetX, uhel: plan.uhel, delay: 14 };
        return;
      }
    }

    const sol = plan.sol || solveBallisticShot(tank, target, game, {
      minSafeSelf: prof.selfSafeCheck ? 20 : 0,
      assumedVitr,
    });
    const gunId = typeof plan.gun === 'number' ? plan.gun : 0;
    game.selectWeapon(gunId, false, true);

    // Distance-scaled human scatter with a realistic non-zero floor, strictly integer-rounded
    const dist = Math.hypot(tank.x - target.x, tank.y - target.y);
    const distScale = 0.65 + 0.55 * Math.min(1.2, dist / 300);
    const effRotScatter = Math.max(prof.minRotFloor, prof.rotScatter * decay) * distScale;
    const effPowScatter = Math.max(prof.minPowFloor, prof.powScatter * decay) * distScale;
    const rotErr = (aiRng.nextFloat() * 2 - 1) * effRotScatter;
    const powErr = (aiRng.nextFloat() * 2 - 1) * effPowScatter;
    const maxPow = Math.max(0, getMaxPower(tank.data.energy));
    const minPow = Math.min(2, maxPow);

    tank.pRotace = Math.max(1, Math.min(179, Math.round(sol.rot + rotErr)));
    tank.pPower = Math.max(minPow, Math.min(maxPow, Math.round(sol.pow + powErr)));
    tank.aiLastTargetX = target.x;
    tank.aiLastTargetY = target.y;
    tank.aiLastSelfX = tank.x;
    tank.aiLastWind = curWind;
    tank._aiPhase = 'aim';
  }

  // Phase 3: Smooth integer turret/power adjustment -> fire
  if (aiPrepareShot(tank, game) || tank._aiTurnFrames >= 105) {
    tank.rotace = Math.max(0, Math.min(180, Math.round(tank.rotace)));
    tank.power = Math.max(0, Math.min(getMaxPower(tank.data.energy), Math.round(tank.power)));
    game.sound.stop(SOUNDS.TURRET_MOVE);
    tank.lastWind = game.terrain.vitr;
    tank.firstFrame = true;
    tank._aiTurnFrames = 0;
    tank._aiPhase = null;
    game.fireCurrentTank();
  }
}
