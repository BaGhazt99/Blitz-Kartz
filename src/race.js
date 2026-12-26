// Dedicated 3-Lap Grand Prix Racing Circuit geometry, spline collision, checkpoint
// progression, lap/position tracking, and live race standings (Solo + Multiplayer).

import * as THREE from 'three';
import { ITEM_BOX_RESPAWN, RACE_LAPS } from './config.js';
import { createCheckeredTexture } from './materials.js';

const TRACK_SAMPLES = 104;
const TRACK_HALF_WIDTH = 11.5; // 23 units wide — spacious for 7-8 karts battling & drifting!
const CURB_WIDTH = 1.65;
const WALL_HEIGHT = 2.55;
const CHECKPOINT_COUNT = 8; // 0 = Start/Finish, 1..7 = ordered track checkpoints

function createClosedTrackData() {
  const controlPts = [
    new THREE.Vector3(72, 0, 0),    // s=0: Checkered Start/Finish Arch (dead straight heading -Z)
    new THREE.Vector3(72, 0, -38),  // Fast straightaway exit
    new THREE.Vector3(50, 0, -82),  // Turn 1: Wide Banked NE corner
    new THREE.Vector3(-2, 0, -92),  // North Power Straight
    new THREE.Vector3(-56, 0, -78), // Turn 2: High-Speed NW Sweep
    new THREE.Vector3(-78, 0, -30), // West Chicane Entry
    new THREE.Vector3(-52, 0, 6),   // Turn 3: Sweeping Inner S-Bend Apex (drift zone!)
    new THREE.Vector3(-78, 0, 42),  // Turn 4: Outer SW Sweep
    new THREE.Vector3(-46, 0, 84),  // Turn 5: Wide Banked South Bowl
    new THREE.Vector3(12, 0, 88),   // South Power Backstretch
    new THREE.Vector3(60, 0, 70),   // Turn 6: Final Banked Corner
    new THREE.Vector3(72, 0, 38),   // Straight entry holding the 8-kart starting grid dead straight
  ];

  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'centripetal', 0.5);
  const rawPts = curve.getSpacedPoints(TRACK_SAMPLES); // length TRACK_SAMPLES + 1, last === first

  const samples = [];
  let totalLength = 0;

  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const p = rawPts[i];
    const pPrev = rawPts[(i - 1 + TRACK_SAMPLES) % TRACK_SAMPLES];
    const pNext = rawPts[(i + 1) % TRACK_SAMPLES];
    const segLen = Math.hypot(pNext.x - p.x, pNext.z - p.z);

    const txRaw = pNext.x - pPrev.x;
    const tzRaw = pNext.z - pPrev.z;
    const tLen = Math.hypot(txRaw, tzRaw) || 1;
    const tx = txRaw / tLen;
    const tz = tzRaw / tLen;
    // Driver's right-hand vector in XZ plane (+X right when heading -Z)
    const rx = -tz;
    const rz = tx;

    samples.push({
      idx: i,
      x: p.x,
      z: p.z,
      tx,
      tz,
      rx,
      rz,
      s: totalLength,
      segLen,
      rawCurv: 0,
      bank: 0,
    });
    totalLength += segLen;
  }

  // Compute signed curvature & smooth banking (outer edge lifts up smoothly on turns; flat on straights)
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const prev = samples[(i - 1 + TRACK_SAMPLES) % TRACK_SAMPLES];
    const next = samples[(i + 1) % TRACK_SAMPLES];
    const cur = samples[i];
    const dtx = next.tx - prev.tx;
    const dtz = next.tz - prev.tz;
    // Negative turnDot => left turn (outer = +rx), Positive turnDot => right turn (outer = -rx)
    const turnDot = dtx * cur.rx + dtz * cur.rz;
    cur.rawCurv = turnDot;
  }

  // Smooth over a 7-sample Gaussian-like window so bank transitions are buttery smooth
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    let sum = 0;
    let wSum = 0;
    for (let k = -3; k <= 3; k++) {
      const w = 4 - Math.abs(k);
      const s = samples[(i + k + TRACK_SAMPLES) % TRACK_SAMPLES];
      sum += s.rawCurv * w;
      wSum += w;
    }
    const smoothTurn = sum / wSum;
    // Keep the Start/Finish straight (around s=0 / grid) completely flat
    const distFromStart = Math.min(samples[i].s, totalLength - samples[i].s);
    const flatFade = Math.max(0, Math.min(1, (distFromStart - 26) / 18));
    samples[i].bank = Math.max(-0.105, Math.min(0.105, -smoothTurn * 0.62)) * flatFade;
  }

  // Helper: evaluate exact track frame at any arc distance s in [0, totalLength)
  function sampleAtS(rawS) {
    const s = ((rawS % totalLength) + totalLength) % totalLength;
    // Binary search on monotonically increasing samples[i].s
    let lo = 0;
    let hi = TRACK_SAMPLES - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].s <= s) lo = mid;
      else hi = mid - 1;
    }
    const a = samples[lo];
    const b = samples[(lo + 1) % TRACK_SAMPLES];
    const span = a.segLen || 1;
    const f = Math.max(0, Math.min(1, (s - a.s) / span));
    const x = a.x + (b.x - a.x) * f;
    const z = a.z + (b.z - a.z) * f;
    const txRaw = a.tx + (b.tx - a.tx) * f;
    const tzRaw = a.tz + (b.tz - a.tz) * f;
    const tLen = Math.hypot(txRaw, tzRaw) || 1;
    const tx = txRaw / tLen;
    const tz = tzRaw / tLen;
    const rx = -tz;
    const rz = tx;
    const bank = a.bank + (b.bank - a.bank) * f;
    return { x, z, tx, tz, rx, rz, bank, s, heading: Math.atan2(tx, tz) };
  }

  function surfaceYAt(bank, lat) {
    // Always >= 0, smooth across bank=0, lifts outer edge of every turn!
    const clampedLat = Math.max(-TRACK_HALF_WIDTH - CURB_WIDTH, Math.min(TRACK_HALF_WIDTH + CURB_WIDTH, lat));
    return clampedLat * bank + Math.abs(bank) * TRACK_HALF_WIDTH;
  }

  // Ordered checkpoint gates: 0 = Start/Finish (s=0), 1..7 evenly around the circuit
  const checkpoints = [];
  for (let i = 0; i < CHECKPOINT_COUNT; i++) {
    const cpS = (i / CHECKPOINT_COUNT) * totalLength;
    const frame = sampleAtS(cpS);
    checkpoints.push({ index: i, s: cpS, ...frame });
  }

  // Staggered 2-wide F1 starting grid right behind Start/Finish arch (8 slots)
  const gridSpawns = [];
  for (let slot = 0; slot < 8; slot++) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const sPos = totalLength - (6.8 + row * 6.8);
    const frame = sampleAtS(sPos);
    const lat = side * 3.6;
    gridSpawns.push({
      x: frame.x + frame.rx * lat,
      z: frame.z + frame.rz * lat,
      y: surfaceYAt(frame.bank, lat),
      heading: frame.heading,
      s: sPos,
      lat,
    });
  }

  // 6 strategic track boost pad placements along straightaways & banked corner exits
  const boostPadSpecs = [
    { frac: 0.08, lat: 0 },
    { frac: 0.23, lat: 2.2 },
    { frac: 0.39, lat: -2.0 },
    { frac: 0.57, lat: 0 },
    { frac: 0.74, lat: 2.4 },
    { frac: 0.89, lat: -1.8 },
  ].map((b) => {
    const frame = sampleAtS(b.frac * totalLength);
    const x = frame.x + frame.rx * b.lat;
    const z = frame.z + frame.rz * b.lat;
    const y = surfaceYAt(frame.bank, b.lat);
    return {
      x,
      z,
      y,
      s: frame.s,
      lat: b.lat,
      dirX: frame.tx,
      dirZ: frame.tz,
      heading: frame.heading,
      bank: frame.bank,
      radius: 4.4,
    };
  });

  // 4 iconic 3-across Mario Kart Mystery Item Box rows (12 boxes total)
  const itemBoxSpecs = [];
  const boxFracs = [0.15, 0.34, 0.64, 0.83];
  for (const frac of boxFracs) {
    const frame = sampleAtS(frac * totalLength);
    for (const lat of [-5.4, 0, 5.4]) {
      itemBoxSpecs.push({
        x: frame.x + frame.rx * lat,
        z: frame.z + frame.rz * lat,
        y: surfaceYAt(frame.bank, lat),
        s: frame.s,
        lat,
      });
    }
  }

  return {
    samples,
    totalLength,
    halfWidth: TRACK_HALF_WIDTH,
    curbWidth: CURB_WIDTH,
    wallHeight: WALL_HEIGHT,
    checkpoints,
    gridSpawns,
    boostPadSpecs,
    itemBoxSpecs,
    sampleAtS,
    surfaceYAt,
  };
}

// Builds a continuous strip BufferGeometry from closed track cross-section pairs
function createClosedRibbonGeometry(samples, getLeftPoint, getRightPoint, uRepeatPerUnit, vMin = 0, vMax = 1) {
  const N = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= N; i++) {
    const sObj = samples[i % N];
    const dist = i === N ? (samples[N - 1].s + samples[N - 1].segLen) : sObj.s;
    const lp = getLeftPoint(sObj);
    const rp = getRightPoint(sObj);
    positions.push(lp[0], lp[1], lp[2], rp[0], rp[1], rp[2]);
    const u = dist * uRepeatPerUnit;
    uvs.push(vMin, u, vMax, u);
  }

  for (let i = 0; i < N; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class RaceTrack {
  constructor() {
    this.data = createClosedTrackData();
    this.countdownLights = []; // 3 arch traffic light meshes updated during 3-2-1-GO!
    this.checkpointRings = [];
  }

  // Finds exact closest point on the closed track polyline (fast ~104-segment query)
  projectPoint(x, z) {
    const samples = this.data.samples;
    const N = samples.length;
    let bestDistSq = Infinity;
    let bestIdx = 0;
    let bestT = 0;
    let bestCx = 0;
    let bestCz = 0;

    for (let i = 0; i < N; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % N];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq));
      const cx = a.x + abx * t;
      const cz = a.z + abz * t;
      const dx = x - cx;
      const dz = z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
        bestT = t;
        bestCx = cx;
        bestCz = cz;
      }
    }

    const a = samples[bestIdx];
    const b = samples[(bestIdx + 1) % N];
    const txRaw = a.tx + (b.tx - a.tx) * bestT;
    const tzRaw = a.tz + (b.tz - a.tz) * bestT;
    const tLen = Math.hypot(txRaw, tzRaw) || 1;
    const tx = txRaw / tLen;
    const tz = tzRaw / tLen;
    const rx = -tz;
    const rz = tx;
    const bank = a.bank + (b.bank - a.bank) * bestT;
    const s = (a.s + a.segLen * bestT) % this.data.totalLength;
    const lat = (x - bestCx) * rx + (z - bestCz) * rz;
    const surfaceY = this.data.surfaceYAt(bank, lat);

    return {
      cx: bestCx,
      cz: bestCz,
      s,
      lat,
      dist: Math.sqrt(bestDistSq),
      tx,
      tz,
      rx,
      rz,
      bank,
      surfaceY,
      heading: Math.atan2(tx, tz),
    };
  }

  sampleSurface(x, z) {
    const p = this.projectPoint(x, z);
    let onBoostPad = false;
    let boostDirX = 0;
    let boostDirZ = 0;
    for (const pad of this.data.boostPadSpecs) {
      if (Math.hypot(x - pad.x, z - pad.z) <= pad.radius) {
        onBoostPad = true;
        boostDirX = pad.dirX;
        boostDirZ = pad.dirZ;
        break;
      }
    }
    return {
      groundY: p.surfaceY,
      onRamp: Math.abs(p.bank) > 0.015,
      onBridge: false,
      slopeX: p.rx * p.bank,
      slopeZ: p.rz * p.bank,
      onBoostPad,
      boostDirX,
      boostDirZ,
      isJumpLip: false,
    };
  }

  resolveKartCollisions(kart, audio, clampVelFn) {
    const p = this.projectPoint(kart.x, kart.z);
    const maxLat = this.data.halfWidth - kart.radius;
    if (Math.abs(p.lat) > maxLat) {
      const sign = Math.sign(p.lat) || 1;
      const clampedLat = sign * maxLat;
      kart.x = p.cx + p.rx * clampedLat;
      kart.z = p.cz + p.rz * clampedLat;
      // Inward normal pointing back toward centerline
      const nx = -sign * p.rx;
      const nz = -sign * p.rz;
      clampVelFn(kart, nx, nz);
      if (kart.isPlayer && Math.abs(kart.speed) > 8 && kart.bumpSoundCooldown <= 0) {
        kart.bumpSoundCooldown = 0.25;
        audio?.playBump();
      }
      return true;
    }
    return false;
  }

  checkProjectileHit(x, z, radius) {
    const p = this.projectPoint(x, z);
    return Math.abs(p.lat) > this.data.halfWidth - radius;
  }

  isPointBlocked(x, z, pad = 1.6) {
    const p = this.projectPoint(x, z);
    return Math.abs(p.lat) > this.data.halfWidth - pad;
  }

  setCountdownLightStage(stage) {
    // stage: 3 (red), 2 (red+red), 1 (yellow), 0 (bright green GO!), -1 (idle green)
    const cols =
      stage === 3 ? [0xff2a3c, 0x222938, 0x222938]
        : stage === 2 ? [0xff2a3c, 0xff2a3c, 0x222938]
          : stage === 1 ? [0xffca28, 0xffca28, 0xffca28]
            : [0x22ff66, 0x22ff66, 0x22ff66];
    for (let i = 0; i < this.countdownLights.length; i++) {
      this.countdownLights[i].material.color.setHex(cols[i % 3]);
    }
  }

  // Builds the themed 3D racing circuit meshes into arenaGroup and returns itemBoxes array
  buildMeshesInto(arenaGroup, theme, textures) {
    this.countdownLights = [];
    this.checkpointRings = [];

    const { samples, halfWidth, curbWidth, wallHeight, surfaceYAt, checkpoints, boostPadSpecs, itemBoxSpecs, gridSpawns } = this.data;
    const isSpace = theme.id === 'space';
    const isNeon = theme.id === 'neon';
    const isDarkTheme = isSpace || isNeon;

    // 1. Main banked asphalt / space-deck road ribbon (single draw call!)
    const roadTex = textures.roadTex.clone();
    roadTex.needsUpdate = true;
    roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(1, 1);
    textures.register(roadTex);

    const roadGeo = createClosedRibbonGeometry(
      samples,
      (s) => [s.x - s.rx * halfWidth, surfaceYAt(s.bank, -halfWidth), s.z - s.rz * halfWidth],
      (s) => [s.x + s.rx * halfWidth, surfaceYAt(s.bank, halfWidth), s.z + s.rz * halfWidth],
      0.065,
      0,
      1.6
    );
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: isSpace ? 0.52 : 0.88,
      metalness: isSpace ? 0.35 : 0.04,
      side: THREE.DoubleSide,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    arenaGroup.add(roadMesh);

    // Underside structural hull / support skirt so the circuit looks solid from every angle (especially in Space!)
    const underGeo = createClosedRibbonGeometry(
      samples,
      (s) => [s.x + s.rx * (halfWidth + curbWidth), surfaceYAt(s.bank, halfWidth + curbWidth) - 1.4, s.z + s.rz * (halfWidth + curbWidth)],
      (s) => [s.x - s.rx * (halfWidth + curbWidth), surfaceYAt(s.bank, -halfWidth - curbWidth) - 1.4, s.z - s.rz * (halfWidth + curbWidth)],
      0.04
    );
    const underMat = new THREE.MeshStandardMaterial({
      color: isSpace ? 0x101830 : 0x1e293b,
      roughness: 0.75,
      metalness: isSpace ? 0.45 : 0.1,
      side: THREE.DoubleSide,
    });
    arenaGroup.add(new THREE.Mesh(underGeo, underMat));

    // 2. Painted Racing Curbs (both inner & outer edges)
    const curbTex = textures.curbTex.clone();
    curbTex.needsUpdate = true;
    curbTex.wrapS = curbTex.wrapT = THREE.RepeatWrapping;
    curbTex.repeat.set(1, 1);
    textures.register(curbTex);

    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: isDarkTheme ? 0.35 : 0.65,
      metalness: isDarkTheme ? 0.25 : 0.06,
      emissive: isSpace ? 0x1a5678 : isNeon ? 0x1a0b38 : 0x000000,
      emissiveIntensity: isDarkTheme ? 0.45 : 0,
      side: THREE.DoubleSide,
    });

    for (const side of [-1, 1]) {
      const innerLat = side * halfWidth;
      const outerLat = side * (halfWidth + curbWidth);
      const cGeo = createClosedRibbonGeometry(
        samples,
        (s) => [s.x + s.rx * (side < 0 ? outerLat : innerLat), surfaceYAt(s.bank, side < 0 ? outerLat : innerLat) + 0.06, s.z + s.rz * (side < 0 ? outerLat : innerLat)],
        (s) => [s.x + s.rx * (side < 0 ? innerLat : outerLat), surfaceYAt(s.bank, side < 0 ? innerLat : outerLat) + 0.06, s.z + s.rz * (side < 0 ? innerLat : outerLat)],
        0.16,
        0,
        1
      );
      const curbMesh = new THREE.Mesh(cGeo, curbMat);
      curbMesh.receiveShadow = true;
      arenaGroup.add(curbMesh);
    }

    // 3. Smooth Continuous Perimeter Guardrails + Glowing Energy Barriers (Outer Space / Neon)
    const wallTex = textures.wallTex.clone();
    wallTex.needsUpdate = true;
    wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
    textures.register(wallTex);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: isSpace ? 0.42 : 0.78,
      metalness: isSpace ? 0.45 : 0.06,
      side: THREE.DoubleSide,
    });
    const energyMat = isDarkTheme
      ? new THREE.MeshBasicMaterial({
          color: isSpace ? 0x38f9ff : 0x00f0ff,
          transparent: true,
          opacity: isSpace ? 0.34 : 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      : null;
    const railTopMat = new THREE.MeshBasicMaterial({
      color: isSpace ? 0xb85cff : isNeon ? 0xff2bd6 : 0xffca28,
    });

    for (const side of [-1, 1]) {
      const lat = side * (halfWidth + curbWidth);
      const wGeo = createClosedRibbonGeometry(
        samples,
        (s) => [s.x + s.rx * lat, surfaceYAt(s.bank, lat) - 1.2, s.z + s.rz * lat],
        (s) => [s.x + s.rx * lat, surfaceYAt(s.bank, lat) + wallHeight * (isSpace ? 0.55 : 0.85), s.z + s.rz * lat],
        0.09,
        0,
        1
      );
      arenaGroup.add(new THREE.Mesh(wGeo, wallMat));

      // Glowing top neon edge strip along entire track border
      const topYOff = wallHeight * (isSpace ? 0.55 : 0.85);
      const rGeo = createClosedRibbonGeometry(
        samples,
        (s) => [s.x + s.rx * lat, surfaceYAt(s.bank, lat) + topYOff, s.z + s.rz * lat],
        (s) => [s.x + s.rx * lat, surfaceYAt(s.bank, lat) + topYOff + 0.26, s.z + s.rz * lat],
        0.08,
        0,
        1
      );
      arenaGroup.add(new THREE.Mesh(rGeo, railTopMat));

      if (energyMat) {
        const eGeo = createClosedRibbonGeometry(
          samples,
          (s) => [s.x + s.rx * lat, surfaceYAt(s.bank, lat) + topYOff + 0.26, s.z + s.rz * lat],
          (s) => [s.x + s.rx * lat, surfaceYAt(s.bank, lat) + topYOff + 1.9, s.z + s.rz * lat],
          0.08,
          0,
          1
        );
        arenaGroup.add(new THREE.Mesh(eGeo, energyMat));
      }
    }

    // 4. Checkered Start / Finish Line Strip + Towering Gantry Arch + 3-2-1-GO Countdown Lights + Starting Grid
    const checkerTex = createCheckeredTexture(14, 2);
    textures.register(checkerTex);
    const startFrame = checkpoints[0];
    const startGrp = new THREE.Group();
    startGrp.position.set(startFrame.x, 0, startFrame.z);
    startGrp.rotation.y = startFrame.heading;

    const lineStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(halfWidth * 2, 3.2),
      new THREE.MeshBasicMaterial({ map: checkerTex })
    );
    lineStrip.rotation.x = -Math.PI / 2;
    lineStrip.position.y = 0.06;
    startGrp.add(lineStrip);

    // Towering gantry pillars + overhead checkered banner
    const pillarMat = new THREE.MeshStandardMaterial({
      color: isSpace ? 0x1e2c52 : isNeon ? 0x222952 : 0xf1f5f9,
      roughness: 0.35,
      metalness: isSpace ? 0.55 : 0.2,
    });
    const trimMat = new THREE.MeshBasicMaterial({
      color: isSpace ? 0x38f9ff : isNeon ? 0xff2bd6 : 0xff3855,
    });
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12.2, 2.2), pillarMat);
      col.position.set(side * (halfWidth + 1.2), 6.1, 0);
      col.castShadow = true;
      startGrp.add(col);

      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 11.4, 2.32), trimMat);
      glowStrip.position.set(side * (halfWidth + 0.35), 6.1, 0);
      startGrp.add(glowStrip);
    }

    const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 4.4, 2.4, 1.9), pillarMat);
    headerBeam.position.set(0, 11.2, 0);
    headerBeam.castShadow = true;
    startGrp.add(headerBeam);

    const bannerMat = new THREE.MeshBasicMaterial({ map: checkerTex });
    for (const zSide of [-1, 1]) {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(halfWidth * 2 + 1.4, 1.75), bannerMat);
      banner.position.set(0, 11.2, zSide * 0.98);
      if (zSide < 0) banner.rotation.y = Math.PI;
      startGrp.add(banner);
    }

    // 3 Mounted Countdown Traffic Lights facing the starting grid (-Z in local space -> facing behind start line)
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.8, 1.0),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
    );
    housing.position.set(0, 9.1, -0.5);
    startGrp.add(housing);

    for (let i = 0; i < 3; i++) {
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.56, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xff2a3c })
      );
      bulb.position.set((i - 1) * 2.0, 9.1, -0.98);
      startGrp.add(bulb);
      this.countdownLights.push(bulb);
    }
    arenaGroup.add(startGrp);

    // Painted starting grid brackets behind the Start/Finish line
    const gridPaintMat = new THREE.MeshBasicMaterial({
      color: isSpace ? 0x38f9ff : 0xffffff,
      transparent: true,
      opacity: 0.78,
    });
    for (const gs of gridSpawns) {
      const gBox = new THREE.Group();
      gBox.position.set(gs.x, gs.y + 0.05, gs.z);
      gBox.rotation.y = gs.heading;
      const frontLine = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.34), gridPaintMat);
      frontLine.rotation.x = -Math.PI / 2;
      frontLine.position.z = 2.0;
      gBox.add(frontLine);
      for (const s of [-1, 1]) {
        const sideTick = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 2.2), gridPaintMat);
        sideTick.rotation.x = -Math.PI / 2;
        sideTick.position.set(s * 1.4, 0, 0.9);
        gBox.add(sideTick);
      }
      arenaGroup.add(gBox);
    }

    // 5. Subtle Glowing Checkpoint Gate Pylons (checkpoints 1..7)
    const cpColor = isSpace ? 0x38f9ff : isNeon ? 0xff2bd6 : 0x38bdf8;
    const cpPylonMat = new THREE.MeshStandardMaterial({
      color: isDarkTheme ? 0x1c2848 : 0xe2e8f0,
      roughness: 0.4,
      metalness: 0.35,
    });
    const cpGlowMat = new THREE.MeshBasicMaterial({
      color: cpColor,
      transparent: true,
      opacity: 0.42,
    });
    for (let i = 1; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const gateGrp = new THREE.Group();
      gateGrp.position.set(cp.x, 0, cp.z);
      gateGrp.rotation.y = cp.heading;

      for (const side of [-1, 1]) {
        const yBase = surfaceYAt(cp.bank, side * (halfWidth + 0.9));
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 7.6, 8), cpPylonMat);
        post.position.set(side * (halfWidth + 0.9), yBase + 3.8, 0);
        gateGrp.add(post);

        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.52, 8, 8), new THREE.MeshBasicMaterial({ color: cpColor }));
        beacon.position.set(side * (halfWidth + 0.9), yBase + 7.8, 0);
        gateGrp.add(beacon);
      }
      const beamY = Math.max(surfaceYAt(cp.bank, -halfWidth), surfaceYAt(cp.bank, halfWidth)) + 7.6;
      const laser = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 1.8, 0.24, 0.24), cpGlowMat);
      laser.position.set(0, beamY, 0);
      gateGrp.add(laser);
      arenaGroup.add(gateGrp);
      this.checkpointRings.push(laser);
    }

    // 6. Track Boost Pads (aligned to spline tangent & bank!)
    const boostMat = new THREE.MeshBasicMaterial({
      map: textures.boostTex,
      side: THREE.DoubleSide,
    });
    for (const pad of boostPadSpecs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 8.8), boostMat);
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pad.heading);
      const qBank = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), pad.bank);
      const qFlat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
      m.quaternion.multiply(qYaw).multiply(qBank).multiply(qFlat).multiply(qFlip);
      m.position.set(pad.x, pad.y + 0.08, pad.z);
      arenaGroup.add(m);
    }

    // 7. Track Mystery Item Box Rows (12 boxes with shadows & rings)
    const boxGeo = new THREE.BoxGeometry(1.9, 1.9, 1.9);
    const boxMat = new THREE.MeshStandardMaterial({
      map: textures.boxTex,
      roughness: 0.22,
      metalness: 0.15,
      emissive: 0xff9d00,
      emissiveIntensity: 0.28,
    });
    const ringGeo = new THREE.RingGeometry(1.05, 1.48, 22);
    ringGeo.rotateX(-Math.PI / 2);
    const shadowGeo = new THREE.PlaneGeometry(3.1, 3.1);
    shadowGeo.rotateX(-Math.PI / 2);

    const itemBoxes = [];
    for (let i = 0; i < itemBoxSpecs.length; i++) {
      const loc = itemBoxSpecs[i];
      const mesh = new THREE.Mesh(boxGeo, boxMat);
      mesh.position.set(loc.x, loc.y + 1.55, loc.z);
      mesh.castShadow = true;
      arenaGroup.add(mesh);

      const shadow = new THREE.Mesh(
        shadowGeo,
        new THREE.MeshBasicMaterial({ map: textures.shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
      );
      shadow.position.set(loc.x, loc.y + 0.07, loc.z);
      arenaGroup.add(shadow);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd147,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(loc.x, loc.y + 0.09, loc.z);
      arenaGroup.add(ring);

      itemBoxes.push({
        id: i,
        x: loc.x,
        y: loc.y,
        z: loc.z,
        active: true,
        respawnTimer: 0,
        phaseOffset: i * 0.7,
        mesh,
        shadow,
        ring,
        ringMat,
      });
    }

    return itemBoxes;
  }
}

export class RaceManager {
  constructor(raceTrack) {
    this.track = raceTrack;
    this.active = false;
    this.totalLaps = RACE_LAPS;
    this.elapsed = 0;
    this.finishCounter = 0;
    this.firstFinishTime = null;
    this.racers = new Map(); // kartId -> { lap, nextCp, prevS, trackS, totalProgress, finished, finishTime, finishOrder, wrongWayTimer, wrongWay }
  }

  setActive(active) {
    this.active = Boolean(active);
    if (!this.active) {
      this.racers.clear();
      this.elapsed = 0;
      this.finishCounter = 0;
      this.firstFinishTime = null;
    }
  }

  reset(karts) {
    this.elapsed = 0;
    this.finishCounter = 0;
    this.firstFinishTime = null;
    this.racers.clear();
    const len = this.track.data.totalLength;
    for (const k of karts) {
      const proj = this.track.projectPoint(k.x, k.z);
      // Grid spawns are slightly behind s=0 (s near totalLength)
      const startProgress = proj.s > len * 0.7 ? proj.s - len : proj.s;
      const entry = {
        lap: 1,
        nextCp: 1,
        prevS: proj.s,
        trackS: proj.s,
        totalProgress: startProgress,
        finished: false,
        finishTime: null,
        finishOrder: 999,
        wrongWayTimer: 0,
        wrongWay: false,
      };
      this.racers.set(k.id, entry);
      k.raceLap = 1;
      k.raceProgress = startProgress;
      k.raceFinished = false;
      k.raceFinishTime = null;
    }
  }

  getRacer(kartId) {
    return this.racers.get(kartId) || null;
  }

  // Computes safe respawn spot directly on track centerline at the kart's current race progress
  getRespawnPoint(kart) {
    const r = this.racers.get(kart.id);
    const s = r ? r.trackS : this.track.projectPoint(kart.x, kart.z).s;
    const frame = this.track.data.sampleAtS(s);
    return {
      x: frame.x,
      z: frame.z,
      y: this.track.data.surfaceYAt(frame.bank, 0),
      heading: frame.heading,
    };
  }

  update(dt, karts, callbacks = {}) {
    if (!this.active) return;
    this.elapsed += dt;

    const len = this.track.data.totalLength;
    const cps = this.track.data.checkpoints;
    const cpCount = cps.length;

    for (const k of karts) {
      let r = this.racers.get(k.id);
      if (!r) {
        const proj = this.track.projectPoint(k.x, k.z);
        r = {
          lap: k.raceLap || 1,
          nextCp: 1,
          prevS: proj.s,
          trackS: proj.s,
          totalProgress: k.raceProgress || 0,
          finished: Boolean(k.raceFinished),
          finishTime: k.raceFinishTime ?? null,
          finishOrder: 999,
          wrongWayTimer: 0,
          wrongWay: false,
        };
        this.racers.set(k.id, r);
      }

      // Remote human/bot karts synced over Multiplayer: accept authoritative raceProgress/lap if provided
      if (k.isRemote) {
        if (typeof k.raceLap === 'number') r.lap = k.raceLap;
        if (typeof k.raceProgress === 'number') r.totalProgress = k.raceProgress;
        if (k.raceFinished && !r.finished) {
          r.finished = true;
          r.finishTime = k.raceFinishTime ?? this.elapsed;
          r.finishOrder = ++this.finishCounter;
          if (this.firstFinishTime === null) this.firstFinishTime = this.elapsed;
        }
        continue;
      }

      if (r.finished) continue;

      const proj = this.track.projectPoint(k.x, k.z);
      const prevS = r.prevS;
      const curS = proj.s;
      r.trackS = curS;

      // Detect driving backwards for player HUD warning
      if (k.alive && k.speed > 5) {
        const fx = Math.sin(k.heading);
        const fz = Math.cos(k.heading);
        const align = fx * proj.tx + fz * proj.tz;
        if (align < -0.35) {
          r.wrongWayTimer += dt;
          if (r.wrongWayTimer > 0.65) r.wrongWay = true;
        } else {
          r.wrongWayTimer = 0;
          r.wrongWay = false;
        }
      } else {
        r.wrongWayTimer = 0;
        r.wrongWay = false;
      }

      // Strict ordered checkpoint progression (1 -> 2 -> ... -> 7 -> 0) prevents lap skipping!
      if (r.nextCp > 0) {
        // Allow advancing 1 or 2 consecutive checkpoints if traveling very fast across a boost pad
        for (let step = 0; step < 2 && r.nextCp > 0; step++) {
          const targetS = cps[r.nextCp].s;
          const forwardDelta = (curS - targetS + len) % len;
          if (forwardDelta >= 0 && forwardDelta < 46) {
            r.nextCp = (r.nextCp + 1) % cpCount;
          } else {
            break;
          }
        }
      } else {
        // All intermediate checkpoints cleared (nextCp === 0): crossing Start/Finish line completes the lap!
        const crossedStartLine = prevS > len * 0.72 && curS < len * 0.28;
        if (crossedStartLine) {
          if (r.lap >= this.totalLaps) {
            r.finished = true;
            r.finishTime = this.elapsed;
            r.finishOrder = ++this.finishCounter;
            r.totalProgress = this.totalLaps * len + 100 - r.finishOrder;
            if (this.firstFinishTime === null) this.firstFinishTime = this.elapsed;
            callbacks.onKartFinish?.(k, r);
          } else {
            r.lap += 1;
            r.nextCp = 1;
            callbacks.onLapAdvance?.(k, r.lap, this.totalLaps);
          }
        }
      }

      // Compute anti-cheat validated continuous progress along the current lap
      if (!r.finished) {
        const expectedMinS = r.nextCp === 0 ? cps[cpCount - 1].s : cps[r.nextCp - 1].s;
        let lapProg = curS;
        // Before crossing s=0 on Lap 1 (starting grid behind line), progress is negative (-27..0)
        if (r.lap === 1 && r.nextCp === 1 && curS > len * 0.68) {
          lapProg = curS - len;
        } else if (r.nextCp > 1 && curS < expectedMinS - 45) {
          // If player drove backward past previous checkpoint, hold near expected checkpoint
          lapProg = Math.max(0, expectedMinS - 30);
        } else if (r.nextCp === 1 && curS > len * 0.55 && r.lap > 1) {
          // Reversed back across Start/Finish line after starting a new lap
          lapProg = curS - len;
        }
        r.totalProgress = (r.lap - 1) * len + lapProg;
      }

      r.prevS = curS;

      // Mirror onto kart instance for HUD & Multiplayer sync
      k.raceLap = r.lap;
      k.raceProgress = r.totalProgress;
      k.raceFinished = r.finished;
      k.raceFinishTime = r.finishTime;
    }
  }

  getStandings(karts) {
    return [...karts].sort((a, b) => {
      const ra = this.racers.get(a.id);
      const rb = this.racers.get(b.id);
      const fa = ra?.finished || a.raceFinished;
      const fb = rb?.finished || b.raceFinished;
      if (fa && fb) {
        const ta = ra?.finishTime ?? a.raceFinishTime ?? 9999;
        const tb = rb?.finishTime ?? b.raceFinishTime ?? 9999;
        return ta - tb;
      }
      if (fa !== fb) return fa ? -1 : 1;
      const pa = ra?.totalProgress ?? a.raceProgress ?? -999;
      const pb = rb?.totalProgress ?? b.raceProgress ?? -999;
      return pb - pa;
    });
  }

  getPlacement(kart, karts) {
    const sorted = this.getStandings(karts);
    const idx = sorted.findIndex((k) => k.id === kart.id);
    return idx >= 0 ? idx + 1 : sorted.length;
  }

  serialize() {
    return {
      elapsed: Math.round(this.elapsed * 100) / 100,
      firstFinishTime: this.firstFinishTime !== null ? Math.round(this.firstFinishTime * 100) / 100 : null,
    };
  }

  applyRemoteMeta(data) {
    if (!data) return;
    if (typeof data.elapsed === 'number') this.elapsed = data.elapsed;
    if (typeof data.firstFinishTime === 'number') this.firstFinishTime = data.firstFinishTime;
  }
}

export function formatRaceTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${mins}:${whole.toString().padStart(2, '0')}.${tenths}`;
}
