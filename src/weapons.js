// Weapons, Mystery Box roulette, and pooled projectiles / proximity mines.

import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER } from './config.js';

const ROCKET_POOL = 24;
const SPREAD_POOL = 36;
const TRACER_POOL = 48;
const MINE_POOL = 24;

export class WeaponSystem {
  constructor(scene) {
    this.scene = scene;
    this.rockets = [];
    this.spreads = [];
    this.tracers = [];
    this.mines = [];
    this.time = 0;

    this._initPools();
  }

  _initPools() {
    // Homing Rockets
    const rBodyGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.3, 8);
    rBodyGeo.rotateX(Math.PI / 2);
    const rNoseGeo = new THREE.ConeGeometry(0.26, 0.55, 8);
    rNoseGeo.rotateX(Math.PI / 2);
    const rFinGeo = new THREE.BoxGeometry(0.9, 0.08, 0.42);
    const rBodyMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const rNoseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const rFinMat = new THREE.MeshBasicMaterial({ color: 0xffe033 });

    for (let i = 0; i < ROCKET_POOL; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(rBodyGeo, rBodyMat);
      const nose = new THREE.Mesh(rNoseGeo, rNoseMat);
      nose.position.z = 0.92;
      const fin = new THREE.Mesh(rFinGeo, rFinMat);
      fin.position.z = -0.45;
      grp.add(body, nose, fin);
      grp.visible = false;
      this.scene.add(grp);
      this.rockets.push({
        active: false, mesh: grp, owner: null, target: null,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, life: 0, trailTimer: 0,
      });
    }

    // Spread Cannonballs
    const sGeo = new THREE.SphereGeometry(0.42, 8, 8);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xff9f1c });
    for (let i = 0; i < SPREAD_POOL; i++) {
      const mesh = new THREE.Mesh(sGeo, sMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.spreads.push({
        active: false, mesh, owner: null,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0,
      });
    }

    // Minigun Tracers
    const tGeo = new THREE.BoxGeometry(0.16, 0.16, 1.35);
    const tMat = new THREE.MeshBasicMaterial({ color: 0xffe033 });
    for (let i = 0; i < TRACER_POOL; i++) {
      const mesh = new THREE.Mesh(tGeo, tMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({
        active: false, mesh, owner: null,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0,
      });
    }

    // Proximity Mines
    const discGeo = new THREE.CylinderGeometry(0.85, 0.95, 0.34, 10);
    const domeGeo = new THREE.SphereGeometry(0.36, 8, 6);
    const ringGeo = new THREE.RingGeometry(2.9, 3.4, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

    for (let i = 0; i < MINE_POOL; i++) {
      const grp = new THREE.Group();
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = 0.17;
      const domeMat = new THREE.MeshBasicMaterial({ color: 0xff2a6d });
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.y = 0.36;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff2a6d, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.08;
      grp.add(disc, dome, ring);
      grp.visible = false;
      this.scene.add(grp);
      this.mines.push({
        active: false, mesh: grp, domeMat, ringMat, owner: null,
        x: 0, y: 0, z: 0, age: 0, life: 0, armed: false,
      });
    }
  }

  _pickWeightedWeapon(rankRatio = 0.5) {
    // rankRatio: 0 = 1st place, 1 = last place (subtle rubber-banding)
    const weights = {
      rockets: 18 + rankRatio * 14,
      spread: 20,
      minigun: 18,
      mines: 17 - rankRatio * 5,
      shield: 11 + rankRatio * 10,
      nitro: 16 + rankRatio * 6,
    };
    let total = 0;
    for (const k of WEAPON_ORDER) total += weights[k];
    let r = Math.random() * total;
    for (const k of WEAPON_ORDER) {
      r -= weights[k];
      if (r <= 0) return k;
    }
    return 'rockets';
  }

  startRoulette(kart, rankIndex, totalKarts) {
    const ratio = totalKarts > 1 ? rankIndex / (totalKarts - 1) : 0.5;
    kart.pendingWeaponId = this._pickWeightedWeapon(ratio);
    kart.rouletteTimer = kart.isPlayer ? 1.05 : 0.65;
    kart.rouletteStepTimer = 0.05;
    kart.rouletteIndex = Math.floor(Math.random() * WEAPON_ORDER.length);
    kart.fireCooldown = 0;
  }

  grantWeaponImmediate(kart, weaponId) {
    const def = WEAPONS[weaponId];
    if (!def) return;
    kart.rouletteTimer = 0;
    kart.pendingWeaponId = null;
    kart.weaponId = weaponId;
    kart.ammo = def.ammo;
    kart.fireCooldown = 0;
  }

  getPlayerLockTarget(playerKart, allKarts) {
    if (!playerKart || !playerKart.alive || playerKart.weaponId !== 'rockets') return null;
    return this._findHomingTarget(playerKart, allKarts, 62, 0.5);
  }

  _isTeammate(a, b) {
    return Boolean(a && b && a.team && b.team && a.team === b.team);
  }

  _findHomingTarget(owner, allKarts, maxDist = 60, minDot = 0.42) {
    const fx = Math.sin(owner.heading);
    const fz = Math.cos(owner.heading);
    let best = null;
    let bestScore = Infinity;

    for (const k of allKarts) {
      if (k === owner || !k.alive || this._isTeammate(owner, k)) continue;
      const dx = k.x - owner.x;
      const dz = k.z - owner.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist || dist < 1.5) continue;
      const dot = (dx * fx + dz * fz) / dist;
      if (dot < minDot) continue;
      const score = dist * (1.35 - dot * 0.6);
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best;
  }

  fireWeapon(kart, allKarts, arena, particles, audio, onFireBroadcast = null) {
    if (!kart.alive || !kart.weaponId || kart.ammo <= 0) return false;
    if (!Number.isFinite(kart.fireCooldown)) kart.fireCooldown = 0;
    if (kart.fireCooldown > 0) return false;
    const weaponId = kart.weaponId;
    const def = WEAPONS[weaponId];
    if (!def) return false;

    const target = weaponId === 'rockets' ? this._findHomingTarget(kart, allKarts, 62, 0.42) : null;
    this.spawnVisualFire(kart, weaponId, kart.x, kart.y, kart.z, kart.heading, target, arena, particles, audio);

    if (onFireBroadcast) {
      onFireBroadcast({
        shooterId: kart.id,
        weaponId,
        x: Math.round(kart.x * 100) / 100,
        y: Math.round(kart.y * 100) / 100,
        z: Math.round(kart.z * 100) / 100,
        heading: Math.round(kart.heading * 1000) / 1000,
        targetId: target ? target.id : '',
      });
    }

    kart.fireCooldown = def.cooldown;
    kart.ammo -= 1;
    if (kart.ammo <= 0) {
      kart.weaponId = null;
      kart.ammo = 0;
    }
    return true;
  }

  // Spawns pooled projectile/mine/effect visuals for both local shots and remote multiplayer events
  spawnVisualFire(kart, weaponId, x, y, z, heading, target, arena, particles, audio) {
    const def = WEAPONS[weaponId];
    if (!def || !kart) return;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    if (weaponId === 'rockets') {
      const slot = this.rockets.find((r) => !r.active);
      if (slot) {
        slot.active = true;
        slot.owner = kart;
        slot.target = target || null;
        slot.x = x + fx * 2.4;
        slot.y = y + 1.35;
        slot.z = z + fz * 2.4;
        slot.heading = heading;
        slot.vx = fx * def.speed;
        slot.vy = 0;
        slot.vz = fz * def.speed;
        slot.life = def.lifetime;
        slot.trailTimer = 0;
        slot.mesh.position.set(slot.x, slot.y, slot.z);
        slot.mesh.rotation.y = slot.heading;
        slot.mesh.visible = true;
      }
      if (kart.isPlayer) audio?.playRocketFire();
    } else if (weaponId === 'spread') {
      for (let i = -1; i <= 1; i++) {
        const slot = this.spreads.find((s) => !s.active);
        if (!slot) break;
        const ang = heading + i * def.spreadAngle;
        const dx = Math.sin(ang);
        const dz = Math.cos(ang);
        slot.active = true;
        slot.owner = kart;
        slot.x = x + dx * 2.2;
        slot.y = y + 1.25;
        slot.z = z + dz * 2.2;
        slot.vx = dx * def.speed;
        slot.vy = 3.2;
        slot.vz = dz * def.speed;
        slot.life = def.lifetime;
        slot.mesh.position.set(slot.x, slot.y, slot.z);
        slot.mesh.visible = true;
      }
      if (kart.isPlayer) audio?.playSpreadFire();
    } else if (weaponId === 'minigun') {
      const slot = this.tracers.find((t) => !t.active);
      if (slot) {
        kart.barrelToggle = 1 - kart.barrelToggle;
        const side = kart.barrelToggle ? 0.85 : -0.85;
        const ang = heading + (Math.random() - 0.5) * 0.08;
        const dx = Math.sin(ang);
        const dz = Math.cos(ang);
        slot.active = true;
        slot.owner = kart;
        slot.x = x + fx * 2.2 + rightX * side;
        slot.y = y + 1.2;
        slot.z = z + fz * 2.2 + rightZ * side;
        slot.vx = dx * def.speed;
        slot.vy = 0;
        slot.vz = dz * def.speed;
        slot.life = def.lifetime;
        slot.mesh.position.set(slot.x, slot.y, slot.z);
        slot.mesh.rotation.y = ang;
        slot.mesh.visible = true;
      }
      if (kart.isPlayer) audio?.playMinigunShot();
    } else if (weaponId === 'mines') {
      const slot = this.mines.find((m) => !m.active);
      if (slot) {
        const mx = x - fx * 2.5;
        const mz = z - fz * 2.5;
        const surf = arena.sampleSurface(mx, mz, y);
        slot.active = true;
        slot.owner = kart;
        slot.x = mx;
        slot.y = surf.groundY;
        slot.z = mz;
        slot.age = 0;
        slot.life = def.lifetime;
        slot.armed = false;
        slot.mesh.position.set(slot.x, slot.y, slot.z);
        slot.mesh.visible = true;
      }
      if (kart.isPlayer) audio?.playMineDrop();
    } else if (weaponId === 'shield') {
      kart.shieldTimer = Math.max(kart.shieldTimer, def.duration);
      particles?.spawnRing(x, y + 0.5, z, 0.8, 5.2, 0.4, 0x38f9ff);
      if (kart.isPlayer) audio?.playShieldOn();
    } else if (weaponId === 'nitro') {
      kart.triggerBoost(def.duration, 0x00ff88, true);
      particles?.spawnRing(x, y + 0.4, z, 0.6, 4.6, 0.35, 0x00ff88);
      if (kart.isPlayer) audio?.playBoost();
    }
  }

  _applyHit(victim, owner, amount, knockVec, weaponShort, callbacks) {
    if (this._isTeammate(owner, victim)) return;
    if (victim.isRemote && callbacks?.onRemoteDamage) {
      if (!owner || !owner.isRemote) {
        callbacks.onRemoteDamage(victim, owner, amount, knockVec, weaponShort);
      }
      return;
    }
    if (!victim.isRemote) {
      victim.takeDamage(amount, owner, knockVec, callbacks);
    }
  }

  _explodeAt(x, y, z, radius, dmg, owner, allKarts, particles, audio, playerKart, callbacks, big = false, weaponShort = 'BOOM') {
    particles.spawnExplosion(x, y, z, 0xff5a1f, big);
    const distToPlayer = playerKart ? Math.hypot(x - playerKart.x, z - playerKart.z) : 30;
    audio?.playExplosion(Math.max(0.15, 1 - distToPlayer / 75));
    callbacks?.onShake?.(Math.max(0, 1 - distToPlayer / 45) * (big ? 0.85 : 0.45));

    const rSq = radius * radius;
    for (const k of allKarts) {
      if (!k.alive) continue;
      if (k === owner && !big) continue;
      const dx = k.x - x;
      const dz = k.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < rSq && Math.abs(k.y - y) < 4.5) {
        const d = Math.max(0.5, Math.sqrt(dSq));
        const falloff = 1 - (d / radius) * 0.45;
        this._applyHit(
          k,
          owner,
          Math.round(dmg * falloff),
          { x: (dx / d) * 18, y: 11, z: (dz / d) * 18 },
          weaponShort,
          callbacks
        );
      }
    }
  }

  update(dt, allKarts, arena, particles, audio, playerKart, callbacks) {
    this.time += dt;

    // 1. Update kart item roulettes
    for (const k of allKarts) {
      if (k.rouletteTimer > 0) {
        k.rouletteTimer -= dt;
        k.rouletteStepTimer -= dt;
        if (k.rouletteStepTimer <= 0) {
          k.rouletteIndex = (k.rouletteIndex + 1) % WEAPON_ORDER.length;
          // Slow down near end for authentic slot-machine feel
          const progress = 1 - k.rouletteTimer / 1.05;
          k.rouletteStepTimer = 0.065 + Math.max(0, progress) * 0.085;
          if (k.isPlayer) audio?.playRouletteTick(k.rouletteIndex);
        }
        if (k.rouletteTimer <= 0) {
          const id = k.pendingWeaponId || 'rockets';
          this.grantWeaponImmediate(k, id);
          if (k.isPlayer) audio?.playItemAcquired();
        }
      }
    }

    // 2. Update Homing Rockets
    const rDef = WEAPONS.rockets;
    for (const r of this.rockets) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }

      if (r.target && r.target.alive) {
        const desired = Math.atan2(r.target.x - r.x, r.target.z - r.z);
        let diff = desired - r.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = rDef.turnRate * dt;
        r.heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
        r.vx = Math.sin(r.heading) * rDef.speed;
        r.vz = Math.cos(r.heading) * rDef.speed;
        const targetY = r.target.y + 1.25;
        r.vy = Math.max(-12, Math.min(12, (targetY - r.y) * 4));
      }

      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.rotation.y = r.heading;

      r.trailTimer -= dt;
      if (r.trailTimer <= 0) {
        r.trailTimer = 0.03;
        particles.spawnRocketTrail(r.x, r.y, r.z);
      }

      // Check direct kart hit
      let exploded = false;
      for (const k of allKarts) {
        if (!k.alive || k === r.owner || this._isTeammate(r.owner, k)) continue;
        const dx = k.x - r.x;
        const dz = k.z - r.z;
        if (dx * dx + dz * dz < 5.6 && Math.abs(k.y + 1.1 - r.y) < 2.6) {
          this._applyHit(k, r.owner, rDef.dmg, { x: Math.sin(r.heading) * 16, y: 10, z: Math.cos(r.heading) * 16 }, 'ROCKETS', callbacks);
          this._explodeAt(r.x, r.y, r.z, rDef.splashRadius, rDef.splashDmg, r.owner, allKarts, particles, audio, playerKart, callbacks, true, 'ROCKETS');
          exploded = true;
          break;
        }
      }

      if (!exploded && arena.checkProjectileHit(r.x, r.y, r.z, 0.55, rDef.dmg, particles, audio)) {
        this._explodeAt(r.x, r.y, r.z, rDef.splashRadius, rDef.splashDmg, r.owner, allKarts, particles, audio, playerKart, callbacks, false, 'ROCKETS');
        exploded = true;
      }

      if (exploded) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    // 3. Update Spread Cannonballs
    const sDef = WEAPONS.spread;
    for (const s of this.spreads) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vy -= 18 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const surf = arena.sampleSurface(s.x, s.z, s.y);
      if (s.y < surf.groundY + 0.45) {
        s.y = surf.groundY + 0.45;
        s.vy = Math.abs(s.vy) * 0.72;
      }
      s.mesh.position.set(s.x, s.y, s.z);

      let hit = false;
      for (const k of allKarts) {
        if (!k.alive || k === s.owner || this._isTeammate(s.owner, k)) continue;
        const dx = k.x - s.x;
        const dz = k.z - s.z;
        if (dx * dx + dz * dz < 4.4 && Math.abs(k.y + 1.0 - s.y) < 2.2) {
          this._applyHit(k, s.owner, sDef.dmg, { x: s.vx * 0.28, y: 6, z: s.vz * 0.28 }, 'SPREAD', callbacks);
          particles.spawnHitSparks(s.x, s.y, s.z, 0xff9f1c);
          hit = true;
          break;
        }
      }
      if (!hit && arena.checkProjectileHit(s.x, s.y, s.z, 0.42, sDef.dmg, particles, audio)) {
        particles.spawnHitSparks(s.x, s.y, s.z, 0xff9f1c);
        hit = true;
      }
      if (hit) {
        s.active = false;
        s.mesh.visible = false;
      }
    }

    // 4. Update Minigun Tracers
    const tDef = WEAPONS.minigun;
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.z += t.vz * dt;
      t.mesh.position.set(t.x, t.y, t.z);

      let hit = false;
      for (const k of allKarts) {
        if (!k.alive || k === t.owner || this._isTeammate(t.owner, k)) continue;
        const dx = k.x - t.x;
        const dz = k.z - t.z;
        if (dx * dx + dz * dz < 3.9 && Math.abs(k.y + 1.0 - t.y) < 2.1) {
          this._applyHit(k, t.owner, tDef.dmg, { x: t.vx * 0.08, y: 1.5, z: t.vz * 0.08 }, 'MINIGUN', callbacks);
          particles.spawnHitSparks(t.x, t.y, t.z, 0xffe033);
          hit = true;
          break;
        }
      }
      if (!hit && arena.checkProjectileHit(t.x, t.y, t.z, 0.25, tDef.dmg, particles, audio)) {
        particles.spawnHitSparks(t.x, t.y, t.z, 0xffe033);
        hit = true;
      }
      if (hit) {
        t.active = false;
        t.mesh.visible = false;
      }
    }

    // 5. Update Proximity Mines
    const mDef = WEAPONS.mines;
    for (const m of this.mines) {
      if (!m.active) continue;
      m.age += dt;
      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      m.armed = m.age >= mDef.armTime;
      const pulse = m.armed ? 0.5 + 0.5 * Math.sin(this.time * 12) : 0.15;
      m.domeMat.color.setHex(m.armed && pulse > 0.5 ? 0xff2a6d : 0xffb703);
      m.ringMat.opacity = m.armed ? 0.25 + pulse * 0.45 : 0.12;

      if (!m.armed) continue;
      const trSq = mDef.triggerRadius * mDef.triggerRadius;
      for (const k of allKarts) {
        if (!k.alive || k === m.owner || this._isTeammate(m.owner, k)) continue;
        const dx = k.x - m.x;
        const dz = k.z - m.z;
        if (dx * dx + dz * dz < trSq && Math.abs(k.y - m.y) < 2.3) {
          this._explodeAt(m.x, m.y + 0.8, m.z, 6.2, mDef.dmg, m.owner, allKarts, particles, audio, playerKart, callbacks, true, 'MINES');
          m.active = false;
          m.mesh.visible = false;
          break;
        }
      }
    }
  }

  clearAll() {
    for (const r of this.rockets) { r.active = false; r.mesh.visible = false; }
    for (const s of this.spreads) { s.active = false; s.mesh.visible = false; }
    for (const t of this.tracers) { t.active = false; t.mesh.visible = false; }
    for (const m of this.mines) { m.active = false; m.mesh.visible = false; }
  }
}
