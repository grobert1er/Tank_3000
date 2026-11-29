// Projectile ballistics, smoothed rollers (V1 downhill & V2 uphill), apex-split clusters, delayed air strike, and explosions

import { STAGE_W, STAGE_H, WEAPONS, SUB_WEAPONS, SOUNDS, calcBlastDamage } from './constants.js';

// 3-column smoothed terrain height sample so rollers don't detonate on 1px bumps
export function rollerAvgTopY(terrain, cx) {
  let sum = 0;
  let cnt = 0;
  for (let dx = -1; dx <= 1; dx++) {
    const x = Math.max(0, Math.min(STAGE_W - 1, Math.round(cx + dx)));
    sum += terrain.topY(x);
    cnt++;
  }
  return cnt ? sum / cnt : STAGE_H;
}

export class Projectile {
  constructor(opts) {
    this.spec = opts.spec; // weapon or sub-weapon config
    this.owner = opts.owner; // Tank instance
    this.isSub = Boolean(opts.isSub);
    this.subIndex = opts.subIndex ?? 0;
    this.parentProj = opts.parentProj || null;

    this.x0 = opts.x;
    this.y0 = opts.y;
    this.x = opts.x;
    this.y = opts.y;
    this.prevX = opts.x;
    this.prevY = opts.y;
    this.angleRad = 0;
    this.parentRot = opts.parentRot ?? 0; // rotace - 90
    this.uhel = opts.uhel !== undefined ? opts.uhel : (-this.parentRot + 90);
    this.vo = opts.vo ?? 50;
    this.g = 9.81;
    this.t = opts.t ?? 0;
    this.tStep = opts.tStep ?? 0.1;
    this.inc = opts.inc ?? 0;
    this.noWind = Boolean(opts.noWind);

    if (opts.vox !== undefined && opts.voy !== undefined) {
      this.vox = opts.vox;
      this.voy = opts.voy;
    } else {
      this.vox = Math.cos((Math.PI / 180) * this.uhel) * this.vo;
      this.voy = Math.sin(0.017 * this.uhel) * this.vo;
    }
    // Point projectile accurately along its initial launch vector from frame 0
    this.angleRad = Math.atan2(-this.voy, this.vox);
    this.trailRibbon = null;

    this.hit = true; // true until projectile exits owner tank/shield
    this.frame = 1; // 1 = flying, 2..12 = exploding
    this.exploding = false;
    this.done = false;
    this.waitingForSubs = false;
    this.hasSplit = false;
    this.endEarly = false;
    this.subDone = [];
    this.expectedSubs = 0;

    // Roller state (V1 downhill / V2 uphill)
    this.isRoller = this.spec.kind === 'roller';
    this.uphill = Boolean(this.spec.uphill);
    this.first = true;   // airborne phase
    this.second = false; // rolling phase
    this.rollStart = true;
    this.rollSteps = 0;
    this.smer = null; // 'left' | 'right'
  }

  _ensureRibbon(game) {
    if (this.trailRibbon || !game.vfx) return this.trailRibbon;
    const isNuke = this.spec.f6w >= 150;
    const isHeavy = this.spec.f6w >= 85;
    const kind = this.spec.kind || 'missile';
    let col = '#f4f6ea';
    let emberCol = '#f6a37f';
    if (kind === 'death' || this.spec.spriteId === 49) {
      col = '#ffe4d6';
      emberCol = '#ef4444';
    } else if (kind === 'funky' || this.spec.spriteId === 53) {
      col = '#fef3c7';
      emberCol = '#f97316';
    } else if (kind === 'mirv') {
      col = '#e0f2fe';
      emberCol = '#38bdf8';
    } else if (this.isRoller && this.uphill) {
      col = '#e0f2fe';
      emberCol = '#c6dc5c';
    } else if (isNuke) {
      col = '#fef9c3';
      emberCol = '#f59e0b';
    } else if (isHeavy) {
      col = '#fef9c3';
      emberCol = '#ef6a3a';
    }
    this.trailRibbon = game.vfx.createTrailRibbon({
      isNuke,
      isHeavy,
      col,
      emberCol,
    });
    // Anchor strictly at exact muzzle launch origin (this.x0, this.y0)
    game.vfx.pushTrailPoint(this.trailRibbon, this.x0, this.y0, false);
    return this.trailRibbon;
  }

  _startExplosion(game) {
    if (this.exploding) return;
    this.exploding = true;
    this.first = false;
    this.second = false;
    this.frame = 2;
    if (this.trailRibbon) {
      game.vfx?.finishTrailRibbon(this.trailRibbon, this.x, this.y);
    }
    game.vfx?.spawnExplosion(this.x, this.y, this.spec.f6w, this.spec.kind || 'missile');
    game.sound.play(this.spec.soundId, { volume: 0.9, minIntervalMs: 30 });
  }

  _bum(game) {
    const s = this.spec;
    game.terrain.carveExplosion(this.x, this.y, s.f6w, s.f6h, s.par1, s.par2, s.par3);

    if (this.owner) {
      this.owner.lastShotX = this.x;
      this.owner.lastShotY = this.y;
      this.owner.lastShotOut = false;
    }

    for (const tank of game.tanks) {
      if (!tank.data.live || tank.data.energy <= 0) continue;
      if (tank.hitTestExplosion(this.x, this.y, s.f6w / 2, s.f6h / 2)) {
        const dx = this.x - tank.x;
        const dy = this.y - tank.y;
        const vzd = Math.sqrt(dx * dx + dy * dy);
        // Unified smooth blast damage: identical raw damage whether shielded or unshielded!
        const baseDmg = s.dmg ?? Math.round(s.f6w * 0.6);
        const damg = calcBlastDamage(baseDmg, s.f6w, vzd);
        tank.damage(damg, this.owner, false, game);
      }
    }
  }

  // Volcano bomb Frame 4 burst (5 missile_funky sub-shots)
  _spawnVolcanoSubs(game) {
    this.expectedSubs = 5;
    this.subDone = [false, false, false, false, false];
    for (let i = 0; i < 5; i++) {
      const rot = game.rng.random(90) - 45;
      const vo = game.rng.random(30) + 15;
      const sub = new Projectile({
        spec: SUB_WEAPONS.missile_funky,
        owner: this.owner,
        isSub: true,
        subIndex: i,
        parentProj: this,
        x: this.x,
        y: this.y - 5,
        parentRot: rot,
        vo,
        t: 0,
        inc: 0,
      });
      game.projectiles.push(sub);
    }
  }

  // Shower (5 missile_funky) and Hot shower (7 bnuke_c) auto-split cleanly just past arc apex
  _spawnShowerSubs(game, count, subKey) {
    this.hasSplit = true;
    if (this.trailRibbon) {
      game.vfx?.finishTrailRibbon(this.trailRibbon, this.x, this.y);
    }
    this.expectedSubs = count;
    this.subDone = new Array(count).fill(false);
    const half = Math.floor(count / 2); // 2 for Shower(5), 3 for Hot shower(7)
    const curVy = this.voy - this.g * this.t;
    const spreadStep = count >= 7 ? 3.8 : 4.2;

    game.sound.play(SOUNDS.SMALL_EXPLODE, { volume: 0.45, minIntervalMs: 30 });

    for (let i = 0; i < count; i++) {
      const offset = -half + i;
      const sub = new Projectile({
        spec: SUB_WEAPONS[subKey],
        owner: this.owner,
        isSub: true,
        subIndex: i,
        parentProj: this,
        x: this.x,
        y: this.y,
        parentRot: this.parentRot,
        vo: this.vo,
        vox: this.vox + offset * spreadStep,
        voy: curVy + Math.abs(offset) * 0.5,
        t: 0,
        inc: 0,
      });
      sub.hit = false;
      game.projectiles.push(sub);
    }
    this.waitingForSubs = true;
  }

  _finish(game) {
    this.done = true;
    if (this.trailRibbon) {
      game.vfx?.finishTrailRibbon(this.trailRibbon, this.x, this.y);
    }
    if (this.isSub && this.parentProj) {
      this.parentProj.subDone[this.subIndex] = true;
    } else if (!this.isSub) {
      game.shotFlying = false;
      game.triggerTest();
    }
  }

  tick(game) {
    if (this.done) return;

    // Waiting for sub-munitions to finish
    if (this.waitingForSubs) {
      const allDone = this.endEarly || this.subDone.every(Boolean);
      if (allDone) {
        this._finish(game);
      }
      return;
    }

    // Explosion timeline (Frames 2..12)
    if (this.exploding) {
      if (this.frame === 4 && this.spec.kind === 'funky') {
        this._spawnVolcanoSubs(game);
      }
      if (this.frame === 6) {
        this._bum(game);
      }
      this.frame++;
      if (this.frame >= 12) {
        if (this.spec.kind === 'funky' || this.spec.kind === 'mirv' || this.spec.kind === 'death') {
          if (this.expectedSubs === 0) {
            this.endEarly = true;
          }
          this.waitingForSubs = true;
        } else {
          this._finish(game);
        }
      }
      return;
    }

    // Out-of-bounds check
    const oob = this.noWind
      ? (this.y > STAGE_H)
      : (this.x < 0 || this.x > STAGE_W || this.y > STAGE_H);
    if (oob) {
      if (!this.isSub && !this.isRoller && this.owner) {
        this.owner.lastShotX = this.x;
        this.owner.lastShotY = this.y;
        this.owner.lastShotOut = true;
      }
      if ((this.spec.kind === 'mirv' || this.spec.kind === 'death') && this.expectedSubs > 0) {
        this.waitingForSubs = true;
      } else {
        this._finish(game);
      }
      return;
    }

    // Tank / shield collision check
    for (const tank of game.tanks) {
      if (!tank.data.live || tank.data.energy <= 0) continue;
      if (this.noWind) {
        if (tank.hitTestProjectile(this.x, this.y, 1.5, 1.5, true)) {
          this._startExplosion(game);
          return;
        }
      } else {
        if (!this.owner || tank.tankNumber !== this.owner.tankNumber) {
          if (tank.hitTestProjectile(this.x, this.y, 1.5, 1.5, true)) {
            this._startExplosion(game);
            return;
          }
        } else if (!this.hit && tank.hitTestProjectile(this.x, this.y, 1.5, 1.5, true)) {
          this._startExplosion(game);
          return;
        }
      }
    }

    // Clear self-protection flag once projectile leaves owner & owner's shield
    if (this.hit && this.owner && !this.owner.hitTestProjectile(this.x, this.y, 1.5, 1.5, true)) {
      this.hit = false;
    }

    if (this.isRoller) {
      this.prevX = this.x;
      this.prevY = this.y;
      const wasAirborne = this.first;
      this._tickRoller(game);
      if (wasAirborne && this.t > 0.1) {
        const rib = this._ensureRibbon(game);
        game.vfx?.pushTrailPoint(rib, this.x, this.y, true);
        if (!this.first && rib) {
          game.vfx?.finishTrailRibbon(rib, this.x, this.y);
        }
      }
      return;
    }

    // Standard / cluster / air-strike ballistic motion
    this.prevX = this.x;
    this.prevY = this.y;
    this.x = this.x0 + this.vox * this.t;
    this.y = this.y0 - this.voy * this.t + (this.g / 2) * (this.t * this.t);
    const dx = this.x - this.prevX;
    const dy = this.y - this.prevY;
    if (dx * dx + dy * dy > 0.01) {
      this.angleRad = Math.atan2(dy, dx);
    }
    if (this.t > 0) {
      // Emit contrail from the thruster tail behind the warhead, never folding behind muzzle (x0, y0)
      const distFromOrigin = Math.hypot(this.x - this.x0, this.y - this.y0);
      const maxTail = this.spec.f6w >= 150 ? 4.2 : this.spec.f6w >= 85 ? 3.2 : 2.2;
      const tailOff = Math.min(maxTail, distFromOrigin * 0.85);
      const tx = this.x - Math.cos(this.angleRad) * tailOff;
      const ty = this.y - Math.sin(this.angleRad) * tailOff;
      const rib = this._ensureRibbon(game);
      game.vfx?.pushTrailPoint(rib, tx, ty, true);
    }
    if (!this.noWind) {
      this.vox += game.terrain.vitr / 600;
    }
    if (this.inc !== 0) {
      this.vox += this.inc / 20;
    }

    // Terrain collision
    if (this.x >= 0 && this.x < STAGE_W && game.terrain.hitPoint(this.x, this.y, 1.5)) {
      this._startExplosion(game);
      return;
    }

    // Shower & Hot shower auto-split just past arc apex (reliable at any range)
    if (
      !this.hasSplit &&
      (this.spec.kind === 'mirv' || this.spec.kind === 'death') &&
      this.t >= 0.6 &&
      (this.voy - this.g * this.t) <= -2.5
    ) {
      if (this.spec.kind === 'mirv') {
        this._spawnShowerSubs(game, 5, 'shower_sub');
      } else {
        this._spawnShowerSubs(game, 7, 'bnuke_c');
      }
      return;
    }

    this.t += this.tStep;
  }

  // Smoothed 3-column V1 (downhill) and V2 (uphill) roller mechanics
  _tickRoller(game) {
    if (this.first) {
      this.x = this.x0 + this.vox * this.t;
      this.y = this.y0 - this.voy * this.t + (this.g / 2) * (this.t * this.t);
      this.vox += game.terrain.vitr / 600;
      if (this.x >= 0 && this.x < STAGE_W && game.terrain.hitPoint(this.x, this.y, 1.5)) {
        this.first = false;
        this.second = true;
      }
      this.t += 0.1;
    }

    if (this.second) {
      const ix = Math.round(this.x);
      if (ix <= 2 || ix >= STAGE_W - 3) {
        this._finish(game);
        return;
      }
      this.rollSteps++;
      if (this.rollSteps > 260) {
        this._startExplosion(game);
        return;
      }

      const terrain = game.terrain;
      const cury = terrain.topY(ix);
      this.y = cury;

      const curAvg = rollerAvgTopY(terrain, ix);
      const leftAvg = rollerAvgTopY(terrain, ix - 2);
      const rightAvg = rollerAvgTopY(terrain, ix + 2);

      if (this.rollStart) {
        if (!this.uphill) {
          // V1: rolls DOWNHILL (larger Y = lower). Explode in valley if both sides rise.
          if (leftAvg < curAvg - 1.5 && rightAvg < curAvg - 1.5) {
            this._startExplosion(game);
            return;
          }
          if (leftAvg >= rightAvg) {
            this.smer = 'left';
          } else {
            this.smer = 'right';
          }
        } else {
          // V2: rolls UPHILL (smaller Y = higher). Explode on peak if both sides drop.
          if (leftAvg > curAvg + 1.5 && rightAvg > curAvg + 1.5) {
            this._startExplosion(game);
            return;
          }
          if (leftAvg <= rightAvg) {
            this.smer = 'left';
          } else {
            this.smer = 'right';
          }
        }
        this.rollStart = false;
      }

      const dir = this.smer === 'left' ? -1 : 1;
      const nextAvg = rollerAvgTopY(terrain, ix + dir * 2);
      // Tolerate tiny <= 2px terrain roughness while rolling smoothly
      const canContinue = this.uphill
        ? nextAvg <= curAvg + 2.0
        : nextAvg >= curAvg - 2.0;

      if (canContinue) {
        this.x += dir;
      } else {
        this._startExplosion(game);
        return;
      }
    }
  }

  // Distinct silhouettes for every weapon class, size tier, and V1/V2 roller variant
  render(ctx) {
    if (this.done || this.waitingForSubs || this.exploding) return;
    ctx.save();
    ctx.translate(this.x, this.y);

    // 1. Rollers (V1 downhill dark steel vs V2 uphill motorized sky-blue + lime treads)
    if (this.isRoller) {
      const r = this.spec.f6w >= 150 ? 4.8 : this.spec.f6w >= 85 ? 3.7 : 2.6;
      const cy = -r * 0.45;
      const spin = (this.x * 0.28 + this.t * 4) % (Math.PI * 2);

      if (this.uphill) {
        // V2 Uphill climber: sky-blue motorized gear sphere with rotating lime traction lugs
        ctx.save();
        ctx.translate(0, cy);
        ctx.rotate(spin);
        ctx.fillStyle = '#c6dc5c';
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * (r + 0.45), Math.sin(a) * (r + 0.45), Math.max(0.75, r * 0.24), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Inner directional chevron bar
        ctx.strokeStyle = '#f4f6ea';
        ctx.lineWidth = Math.max(0.9, r * 0.28);
        ctx.beginPath();
        ctx.moveTo(-r * 0.45, 0);
        ctx.lineTo(r * 0.45, 0);
        ctx.stroke();
        ctx.fillStyle = '#c6dc5c';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // V1 Downhill roller: dark steel iron bomb with spinning orange hazard stripe
        ctx.save();
        ctx.translate(0, cy);
        ctx.fillStyle = '#2a3320';
        ctx.strokeStyle = '#f4f6ea';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.rotate(spin);
        ctx.fillStyle = '#ef6a3a';
        ctx.fillRect(-r * 0.65, -r * 0.22, r * 1.3, r * 0.44);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(r * 0.38, 0, Math.max(0.75, r * 0.28), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    const kind = this.spec.kind || 'missile';
    const wid = this.spec.id;
    const sid = this.spec.spriteId;

    // 2. Volcano bomb: glowing cracked magma mortar sphere
    if (kind === 'funky') {
      const r = 3.3;
      ctx.fillStyle = 'rgba(249, 115, 22, 0.42)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#292524';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0.6, -0.5, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.rotate(this.angleRad);

    // 3. Atom bomb (id 3): huge unmistakable black/yellow nuclear warhead with glowing aura & box fins
    if (wid === 3 || this.spec.f6w >= 150) {
      const len = 10.6;
      const rad = 3.2;
      // Pulsing golden nuclear halo
      ctx.fillStyle = 'rgba(250, 204, 21, 0.36)';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 2.0, 0, Math.PI * 2);
      ctx.fill();
      // Thruster blast
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(-len * 0.56, 0, rad * 0.85, 0, Math.PI * 2);
      ctx.fill();
      // Swept heavy tail fins
      ctx.fillStyle = '#1d2414';
      ctx.beginPath();
      ctx.moveTo(-len * 0.25, -rad * 0.85);
      ctx.lineTo(-len * 0.58, -rad * 1.55);
      ctx.lineTo(-len * 0.52, 0);
      ctx.lineTo(-len * 0.58, rad * 1.55);
      ctx.lineTo(-len * 0.25, rad * 0.85);
      ctx.closePath();
      ctx.fill();
      // Fat warhead body
      ctx.fillStyle = '#1d2414';
      ctx.beginPath();
      ctx.ellipse(0.4, 0, len * 0.48, rad, 0, 0, Math.PI * 2);
      ctx.fill();
      // Bold hazard-yellow bands
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-1.4, -rad * 0.92, 2.2, rad * 1.84);
      ctx.beginPath();
      ctx.arc(len * 0.34, 0, rad * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 4. Hot shower (kind 'death'): blazing crimson & gold heavy cluster warhead
    if (kind === 'death') {
      const len = 9.4;
      const rad = 2.7;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(-len * 0.52, 0, rad * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(len * 0.56, 0);
      ctx.lineTo(len * 0.1, -rad);
      ctx.lineTo(-len * 0.45, -rad * 0.85);
      ctx.lineTo(-len * 0.56, 0);
      ctx.lineTo(-len * 0.45, rad * 0.85);
      ctx.lineTo(len * 0.1, rad);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing sub-pod dots
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(1.2, 0, 1.05, 0, Math.PI * 2);
      ctx.arc(-1.4, -0.9, 0.75, 0, Math.PI * 2);
      ctx.arc(-1.4, 0.9, 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 5. Shower (kind 'mirv'): sleek sky-blue & lime 5-pod cluster canister
    if (kind === 'mirv') {
      const len = 7.8;
      const rad = 2.15;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.36)';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(len * 0.58, 0);
      ctx.lineTo(-len * 0.45, -rad);
      ctx.lineTo(-len * 0.55, 0);
      ctx.lineTo(-len * 0.45, rad);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c6dc5c';
      ctx.fillRect(-1.4, -rad * 0.7, 2.0, rad * 1.4);
      ctx.fillStyle = '#f4f6ea';
      ctx.beginPath();
      ctx.arc(len * 0.36, 0, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 6. Small atom bomb (id 2) or Hot shower sub-nuke (spriteId 49)
    if (wid === 2 || sid === 49) {
      const isHotSub = sid === 49;
      const len = isHotSub ? 6.4 : 8.0;
      const rad = isHotSub ? 2.1 : 2.4;
      ctx.fillStyle = isHotSub ? 'rgba(239, 68, 68, 0.4)' : 'rgba(250, 204, 21, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(-len * 0.52, 0, rad * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isHotSub ? '#b91c1c' : '#2a3320';
      ctx.beginPath();
      ctx.ellipse(0.3, 0, len * 0.48, rad, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-0.8, -rad * 0.85, 1.7, rad * 1.7);
      ctx.beginPath();
      ctx.arc(len * 0.35, 0, rad * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 7. Air strike aerial bomb (spriteId 51)
    if (sid === 51) {
      const len = 7.4;
      const rad = 2.0;
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(-len * 0.3, -rad * 1.35);
      ctx.lineTo(-len * 0.55, -rad * 1.35);
      ctx.lineTo(-len * 0.55, rad * 1.35);
      ctx.lineTo(-len * 0.3, rad * 1.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(0.5, 0, len * 0.45, rad, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(len * 0.36, 0, rad * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 8. Medium Missile (id 1): crisp cream/olive finned rocket with bold orange warhead
    if (wid === 1) {
      const len = 7.2;
      const rad = 1.85;
      ctx.fillStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.beginPath();
      ctx.arc(-len * 0.54, 0, rad * 0.95, 0, Math.PI * 2);
      ctx.fill();
      // Twin swept tail fins
      ctx.fillStyle = '#1d2414';
      ctx.beginPath();
      ctx.moveTo(-len * 0.15, -rad * 0.8);
      ctx.lineTo(-len * 0.52, -rad * 1.55);
      ctx.lineTo(-len * 0.45, 0);
      ctx.lineTo(-len * 0.52, rad * 1.55);
      ctx.lineTo(-len * 0.15, rad * 0.8);
      ctx.closePath();
      ctx.fill();
      // Cream-olive fuselage
      ctx.fillStyle = '#f4f6ea';
      ctx.strokeStyle = '#1d2414';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(len * 0.58, 0);
      ctx.lineTo(len * 0.12, -rad);
      ctx.lineTo(-len * 0.46, -rad * 0.85);
      ctx.lineTo(-len * 0.46, rad * 0.85);
      ctx.lineTo(len * 0.12, rad);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Bold orange nose cone
      ctx.fillStyle = '#ef6a3a';
      ctx.beginPath();
      ctx.moveTo(len * 0.62, 0);
      ctx.lineTo(len * 0.14, -rad * 0.95);
      ctx.lineTo(len * 0.14, rad * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // 9. Small missile (id 0) & Volcano/Shower sub-rockets (spriteId 53)
    const isSubSpark = sid === 53;
    const len = isSubSpark ? 5.4 : 5.0;
    const rad = isSubSpark ? 1.55 : 1.3;
    ctx.fillStyle = isSubSpark ? 'rgba(250, 204, 21, 0.85)' : 'rgba(249, 115, 22, 0.72)';
    ctx.beginPath();
    ctx.arc(-len * 0.52, 0, rad * 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isSubSpark ? '#ea580c' : '#1d2414';
    ctx.beginPath();
    ctx.moveTo(len * 0.62, 0);
    ctx.lineTo(-len * 0.45, -rad);
    ctx.lineTo(-len * 0.55, 0);
    ctx.lineTo(-len * 0.45, rad);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = isSubSpark ? '#fde047' : '#ef6a3a';
    ctx.beginPath();
    ctx.arc(len * 0.4, 0, rad * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

// Spawn the 5 air-strike bombs for a matured pending strike
export function spawnAirStrikeBombs(game, strike) {
  const owner = game.tanks[(strike.ownerNum || 1) - 1] || null;
  game.sound.play(SOUNDS.NUKE_EXPLODE, { volume: 0.7, minIntervalMs: 30 });
  for (let i = 0; i < 5; i++) {
    const startX = strike.uhel === 0
      ? (strike.targetX - 120 + i * 20)
      : (strike.targetX + 120 - i * 20);
    const sub = new Projectile({
      spec: SUB_WEAPONS.amissile,
      owner,
      isSub: true,
      subIndex: i,
      parentProj: null,
      x: startX,
      y: -50,
      uhel: strike.uhel,
      parentRot: strike.uhel === 0 ? 0 : 180,
      vo: 10,
      t: 0,
      tStep: 0.12,
      noWind: true,
    });
    sub.hit = false;
    game.projectiles.push(sub);
  }
  game.triggerTest();
}

// Air strike controller: wait for target click, then plant a 1-turn delayed warning flare
export class AirStrikeController {
  constructor(owner) {
    this.owner = owner;
    this.launched = false;
    this.uhel = 0; // 0 = flying right, 180 = flying left
    this.cursorX = 275;
    this.cursorY = 120;
    this.done = false;
  }

  setDirection(dir) {
    if (this.launched) return;
    this.uhel = dir === 'right' ? 180 : 0;
  }

  launch(game, targetX) {
    if (this.launched) return;
    this.launched = true;
    const clampedX = Math.max(20, Math.min(STAGE_W - 20, Math.round(targetX)));
    game.sound.play(SOUNDS.UI_CLICK, { volume: 0.85 });
    game.pendingStrikes.push({
      ownerNum: this.owner?.tankNumber || 1,
      ownerName: this.owner?.data?.name || 'Air Strike',
      ownerCol: this.owner?.data?.col ?? 0xF02400,
      targetX: clampedX,
      uhel: this.uhel,
      turnsLeft: 1,
      pulse: 0,
    });
    game.showToast?.('AIR STRIKE FLARE! Drops after next turn!', '#ff6b6b', 65);
    this.done = true;
    game.shotFlying = false;
    game.triggerTest();
  }

  tick() {
    // Completes immediately upon planting flare; bombs drop via game.pendingStrikes
  }

  render(ctx) {
    if (this.launched || this.done) return;
    ctx.save();
    // Clean Paper-Cut vertical target preview band + directional plane indicator
    ctx.fillStyle = 'rgba(240, 103, 90, 0.14)';
    ctx.fillRect(this.cursorX - 42, 0, 84, STAGE_H);
    ctx.strokeStyle = 'rgba(240, 103, 90, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(this.cursorX - 42, 0);
    ctx.lineTo(this.cursorX - 42, STAGE_H);
    ctx.moveTo(this.cursorX + 42, 0);
    ctx.lineTo(this.cursorX + 42, STAGE_H);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(this.cursorX, Math.max(48, Math.min(STAGE_H - 40, this.cursorY)));
    const dir = this.uhel === 180 ? -1 : 1;
    ctx.scale(dir, 1);
    ctx.fillStyle = '#1d2414';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -5);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0675a';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Teleport animation controller (48 frames)
export class TeleportController {
  constructor(tank) {
    this.tank = tank;
    this.picked = false;
    this.cursorX = tank.x;
    this.cursorY = tank.y;
    this.tarX = tank.x;
    this.tarY = tank.y;
    this.x = tank.x;
    this.y = tank.y;
    this.frame = 1; // 1 = aiming cursor, 2..48 = animation
    this.done = false;
  }

  confirm(x, y) {
    if (this.picked) return;
    this.picked = true;
    this.tarX = Math.max(12, Math.min(STAGE_W - 12, x));
    this.tarY = Math.max(60, Math.min(STAGE_H - 12, y));
    this.x = this.tarX;
    this.y = this.tarY;
    this.frame = 2;
  }

  tick(game) {
    if (this.done || !this.picked) return;
    this.frame++;
    if (this.frame === 10) {
      this.x = this.tank.x;
      this.y = this.tank.y;
    } else if (this.frame === 17) {
      this.tank.visible = false;
    } else if (this.frame === 35) {
      this.x = this.tarX;
      this.y = this.tarY;
    } else if (this.frame === 41) {
      this.tank.visible = true;
      this.tank.x = this.x;
      this.tank.y = this.y;
      this.tank.fall = 0;
      this.tank.fallStartY = null;
    } else if (this.frame >= 48) {
      this.done = true;
      game.triggerTest();
    }
  }

  render(ctx) {
    if (this.done) return;
    ctx.save();
    if (!this.picked) {
      // Clean Paper-Cut teleport destination reticle
      ctx.translate(this.cursorX, this.cursorY);
      ctx.strokeStyle = '#6fc3e0';
      ctx.fillStyle = 'rgba(111, 195, 224, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, 0); ctx.lineTo(-6, 0);
      ctx.moveTo(6, 0); ctx.lineTo(16, 0);
      ctx.moveTo(0, -16); ctx.lineTo(0, -6);
      ctx.moveTo(0, 6); ctx.lineTo(0, 16);
      ctx.stroke();
    } else {
      // Expanding/contracting Paper-Cut teleport shimmer beam
      ctx.translate(this.x, this.y);
      const t = this.frame < 24 ? this.frame / 24 : (48 - this.frame) / 24;
      const r = Math.max(2, 18 * Math.sin(Math.min(1, t) * Math.PI));
      ctx.fillStyle = `rgba(111, 195, 224, ${(0.25 * t).toFixed(2)})`;
      ctx.fillRect(-r * 0.7, -this.y, r * 1.4, this.y + 8);
      ctx.strokeStyle = '#6fc3e0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function getWeaponSpec(gunIdx) {
  return WEAPONS[gunIdx] || WEAPONS[0];
}
