// Red vs. Blue Capture the Flag (CTF) match controller — handles flag stealing, carrying,
// dropping on KO, teammate instant-return, base scoring, overtime, and RTDB state sync.

import * as THREE from 'three';
import { CTF_BASES, CTF_DROP_AUTO_RETURN, CTF_OVERTIME_MAX, CTF_WIN_SCORE } from './config.js';

function createFlagMesh(teamColorHex) {
  const grp = new THREE.Group();

  // Metallic pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 5.2, 8),
    new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
  );
  pole.position.y = 2.6;
  grp.add(pole);

  // Golden top finial
  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffca28 })
  );
  finial.position.y = 5.3;
  grp.add(finial);

  // 3-panel articulated banner cloth that waves smoothly in update()
  const flagMat = new THREE.MeshBasicMaterial({
    color: teamColorHex,
    side: THREE.DoubleSide,
  });
  const stripeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });

  const panels = [];
  let parent = grp;
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    if (i === 0) pivot.position.set(0.08, 4.35, 0);
    else pivot.position.set(0.82, 0, 0);

    const w = 0.84;
    const h = 1.45 - i * 0.14;
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flagMat);
    seg.position.set(w * 0.5, 0, 0);
    pivot.add(seg);

    if (i === 1) {
      const emblem = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.45), stripeMat);
      emblem.position.set(w * 0.5, 0, 0.02);
      emblem.rotation.z = Math.PI / 4;
      pivot.add(emblem);
    }

    parent.add(pivot);
    panels.push(pivot);
    parent = pivot;
  }

  // Dropped-flag glowing ground halo + beacon pillar (visible only when dropped!)
  const dropHaloMat = new THREE.MeshBasicMaterial({
    color: teamColorHex,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dropHalo = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.5, 24), dropHaloMat);
  dropHalo.rotation.x = -Math.PI / 2;
  dropHalo.position.y = 0.12;
  dropHalo.visible = false;
  grp.add(dropHalo);

  const dropBeamMat = new THREE.MeshBasicMaterial({
    color: teamColorHex,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dropBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.35, 16, 12, 1, true), dropBeamMat);
  dropBeam.position.y = 8;
  dropBeam.visible = false;
  grp.add(dropBeam);

  grp.visible = false;
  return { grp, panels, dropHalo, dropHaloMat, dropBeam, dropBeamMat };
}

function createBasePodium(base) {
  const grp = new THREE.Group();
  grp.position.set(base.x, base.y, base.z);

  // Low beveled circular platform (flush with floor so karts glide right over it)
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.7, 0.24, 24),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  pad.position.y = 0.12;
  grp.add(pad);

  const innerDisc = new THREE.Mesh(
    new THREE.CircleGeometry(3.6, 24),
    new THREE.MeshBasicMaterial({ color: base.color, transparent: true, opacity: 0.38 })
  );
  innerDisc.rotation.x = -Math.PI / 2;
  innerDisc.position.y = 0.26;
  grp.add(innerDisc);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(3.8, 4.45, 28),
    new THREE.MeshBasicMaterial({ color: base.color, side: THREE.DoubleSide })
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.27;
  grp.add(outerRing);

  // Translucent team home beacon cylinder (visible across the arena!)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 3.6, 14, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: base.color,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = 7.1;
  grp.add(beam);

  grp.visible = false;
  return { grp, outerRing, beam };
}

export class CTFManager {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.scores = { red: 0, blue: 0 };
    this.winScore = CTF_WIN_SCORE;
    this.overtime = false;
    this.overtimeLeft = CTF_OVERTIME_MAX;
    this.waveTime = 0;
    this.needOwnFlagNoticeCooldown = 0;
    this.dirty = false;

    this.bases = {
      red: { ...CTF_BASES.red, visual: createBasePodium(CTF_BASES.red) },
      blue: { ...CTF_BASES.blue, visual: createBasePodium(CTF_BASES.blue) },
    };
    this.scene.add(this.bases.red.visual.grp);
    this.scene.add(this.bases.blue.visual.grp);

    this.flags = {
      red: {
        team: 'red',
        status: 'base', // 'base' | 'carried' | 'dropped'
        x: CTF_BASES.red.x,
        y: CTF_BASES.red.y,
        z: CTF_BASES.red.z,
        carrierId: null,
        droppedTimer: 0,
        visual: createFlagMesh(CTF_BASES.red.color),
      },
      blue: {
        team: 'blue',
        status: 'base',
        x: CTF_BASES.blue.x,
        y: CTF_BASES.blue.y,
        z: CTF_BASES.blue.z,
        carrierId: null,
        droppedTimer: 0,
        visual: createFlagMesh(CTF_BASES.blue.color),
      },
    };
    this.scene.add(this.flags.red.visual.grp);
    this.scene.add(this.flags.blue.visual.grp);
  }

  setActive(enabled) {
    this.active = Boolean(enabled);
    this.bases.red.visual.grp.visible = this.active;
    this.bases.blue.visual.grp.visible = this.active;
    this.flags.red.visual.grp.visible = this.active;
    this.flags.blue.visual.grp.visible = this.active;
    if (this.active) this.reset();
  }

  reset() {
    this.scores.red = 0;
    this.scores.blue = 0;
    this.overtime = false;
    this.overtimeLeft = CTF_OVERTIME_MAX;
    this.needOwnFlagNoticeCooldown = 0;
    this._returnFlagToBase('red');
    this._returnFlagToBase('blue');
    this.dirty = true;
  }

  _returnFlagToBase(team) {
    const f = this.flags[team];
    const b = this.bases[team];
    f.status = 'base';
    f.carrierId = null;
    f.droppedTimer = 0;
    f.x = b.x;
    f.y = b.y + 0.24;
    f.z = b.z;
    this.dirty = true;
  }

  getEnemyTeam(team) {
    return team === 'red' ? 'blue' : 'red';
  }

  getWinner(karts = []) {
    if (this.scores.red > this.scores.blue) return 'red';
    if (this.scores.blue > this.scores.red) return 'blue';
    // Tiebreaker after overtime cap: total team KOs
    let redKOs = 0, blueKOs = 0;
    for (const k of karts) {
      if (k.team === 'red') redKOs += k.kills || 0;
      else if (k.team === 'blue') blueKOs += k.kills || 0;
    }
    if (redKOs > blueKOs) return 'red';
    if (blueKOs > redKOs) return 'blue';
    return 'tie';
  }

  onKartKO(victim, arena, particles, callbacks) {
    if (!this.active || !victim || !victim.carryingFlag) return;
    const flagTeam = victim.carryingFlag;
    const f = this.flags[flagTeam];
    victim.carryingFlag = null;
    if (!f || f.carrierId !== victim.id) return;

    const surf = arena.sampleSurface(victim.x, victim.z, victim.y);
    f.status = 'dropped';
    f.carrierId = null;
    f.x = victim.x;
    f.y = surf.groundY;
    f.z = victim.z;
    f.droppedTimer = CTF_DROP_AUTO_RETURN;
    this.dirty = true;

    particles?.spawnRing(f.x, f.y + 0.3, f.z, 0.8, 6.2, 0.5, CTF_BASES[flagTeam].color);
    callbacks?.onFlagEvent?.({
      type: 'dropped',
      flagTeam,
      actorName: victim.name,
      actorColor: victim.colorHex,
    });
  }

  onCarrierDisconnected(kartId, arena, particles, callbacks) {
    if (!this.active) return;
    for (const team of ['red', 'blue']) {
      const f = this.flags[team];
      if (f.status === 'carried' && f.carrierId === kartId) {
        const surf = arena.sampleSurface(f.x, f.z, f.y);
        f.status = 'dropped';
        f.carrierId = null;
        f.y = surf.groundY;
        f.droppedTimer = CTF_DROP_AUTO_RETURN;
        this.dirty = true;
        particles?.spawnRing(f.x, f.y + 0.3, f.z, 0.8, 5.5, 0.5, CTF_BASES[team].color);
        callbacks?.onFlagEvent?.({ type: 'dropped', flagTeam: team, actorName: 'CARRIER', actorColor: '#94a3b8' });
      }
    }
  }

  serialize() {
    return {
      scores: { red: this.scores.red, blue: this.scores.blue },
      overtime: Boolean(this.overtime),
      overtimeLeft: Math.round(this.overtimeLeft * 10) / 10,
      flags: {
        red: {
          status: this.flags.red.status,
          x: Math.round(this.flags.red.x * 100) / 100,
          y: Math.round(this.flags.red.y * 100) / 100,
          z: Math.round(this.flags.red.z * 100) / 100,
          carrierId: this.flags.red.carrierId || '',
        },
        blue: {
          status: this.flags.blue.status,
          x: Math.round(this.flags.blue.x * 100) / 100,
          y: Math.round(this.flags.blue.y * 100) / 100,
          z: Math.round(this.flags.blue.z * 100) / 100,
          carrierId: this.flags.blue.carrierId || '',
        },
      },
    };
  }

  applyRemoteState(data, karts) {
    if (!this.active || !data) return;
    if (data.scores) {
      this.scores.red = Number(data.scores.red) || 0;
      this.scores.blue = Number(data.scores.blue) || 0;
    }
    this.overtime = Boolean(data.overtime);
    if (typeof data.overtimeLeft === 'number') this.overtimeLeft = data.overtimeLeft;

    for (const k of karts) k.carryingFlag = null;

    for (const team of ['red', 'blue']) {
      const src = data.flags?.[team];
      if (!src) continue;
      const f = this.flags[team];
      f.status = src.status || 'base';
      f.x = Number(src.x) || this.bases[team].x;
      f.y = Number(src.y) || this.bases[team].y;
      f.z = Number(src.z) || this.bases[team].z;
      f.carrierId = src.carrierId || null;
      if (f.status === 'carried' && f.carrierId) {
        const carrier = karts.find((k) => k.id === f.carrierId);
        if (carrier) carrier.carryingFlag = team;
      }
    }
  }

  // Updates flag gameplay logic (authoritative on solo or MP host) and waving visuals (all clients)
  update(dt, karts, arena, particles, audio, isAuthoritative, callbacks) {
    if (!this.active) return;
    this.waveTime += dt;
    if (this.needOwnFlagNoticeCooldown > 0) this.needOwnFlagNoticeCooldown -= dt;

    if (isAuthoritative) {
      if (this.overtime) {
        this.overtimeLeft -= dt;
        if (this.overtimeLeft <= 0) {
          callbacks?.onMatchWin?.(this.getWinner(karts));
          return;
        }
      }

      // Sync carried flags to carrier positions & handle auto-return timer on dropped flags
      for (const team of ['red', 'blue']) {
        const f = this.flags[team];
        if (f.status === 'carried') {
          const carrier = karts.find((k) => k.id === f.carrierId);
          if (!carrier || !carrier.alive) {
            // Safety drop if carrier vanished
            this.onCarrierDisconnected(f.carrierId, arena, particles, callbacks);
          } else {
            f.x = carrier.x;
            f.y = carrier.y;
            f.z = carrier.z;
          }
        } else if (f.status === 'dropped') {
          f.droppedTimer -= dt;
          if (f.droppedTimer <= 0) {
            this._returnFlagToBase(team);
            callbacks?.onFlagEvent?.({ type: 'returned', flagTeam: team, actorName: 'AUTO', actorColor: CTF_BASES[team].hex });
          }
        }
      }

      // Check kart interactions: steal enemy flag, return own dropped flag, score at own base
      for (const k of karts) {
        if (!k.alive || !k.team) continue;
        const ownTeam = k.team;
        const enemyTeam = this.getEnemyTeam(ownTeam);
        const ownFlag = this.flags[ownTeam];
        const enemyFlag = this.flags[enemyTeam];
        const ownBase = this.bases[ownTeam];

        // 1. Touch own DROPPED flag -> instant return to base!
        if (ownFlag.status === 'dropped') {
          const d = Math.hypot(k.x - ownFlag.x, k.z - ownFlag.z);
          if (d < 3.6 && Math.abs(k.y - ownFlag.y) < 3.0) {
            this._returnFlagToBase(ownTeam);
            k.score += 75;
            particles?.spawnRing(ownBase.x, ownBase.y + 0.4, ownBase.z, 0.8, 6.0, 0.45, ownBase.color);
            if (k.isPlayer) audio?.playItemAcquired();
            callbacks?.onFlagEvent?.({ type: 'returned', flagTeam: ownTeam, actorName: k.name, actorColor: k.colorHex, isPlayer: k.isPlayer });
          }
        }

        // 2. Touch ENEMY flag (at base or dropped) -> steal / pick up!
        if (!k.carryingFlag && (enemyFlag.status === 'base' || enemyFlag.status === 'dropped')) {
          const d = Math.hypot(k.x - enemyFlag.x, k.z - enemyFlag.z);
          if (d < 3.6 && Math.abs(k.y - enemyFlag.y) < 3.0) {
            enemyFlag.status = 'carried';
            enemyFlag.carrierId = k.id;
            enemyFlag.droppedTimer = 0;
            k.carryingFlag = enemyTeam;
            k.score += 40;
            this.dirty = true;
            particles?.spawnRing(k.x, k.y + 0.4, k.z, 0.6, 5.2, 0.4, CTF_BASES[enemyTeam].color);
            if (k.isPlayer) audio?.playBoost();
            callbacks?.onFlagEvent?.({ type: 'stolen', flagTeam: enemyTeam, actorName: k.name, actorColor: k.colorHex, carrierTeam: ownTeam, isPlayer: k.isPlayer });
          }
        }

        // 3. Bring carried enemy flag onto own base podium -> SCORE (only while own flag is safely at base!)
        if (k.carryingFlag === enemyTeam && enemyFlag.carrierId === k.id) {
          const dBase = Math.hypot(k.x - ownBase.x, k.z - ownBase.z);
          if (dBase < 4.7 && k.y < 2.2) {
            if (ownFlag.status === 'base') {
              this.scores[ownTeam] += 1;
              k.captures = (k.captures || 0) + 1;
              k.score += 250;
              k.carryingFlag = null;
              this._returnFlagToBase(enemyTeam);
              particles?.spawnConfetti(ownBase.x, ownBase.y + 4.5, ownBase.z, 24);
              particles?.spawnRing(ownBase.x, ownBase.y + 0.4, ownBase.z, 1.0, 9.5, 0.55, ownBase.color);
              audio?.playMatchEnd();
              callbacks?.onFlagEvent?.({
                type: 'captured',
                flagTeam: enemyTeam,
                scoringTeam: ownTeam,
                actorName: k.name,
                actorColor: k.colorHex,
                scores: { ...this.scores },
                isPlayer: k.isPlayer,
              });

              if (this.scores[ownTeam] >= this.winScore || this.overtime) {
                callbacks?.onMatchWin?.(ownTeam);
                return;
              }
            } else if (k.isPlayer && this.needOwnFlagNoticeCooldown <= 0) {
              this.needOwnFlagNoticeCooldown = 3.0;
              callbacks?.onOwnFlagMissingNotice?.(ownTeam);
            }
          }
        }
      }
    }

    // Update 3D waving flag meshes, carried mounts, and pulsing base/drop beacons
    for (const team of ['red', 'blue']) {
      const f = this.flags[team];
      const vis = f.visual;
      const baseVis = this.bases[team].visual;

      baseVis.outerRing.rotation.z += dt * 0.6;
      const pulse = 0.5 + 0.5 * Math.sin(this.waveTime * 5.2);

      if (f.status === 'carried') {
        const carrier = karts.find((k) => k.id === f.carrierId);
        if (carrier && carrier.alive) {
          const fx = Math.sin(carrier.heading);
          const fz = Math.cos(carrier.heading);
          vis.grp.position.set(carrier.x - fx * 1.65, carrier.y + 0.55, carrier.z - fz * 1.65);
          // Point banner trailing behind the kart's velocity
          vis.grp.rotation.y = carrier.heading - Math.PI / 2;
          vis.grp.scale.setScalar(0.82);
          f.x = carrier.x;
          f.y = carrier.y;
          f.z = carrier.z;
        }
        vis.dropHalo.visible = false;
        vis.dropBeam.visible = false;
      } else if (f.status === 'dropped') {
        vis.grp.position.set(f.x, f.y + 0.1 + Math.sin(this.waveTime * 4) * 0.18, f.z);
        vis.grp.rotation.y += dt * 1.4;
        vis.grp.scale.setScalar(1.0);
        vis.dropHalo.visible = true;
        vis.dropBeam.visible = true;
        vis.dropHalo.scale.setScalar(0.85 + pulse * 0.35);
        vis.dropBeamMat.opacity = 0.2 + pulse * 0.24;
      } else {
        // Safely at base podium
        const b = this.bases[team];
        vis.grp.position.set(b.x, b.y + 0.24, b.z);
        vis.grp.rotation.y = Math.sin(this.waveTime * 0.9) * 0.22;
        vis.grp.scale.setScalar(1.0);
        vis.dropHalo.visible = false;
        vis.dropBeam.visible = false;
      }

      // Smooth articulated waving banner cloth
      vis.panels.forEach((panel, idx) => {
        const speedMult = f.status === 'carried' ? 11.5 : 5.5;
        panel.rotation.y = Math.sin(this.waveTime * speedMult - idx * 0.85) * (0.24 + idx * 0.1);
      });
    }
  }
}
