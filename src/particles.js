// Single-draw-call pooled instanced particle system + shockwave rings (zero GC churn)

import * as THREE from 'three';

const MAX_PARTICLES = 560;
const MAX_RINGS = 16;
const MAX_SKIDS = 280;

export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.cursor = 0;

    // Pooled state arrays
    this.active = new Uint8Array(MAX_PARTICLES);
    this.px = new Float32Array(MAX_PARTICLES);
    this.py = new Float32Array(MAX_PARTICLES);
    this.pz = new Float32Array(MAX_PARTICLES);
    this.vx = new Float32Array(MAX_PARTICLES);
    this.vy = new Float32Array(MAX_PARTICLES);
    this.vz = new Float32Array(MAX_PARTICLES);
    this.life = new Float32Array(MAX_PARTICLES);
    this.maxLife = new Float32Array(MAX_PARTICLES);
    this.baseScale = new Float32Array(MAX_PARTICLES);
    this.gravity = new Float32Array(MAX_PARTICLES);
    this.rx = new Float32Array(MAX_PARTICLES);
    this.ry = new Float32Array(MAX_PARTICLES);
    this.spin = new Float32Array(MAX_PARTICLES);
    this.shrink = new Uint8Array(MAX_PARTICLES);

    const geom = new THREE.IcosahedronGeometry(0.32, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geom, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const white = new THREE.Color(0xffffff);
    this.dummy = new THREE.Object3D();
    this.tmpColor = new THREE.Color();
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, white);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);

    // Pooled instanced drift tire skid marks (single draw call, zero GC churn)
    this.skidCursor = 0;
    this.skidActive = new Uint8Array(MAX_SKIDS);
    this.skidX = new Float32Array(MAX_SKIDS);
    this.skidY = new Float32Array(MAX_SKIDS);
    this.skidZ = new Float32Array(MAX_SKIDS);
    this.skidRotY = new Float32Array(MAX_SKIDS);
    this.skidLife = new Float32Array(MAX_SKIDS);
    this.skidMaxLife = new Float32Array(MAX_SKIDS);

    const skidGeo = new THREE.PlaneGeometry(0.46, 1.05);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0f1420,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDS);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.skidMesh);

    // Shockwave rings pool
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.65, 1.0, 20);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RINGS; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(ringGeo, rMat);
      rMesh.visible = false;
      scene.add(rMesh);
      this.rings.push({
        mesh: rMesh,
        mat: rMat,
        active: false,
        life: 0,
        maxLife: 0.4,
        startScale: 0.5,
        endScale: 6,
      });
    }
    this.ringCursor = 0;
  }

  _spawn(x, y, z, vx, vy, vz, scale, life, colorHex, gravity = 14, spin = 6, shrink = true) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    this.active[i] = 1;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.baseScale[i] = scale;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.gravity[i] = gravity;
    this.rx[i] = Math.random() * 6.28;
    this.ry[i] = Math.random() * 6.28;
    this.spin[i] = spin;
    this.shrink[i] = shrink ? 1 : 0;

    this.tmpColor.setHex(colorHex);
    this.mesh.setColorAt(i, this.tmpColor);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  spawnRing(x, y, z, startScale, endScale, life, colorHex) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;
    r.active = true;
    r.life = life;
    r.maxLife = life;
    r.startScale = startScale;
    r.endScale = endScale;
    r.mesh.position.set(x, y, z);
    r.mesh.scale.setScalar(startScale);
    r.mat.color.setHex(colorHex);
    r.mat.opacity = 0.85;
    r.mesh.visible = true;
  }

  spawnSkidMark(x, y, z, heading, life = 4.6) {
    const i = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % MAX_SKIDS;
    this.skidActive[i] = 1;
    this.skidX[i] = x;
    this.skidY[i] = y;
    this.skidZ[i] = z;
    this.skidRotY[i] = heading;
    this.skidLife[i] = life;
    this.skidMaxLife[i] = life;

    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  spawnDriftSmoke(x, y, z, dirX, dirZ, tier) {
    const color =
      tier === 2
        ? (Math.random() > 0.35 ? 0xff9a1a : 0xffe047)
        : tier === 1
          ? (Math.random() > 0.35 ? 0x38f9ff : 0xbef8ff)
          : 0xf1f5f9;
    this._spawn(
      x + (Math.random() - 0.5) * 0.35,
      y + 0.12,
      z + (Math.random() - 0.5) * 0.35,
      -dirX * (2.6 + Math.random() * 2.4) + (Math.random() - 0.5) * 2.2,
      1.7 + Math.random() * 1.4,
      -dirZ * (2.6 + Math.random() * 2.4) + (Math.random() - 0.5) * 2.2,
      tier >= 1 ? 1.05 + Math.random() * 0.4 : 0.85 + Math.random() * 0.35,
      0.34 + Math.random() * 0.16,
      color,
      -2.2,
      2.5,
      true
    );
  }

  spawnExhaust(x, y, z, dirX, dirZ) {
    this._spawn(
      x + (Math.random() - 0.5) * 0.2,
      y,
      z + (Math.random() - 0.5) * 0.2,
      -dirX * 3.4 + (Math.random() - 0.5) * 1.1,
      1.6 + Math.random() * 1.1,
      -dirZ * 3.4 + (Math.random() - 0.5) * 1.1,
      0.62 + Math.random() * 0.26,
      0.34 + Math.random() * 0.14,
      0xe6edf6,
      -2.2,
      3,
      true
    );
  }

  spawnDriftSparks(x, y, z, dirX, dirZ, tier) {
    const color = tier === 2 ? 0xff9a00 : tier === 1 ? 0x22eeff : 0xffffff;
    const count = tier === 2 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      this._spawn(
        x + (Math.random() - 0.5) * 0.3,
        y,
        z + (Math.random() - 0.5) * 0.3,
        -dirX * (4 + Math.random() * 5) + (Math.random() - 0.5) * 4,
        2.5 + Math.random() * 4.5,
        -dirZ * (4 + Math.random() * 5) + (Math.random() - 0.5) * 4,
        tier >= 1 ? 0.55 : 0.38,
        0.22 + Math.random() * 0.12,
        color,
        16,
        12,
        true
      );
    }
  }

  spawnBoostFlames(x, y, z, dirX, dirZ, colorHex = 0x00ffaa) {
    this._spawn(
      x + (Math.random() - 0.5) * 0.3,
      y,
      z + (Math.random() - 0.5) * 0.3,
      -dirX * (10 + Math.random() * 6) + (Math.random() - 0.5) * 2.5,
      (Math.random() - 0.2) * 2.0,
      -dirZ * (10 + Math.random() * 6) + (Math.random() - 0.5) * 2.5,
      0.72 + Math.random() * 0.35,
      0.18 + Math.random() * 0.12,
      Math.random() > 0.35 ? colorHex : 0xfff3a1,
      -1,
      10,
      true
    );
  }

  spawnRocketTrail(x, y, z) {
    this._spawn(
      x + (Math.random() - 0.5) * 0.2,
      y + (Math.random() - 0.5) * 0.2,
      z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 1.6,
      0.8 + Math.random() * 1.2,
      (Math.random() - 0.5) * 1.6,
      0.65,
      0.28,
      Math.random() > 0.45 ? 0xff7b1c : 0xe5e7eb,
      -1.5,
      5,
      true
    );
  }

  spawnBoxShatter(x, y, z) {
    this.spawnRing(x, y - 0.6, z, 0.5, 4.4, 0.35, 0xffd147);
    const colors = [0xffca28, 0xff8c1a, 0xfff1a8, 0xffffff];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 4 + Math.random() * 9;
      this._spawn(
        x, y, z,
        Math.cos(ang) * spd,
        4 + Math.random() * 9,
        Math.sin(ang) * spd,
        0.7 + Math.random() * 0.45,
        0.48 + Math.random() * 0.25,
        colors[i % colors.length],
        18,
        12,
        true
      );
    }
  }

  spawnHitSparks(x, y, z, colorHex = 0xffdd33) {
    for (let i = 0; i < 9; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 10;
      this._spawn(
        x, y, z,
        Math.cos(ang) * spd,
        3 + Math.random() * 7,
        Math.sin(ang) * spd,
        0.48 + Math.random() * 0.25,
        0.24 + Math.random() * 0.16,
        i % 2 === 0 ? colorHex : 0xffffff,
        20,
        14,
        true
      );
    }
  }

  spawnCrateBreak(x, y, z, colorHex = 0xd98a3b) {
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 9;
      this._spawn(
        x + (Math.random() - 0.5) * 1.4,
        y + (Math.random() - 0.5) * 1.0,
        z + (Math.random() - 0.5) * 1.4,
        Math.cos(ang) * spd,
        4 + Math.random() * 9,
        Math.sin(ang) * spd,
        0.85 + Math.random() * 0.45,
        0.55 + Math.random() * 0.25,
        i % 3 === 0 ? 0xffffff : colorHex,
        24,
        10,
        true
      );
    }
  }

  spawnExplosion(x, y, z, accentColor = 0xff3855, big = true) {
    this.spawnRing(x, Math.max(0.15, y - 0.4), z, 0.8, big ? 9.5 : 5.8, big ? 0.48 : 0.34, 0xffaa22);
    const fireCount = big ? 22 : 12;
    for (let i = 0; i < fireCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * 1.2;
      const spd = 4 + Math.random() * (big ? 16 : 11);
      const col = i % 3 === 0 ? 0xffe033 : i % 3 === 1 ? 0xff5a1f : 0x3a3f4a;
      this._spawn(
        x, y, z,
        Math.cos(ang) * Math.cos(elev) * spd,
        4 + Math.random() * (big ? 12 : 8),
        Math.sin(ang) * Math.cos(elev) * spd,
        (big ? 1.35 : 0.9) + Math.random() * 0.65,
        0.45 + Math.random() * 0.4,
        col,
        col === 0x3a3f4a ? -2.5 : 14,
        8,
        true
      );
    }
    if (big) {
      // Kart debris / confetti pop
      const confetti = [accentColor, 0xffffff, 0xffca28, 0x00e5ff];
      for (let i = 0; i < 14; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 6 + Math.random() * 14;
        this._spawn(
          x, y + 0.5, z,
          Math.cos(ang) * spd,
          9 + Math.random() * 11,
          Math.sin(ang) * spd,
          0.65 + Math.random() * 0.3,
          0.85 + Math.random() * 0.4,
          confetti[i % confetti.length],
          18,
          14,
          false
        );
      }
    }
  }

  spawnConfetti(x, y, z, count = 8) {
    const colors = [0xff3855, 0xffca28, 0x36d956, 0x2488ff, 0xff38b8, 0x00e5ff];
    for (let i = 0; i < count; i++) {
      this._spawn(
        x + (Math.random() - 0.5) * 14,
        y + Math.random() * 4,
        z + (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 6,
        2 + Math.random() * 6,
        (Math.random() - 0.5) * 6,
        0.55 + Math.random() * 0.35,
        1.8 + Math.random() * 0.8,
        colors[Math.floor(Math.random() * colors.length)],
        6.5,
        11,
        false
      );
    }
  }

  update(dt) {
    let dirty = false;
    const dummy = this.dummy;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.active[i]) continue;
      dirty = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        dummy.scale.set(0, 0, 0);
        dummy.position.set(0, -100, 0);
        dummy.updateMatrix();
        this.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      this.vy[i] -= this.gravity[i] * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < 0.15) {
        this.py[i] = 0.15;
        this.vy[i] *= -0.35;
        this.vx[i] *= 0.8;
        this.vz[i] *= 0.8;
      }

      this.rx[i] += this.spin[i] * dt;
      this.ry[i] += this.spin[i] * 0.7 * dt;

      const t = this.life[i] / this.maxLife[i];
      const sc = this.shrink[i] ? this.baseScale[i] * Math.max(0.05, t) : this.baseScale[i] * Math.min(1, t * 3);
      dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      dummy.rotation.set(this.rx[i], this.ry[i], 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    // Fade & retire drift tire skid marks cleanly
    let skidDirty = false;
    for (let i = 0; i < MAX_SKIDS; i++) {
      if (!this.skidActive[i]) continue;
      this.skidLife[i] -= dt;
      if (this.skidLife[i] <= 0) {
        this.skidActive[i] = 0;
        dummy.scale.set(0, 0, 0);
        dummy.position.set(0, -100, 0);
        dummy.updateMatrix();
        this.skidMesh.setMatrixAt(i, dummy.matrix);
        skidDirty = true;
      } else if (this.skidLife[i] < 1.2) {
        const fade = Math.max(0.01, this.skidLife[i] / 1.2);
        dummy.position.set(this.skidX[i], this.skidY[i], this.skidZ[i]);
        dummy.rotation.set(0, this.skidRotY[i], 0);
        dummy.scale.set(fade, 1, fade);
        dummy.updateMatrix();
        this.skidMesh.setMatrixAt(i, dummy.matrix);
        skidDirty = true;
      }
    }
    if (skidDirty) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }

    // Update shockwave rings
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const eased = 1 - (1 - p) * (1 - p);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * eased);
      r.mat.opacity = 0.85 * (1 - p);
    }
  }

  clear() {
    this.dummy.scale.set(0, 0, 0);
    this.dummy.position.set(0, -100, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.active[i] = 0;
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidActive[i] = 0;
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
  }
}
