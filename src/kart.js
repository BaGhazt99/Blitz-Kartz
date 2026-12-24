// Stylized low-poly kart builder, customization toppers, and snappy arcade physics.

import * as THREE from 'three';
import { PHYSICS, RESPAWN_DELAY, SPAWN_INVULN_DURATION, WEAPONS } from './config.js';

// All toppers are attached directly as children of the driver's head sphere (center 0,0,0, radius R = 0.45)
// so every topper sits flush against the head curvature in both Garage preview and live gameplay.
const HEAD_RADIUS = 0.45;

function createHatMesh(hatId) {
  const grp = new THREE.Group();
  const R = HEAD_RADIUS;

  if (hatId === 'crown') {
    const gold = new THREE.MeshLambertMaterial({ color: 0xffca28, emissive: 0x5c3b00, emissiveIntensity: 0.25 });
    // Base ring sits snugly over the top cap of the sphere (at y=0.30, sphere radius is 0.335)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.33, 0.24, 10), gold);
    base.position.y = R * 0.86; // 0.387: bottom at 0.267, firmly seated on sphere dome!
    grp.add(base);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.28, 4), gold);
      spike.position.set(Math.sin(ang) * 0.31, R * 0.86 + 0.22, Math.cos(ang) * 0.31);
      grp.add(spike);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), new THREE.MeshBasicMaterial({ color: 0xff3855 }));
    gem.position.set(0, R * 0.86 + 0.02, 0.36);
    grp.add(gem);
  } else if (hatId === 'mohawk') {
    // Runs front-to-back along the kart's forward +Z axis, seated flush against the top head curve
    const baseMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const mat = new THREE.MeshLambertMaterial({ color: 0xff2b85, emissive: 0x45001e, emissiveIntensity: 0.22 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xffe033 });

    // Curved root strip flush along sagittal crest (YZ plane, front-to-back)
    const crest = new THREE.Mesh(new THREE.TorusGeometry(R - 0.02, 0.065, 6, 14, 1.65), baseMat);
    crest.rotation.y = Math.PI / 2;
    crest.rotation.z = Math.PI * 0.5 - 1.65 * 0.5 + 0.08;
    grp.add(crest);

    // 6 punk spikes fanning front-to-back along +Z (theta < 0 = back, theta > 0 = front)
    const spikeAngles = [-0.72, -0.44, -0.16, 0.12, 0.38, 0.62];
    spikeAngles.forEach((theta, idx) => {
      const h = idx === 2 || idx === 3 ? 0.54 : idx === 1 || idx === 4 ? 0.46 : 0.36;
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.115, h, 4), idx === 2 || idx === 3 ? tipMat : mat);
      // Embed cone base slightly inside head radius (R - 0.05) so zero gap is visible from any angle
      const rCenter = (R - 0.05) + h * 0.5;
      fin.position.set(0, Math.cos(theta) * rCenter, Math.sin(theta) * rCenter);
      fin.rotation.x = theta;
      grp.add(fin);
    });
  } else if (hatId === 'helmet') {
    // Full arcade racing helmet hugging the head sphere centered at (0,0,0)
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(R + 0.065, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.68),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    shell.position.y = 0.02;

    // Front-to-back racing stripe hugging the helmet dome in YZ plane
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.068, 0.055, 6, 16, Math.PI * 0.82),
      new THREE.MeshLambertMaterial({ color: 0xff3855 })
    );
    stripe.rotation.y = Math.PI / 2;
    stripe.rotation.z = Math.PI * 0.5 - Math.PI * 0.41;
    stripe.position.y = 0.02;

    // Curved tinted visor wrapping the front (+Z) over the eyes
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.08, R + 0.08, 0.21, 14, 1, true, -0.78, 1.56),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, side: THREE.DoubleSide })
    );
    visor.position.y = 0.02;
    grp.add(shell, stripe, visor);
  } else if (hatId === 'horns') {
    const hornMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(R * 0.86, 0.07, 8, 16),
      new THREE.MeshLambertMaterial({ color: 0xdc2626 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = R * 0.54; // 0.243: sits flush around upper forehead
    grp.add(band);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.54, 7), hornMat);
      horn.position.set(side * 0.42, R * 0.54 + 0.2, 0.06);
      horn.rotation.z = -side * 0.58;
      horn.rotation.x = 0.22;
      grp.add(horn);
    }
  }
  return grp;
}

export class Kart {
  constructor(id, name, colorHex, hatId, isPlayer, scene, shadowTex) {
    this.id = id;
    this.name = name;
    this.colorHex = colorHex;
    this.hatId = hatId || 'none';
    this.isPlayer = isPlayer;
    this.isRemote = false;
    this.level = 1;
    this.team = null; // null in FFA, 'red' | 'blue' in CTF
    this.carryingFlag = null; // null | 'red' | 'blue'
    this.netTarget = null;
    this.scene = scene;
    this.radius = PHYSICS.KART_RADIUS;

    // Physics state
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.rawKmh = 0;
    this.displayKmh = 0;
    this.heading = 0; // +Z when 0: forward = (sin(h), cos(h))
    this.steerAngle = 0;
    this.grounded = true;
    this.groundY = 0;

    // Drift & Boost state
    this.drifting = false;
    this.driftDir = 0;
    this.driftTime = 0;
    this.driftTier = 0; // 0, 1, 2
    this.boostTimer = 0;
    this.boostColor = 0x00ffaa;
    this.nitroTimer = 0;
    this.quickBoostCooldown = 0;
    this.hopSquash = 0;

    // Combat & Match Stats
    this.hp = PHYSICS.MAX_HP;
    this.maxHp = PHYSICS.MAX_HP;
    this.alive = true;
    this.respawnTimer = 0;
    this.invulnTimer = 0;
    this.shieldTimer = 0;
    this.hitFlashTimer = 0;
    this.koSpinVx = 0;
    this.koSpinVz = 0;
    this.ramCooldowns = new Map();
    this.bumpSoundCooldown = 0;

    this.weaponId = null;
    this.ammo = 0;
    this.fireCooldown = 0;
    this.rouletteTimer = 0;
    this.rouletteStepTimer = 0;
    this.rouletteIndex = 0;
    this.pendingWeaponId = null;
    this.barrelToggle = 0;

    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.score = 0;
    this.lastAttacker = null;
    this.lastDamageTime = 0;

    this.exhaustTimer = 0;
    this.sparkTimer = 0;
    this.kartLengthUnits = 3.8;
    this.metersPerUnit = 1.8 / this.kartLengthUnits;
    this.rawKmh = 0;
    this.displayKmh = 0;

    // 3D Hierarchy
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    this.paintMats = [];
    this.wheelMeshes = [];
    this.frontWheelPivots = [];
    this.hatAnchor = new THREE.Group();
    this.hatMesh = null;

    this._buildMesh();

    // Blob shadow kept in world space so it hugs ground cleanly even during jumps
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 4.4), shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadowMesh);

    this.scene.add(this.root);
    this.setAppearance(colorHex, hatId);
  }

  _makePaintMat(colorHex) {
    const mat = new THREE.MeshLambertMaterial({ color: colorHex });
    this.paintMats.push(mat);
    return mat;
  }

  _buildMesh() {
    const paintMat = this._makePaintMat(this.colorHex);
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
    const chromeMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });

    // Lower bumper base
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.36, 3.1), darkMat);
    base.position.set(0, 0.56, 0);
    this.bodyGroup.add(base);

    // Main chassis tub
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 2.2), paintMat);
    tub.position.set(0, 0.85, -0.15);
    this.bodyGroup.add(tub);

    // Tapered sporty nose cone
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 1.15), paintMat);
    nose.position.set(0, 0.76, 1.2);
    nose.rotation.x = 0.14;
    this.bodyGroup.add(nose);

    // Racing stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 2.85), trimMat);
    stripe.position.set(0, 1.07, 0.25);
    this.bodyGroup.add(stripe);

    // Side pods
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 1.65), paintMat);
      pod.position.set(side * 1.05, 0.72, -0.1);
      this.bodyGroup.add(pod);
    }

    // Rear engine block & dual exhaust pipes
    const engine = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.55, 0.72), chromeMat);
    engine.position.set(0, 1.15, -1.2);
    this.bodyGroup.add(engine);

    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.75, 8), darkMat);
      pipe.rotation.x = Math.PI / 2 - 0.3;
      pipe.position.set(side * 0.36, 1.32, -1.62);
      this.bodyGroup.add(pipe);
    }

    // Rear spoiler wing
    const wingStrutGeo = new THREE.BoxGeometry(0.12, 0.65, 0.22);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(wingStrutGeo, darkMat);
      strut.position.set(side * 0.62, 1.38, -1.48);
      this.bodyGroup.add(strut);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.58), paintMat);
    wing.position.set(0, 1.72, -1.52);
    wing.rotation.x = 0.18;
    this.bodyGroup.add(wing);

    // Headlights & Taillights
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff7b8 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a44 });
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.1), headMat);
      hl.position.set(side * 0.48, 0.76, 1.78);
      this.bodyGroup.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.1), tailMat);
      tl.position.set(side * 0.64, 0.86, -1.58);
      this.bodyGroup.add(tl);
    }

    // Chunky stylized wheels
    const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.46, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.49, 8);
    rimGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshLambertMaterial({ color: 0x161c26 });
    const rimMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });

    const wheelCoords = [
      { x: -1.16, y: 0.52, z: 0.96, front: true, scale: 0.95 },
      { x: 1.16, y: 0.52, z: 0.96, front: true, scale: 0.95 },
      { x: -1.24, y: 0.58, z: -0.96, front: false, scale: 1.14 },
      { x: 1.24, y: 0.58, z: -0.96, front: false, scale: 1.14 },
    ];
    for (const wc of wheelCoords) {
      const wheelGrp = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      wheelGrp.add(tire, rim);
      wheelGrp.scale.setScalar(wc.scale);

      if (wc.front) {
        const pivot = new THREE.Group();
        pivot.position.set(wc.x, wc.y, wc.z);
        pivot.add(wheelGrp);
        this.bodyGroup.add(pivot);
        this.frontWheelPivots.push(pivot);
      } else {
        wheelGrp.position.set(wc.x, wc.y, wc.z);
        this.bodyGroup.add(wheelGrp);
      }
      this.wheelMeshes.push(wheelGrp);
    }

    // Stylized driver
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.58), paintMat);
    torso.position.set(0, 1.38, -0.15);
    this.bodyGroup.add(torso);

    this.head = new THREE.Mesh(
      new THREE.SphereGeometry(HEAD_RADIUS, 14, 10),
      new THREE.MeshLambertMaterial({ color: 0xffd7b5 })
    );
    this.head.position.set(0, 2.02, -0.12);
    this.bodyGroup.add(this.head);

    // Driver goggles/eyes attached directly to head (front is +Z)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.07), eyeMat);
      eye.position.set(side * 0.15, 0.02, HEAD_RADIUS - 0.02);
      this.head.add(eye);
    }

    // Hat/topper anchor attached directly as child of head at exact sphere center (0,0,0)
    this.hatAnchor.position.set(0, 0, 0);
    this.head.add(this.hatAnchor);

    // CTF glowing team accent ring around kart base (hidden in FFA)
    this.teamRingMat = new THREE.MeshBasicMaterial({
      color: 0xff3855,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.teamRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.1, 24), this.teamRingMat);
    this.teamRing.rotation.x = -Math.PI / 2;
    this.teamRing.position.y = 0.12;
    this.teamRing.visible = false;
    this.root.add(this.teamRing);

    // Invincibility Shield bubble
    this.shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.55, 1),
      new THREE.MeshBasicMaterial({
        color: 0x38f9ff,
        wireframe: false,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    const shieldWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.58, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        wireframe: true,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    this.shieldMesh.add(shieldWire);
    this.shieldMesh.position.y = 1.35;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    // Measure actual physical length of the kart mesh in world units (excluding shield bubble)
    // and calibrate against a real 1.8m go-kart for accurate KM/H readout.
    const bbox = new THREE.Box3().setFromObject(this.bodyGroup);
    const measuredLen = bbox.max.z - bbox.min.z;
    if (Number.isFinite(measuredLen) && measuredLen > 1.0) {
      this.kartLengthUnits = measuredLen;
      this.metersPerUnit = 1.8 / this.kartLengthUnits;
    }
  }

  setAppearance(colorHex, hatId) {
    this.colorHex = colorHex;
    this.hatId = hatId || 'none';
    for (const mat of this.paintMats) {
      mat.color.set(colorHex);
    }
    if (this.hatMesh) {
      this.hatAnchor.remove(this.hatMesh);
      this.hatMesh.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
      this.hatMesh = null;
    }
    this.hatMesh = createHatMesh(this.hatId);
    this.hatAnchor.add(this.hatMesh);
  }

  setTeam(team) {
    this.team = team || null;
    if (this.team === 'red') {
      this.teamRingMat.color.setHex(0xff3855);
      this.teamRing.visible = true;
      this.setAppearance('#ff3855', this.hatId);
    } else if (this.team === 'blue') {
      this.teamRingMat.color.setHex(0x2488ff);
      this.teamRing.visible = true;
      this.setAppearance('#2488ff', this.hatId);
    } else {
      this.teamRing.visible = false;
    }
  }

  resetForMatch(spawn) {
    this.x = spawn.x;
    this.y = spawn.y || 0;
    this.z = spawn.z;
    this.heading = spawn.heading || 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.rawKmh = 0;
    this.displayKmh = 0;
    this.groundY = this.y;
    this.grounded = true;
    this.wasOnRamp = false;
    this.drifting = false;
    this.driftDir = 0;
    this.driftTime = 0;
    this.driftTier = 0;
    this.boostTimer = 0;
    this.nitroTimer = 0;
    this.quickBoostCooldown = 0;
    this.hopSquash = 0;

    this.hp = PHYSICS.MAX_HP;
    this.alive = true;
    this.respawnTimer = 0;
    this.invulnTimer = 0;
    this.shieldTimer = 0;
    this.hitFlashTimer = 0;
    this.weaponId = null;
    this.ammo = 0;
    this.fireCooldown = 0;
    this.rouletteTimer = 0;
    this.pendingWeaponId = null;
    this.carryingFlag = null;
    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.score = 0;
    this.lastAttacker = null;
    this.ramCooldowns.clear();

    this.bodyGroup.rotation.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);
    this.root.visible = true;
    this.shadowMesh.visible = true;
    this.shieldMesh.visible = false;
    this._setEmissive(0x000000, 0);
    this.updateVisuals(0.016, 0, this.groundY);
  }

  respawn(spawn) {
    this.x = spawn.x;
    this.y = spawn.y || 0;
    this.z = spawn.z;
    this.heading = spawn.heading || 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.rawKmh = 0;
    this.displayKmh = 0;
    this.grounded = true;
    this.groundY = this.y;
    this.wasOnRamp = false;
    this.drifting = false;
    this.driftDir = 0;
    this.driftTime = 0;
    this.driftTier = 0;
    this.boostTimer = 0;
    this.nitroTimer = 0;
    this.hp = PHYSICS.MAX_HP;
    this.alive = true;
    this.respawnTimer = 0;
    this.invulnTimer = SPAWN_INVULN_DURATION;
    this.shieldTimer = 0;
    this.hitFlashTimer = 0;
    this.carryingFlag = null;
    this.lastAttacker = null;
    this.bodyGroup.rotation.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);
    this.root.visible = true;
    this.shadowMesh.visible = true;
    this._setEmissive(0x000000, 0);
  }

  _setEmissive(hex, intensity) {
    for (const mat of this.paintMats) {
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = intensity;
    }
  }

  triggerBoost(duration, colorHex = 0x00ffaa, isNitro = false) {
    this.boostTimer = Math.max(this.boostTimer, duration);
    this.boostColor = colorHex;
    if (isNitro) {
      this.nitroTimer = Math.max(this.nitroTimer, duration);
    }
    this.speed = Math.max(this.speed + 8, PHYSICS.MAX_SPEED * 1.18);
  }

  takeDamage(amount, attacker, knockVec, callbacks) {
    if (!this.alive || this.invulnTimer > 0 || this.shieldTimer > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.14;
    if (attacker && attacker !== this) {
      this.lastAttacker = attacker;
      this.lastDamageTime = performance.now();
    }

    if (knockVec) {
      this.vx += knockVec.x;
      this.vz += knockVec.z;
      this.vy = Math.max(this.vy, knockVec.y || 0);
      if ((knockVec.y || 0) > 2) this.grounded = false;
    }

    if (this.hp <= 0) {
      this.alive = false;
      this.respawnTimer = RESPAWN_DELAY;
      this.drifting = false;
      this.driftTier = 0;
      this.weaponId = null;
      this.ammo = 0;
      this.rouletteTimer = 0;
      this.deaths += 1;
      this.streak = 0;
      this.vy = 18.5;
      this.vx = (knockVec?.x || 0) * 1.2 + (Math.random() - 0.5) * 12;
      this.vz = (knockVec?.z || 0) * 1.2 + (Math.random() - 0.5) * 12;
      this.koSpinVx = (Math.random() - 0.5) * 12;
      this.koSpinVz = (Math.random() - 0.5) * 12;
      this.grounded = false;
      callbacks?.onKO?.(this, attacker);
    } else {
      callbacks?.onHit?.(this, attacker, amount);
    }
    return true;
  }

  update(dt, input, arena, particles, audio, callbacks) {
    if (this.bumpSoundCooldown > 0) this.bumpSoundCooldown -= dt;
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.quickBoostCooldown > 0) this.quickBoostCooldown -= dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.shieldTimer > 0) this.shieldTimer -= dt;
    if (this.boostTimer > 0) this.boostTimer -= dt;
    if (this.nitroTimer > 0) this.nitroTimer -= dt;

    // Decay ram cooldowns
    for (const [id, cd] of this.ramCooldowns.entries()) {
      if (cd - dt <= 0) this.ramCooldowns.delete(id);
      else this.ramCooldowns.set(id, cd - dt);
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this._setEmissive(0xff1e2d, 0.85);
    } else {
      this._setEmissive(0x000000, 0);
    }

    // Dead / exploding tumble phase
    if (!this.alive) {
      this.rawKmh = 0;
      this.displayKmh = 0;
      this.respawnTimer -= dt;
      this.vy -= PHYSICS.GRAVITY * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      if (this.y < 0.8) {
        this.y = 0.8;
        this.vy = Math.abs(this.vy) * 0.45;
        this.vx *= 0.8;
        this.vz *= 0.8;
      }
      this.bodyGroup.rotation.x += this.koSpinVx * dt;
      this.bodyGroup.rotation.z += this.koSpinVz * dt;
      this.root.position.set(this.x, this.y, this.z);
      this.shadowMesh.visible = false;
      this.shieldMesh.visible = false;
      if (this.respawnTimer <= 0) {
        callbacks?.onRespawnRequest?.(this);
      }
      return;
    }

    // Sample terrain surface beneath kart
    const surf = arena.sampleSurface(this.x, this.z, this.y, PHYSICS.STEP_UP_MAX, this.wasOnRamp);
    this.groundY = surf.groundY;

    // Hit boost pad
    if (surf.onBoostPad && this.y < surf.groundY + 0.9 && this.boostTimer < PHYSICS.PAD_BOOST_DURATION * 0.7) {
      this.triggerBoost(PHYSICS.PAD_BOOST_DURATION, 0x00e5ff, false);
      if (this.isPlayer) audio?.playBoost();
    }

    // Throttle & Speed Limits
    const throttle = input.throttle || 0;
    const steer = input.steer || 0;
    const isBoosting = this.boostTimer > 0 || this.nitroTimer > 0;
    const shieldMult = this.shieldTimer > 0 ? (WEAPONS.shield.speedMult || 1.12) : 1.0;
    const maxSpd = this.nitroTimer > 0
      ? PHYSICS.NITRO_MAX_SPEED
      : this.boostTimer > 0
        ? PHYSICS.BOOST_MAX_SPEED
        : PHYSICS.MAX_SPEED * shieldMult;

    if (throttle > 0.05) {
      this.speed += PHYSICS.ACCEL * (isBoosting ? 1.55 : 1.0) * throttle * dt;
    } else if (throttle < -0.05) {
      if (this.speed > 1) this.speed += PHYSICS.BRAKE_DECEL * throttle * dt;
      else this.speed += PHYSICS.ACCEL * 0.65 * throttle * dt;
    } else {
      const decel = PHYSICS.COAST_DECEL * dt;
      if (Math.abs(this.speed) <= decel) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * decel;
    }
    this.speed = Math.max(-PHYSICS.MAX_REVERSE, Math.min(maxSpd, this.speed));

    // Hop & Drift mechanic
    if (input.driftJustPressed && this.grounded) {
      this.vy = PHYSICS.HOP_IMPULSE;
      this.grounded = false;
      this.hopSquash = 0.22;
    }

    if (input.drift && this.speed > PHYSICS.DRIFT_MIN_SPEED && this.y <= surf.groundY + 1.1) {
      if (!this.drifting && Math.abs(steer) > 0.12) {
        this.drifting = true;
        this.driftDir = Math.sign(steer);
        this.driftTime = 0;
        this.driftTier = 0;
      }
      if (this.drifting) {
        this.driftTime += dt;
        if (this.driftTime >= PHYSICS.DRIFT_TIER2_TIME) this.driftTier = 2;
        else if (this.driftTime >= PHYSICS.DRIFT_TIER1_TIME) this.driftTier = 1;
      }
    } else {
      if (this.drifting) {
        // Release mini-turbo!
        if (this.driftTier === 2) {
          this.triggerBoost(1.35, 0xff9a00, false);
          if (this.isPlayer) audio?.playBoost();
        } else if (this.driftTier === 1) {
          this.triggerBoost(0.75, 0x22eeff, false);
          if (this.isPlayer) audio?.playBoost();
        }
        this.drifting = false;
        this.driftDir = 0;
        this.driftTime = 0;
        this.driftTier = 0;
      }
    }

    // Steering response
    const speedFactor = Math.min(1, Math.abs(this.speed) / 7.5);
    const revSign = this.speed >= -0.5 ? 1 : -1;
    let turnInput = steer;
    if (this.drifting) {
      // Lock drift direction; player steer widens or tightens the arc
      turnInput = this.driftDir * 0.72 + steer * 0.62;
      this.heading += turnInput * PHYSICS.DRIFT_TURN_RATE * speedFactor * dt;
    } else {
      this.heading += turnInput * PHYSICS.TURN_RATE * speedFactor * revSign * dt;
    }
    this.steerAngle += (steer * 0.42 - this.steerAngle) * Math.min(1, dt * 12);

    // Blend velocity smoothly toward heading (slightly looser slide during drift)
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const grip = this.drifting ? 4.2 : this.grounded ? 10.5 : 3.2;
    const blend = Math.min(1, grip * dt);
    this.vx += (fx * this.speed - this.vx) * blend;
    this.vz += (fz * this.speed - this.vz) * blend;

    // Velocity-adaptive substepping (max ~0.65 units per substep) prevents tunneling at Nitro speed
    // while ALWAYS hard-clamping closed ramp walls BEFORE vertical surface snapping.
    const frameStartX = this.x;
    const frameStartZ = this.z;
    const stepTravel = Math.hypot(this.vx, this.vz) * dt;
    const steps = Math.min(4, Math.max(dt > 0.025 ? 2 : 1, Math.ceil(stepTravel / 0.65)));
    const sdt = dt / steps;
    let newSurf = surf;
    for (let st = 0; st < steps; st++) {
      const prevX = this.x;
      const prevY = this.y;
      const prevZ = this.z;
      const curSurf = st === 0 ? surf : arena.sampleSurface(this.x, this.z, this.y, PHYSICS.STEP_UP_MAX, this.wasOnRamp);

      // 1. Horizontal move
      this.x += this.vx * sdt;
      this.z += this.vz * sdt;

      // 2. Hard-clamp closed ramp walls, under-ramp ejection, solid walls, and crates BEFORE snapping vertically
      arena.resolveKartCollisions(this, particles, audio, prevX, prevY, prevZ);

      // 3. Vertical move
      this.vy -= PHYSICS.GRAVITY * sdt;
      this.y += this.vy * sdt;

      // 4. Sample surface respecting STEP_UP_MAX (forgiving seam handoff when already on a ramp)
      newSurf = arena.sampleSurface(this.x, this.z, Math.max(prevY, this.y), PHYSICS.STEP_UP_MAX, this.wasOnRamp || curSurf.onRamp);
      this.groundY = newSurf.groundY;

      if (this.y <= newSurf.groundY + 0.05) {
        if (curSurf.isJumpLip && !newSurf.onRamp && this.speed > 18) {
          this.vy = Math.max(10.5, this.speed * 0.34);
          this.grounded = false;
        } else {
          this.y = newSurf.groundY;
          this.vy = 0;
          this.grounded = true;
        }
      } else if (this.y > newSurf.groundY + 0.35) {
        this.grounded = false;
      }
      this.wasOnRamp = Boolean(newSurf.onRamp);
    }

    // Calibrated ground speed from actual horizontal displacement relative to 1.8m kart length
    const horizDisp = Math.hypot(this.x - frameStartX, this.z - frameStartZ);
    const maxPlausible = PHYSICS.NITRO_MAX_SPEED * dt * 2.5;
    if (dt > 0.0001 && horizDisp <= maxPlausible) {
      this.rawKmh = (horizDisp / dt) * this.metersPerUnit * 3.6;
    } else if (dt > 0.0001) {
      this.rawKmh = 0;
    }
    const smoothAlpha = 1 - Math.exp(-dt * 14);
    this.displayKmh += (this.rawKmh - this.displayKmh) * smoothAlpha;
    if (this.rawKmh < 0.8 && this.displayKmh < 1.6) {
      this.displayKmh = 0;
    }

    // Exhaust / Drift Sparks / Boost Flame particles
    const rx = this.x - fx * 1.75;
    const rz = this.z - fz * 1.75;
    this.exhaustTimer -= dt;
    this.sparkTimer -= dt;

    if (isBoosting && this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.032;
      particles.spawnBoostFlames(rx, this.y + 1.15, rz, fx, fz, this.nitroTimer > 0 ? 0x00ff88 : this.boostColor);
    } else if (Math.abs(this.speed) > 10 && this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.095;
      particles.spawnExhaust(rx, this.y + 1.1, rz, fx, fz);
    }

    if (this.drifting && this.grounded && this.sparkTimer <= 0) {
      this.sparkTimer = 0.038;
      const rightX = Math.cos(this.heading);
      const rightZ = -Math.sin(this.heading);
      particles.spawnDriftSparks(
        rx + rightX * 1.1, this.y + 0.3, rz + rightZ * 1.1,
        fx, fz, this.driftTier
      );
      particles.spawnDriftSparks(
        rx - rightX * 1.1, this.y + 0.3, rz - rightZ * 1.1,
        fx, fz, this.driftTier
      );
    }

    // Mystery Item Box pickup check (disabled while carrying an enemy flag in CTF!)
    if (!this.weaponId && this.rouletteTimer <= 0 && !this.carryingFlag) {
      for (const box of arena.itemBoxes) {
        if (!box.active) continue;
        if (Math.abs(this.y - box.y) > 2.6) continue;
        const dx = this.x - box.x;
        const dz = this.z - box.z;
        if (dx * dx + dz * dz < 6.2) {
          arena.collectItemBox(box, particles, audio, this.isPlayer);
          callbacks?.onBoxCollect?.(this, box);
          break;
        }
      }
    }

    this.updateVisuals(dt, steer, newSurf.groundY, newSurf);
  }

  // Stores incoming networked state snapshot for smooth client-side interpolation
  setNetTarget(data) {
    if (!data) return;
    if (!this.netTarget) {
      this.netTarget = { ...data };
      this.x = data.x ?? this.x;
      this.y = data.y ?? this.y;
      this.z = data.z ?? this.z;
      this.heading = data.heading ?? this.heading;
    } else {
      const dist = Math.hypot((data.x ?? this.x) - this.x, (data.z ?? this.z) - this.z);
      if (dist > 18 || (this.alive && data.alive === false) || (!this.alive && data.alive === true)) {
        this.x = data.x ?? this.x;
        this.y = data.y ?? this.y;
        this.z = data.z ?? this.z;
        this.heading = data.heading ?? this.heading;
      }
      Object.assign(this.netTarget, data);
    }

    this.vx = data.vx ?? this.vx;
    this.vy = data.vy ?? this.vy;
    this.vz = data.vz ?? this.vz;
    this.speed = data.speed ?? this.speed;
    this.drifting = Boolean(data.drifting);
    this.driftTier = data.driftTier ?? 0;
    this.hp = data.hp ?? this.hp;
    this.alive = data.alive !== false;
    this.weaponId = data.weaponId || null;
    this.ammo = data.ammo ?? 0;
    this.shieldTimer = data.shieldTimer ?? 0;
    this.invulnTimer = data.invulnTimer ?? 0;
    this.boostTimer = data.boostTimer ?? 0;
    this.nitroTimer = data.nitroTimer ?? 0;
    this.kills = data.kills ?? this.kills;
    this.deaths = data.deaths ?? this.deaths;
    this.streak = data.streak ?? this.streak;
    this.bestStreak = data.bestStreak ?? this.bestStreak;
    this.score = data.score ?? this.score;
    if (data.level != null) this.level = data.level;
  }

  // Smoothly interpolates remote players / non-host bots at 60 FPS with particle feedback
  updateRemote(dt, arena, particles) {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this._setEmissive(0xff1e2d, 0.85);
    } else {
      this._setEmissive(0x000000, 0);
    }

    if (!this.netTarget) {
      this.updateVisuals(dt, 0, this.groundY);
      return;
    }

    // Gentle dead-reckoning extrapolation between RTDB ticks
    this.netTarget.x += (this.vx || 0) * dt * 0.45;
    this.netTarget.z += (this.vz || 0) * dt * 0.45;

    const posAlpha = 1 - Math.exp(-14 * dt);
    this.x += (this.netTarget.x - this.x) * posAlpha;
    this.y += (this.netTarget.y - this.y) * posAlpha;
    this.z += (this.netTarget.z - this.z) * posAlpha;

    let diff = (this.netTarget.heading ?? this.heading) - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.heading += diff * (1 - Math.exp(-15 * dt));

    if (!this.alive) {
      this.bodyGroup.rotation.x += 8 * dt;
      this.bodyGroup.rotation.z += 6 * dt;
      this.root.position.set(this.x, this.y, this.z);
      this.shadowMesh.visible = false;
      this.shieldMesh.visible = false;
      return;
    }

    const surf = arena.sampleSurface(this.x, this.z, this.y, PHYSICS.STEP_UP_MAX);
    this.groundY = surf.groundY;
    this.grounded = this.y <= surf.groundY + 0.35;

    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = this.x - fx * 1.75;
    const rz = this.z - fz * 1.75;
    this.exhaustTimer -= dt;
    this.sparkTimer -= dt;
    const isBoosting = this.boostTimer > 0 || this.nitroTimer > 0;

    if (isBoosting && this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.04;
      particles?.spawnBoostFlames(rx, this.y + 1.15, rz, fx, fz, this.nitroTimer > 0 ? 0x00ff88 : 0x00e5ff);
    } else if (Math.abs(this.speed) > 10 && this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.11;
      particles?.spawnExhaust(rx, this.y + 1.1, rz, fx, fz);
    }
    if (this.drifting && this.grounded && this.sparkTimer <= 0) {
      this.sparkTimer = 0.045;
      particles?.spawnDriftSparks(rx, this.y + 0.3, rz, fx, fz, this.driftTier);
    }

    this.updateVisuals(dt, this.netTarget.steer || 0, surf.groundY, surf);
  }

  updateVisuals(dt, steer = 0, groundY = 0, surf = null) {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.heading;

    // Auto-uprighting + fun tilt/lean on slopes, turns, and drift kick
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    let targetPitch = 0;
    if (surf && this.grounded && (surf.slopeX !== 0 || surf.slopeZ !== 0)) {
      const slopeAlong = surf.slopeX * fx + surf.slopeZ * fz;
      targetPitch = -Math.atan(slopeAlong);
    }
    const targetRoll = -steer * Math.min(1, Math.abs(this.speed) / 25) * 0.14;
    const driftYawKick = this.drifting ? this.driftDir * 0.34 : 0;

    const damp = Math.min(1, dt * 11);
    this.bodyGroup.rotation.x += (targetPitch - this.bodyGroup.rotation.x) * damp;
    this.bodyGroup.rotation.z += (targetRoll - this.bodyGroup.rotation.z) * damp;
    this.bodyGroup.rotation.y += (driftYawKick - this.bodyGroup.rotation.y) * damp;

    // Hop squash & stretch
    if (this.hopSquash > 0) {
      this.hopSquash = Math.max(0, this.hopSquash - dt * 1.4);
      const s = Math.sin(this.hopSquash * Math.PI * 4) * 0.12;
      this.bodyGroup.scale.set(1 - s * 0.6, 1 + s, 1 - s * 0.6);
    } else {
      this.bodyGroup.scale.set(1, 1, 1);
    }

    // Spin wheels & turn front wheels
    const wheelSpin = (this.speed * dt) / 0.52;
    for (const w of this.wheelMeshes) w.rotation.x += wheelSpin;
    for (const p of this.frontWheelPivots) p.rotation.y = this.steerAngle;

    // Invincibility shield visual
    this.shieldMesh.visible = this.shieldTimer > 0;
    if (this.shieldMesh.visible) {
      this.shieldMesh.rotation.y += dt * 2.4;
      const pulse = 0.96 + Math.sin(performance.now() * 0.012) * 0.06;
      this.shieldMesh.scale.setScalar(pulse);
    }

    // Spawn invulnerability blink
    if (this.invulnTimer > 0 && this.alive) {
      this.root.visible = Math.floor(this.invulnTimer * 14) % 2 === 0;
    } else {
      this.root.visible = true;
    }

    // Blob shadow hugs surface below kart and shrinks slightly during jumps
    const airHeight = Math.max(0, this.y - groundY);
    this.shadowMesh.visible = this.alive;
    this.shadowMesh.position.set(this.x, groundY + 0.05, this.z);
    this.shadowMesh.rotation.z = -this.heading;
    const sc = Math.max(0.45, 1 - airHeight * 0.08);
    this.shadowMesh.scale.setScalar(sc);
    this.shadowMesh.material.opacity = Math.max(0.18, 0.78 - airHeight * 0.09);
  }
}

export function resolveKartPair(a, b, particles, audio, callbacks) {
  if (!a.alive || !b.alive) return;
  if (Math.abs(a.y - b.y) > 2.2) return;

  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist || distSq < 0.0001) return;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = (minDist - dist) * 0.52;

  a.x -= nx * overlap;
  a.z -= nz * overlap;
  b.x += nx * overlap;
  b.z += nz * overlap;

  // Elastic arcade knockback
  const push = 9.5;
  a.vx -= nx * push;
  a.vz -= nz * push;
  b.vx += nx * push;
  b.vz += nz * push;

  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5 + 1.0;
  const mz = (a.z + b.z) * 0.5;
  particles?.spawnHitSparks(mx, my, mz, 0xffffff);
  if (a.isPlayer || b.isPlayer) audio?.playBump();

  // Shield or Nitro ram damage (friendly fire disabled in CTF; uses WEAPONS config as single source of truth)
  const checkRam = (attacker, victim, dirSign) => {
    if (attacker.team && victim.team && attacker.team === victim.team) return;
    if (attacker.ramCooldowns.has(victim.id)) return;
    if (attacker.shieldTimer > 0) {
      attacker.ramCooldowns.set(victim.id, WEAPONS.shield.ramCooldown || 1.1);
      const knock = { x: nx * dirSign * 15, y: 7, z: nz * dirSign * 15 };
      if (victim.isRemote && callbacks?.onRemoteDamage) {
        if (!attacker.isRemote) callbacks.onRemoteDamage(victim, attacker, WEAPONS.shield.ramDmg, knock, 'SHIELD');
      } else if (!victim.isRemote) {
        victim.takeDamage(WEAPONS.shield.ramDmg, attacker, knock, callbacks);
      }
    } else if (attacker.nitroTimer > 0 && attacker.speed > victim.speed + 4) {
      attacker.ramCooldowns.set(victim.id, 0.75);
      const knock = { x: nx * dirSign * 18, y: 8, z: nz * dirSign * 18 };
      if (victim.isRemote && callbacks?.onRemoteDamage) {
        if (!attacker.isRemote) callbacks.onRemoteDamage(victim, attacker, WEAPONS.nitro.ramDmg, knock, 'NITRO');
      } else if (!victim.isRemote) {
        victim.takeDamage(WEAPONS.nitro.ramDmg, attacker, knock, callbacks);
      }
    }
  };
  checkRam(a, b, 1);
  checkRam(b, a, -1);
}
