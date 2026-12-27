// Enclosed multi-elevation 3D Battle Arena with ramps, bridges, boost pads, cover, crates, and mystery boxes.

import * as THREE from 'three';
import {
  ARENA_HALF_SIZE,
  ARENA_THEMES,
  CORNER_CUT,
  CRATE_RESPAWN,
  ITEM_BOX_RESPAWN,
  PHYSICS,
  WALL_POS,
} from './config.js';
import {
  createBlobShadowTexture,
  createBoostPadTexture,
  createConcreteWallTexture,
  createCrateTexture,
  createCurbTexture,
  createDeckTexture,
  createMysteryBoxTexture,
  createPlanetRingTexture,
  createPlanetTexture,
  createRoadTexture,
  createSkyDomeTexture,
  createTurntableTexture,
  getToonGradientMap,
} from './materials.js';
import { RaceTrack } from './race.js';

export class Arena {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.podiumGroup = new THREE.Group();
    this.podiumGroup.visible = false;
    this.scene.add(this.podiumGroup);

    // Rotating Garage Showcase Turntable + overhead spotlight (visible on Menu / Lobby)
    this.garageGroup = new THREE.Group();
    this.garageGroup.visible = false;
    this.garageDisc = null;
    this.garageCone = null;
    this.garageLight = new THREE.PointLight(0xfff4cc, 2.2, 18, 1.4);
    this.garageLight.position.set(0, 9.2, 0);
    this.garageGroup.add(this.garageLight);
    this.scene.add(this.garageGroup);

    // Cached reusable procedural textures
    this.boostTex = createBoostPadTexture();
    this.boxTex = createMysteryBoxTexture();
    this.shadowTex = createBlobShadowTexture();
    this.themeTextures = [];
    this.skyDome = null;
    this.clouds = [];
    this.spaceProps = []; // tumbling asteroids, orbiting satellites & blinking beacons
    this.layoutMode = 'arena'; // 'arena' | 'race' | 'sandbox'
    this.raceTrack = new RaceTrack();

    // Warm sun DirectionalLight with soft PCF shadows + cool sky/purple-ground HemisphereLight
    this.hemiLight = new THREE.HemisphereLight(0x9cd8ff, 0x4b4a8c, 1.05);
    this.dirLight = new THREE.DirectionalLight(0xffefc2, 1.58);
    this.dirLight.position.set(48, 78, 38);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 14;
    this.dirLight.shadow.camera.far = 195;
    this.dirLight.shadow.camera.left = -74;
    this.dirLight.shadow.camera.right = 74;
    this.dirLight.shadow.camera.top = 74;
    this.dirLight.shadow.camera.bottom = -74;
    this.dirLight.shadow.bias = -0.0007;
    this.dirLight.shadow.normalBias = 0.04;
    this.scene.add(this.hemiLight);
    this.scene.add(this.dirLight);

    // Spatial collision & gameplay data
    this.themeId = 'sunny';
    this.theme = ARENA_THEMES.sunny;
    this.decks = [];       // elevated horizontal platforms (center + bridges)
    this.ramps = [];       // sloped ramps connecting ground to decks or launch jumps
    this.boostPads = [];   // { xMin, xMax, zMin, zMax, y, dirX, dirZ }
    this.solids = [];      // { xMin, xMax, zMin, zMax, yMin, yMax, isGuardrail? }
    this.crates = [];      // destructible crates
    this.itemBoxes = [];   // floating rotating mystery boxes
    this.spawns = [];      // safe spawn positions
    this.waypoints = [];   // connected AI waypoint graph
    this.decorTime = 0;

    this._defineLayout();
    this.setTheme('sunny');
  }

  _defineLayout() {
    const H = 3.2; // elevated deck height

    // Central high-ground plaza + 4 elevated corner bridges (overpasses)
    this.decks = [
      // Central battle plaza
      { id: 'center', xMin: -11, xMax: 11, zMin: -11, zMax: 11, y: H, hasGuardrails: false, hasPillars: false, isBridge: false },
      // 4 Mid-ring corner bridges (drive OVER at y=3.2 or UNDER at y=0!)
      { id: 'bridge-nw', xMin: -40, xMax: -22, zMin: -34, zMax: -26, y: H, axis: 'x', hasGuardrails: true, hasPillars: true, isBridge: true },
      { id: 'bridge-ne', xMin: 22, xMax: 40, zMin: -34, zMax: -26, y: H, axis: 'x', hasGuardrails: true, hasPillars: true, isBridge: true },
      { id: 'bridge-sw', xMin: -40, xMax: -22, zMin: 26, zMax: 34, y: H, axis: 'x', hasGuardrails: true, hasPillars: true, isBridge: true },
      { id: 'bridge-se', xMin: 22, xMax: 40, zMin: 26, zMax: 34, y: H, axis: 'x', hasGuardrails: true, hasPillars: true, isBridge: true },
    ];

    // Ramps: { xMin, xMax, zMin, zMax, dir: '+x'|'-x'|'+z'|'-z', yLow, yHigh, connectedDeckId, isJump? }
    this.ramps = [
      // 4 Central Plaza Ramps (with Boost Pads!)
      { xMin: -3.8, xMax: 3.8, zMin: -23, zMax: -11, dir: '+z', yLow: 0, yHigh: H, hasBoost: true, connectedDeckId: 'center' },
      { xMin: -3.8, xMax: 3.8, zMin: 11, zMax: 23, dir: '-z', yLow: 0, yHigh: H, hasBoost: true, connectedDeckId: 'center' },
      { xMin: -23, xMax: -11, zMin: -3.8, zMax: 3.8, dir: '+x', yLow: 0, yHigh: H, hasBoost: true, connectedDeckId: 'center' },
      { xMin: 11, xMax: 23, zMin: -3.8, zMax: 3.8, dir: '-x', yLow: 0, yHigh: H, hasBoost: true, connectedDeckId: 'center' },

      // Bridge access ramps (8 ramps connecting ground to the 4 bridges)
      { xMin: -51, xMax: -40, zMin: -34, zMax: -26, dir: '+x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-nw' },
      { xMin: -22, xMax: -11, zMin: -34, zMax: -26, dir: '-x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-nw' },
      { xMin: 11, xMax: 22, zMin: -34, zMax: -26, dir: '+x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-ne' },
      { xMin: 40, xMax: 51, zMin: -34, zMax: -26, dir: '-x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-ne' },
      { xMin: -51, xMax: -40, zMin: 26, zMax: 34, dir: '+x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-sw' },
      { xMin: -22, xMax: -11, zMin: 26, zMax: 34, dir: '-x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-sw' },
      { xMin: 11, xMax: 22, zMin: 26, zMax: 34, dir: '+x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-se' },
      { xMin: 40, xMax: 51, zMin: 26, zMax: 34, dir: '-x', yLow: 0, yHigh: H, connectedDeckId: 'bridge-se' },

      // 4 Outer Straightaway Jump Ramps with Boost Pads
      { xMin: -56, xMax: -48, zMin: -5, zMax: 5, dir: '+z', yLow: 0, yHigh: 2.35, hasBoost: true, isJump: true, connectedDeckId: null },
      { xMin: 48, xMax: 56, zMin: -5, zMax: 5, dir: '-z', yLow: 0, yHigh: 2.35, hasBoost: true, isJump: true, connectedDeckId: null },
      { xMin: -5, xMax: 5, zMin: -56, zMax: -48, dir: '+x', yLow: 0, yHigh: 2.35, hasBoost: true, isJump: true, connectedDeckId: null },
      { xMin: -5, xMax: 5, zMin: 48, zMax: 56, dir: '-x', yLow: 0, yHigh: 2.35, hasBoost: true, isJump: true, connectedDeckId: null },
    ];

    // Safe spawn points evenly around the mid & outer lanes (facing inward/tangent)
    this.spawns = [
      { x: 0, z: 36, y: 0, heading: Math.PI },
      { x: 0, z: -36, y: 0, heading: 0 },
      { x: 36, z: 0, y: 0, heading: -Math.PI / 2 },
      { x: -36, z: 0, y: 0, heading: Math.PI / 2 },
      { x: 42, z: -42, y: 0, heading: -Math.PI * 0.25 },
      { x: -42, z: -42, y: 0, heading: Math.PI * 0.25 },
      { x: 42, z: 42, y: 0, heading: -Math.PI * 0.75 },
      { x: -42, z: 42, y: 0, heading: Math.PI * 0.75 },
      { x: -20, z: 46, y: 0, heading: Math.PI * 0.85 },
      { x: 20, z: -46, y: 0, heading: -Math.PI * 0.15 },
      { x: 48, z: 18, y: 0, heading: -Math.PI * 0.65 },
      { x: -48, z: -18, y: 0, heading: Math.PI * 0.35 },
    ];

    // Team-specific CTF spawn lists (clear straight launch lanes between center & corner bridges)
    this.ctfSpawns = {
      red: [
        { x: -7.5, z: 44, y: 0, heading: Math.PI },
        { x: 7.5, z: 44, y: 0, heading: Math.PI },
        { x: -8, z: 36, y: 0, heading: Math.PI },
        { x: 8, z: 36, y: 0, heading: Math.PI },
        { x: -24, z: 46, y: 0, heading: Math.PI * 0.85 },
        { x: 24, z: 46, y: 0, heading: -Math.PI * 0.85 },
      ],
      blue: [
        { x: -7.5, z: -44, y: 0, heading: 0 },
        { x: 7.5, z: -44, y: 0, heading: 0 },
        { x: -8, z: -36, y: 0, heading: 0 },
        { x: 8, z: -36, y: 0, heading: 0 },
        { x: -24, z: -46, y: 0, heading: Math.PI * 0.15 },
        { x: 24, z: -46, y: 0, heading: -Math.PI * 0.15 },
      ],
    };

    // Connected waypoint graph for lively AI navigation
    this.waypoints = [
      // Outer loop (0..7)
      { id: 0, x: 0, z: -45, y: 0, next: [1, 7, 8] },
      { id: 1, x: 38, z: -45, y: 0, next: [2, 0, 12] },
      { id: 2, x: 46, z: 0, y: 0, next: [3, 1, 9] },
      { id: 3, x: 38, z: 45, y: 0, next: [4, 2, 13] },
      { id: 4, x: 0, z: 45, y: 0, next: [5, 3, 10] },
      { id: 5, x: -38, z: 45, y: 0, next: [6, 4, 14] },
      { id: 6, x: -46, z: 0, y: 0, next: [7, 5, 11] },
      { id: 7, x: -38, z: -45, y: 0, next: [0, 6, 15] },

      // Mid-ring approaches to central plaza (8..11)
      { id: 8, x: 0, z: -26, y: 0, next: [16, 12, 15, 0] },
      { id: 9, x: 26, z: 0, y: 0, next: [16, 12, 13, 2] },
      { id: 10, x: 0, z: 26, y: 0, next: [16, 13, 14, 4] },
      { id: 11, x: -26, z: 0, y: 0, next: [16, 14, 15, 6] },

      // Elevated bridges (12..15)
      { id: 12, x: 31, z: -30, y: H, next: [1, 8, 9] },
      { id: 13, x: 31, z: 30, y: H, next: [3, 9, 10] },
      { id: 14, x: -31, z: 30, y: H, next: [5, 10, 11] },
      { id: 15, x: -31, z: -30, y: H, next: [7, 11, 8] },

      // Central high-ground plaza (16)
      { id: 16, x: 0, z: 0, y: H, next: [8, 9, 10, 11] },
    ];
  }

  _clearGroup(grp) {
    while (grp.children.length > 0) {
      const child = grp.children[0];
      grp.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  _registerThemeTex(tex) {
    this.themeTextures.push(tex);
    return tex;
  }

  setLayoutMode(mode) {
    const next = mode === 'race' ? 'race' : mode === 'sandbox' ? 'sandbox' : 'arena';
    if (this.layoutMode === next) return;
    this.layoutMode = next;
    // Expand shadow map coverage slightly for the larger closed-loop Grand Prix circuit
    const span = next === 'race' ? 108 : 74;
    this.dirLight.shadow.camera.left = -span;
    this.dirLight.shadow.camera.right = span;
    this.dirLight.shadow.camera.top = span;
    this.dirLight.shadow.camera.bottom = -span;
    this.dirLight.shadow.camera.updateProjectionMatrix();
    this._rebuildGeometry();
  }

  setTheme(themeId) {
    const theme = ARENA_THEMES[themeId] || ARENA_THEMES.sunny;
    this.themeId = theme.id;
    this.theme = theme;

    // Atmosphere: FogExp2 horizon blend + theme lighting
    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.FogExp2(theme.fog, theme.fogDensity || 0.0035);

    // Warm sun + rich cool sky/blue-purple ground bounce
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.dirLight.color.setHex(theme.sunColor);
    this.dirLight.intensity = theme.sunIntensity;

    this._rebuildGeometry();
    this._rebuildGarageTurntable();
  }

  _rebuildGarageTurntable() {
    const wasVisible = this.garageGroup.visible;
    // Preserve overhead garage light while rebuilding meshes
    for (let i = this.garageGroup.children.length - 1; i >= 0; i--) {
      const ch = this.garageGroup.children[i];
      if (ch === this.garageLight) continue;
      this.garageGroup.remove(ch);
      ch.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    }
    const H = 3.2;
    const isNeon = this.themeId === 'neon';
    const isSpace = this.themeId === 'space';
    const isCosmic = isNeon || isSpace;
    const topTex = this._registerThemeTex(createTurntableTexture(this.themeId));

    const discGrp = new THREE.Group();
    const baseRim = new THREE.Mesh(
      new THREE.CylinderGeometry(3.65, 3.95, 0.24, 32),
      new THREE.MeshStandardMaterial({
        color: isSpace ? 0x13193b : isNeon ? 0x161b3e : 0x1e2948,
        roughness: 0.32,
        metalness: isSpace ? 0.55 : 0.35,
      })
    );
    baseRim.position.y = H + 0.12;
    baseRim.receiveShadow = true;
    discGrp.add(baseRim);

    const topPlate = new THREE.Mesh(
      new THREE.CircleGeometry(3.55, 32),
      new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.42,
        metalness: 0.2,
      })
    );
    topPlate.rotation.x = -Math.PI / 2;
    topPlate.position.y = H + 0.255;
    topPlate.receiveShadow = true;
    discGrp.add(topPlate);

    const neonTrim = new THREE.Mesh(
      new THREE.TorusGeometry(3.7, 0.09, 8, 36),
      new THREE.MeshBasicMaterial({ color: isSpace ? 0x38f9ff : isNeon ? 0x00f0ff : 0xffca28 })
    );
    neonTrim.rotation.x = Math.PI / 2;
    neonTrim.position.y = H + 0.24;
    discGrp.add(neonTrim);

    this.garageDisc = discGrp;
    this.garageGroup.add(discGrp);

    // Subtle volumetric showroom spotlight cone beaming down onto the kart
    const coneMat = new THREE.MeshBasicMaterial({
      color: isSpace ? 0x9b72ff : isNeon ? 0x38f9ff : 0xfff3c4,
      transparent: true,
      opacity: isCosmic ? 0.1 : 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 4.1, 8.8, 24, 1, true), coneMat);
    cone.position.y = H + 4.65;
    this.garageCone = cone;
    this.garageGroup.add(cone);

    this.garageLight.color.setHex(isSpace ? 0xb4ecff : isNeon ? 0x70f3ff : 0xfff1c9);
    this.garageLight.intensity = isCosmic ? 2.6 : 1.8;
    this.garageGroup.visible = wasVisible;
  }

  setGarageTurntableVisible(visible) {
    this.garageGroup.visible = Boolean(visible);
    this.garageLight.visible = Boolean(visible);
  }

  _rebuildGeometry() {
    this._clearGroup(this.group);
    for (const tex of this.themeTextures) tex.dispose();
    this.themeTextures = [];
    this.clouds = [];
    this.spaceProps = [];

    this.solids = [];
    this.boostPads = [];
    this.crates = [];
    this.itemBoxes = [];

    const t = this.theme;
    const isSpace = t.id === 'space';
    const isNeon = t.id === 'neon';
    this.roadTex = this._registerThemeTex(createRoadTexture(t));
    this.deckTex = this._registerThemeTex(createDeckTexture(t));
    this.curbTex = this._registerThemeTex(createCurbTexture(t));
    this.wallTex = this._registerThemeTex(createConcreteWallTexture(t));
    this.crateTex = this._registerThemeTex(createCrateTexture(t));
    const skyTex = this._registerThemeTex(createSkyDomeTexture(t.id));

    // Procedural Gradient Sky Dome (Sunny sky, Neon synthwave, or Outer Space starfield + nebula)
    const skyGeo = new THREE.SphereGeometry(310, 28, 18);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(this.skyDome);

    if (isSpace) {
      this._buildSpaceBackdrop();
    } else {
      this._buildSkyClouds();
    }

    // Outer ground slab (skip in Outer Space so the cosmic starfield void surrounds the station/track!)
    if (!isSpace) {
      const outerGeo = new THREE.PlaneGeometry(540, 540);
      outerGeo.rotateX(-Math.PI / 2);
      const outerMat = new THREE.MeshStandardMaterial({
        color: t.grass,
        roughness: 0.96,
        metalness: 0.0,
      });
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.position.y = -0.25;
      outerMesh.receiveShadow = true;
      this.group.add(outerMesh);
    }

    if (this.layoutMode === 'race') {
      // Dedicated 3-Lap Closed-Loop Grand Prix Circuit!
      this.itemBoxes = this.raceTrack.buildMeshesInto(this.group, t, {
        roadTex: this.roadTex,
        curbTex: this.curbTex,
        wallTex: this.wallTex,
        boostTex: this.boostTex,
        boxTex: this.boxTex,
        shadowTex: this.shadowTex,
        register: (tex) => this._registerThemeTex(tex),
      });
      this._buildScenery(true);
      return;
    }

    // Main matte textured asphalt / metallic space-station arena floor
    const floorGeo = new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, ARENA_HALF_SIZE * 2);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.roadTex,
      roughness: isSpace ? 0.56 : 0.92,
      metalness: isSpace ? 0.34 : 0.02,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    // Orbital space station under-hull framework in Outer Space theme
    if (isSpace) {
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(ARENA_HALF_SIZE * 2 + 4, 3.2, ARENA_HALF_SIZE * 2 + 4),
        new THREE.MeshStandardMaterial({ color: 0x101730, roughness: 0.55, metalness: 0.55 })
      );
      hull.position.y = -1.65;
      this.group.add(hull);
    }

    // Center court accent ring on ground
    const ringGeo = new THREE.RingGeometry(24, 25.6, 44);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: isSpace ? 0x38f9ff : isNeon ? 0x00f0ff : 0xffd147,
      transparent: true,
      opacity: isSpace || isNeon ? 0.65 : 0.52,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.03;
    this.group.add(ringMesh);

    // Perimeter walls with painted striped curb guardrails (+ glowing energy barriers in Outer Space)
    this._buildPerimeterWalls();

    // Dev Sandbox mode: completely open flat floor with perimeter boundary walls & distant skyline only
    if (this.layoutMode === 'sandbox') {
      this._buildScenery(false);
      return;
    }

    // Elevated central deck & 4 corner bridges
    this._buildDecks();

    // Ramps & Boost Pads
    this._buildRamps();

    // Solid cover blocks (strategic chokepoints)
    this._buildCoverBlocks();

    // Destructible crates (wooden planks / cyber crates / orbital cargo pods)
    this._buildCrates();

    // Mystery Item Boxes (12 total, each with soft blob contact shadow)
    this._buildItemBoxes();

    // Distant scenery (stadium stands/trees, neon skyline, or Outer Space asteroids/satellites)
    this._buildScenery(false);
  }

  _buildSpaceBackdrop() {
    // Razor-sharp 3D deep-space pinpoint starfield (single GPU draw call, zero texture stretch!)
    const starCount = 560;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const palette = [
      [1.0, 1.0, 1.0],
      [0.62, 0.94, 1.0],
      [0.86, 0.68, 1.0],
      [1.0, 0.92, 0.72],
    ];
    for (let i = 0; i < starCount; i++) {
      // Deterministic golden-spiral spherical distribution
      const u = ((i + 0.5) / starCount) * 2 - 1;
      const phi = i * 2.39996323;
      const radXY = Math.sqrt(Math.max(0, 1 - u * u));
      const r = 240 + (i % 5) * 10;
      starPos[i * 3] = Math.cos(phi) * radXY * r;
      starPos[i * 3 + 1] = u * r;
      starPos[i * 3 + 2] = Math.sin(phi) * radXY * r;
      const c = palette[i % palette.length];
      const bright = 0.65 + ((i * 19) % 10) * 0.035;
      starCol[i * 3] = c[0] * bright;
      starCol[i * 3 + 1] = c[1] * bright;
      starCol[i * 3 + 2] = c[2] * bright;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    const starPoints = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 2.35,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        fog: false,
      })
    );
    this.group.add(starPoints);

    // Towering glowing ringed gas-giant planet framed prominently in the cosmic sky
    const planetTex = this._registerThemeTex(createPlanetTexture());
    const ringTex = this._registerThemeTex(createPlanetRingTexture());

    const planetGrp = new THREE.Group();
    const planetSphere = new THREE.Mesh(
      new THREE.SphereGeometry(32, 24, 18),
      new THREE.MeshBasicMaterial({ map: planetTex, fog: false })
    );
    planetGrp.add(planetSphere);

    // Subtle glowing atmospheric rim halo around the planet
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(34.5, 20, 14),
      new THREE.MeshBasicMaterial({
        color: 0x9b5cff,
        transparent: true,
        opacity: 0.24,
        side: THREE.BackSide,
        fog: false,
      })
    );
    planetGrp.add(halo);

    // Tilted concentric Saturn-like glowing cyan/violet planetary rings
    const ringGeo = new THREE.RingGeometry(41, 68, 48);
    const posAttr = ringGeo.attributes.position;
    const uvAttr = ringGeo.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const r = Math.hypot(vx, vy);
      uvAttr.setXY(i, (r - 41) / (68 - 41), 0.5);
    }
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        map: ringTex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      })
    );
    ringMesh.rotation.x = Math.PI * 0.42;
    ringMesh.rotation.y = 0.25;
    planetGrp.add(ringMesh);

    // Positioned so it towers clearly behind the Garage showcase AND straight ahead through the Racing Start Arch!
    planetGrp.position.set(18, 62, -205);
    this.group.add(planetGrp);
    this.spaceProps.push({ mesh: planetGrp, kind: 'planet', spinY: 0.03 });

    // Secondary glowing ice-cyan moon on opposite horizon
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x164e63,
        emissiveIntensity: 0.55,
        roughness: 0.65,
        fog: false,
      })
    );
    moon.position.set(-158, 58, 128);
    this.group.add(moon);
    this.spaceProps.push({ mesh: moon, kind: 'planet', spinY: -0.05 });
  }

  _buildSkyClouds() {
    const isNeon = this.themeId === 'neon';
    const cloudMat = isNeon
      ? new THREE.MeshBasicMaterial({ color: 0x3b2478, transparent: true, opacity: 0.45, fog: false })
      : new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: getToonGradientMap(), fog: false });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);

    const count = isNeon ? 10 : 14;
    for (let i = 0; i < count; i++) {
      const grp = new THREE.Group();
      const puffs = [
        { x: 0, y: 0.6, z: 0, sx: 6.5, sy: 3.6, sz: 4.5 },
        { x: -5.2, y: -0.2, z: 0.6, sx: 4.6, sy: 2.8, sz: 3.8 },
        { x: 5.4, y: -0.1, z: -0.5, sx: 4.8, sy: 2.9, sz: 3.9 },
        { x: 1.5, y: 1.5, z: -0.8, sx: 4.2, sy: 2.6, sz: 3.5 },
      ];
      for (const p of puffs) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        m.position.set(p.x, p.y, p.z);
        m.scale.set(p.sx, p.sy, p.sz);
        grp.add(m);
      }
      const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.14;
      const radius = 140 + (i % 3) * 28;
      const height = isNeon ? 52 + (i % 4) * 9 : 46 + (i % 4) * 10;
      const scale = 0.85 + (i % 3) * 0.32;
      grp.scale.setScalar(scale);
      grp.position.set(Math.cos(ang) * radius, height, Math.sin(ang) * radius);
      grp.lookAt(0, height, 0);
      this.group.add(grp);
      this.clouds.push({ grp, ang, radius, height, speed: 0.014 + (i % 4) * 0.004 });
    }
  }

  _buildPerimeterWalls() {
    const t = this.theme;
    const wallTexH = this.wallTex.clone();
    wallTexH.needsUpdate = true;
    wallTexH.repeat.set(16, 1);
    this._registerThemeTex(wallTexH);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTexH,
      roughness: 0.84,
      metalness: 0.04,
    });

    const curbTexRail = this.curbTex.clone();
    curbTexRail.needsUpdate = true;
    curbTexRail.repeat.set(16, 1);
    this._registerThemeTex(curbTexRail);
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTexRail,
      roughness: 0.65,
      metalness: 0.05,
      emissive: t.id === 'neon' ? 0x1b1240 : 0x000000,
      emissiveIntensity: t.id === 'neon' ? 0.5 : 0,
    });

    const cornerCurbTex = this.curbTex.clone();
    cornerCurbTex.needsUpdate = true;
    cornerCurbTex.repeat.set(3, 1);
    this._registerThemeTex(cornerCurbTex);
    const cornerMat = new THREE.MeshStandardMaterial({
      map: cornerCurbTex,
      roughness: 0.6,
      metalness: 0.06,
      emissive: t.id === 'neon' ? 0x22164c : 0x000000,
      emissiveIntensity: t.id === 'neon' ? 0.55 : 0,
    });

    const wallLen = ARENA_HALF_SIZE * 2 + 4;
    const wallHeight = 4.6;
    const sides = [
      { x: 0, z: -WALL_POS - 1.5, w: wallLen, d: 3 },
      { x: 0, z: WALL_POS + 1.5, w: wallLen, d: 3 },
      { x: -WALL_POS - 1.5, z: 0, w: 3, d: wallLen },
      { x: WALL_POS + 1.5, z: 0, w: 3, d: wallLen },
    ];

    for (const s of sides) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, wallHeight, s.d), wallMat);
      m.position.set(s.x, wallHeight / 2, s.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);

      // Continuous painted racing curb guardrail along inside face
      const horizontal = s.w > s.d;
      const railGeo = horizontal
        ? new THREE.BoxGeometry(ARENA_HALF_SIZE * 2, 1.18, 0.55)
        : new THREE.BoxGeometry(0.55, 1.18, ARENA_HALF_SIZE * 2);
      const rail = new THREE.Mesh(railGeo, curbMat);
      rail.castShadow = true;
      rail.receiveShadow = true;
      if (horizontal) {
        rail.position.set(0, 0.95, s.z > 0 ? WALL_POS - 0.16 : -WALL_POS + 0.16);
      } else {
        rail.position.set(s.x > 0 ? WALL_POS - 0.16 : -WALL_POS + 0.16, 0.95, 0);
      }
      this.group.add(rail);

      // Glowing holographic energy barrier shield above walls in Outer Space theme
      if (t.id === 'space') {
        const shieldGeo = horizontal
          ? new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, 2.2)
          : new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, 2.2);
        const shieldMat = new THREE.MeshBasicMaterial({
          color: horizontal ? 0x38f9ff : 0xb85cff,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const shield = new THREE.Mesh(shieldGeo, shieldMat);
        if (horizontal) {
          shield.position.set(0, wallHeight + 1.1, s.z > 0 ? WALL_POS : -WALL_POS);
        } else {
          shield.rotation.y = Math.PI / 2;
          shield.position.set(s.x > 0 ? WALL_POS : -WALL_POS, wallHeight + 1.1, 0);
        }
        this.group.add(shield);
      }
    }

    // 4 Angled corner bumpers with painted racing stripes
    const cornerGeo = new THREE.BoxGeometry(CORNER_CUT * 1.48, 3.8, 3.2);
    const cornerDist = WALL_POS - CORNER_CUT / 2 + 1.1;
    const corners = [
      { x: -cornerDist, z: -cornerDist, rot: Math.PI / 4 },
      { x: cornerDist, z: -cornerDist, rot: -Math.PI / 4 },
      { x: -cornerDist, z: cornerDist, rot: -Math.PI / 4 },
      { x: cornerDist, z: cornerDist, rot: Math.PI / 4 },
    ];
    for (const c of corners) {
      const mesh = new THREE.Mesh(cornerGeo, cornerMat);
      mesh.position.set(c.x, 1.9, c.z);
      mesh.rotation.y = c.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  _buildDecks() {
    const t = this.theme;
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.deckTex,
      roughness: 0.85,
      metalness: 0.06,
    });
    const isDark = t.id === 'neon' || t.id === 'space';
    const trimMat = new THREE.MeshStandardMaterial({
      color: t.deckTrim,
      roughness: 0.42,
      metalness: 0.15,
      emissive: isDark ? t.deckTrim : 0x000000,
      emissiveIntensity: isDark ? 0.55 : 0,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      map: this.wallTex,
      roughness: 0.82,
      metalness: 0.04,
    });

    for (const d of this.decks) {
      const w = d.xMax - d.xMin;
      const depth = d.zMax - d.zMin;
      const cx = (d.xMin + d.xMax) / 2;
      const cz = (d.zMin + d.zMax) / 2;
      const slabThick = d.isBridge ? 0.72 : d.y;

      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, slabThick, depth), deckMat);
      slab.position.set(cx, d.isBridge ? d.y - slabThick / 2 : d.y / 2, cz);
      slab.castShadow = true;
      slab.receiveShadow = true;
      this.group.add(slab);

      // Decorative trim border on top edge
      const trimH = 0.28;
      if (d.id === 'center') {
        // Central platform hazard/neon collar lowered slightly so ramp top lips never clip
        const trimGeo = new THREE.BoxGeometry(w + 0.24, 0.24, depth + 0.24);
        const trim = new THREE.Mesh(trimGeo, trimMat);
        trim.position.set(cx, d.y - 0.26, cz);
        this.group.add(trim);

        // Central star emblem disc
        const emblem = new THREE.Mesh(
          new THREE.CircleGeometry(5.6, 24),
          new THREE.MeshBasicMaterial({
            color: t.id === 'neon' ? 0xff2bd6 : 0xffca28,
            transparent: true,
            opacity: 0.35,
          })
        );
        emblem.rotation.x = -Math.PI / 2;
        emblem.position.set(cx, d.y + 0.03, cz);
        this.group.add(emblem);

        // Center platform solid base (isDeckBase lets karts climbing a connected ramp cross the top seam smoothly)
        this.solids.push({
          xMin: d.xMin,
          xMax: d.xMax,
          zMin: d.zMin,
          zMax: d.zMax,
          yMin: 0,
          yMax: d.y - 0.15,
          isDeckBase: true,
          deckId: d.id,
          deckY: d.y,
        });
      } else if (d.isBridge) {
        // Low side guardrails on top of bridge
        const railGeo = new THREE.BoxGeometry(w, 0.85, 0.42);
        const railN = new THREE.Mesh(railGeo, trimMat);
        railN.position.set(cx, d.y + 0.42, d.zMin + 0.22);
        const railS = new THREE.Mesh(railGeo, trimMat);
        railS.position.set(cx, d.y + 0.42, d.zMax - 0.22);
        this.group.add(railN, railS);

        // Bridge slab side-edge collision (mid-air karts on unconnected sides bounce off; connected ramps bypass seam)
        this.solids.push({
          xMin: d.xMin,
          xMax: d.xMax,
          zMin: d.zMin,
          zMax: d.zMax,
          yMin: d.y - slabThick,
          yMax: d.y - 0.15,
          isDeckBase: true,
          deckId: d.id,
          deckY: d.y,
        });

        // Bridge guardrail collision matched closely to visible rails and inset from open ramp ends to prevent snagging
        this.solids.push({ xMin: d.xMin + 0.45, xMax: d.xMax - 0.45, zMin: d.zMin, zMax: d.zMin + 0.42, yMin: d.y - 0.1, yMax: d.y + 2.2, isGuardrail: true });
        this.solids.push({ xMin: d.xMin + 0.45, xMax: d.xMax - 0.45, zMin: d.zMax - 0.42, zMax: d.zMax, yMin: d.y - 0.1, yMax: d.y + 2.2, isGuardrail: true });

        // 4 sturdy corner support pillars underneath bridge (leaves wide center clear to drive under!)
        const pGeo = new THREE.CylinderGeometry(0.62, 0.72, d.y - slabThick, 10);
        const px = [d.xMin + 0.9, d.xMax - 0.9];
        const pz = [d.zMin + 0.9, d.zMax - 0.9];
        for (const x of px) {
          for (const z of pz) {
            const pillar = new THREE.Mesh(pGeo, pillarMat);
            pillar.position.set(x, (d.y - slabThick) / 2, z);
            this.group.add(pillar);
            this.solids.push({ xMin: x - 0.65, xMax: x + 0.65, zMin: z - 0.65, zMax: z + 0.65, yMin: 0, yMax: d.y - slabThick });
          }
        }
      }
    }
  }

  _buildRamps() {
    const t = this.theme;
    // Scale cloned textures for ExtrudeGeometry world-unit UVs to avoid moire & preserve crisp tiling
    const rampTopTex = this.deckTex.clone();
    rampTopTex.needsUpdate = true;
    rampTopTex.repeat.set(0.26, 0.26);
    this._registerThemeTex(rampTopTex);

    const rampSideTex = this.wallTex.clone();
    rampSideTex.needsUpdate = true;
    rampSideTex.repeat.set(0.22, 0.22);
    this._registerThemeTex(rampSideTex);

    const rampMat = new THREE.MeshStandardMaterial({
      map: rampTopTex,
      color: t.id === 'neon' ? 0x9fb2ff : 0xcdd6e6,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: t.deckTrim,
      roughness: 0.4,
      metalness: 0.14,
      emissive: t.id === 'neon' ? t.deckTrim : 0x000000,
      emissiveIntensity: t.id === 'neon' ? 0.45 : 0,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: rampSideTex,
      color: t.id === 'neon' ? 0x6270b8 : 0xf4f7fc,
      roughness: 0.85,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const boostMat = new THREE.MeshBasicMaterial({
      map: this.boostTex,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    for (const r of this.ramps) {
      const w = r.xMax - r.xMin;
      const d = r.zMax - r.zMin;
      const cx = (r.xMin + r.xMax) / 2;
      const cz = (r.zMin + r.zMax) / 2;
      const dy = r.yHigh - r.yLow;

      const isX = r.dir === '+x' || r.dir === '-x';
      const run = isX ? w : d;
      const width = isX ? d : w;

      // Single solid, closed ExtrudeGeometry wedge per ramp (zero overlapping slab or back-wall boxes!)
      const embedY = 0.15;
      const runEff = r.connectedDeckId ? run - 0.04 : run;
      const lipY = 0.02;
      const shape = new THREE.Shape();
      shape.moveTo(0, -embedY);
      shape.lineTo(runEff, -embedY);
      shape.lineTo(runEff, dy);
      shape.lineTo(0, lipY);
      shape.closePath();

      const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
      wedgeGeo.translate(-run / 2, r.yLow, -width / 2);
      wedgeGeo.computeVertexNormals();
      wedgeGeo.computeBoundingBox();
      wedgeGeo.computeBoundingSphere();

      // Group 0 = side triangular caps (sideMat); Group 1 = top driving slope, back & embedded bottom (rampMat)
      const wedgeMesh = new THREE.Mesh(wedgeGeo, [sideMat, rampMat]);
      wedgeMesh.position.set(cx, 0, cz);
      wedgeMesh.castShadow = true;
      wedgeMesh.receiveShadow = true;
      wedgeMesh.frustumCulled = false;
      wedgeMesh.userData.isRampWedge = true;
      wedgeMesh.userData.singleSolidRamp = true;
      if (r.dir === '+x') wedgeMesh.rotation.y = 0;
      else if (r.dir === '-x') wedgeMesh.rotation.y = Math.PI;
      else if (r.dir === '+z') wedgeMesh.rotation.y = -Math.PI / 2;
      else if (r.dir === '-z') wedgeMesh.rotation.y = Math.PI / 2;
      this.group.add(wedgeMesh);

      // Compute exact slope frame for non-coplanar side trim rails & normal-offset boost pad
      const slopeDy = dy - lipY;
      const slopeLen = Math.hypot(runEff, slopeDy);
      const slopeAngle = Math.atan2(slopeDy, runEff);
      let fwdX = 0;
      let fwdZ = 0;
      let yaw = 0;
      if (r.dir === '+z') { fwdZ = 1; yaw = 0; }
      else if (r.dir === '-z') { fwdZ = -1; yaw = Math.PI; }
      else if (r.dir === '+x') { fwdX = 1; yaw = Math.PI / 2; }
      else if (r.dir === '-x') { fwdX = -1; yaw = -Math.PI / 2; }

      const midShift = (runEff - run) * 0.5;
      const midX = cx + fwdX * midShift;
      const midY = r.yLow + (lipY + dy) * 0.5;
      const midZ = cz + fwdZ * midShift;

      const slopeGroup = new THREE.Group();
      slopeGroup.position.set(midX, midY, midZ);
      slopeGroup.rotation.order = 'YXZ';
      slopeGroup.rotation.y = yaw;
      slopeGroup.rotation.x = -slopeAngle;
      this.group.add(slopeGroup);

      // Side glowing trim rails placed strictly outside the solid wedge walls (zero coplanar faces)
      const stripGeo = new THREE.BoxGeometry(0.24, 0.3, slopeLen);
      for (const side of [-1, 1]) {
        const strip = new THREE.Mesh(stripGeo, trimMat);
        strip.position.set(side * (width / 2 + 0.13), 0.08, 0);
        strip.frustumCulled = false;
        slopeGroup.add(strip);
      }

      // Striped boost pad offset a full +0.065 units strictly along the ramp's outward surface normal
      if (r.hasBoost) {
        const padW = Math.min(width * 0.62, 4.4);
        const padL = slopeLen * 0.72;
        const padGeo = new THREE.PlaneGeometry(padW, padL);
        padGeo.computeVertexNormals();
        padGeo.computeBoundingBox();
        padGeo.computeBoundingSphere();
        const pad = new THREE.Mesh(padGeo, boostMat);
        pad.rotation.x = -Math.PI / 2;
        pad.rotation.z = Math.PI;
        pad.position.set(0, 0.065, 0);
        pad.frustumCulled = false;
        pad.userData.isRampBoost = true;
        pad.userData.normalOffset = 0.065;
        slopeGroup.add(pad);

        let dirX = 0;
        let dirZ = 0;
        if (r.dir === '+x') dirX = 1;
        else if (r.dir === '-x') dirX = -1;
        else if (r.dir === '+z') dirZ = 1;
        else if (r.dir === '-z') dirZ = -1;

        this.boostPads.push({
          xMin: r.xMin + 0.5,
          xMax: r.xMax - 0.5,
          zMin: r.zMin + 0.5,
          zMax: r.zMax - 0.5,
          yMin: r.yLow - 0.5,
          yMax: r.yHigh + 1.5,
          dirX,
          dirZ,
        });
      }
    }

    // 4 flat ground boost pads on outer corners for extra arcade speed!
    const flatPads = [
      { x: -24, z: -48, dirX: 1, dirZ: 0 },
      { x: 24, z: 48, dirX: -1, dirZ: 0 },
      { x: 48, z: -24, dirX: 0, dirZ: 1 },
      { x: -48, z: 24, dirX: 0, dirZ: -1 },
    ];
    for (const p of flatPads) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 7.6), boostMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.atan2(p.dirX, p.dirZ) + Math.PI;
      mesh.position.set(p.x, 0.065, p.z);
      mesh.frustumCulled = false;
      this.group.add(mesh);

      const hw = p.dirX !== 0 ? 3.8 : 2.4;
      const hd = p.dirZ !== 0 ? 3.8 : 2.4;
      this.boostPads.push({
        xMin: p.x - hw,
        xMax: p.x + hw,
        zMin: p.z - hd,
        zMax: p.z + hd,
        yMin: -0.5,
        yMax: 1.5,
        dirX: p.dirX,
        dirZ: p.dirZ,
      });
    }
  }

  _buildCoverBlocks() {
    const t = this.theme;
    const mat = new THREE.MeshStandardMaterial({
      map: this.wallTex,
      roughness: 0.82,
      metalness: 0.05,
    });
    const isDark = t.id === 'neon' || t.id === 'space';
    const capMat = new THREE.MeshStandardMaterial({
      color: t.blockAccent,
      roughness: 0.42,
      metalness: 0.12,
      emissive: isDark ? t.blockAccent : 0x000000,
      emissiveIntensity: isDark ? 0.55 : 0,
    });

    const blocks = [
      // 4 Inner plaza chokepoint pillars
      { x: -16.5, z: -16.5, w: 4.5, h: 4.2, d: 4.5 },
      { x: 16.5, z: -16.5, w: 4.5, h: 4.2, d: 4.5 },
      { x: -16.5, z: 16.5, w: 4.5, h: 4.2, d: 4.5 },
      { x: 16.5, z: 16.5, w: 4.5, h: 4.2, d: 4.5 },
      // 4 Outer tactical cover barriers
      { x: -24, z: -12, w: 7.5, h: 2.6, d: 2.4 },
      { x: 24, z: 12, w: 7.5, h: 2.6, d: 2.4 },
      { x: 12, z: -24, w: 2.4, h: 2.6, d: 7.5 },
      { x: -12, z: 24, w: 2.4, h: 2.6, d: 7.5 },
    ];

    for (const b of blocks) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat);
      mesh.position.set(b.x, b.h / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.28, 0.48, b.d + 0.28), capMat);
      cap.position.set(b.x, b.h + 0.08, b.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.group.add(cap);

      this.solids.push({
        xMin: b.x - b.w / 2,
        xMax: b.x + b.w / 2,
        zMin: b.z - b.d / 2,
        zMax: b.z + b.d / 2,
        yMin: 0,
        yMax: b.h + 0.3,
      });
    }
  }

  _buildCrates() {
    const t = this.theme;
    const isDark = t.id === 'neon' || t.id === 'space';
    const crateGeo = new THREE.BoxGeometry(2.4, 2.4, 2.4);
    const crateMat = new THREE.MeshStandardMaterial({
      map: this.crateTex,
      roughness: isDark ? 0.42 : 0.86,
      metalness: isDark ? 0.25 : 0.02,
      emissive: t.id === 'space' ? 0x102848 : t.id === 'neon' ? 0x1c0d38 : 0x000000,
      emissiveIntensity: isDark ? 0.48 : 0,
    });
    const shadowGeo = new THREE.PlaneGeometry(3.55, 3.55);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });

    const positions = [
      // Ground clusters near mid-ring
      { x: -31, z: -13, y: 0 }, { x: -31, z: -10.2, y: 0 },
      { x: 31, z: 13, y: 0 }, { x: 31, z: 10.2, y: 0 },
      { x: 13, z: -31, y: 0 }, { x: -13, z: 31, y: 0 },
      { x: -31, z: 12, y: 0 }, { x: 31, z: -12, y: 0 },
      // Elevated central plaza corner crates
      { x: -7.5, z: -7.5, y: 3.2 }, { x: 7.5, z: -7.5, y: 3.2 },
      { x: -7.5, z: 7.5, y: 3.2 }, { x: 7.5, z: 7.5, y: 3.2 },
    ];

    for (const p of positions) {
      const grp = new THREE.Group();
      const box = new THREE.Mesh(crateGeo, crateMat);
      box.position.y = 1.2;
      box.castShadow = true;
      box.receiveShadow = true;
      grp.add(box);

      // Soft contact blob shadow directly underneath every crate
      const cShadow = new THREE.Mesh(shadowGeo, shadowMat);
      cShadow.position.y = 0.04;
      grp.add(cShadow);

      grp.position.set(p.x, p.y, p.z);
      this.group.add(grp);

      this.crates.push({
        x: p.x,
        y: p.y,
        z: p.z,
        half: 1.2,
        height: 2.4,
        hp: 25,
        alive: true,
        respawnTimer: 0,
        mesh: grp,
      });
    }
  }

  _buildItemBoxes() {
    const H = 3.2;
    const locations = [
      // Central high-ground crown spot
      { x: 0, z: 0, y: H },
      // Atop the 4 elevated corner bridges
      { x: -31, z: -30, y: H },
      { x: 31, z: -30, y: H },
      { x: -31, z: 30, y: H },
      { x: 31, z: 30, y: H },
      // Central plaza intersections (ground level)
      { x: 0, z: -28, y: 0 },
      { x: 0, z: 28, y: 0 },
      { x: -28, z: 0, y: 0 },
      { x: 28, z: 0, y: 0 },
      // Outer fast lanes
      { x: -45, z: -45, y: 0 },
      { x: 45, z: -45, y: 0 },
      { x: 45, z: 45, y: 0 },
    ];

    const boxGeo = new THREE.BoxGeometry(1.9, 1.9, 1.9);
    const boxMat = new THREE.MeshStandardMaterial({
      map: this.boxTex,
      roughness: 0.22,
      metalness: 0.15,
      emissive: 0xff9d00,
      emissiveIntensity: 0.28,
    });
    const ringGeo = new THREE.RingGeometry(1.05, 1.48, 22);
    ringGeo.rotateX(-Math.PI / 2);
    const shadowGeo = new THREE.PlaneGeometry(3.1, 3.1);
    shadowGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < locations.length; i++) {
      const loc = locations[i];
      const mesh = new THREE.Mesh(boxGeo, boxMat);
      mesh.position.set(loc.x, loc.y + 1.55, loc.z);
      mesh.castShadow = true;
      this.group.add(mesh);

      // Soft contact blob shadow beneath every Mystery Box
      const bShadowMat = new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      });
      const shadow = new THREE.Mesh(shadowGeo, bShadowMat);
      shadow.position.set(loc.x, loc.y + 0.05, loc.z);
      this.group.add(shadow);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd147,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(loc.x, loc.y + 0.08, loc.z);
      this.group.add(ring);

      this.itemBoxes.push({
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
  }

  _buildScenery(isRace = false) {
    const t = this.theme;
    const minRadius = isRace ? 112 : 76;

    if (t.id === 'space') {
      // Floating low-poly asteroid field + hovering orbital satellites/beacons outside arena/track
      const rockMats = [
        new THREE.MeshStandardMaterial({ color: 0x4b4a6e, roughness: 0.88, metalness: 0.12 }),
        new THREE.MeshStandardMaterial({ color: 0x353b5c, roughness: 0.85, metalness: 0.18 }),
        new THREE.MeshStandardMaterial({ color: 0x5c477a, roughness: 0.84, metalness: 0.14 }),
      ];
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + (i % 3) * 0.12;
        const dist = minRadius + 14 + (i % 5) * 18;
        const y = -8 + (i % 6) * 10;
        const m = new THREE.Mesh(rockGeo, rockMats[i % rockMats.length]);
        const sx = 2.6 + (i % 4) * 1.6;
        const sy = 2.0 + ((i + 1) % 3) * 1.4;
        const sz = 2.4 + ((i + 2) % 4) * 1.5;
        m.scale.set(sx, sy, sz);
        m.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
        m.rotation.set(i * 0.5, i * 0.9, i * 0.3);
        this.group.add(m);
        this.spaceProps.push({
          mesh: m,
          kind: 'asteroid',
          baseY: y,
          phase: i * 0.7,
          spinX: 0.18 + (i % 3) * 0.08,
          spinY: 0.22 + (i % 4) * 0.07,
        });
      }

      // 6 Floating orbital satellites / navigation beacon pylons with glowing solar wings
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.28, metalness: 0.65 });
      const panelMat = new THREE.MeshStandardMaterial({
        color: 0x1e40af,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.42,
        roughness: 0.25,
        metalness: 0.5,
      });
      const beaconCols = [0x38f9ff, 0xb85cff];
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + 0.35;
        const dist = minRadius + 12 + (i % 2) * 14;
        const y = 18 + (i % 3) * 8;
        const sat = new THREE.Group();
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), bodyMat);
        sat.add(core);
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.22, 2.4), panelMat);
          wing.position.x = side * 5.2;
          sat.add(wing);
        }
        const ledMat = new THREE.MeshBasicMaterial({ color: beaconCols[i % 2] });
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), ledMat);
        beacon.position.y = 2.9;
        sat.add(beacon);

        sat.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
        sat.lookAt(0, y, 0);
        this.group.add(sat);
        this.spaceProps.push({
          mesh: sat,
          kind: 'satellite',
          baseY: y,
          phase: i * 1.1,
          beaconMat: ledMat,
        });
      }
      return;
    }

    if (t.id === 'sunny') {
      // Bright stadium light towers & cheerful low-poly banner arches outside perimeter
      const poleMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff8c9 });
      const treeTrunkMat = new THREE.MeshLambertMaterial({ color: 0x8d5a2b });
      const bannerColors = [0xff3855, 0x2488ff, 0xffca28, 0x36d956];

      const towerDist = isRace ? 114 : 74;
      const towerSpots = [
        [-towerDist, -towerDist], [towerDist, -towerDist], [-towerDist, towerDist], [towerDist, towerDist],
      ];
      for (const [x, z] of towerSpots) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(2.6, 36, 2.6), poleMat);
        pole.position.set(x, 18, z);
        this.group.add(pole);

        const head = new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 2.2), lampMat);
        head.position.set(x, 36, z);
        head.lookAt(0, 0, 0);
        this.group.add(head);
      }

      // Stylized grandstand bleachers on N/S/E/W (outside track perimeter)
      const standMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
      const standDist = isRace ? 115 : 75;
      for (let i = 0; i < 4; i++) {
        const grp = new THREE.Group();
        for (let step = 0; step < 3; step++) {
          const row = new THREE.Mesh(new THREE.BoxGeometry(72, 2.6, 4.5), step === 2 ? new THREE.MeshLambertMaterial({ color: bannerColors[i] }) : standMat);
          row.position.set(0, 1.3 + step * 2.5, -standDist - step * 4.5);
          grp.add(row);
        }
        grp.rotation.y = (i * Math.PI) / 2;
        this.group.add(grp);
      }

      // Simple stylized two-tier toon trees scattered outside corners
      const toonMap = getToonGradientMap();
      const toonLeafA = new THREE.MeshToonMaterial({ color: 0x2ec456, gradientMap: toonMap });
      const toonLeafB = new THREE.MeshToonMaterial({ color: 0x229c45, gradientMap: toonMap });
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + 0.19;
        const dist = (isRace ? 124 : 88) + (i % 3) * 14;
        const tx = Math.cos(ang) * dist;
        const tz = Math.sin(ang) * dist;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 4.8, 7), treeTrunkMat);
        trunk.position.set(tx, 2.4, tz);
        const lowCanopy = new THREE.Mesh(new THREE.ConeGeometry(4.8, 7.2, 8), toonLeafB);
        lowCanopy.position.set(tx, 7.0, tz);
        const topCanopy = new THREE.Mesh(new THREE.ConeGeometry(3.5, 6.2, 8), toonLeafA);
        topCanopy.position.set(tx, 10.6, tz);
        this.group.add(trunk, lowCanopy, topCanopy);
      }
    } else {
      // Neon Rooftop skyline towers with glowing accent bands
      const towerMat = new THREE.MeshLambertMaterial({ color: 0x151a38 });
      const glowMats = [
        new THREE.MeshBasicMaterial({ color: 0x00f0ff }),
        new THREE.MeshBasicMaterial({ color: 0xff2bd6 }),
        new THREE.MeshBasicMaterial({ color: 0x964bff }),
      ];

      for (let i = 0; i < 28; i++) {
        const ang = (i / 28) * Math.PI * 2;
        const dist = (isRace ? 122 : 84) + (i % 4) * 18;
        const w = 10 + (i % 3) * 6;
        const h = 24 + ((i * 17) % 52);
        const tx = Math.cos(ang) * dist;
        const tz = Math.sin(ang) * dist;

        const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), towerMat);
        bldg.position.set(tx, h / 2 - 12, tz);
        this.group.add(bldg);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.9, w + 0.4), glowMats[i % glowMats.length]);
        cap.position.set(tx, h - 12, tz);
        this.group.add(cap);
      }
    }
  }

  // Local ramp coordinates separating open low entrance (u=0) / open top exit (u=run)
  // from closed tall sides (|v|>=halfW) and jump-ramp backs (u>=run when isJump).
  getRampLocal(r, x, z) {
    const cx = (r.xMin + r.xMax) * 0.5;
    const cz = (r.zMin + r.zMax) * 0.5;
    let run, halfW, u, v, fwdX, fwdZ, sideX, sideZ;
    if (r.dir === '+z') {
      run = r.zMax - r.zMin;
      halfW = (r.xMax - r.xMin) * 0.5;
      u = z - r.zMin;
      v = x - cx;
      fwdX = 0; fwdZ = 1; sideX = 1; sideZ = 0;
    } else if (r.dir === '-z') {
      run = r.zMax - r.zMin;
      halfW = (r.xMax - r.xMin) * 0.5;
      u = r.zMax - z;
      v = x - cx;
      fwdX = 0; fwdZ = -1; sideX = 1; sideZ = 0;
    } else if (r.dir === '+x') {
      run = r.xMax - r.xMin;
      halfW = (r.zMax - r.zMin) * 0.5;
      u = x - r.xMin;
      v = z - cz;
      fwdX = 1; fwdZ = 0; sideX = 0; sideZ = 1;
    } else {
      run = r.xMax - r.xMin;
      halfW = (r.zMax - r.zMin) * 0.5;
      u = r.xMax - x;
      v = z - cz;
      fwdX = -1; fwdZ = 0; sideX = 0; sideZ = 1;
    }
    const t = Math.max(0, Math.min(1, u / run));
    const surfaceY = r.yLow + (r.yHigh - r.yLow) * t;
    return { run, halfW, u, v, t, surfaceY, fwdX, fwdZ, sideX, sideZ };
  }

  // Converts ramp-local (u, v) coordinates back to world (x, z)
  rampLocalToWorld(r, loc, u, v) {
    const cx = (r.xMin + r.xMax) * 0.5;
    const cz = (r.zMin + r.zMax) * 0.5;
    const du = u - loc.run * 0.5;
    return {
      x: cx + loc.fwdX * du + loc.sideX * v,
      z: cz + loc.fwdZ * du + loc.sideZ * v,
    };
  }

  _clampWallVelocity(kart, nx, nz) {
    const vn = kart.vx * nx + kart.vz * nz;
    if (vn < 0) {
      kart.vx -= nx * vn * 1.2;
      kart.vz -= nz * vn * 1.2;
      const fx = Math.sin(kart.heading);
      const fz = Math.cos(kart.heading);
      const fwdDot = fx * nx + fz * nz;
      const projSpeed = kart.vx * fx + kart.vz * fz;
      if (kart.speed > 0 && fwdDot < -0.2) {
        kart.speed = Math.max(-3.5, Math.min(kart.speed, projSpeed));
      } else if (kart.speed < 0 && fwdDot > 0.2) {
        kart.speed = Math.min(3.5, Math.max(kart.speed, projSpeed));
      }
    }
  }

  getRampHeightAt(r, x, z) {
    return this.getRampLocal(r, x, z).surfaceY;
  }

  // Returns terrain height, slope & boost pad info, respecting step-up limit so karts cannot snap onto tall sides/backs.
  sampleSurface(x, z, currentY = 0, maxStepUp = PHYSICS.STEP_UP_MAX, onRampHint = false) {
    if (this.layoutMode === 'race') {
      return this.raceTrack.sampleSurface(x, z);
    }
    if (this.layoutMode === 'sandbox') {
      return {
        groundY: 0,
        onRamp: false,
        onBridge: false,
        slopeX: 0,
        slopeZ: 0,
        onBoostPad: false,
        boostDirX: 0,
        boostDirZ: 0,
        isJumpLip: false,
      };
    }
    let groundY = 0;
    let onRamp = false;
    let onBridge = false;
    let slopeX = 0;
    let slopeZ = 0;
    let isJumpLip = false;

    const rampStepTol = onRampHint ? Math.max(maxStepUp, 0.95) : maxStepUp;

    // 1. Check ramps FIRST using exact local slope coordinates
    for (const r of this.ramps) {
      const loc = this.getRampLocal(r, x, z);
      const uEndPad = (onRampHint && !r.isJump) ? 0.25 : 0;
      if (loc.u >= -0.05 && loc.u <= loc.run + uEndPad && Math.abs(loc.v) <= loc.halfW + 0.05) {
        if (loc.surfaceY > currentY + rampStepTol) continue;
        if (loc.surfaceY >= groundY - 0.45) {
          groundY = Math.max(groundY, loc.surfaceY);
          onRamp = true;
          const slope = (r.yHigh - r.yLow) / loc.run;
          slopeX = loc.fwdX * slope;
          slopeZ = loc.fwdZ * slope;
          if (r.isJump && loc.t > 0.78) isJumpLip = true;
        }
      }
    }

    // 2. Check elevated decks — forgiving step-up ONLY when transitioning directly off a connected ramp
    const deckStepTol = (onRamp || onRampHint) ? Math.max(maxStepUp, 1.15) : maxStepUp;
    for (const d of this.decks) {
      if (x >= d.xMin - 0.5 && x <= d.xMax + 0.5 && z >= d.zMin - 0.5 && z <= d.zMax + 0.5) {
        if (d.y <= currentY + deckStepTol) {
          if (d.y >= groundY) {
            groundY = d.y;
            onBridge = true;
          }
        }
      }
    }

    // 3. Check boost pads
    let onBoostPad = false;
    let boostDirX = 0;
    let boostDirZ = 0;
    for (const p of this.boostPads) {
      if (x >= p.xMin && x <= p.xMax && z >= p.zMin && z <= p.zMax && currentY >= p.yMin && currentY <= p.yMax) {
        onBoostPad = true;
        boostDirX = p.dirX;
        boostDirZ = p.dirZ;
        break;
      }
    }

    return { groundY, onRamp, onBridge, slopeX, slopeZ, onBoostPad, boostDirX, boostDirZ, isJumpLip };
  }

  resolveKartCollisions(kart, particles, audio, prevX = kart.x, prevY = kart.y, prevZ = kart.z) {
    if (this.layoutMode === 'race') {
      this.raceTrack.resolveKartCollisions(kart, audio, (k, nx, nz) => this._clampWallVelocity(k, nx, nz));
      return;
    }
    const r = kart.radius;
    let bumped = false;

    // 1. Perimeter walls
    const lim = WALL_POS - r;
    if (kart.x < -lim) { kart.x = -lim; this._clampWallVelocity(kart, 1, 0); bumped = true; }
    else if (kart.x > lim) { kart.x = lim; this._clampWallVelocity(kart, -1, 0); bumped = true; }
    if (kart.z < -lim) { kart.z = -lim; this._clampWallVelocity(kart, 0, 1); bumped = true; }
    else if (kart.z > lim) { kart.z = lim; this._clampWallVelocity(kart, 0, -1); bumped = true; }

    // 2. Angled chamfer corners (|x| + |z| <= 2*WALL_POS - CORNER_CUT - r*sqrt(2))
    const maxSum = WALL_POS * 2 - CORNER_CUT - r * 1.15;
    const sum = Math.abs(kart.x) + Math.abs(kart.z);
    if (sum > maxSum) {
      const over = (sum - maxSum) * 0.5;
      const sx = kart.x >= 0 ? 1 : -1;
      const sz = kart.z >= 0 ? 1 : -1;
      kart.x -= sx * over;
      kart.z -= sz * over;
      this._clampWallVelocity(kart, -sx * Math.SQRT1_2, -sz * Math.SQRT1_2);
      bumped = true;
    }

    // Dev Sandbox has zero interior decks, ramps, pillars, cover blocks, or crates
    if (this.layoutMode === 'sandbox') {
      if (bumped && kart.isPlayer && Math.abs(kart.speed) > 8 && kart.bumpSoundCooldown <= 0) {
        kart.bumpSoundCooldown = 0.25;
        audio?.playBump();
      }
      return;
    }

    // Detect any connected ramp the kart is legitimately ON TOP OF near the top seam so deck/bridge slabs never block exit
    const connectedDeckIds = new Set();
    for (const rm of this.ramps) {
      if (!rm.connectedDeckId) continue;
      const loc = this.getRampLocal(rm, kart.x, kart.z);
      if (
        Math.abs(loc.v) <= loc.halfW + 0.25 &&
        loc.u >= loc.run - r - 1.8 &&
        loc.u <= loc.run + r + 0.8 &&
        kart.y >= loc.surfaceY - 0.5 &&
        kart.y >= rm.yHigh - 1.05
      ) {
        connectedDeckIds.add(rm.connectedDeckId);
      }
    }

    // 3. Solid AABBs (cover blocks, pillars, bridge guardrails, central base, bridge slabs)
    for (const s of this.solids) {
      if (kart.y + 1.2 < s.yMin || kart.y > s.yMax) continue;
      if (s.isDeckBase && connectedDeckIds.has(s.deckId)) continue;
      const cx = Math.max(s.xMin, Math.min(kart.x, s.xMax));
      const cz = Math.max(s.zMin, Math.min(kart.z, s.zMax));
      const dx = kart.x - cx;
      const dz = kart.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < r * r) {
        const dist = Math.sqrt(distSq);
        let nx = 0, nz = 0;
        if (dist > 0.0001) {
          const push = r - dist;
          nx = dx / dist;
          nz = dz / dist;
          kart.x += nx * push;
          kart.z += nz * push;
        } else {
          // Inside box edge hard clamp
          const dl = Math.abs(kart.x - s.xMin);
          const dr = Math.abs(s.xMax - kart.x);
          const dt = Math.abs(kart.z - s.zMin);
          const db = Math.abs(s.zMax - kart.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) { kart.x = s.xMin - r; nx = -1; }
          else if (m === dr) { kart.x = s.xMax + r; nx = 1; }
          else if (m === dt) { kart.z = s.zMin - r; nz = -1; }
          else { kart.z = s.zMax + r; nz = 1; }
        }
        this._clampWallVelocity(kart, nx, nz);
        bumped = true;
      }
    }

    // 3b. Hard-clamped closed ramp walls + anti-tunneling under-ramp ejection
    for (const rm of this.ramps) {
      const loc = this.getRampLocal(rm, kart.x, kart.z);
      if (loc.u < -r - 0.2 || loc.u > loc.run + r + 0.2 || Math.abs(loc.v) > loc.halfW + r + 0.2) {
        continue;
      }

      // Airborne well above this ramp surface: no wall collision
      if (kart.y >= loc.surfaceY + 0.2) continue;

      const prevLoc = this.getRampLocal(rm, prevX, prevZ);

      // Check if kart is legitimately on top of the ramp slope (entered via open low entrance or connected top deck)
      const cameFromSide = Math.abs(prevLoc.v) > loc.halfW + 0.12 && prevLoc.u > 0.45;
      const cameFromClosedBack = prevLoc.u > loc.run + 0.1 && prevY < rm.yHigh - 0.55;
      const onTopOfRamp =
        kart.y >= loc.surfaceY - 0.5 &&
        prevY >= prevLoc.surfaceY - 0.55 &&
        !cameFromSide &&
        !cameFromClosedBack;

      if (onTopOfRamp) continue;

      // Closed solid region of ramp in local (u, v) space:
      // - Left wall (v = -halfW) & Right wall (v = +halfW)
      // - Back wall (u = run) is ALWAYS closed when kart.y < rm.yHigh - 0.55 (including bridge ramps from underpasses!)
      const uStart = cameFromSide
        ? 0.45
        : Math.max(0.45, Math.min(loc.run, ((kart.y + 0.5 - rm.yLow) / Math.max(0.01, rm.yHigh - rm.yLow)) * loc.run));
      const backClosed = rm.isJump || kart.y < rm.yHigh - 0.55;

      // CASE A: Kart center is INSIDE the ramp's 2D footprint underneath the slope -> immediately eject out nearest closed wall!
      if (loc.u >= uStart && loc.u <= loc.run && Math.abs(loc.v) <= loc.halfW) {
        const dLeft = loc.halfW + loc.v;
        const dRight = loc.halfW - loc.v;
        const dBack = backClosed ? (loc.run - loc.u) : Infinity;

        let newU = loc.u;
        let newV = loc.v;
        let nx = 0, nz = 0;

        if (dLeft <= dRight && dLeft <= dBack) {
          newV = -loc.halfW - r;
          nx = -loc.sideX; nz = -loc.sideZ;
        } else if (dRight <= dBack) {
          newV = loc.halfW + r;
          nx = loc.sideX; nz = loc.sideZ;
        } else {
          newU = loc.run + r;
          nx = loc.fwdX; nz = loc.fwdZ;
        }

        const wPos = this.rampLocalToWorld(rm, loc, newU, newV);
        kart.x = wPos.x;
        kart.z = wPos.z;
        this._clampWallVelocity(kart, nx, nz);
        bumped = true;
        continue;
      }

      // CASE B: Kart center is outside [uStart, run] x [-halfW, +halfW], check circle-vs-closed-walls overlap
      const cu = Math.max(uStart, Math.min(loc.u, loc.run));
      const cv = Math.max(-loc.halfW, Math.min(loc.v, loc.halfW));

      // Never block the open front entrance lane (approaching uStart from u < uStart inside the lane width)
      if (loc.u < uStart && Math.abs(loc.v) <= loc.halfW - 0.05) continue;
      // Never block the open top exit when at deck height
      if (!backClosed && loc.u > loc.run && Math.abs(loc.v) <= loc.halfW - 0.05) continue;

      const du = loc.u - cu;
      const dv = loc.v - cv;
      const distSq = du * du + dv * dv;
      if (distSq >= r * r) continue;

      const contactT = Math.max(0, Math.min(1, cu / loc.run));
      const contactY = rm.yLow + (rm.yHigh - rm.yLow) * contactT;
      if (!cameFromSide && contactY <= kart.y + 0.5) continue;

      let nu = 0, nv = 0;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nu = du / dist;
        nv = dv / dist;
      } else {
        nv = loc.v >= 0 ? 1 : -1;
      }

      const clampedU = cu + nu * r;
      const clampedV = cv + nv * r;
      const wPos = this.rampLocalToWorld(rm, loc, clampedU, clampedV);
      kart.x = wPos.x;
      kart.z = wPos.z;

      const nx = loc.fwdX * nu + loc.sideX * nv;
      const nz = loc.fwdZ * nu + loc.sideZ * nv;
      this._clampWallVelocity(kart, nx, nz);
      bumped = true;
    }

    // 4. Destructible crates (smash if boosting/shielded or fast; otherwise bounce)
    for (const c of this.crates) {
      if (!c.alive) continue;
      if (kart.y + 1.2 < c.y || kart.y > c.y + c.height) continue;
      const dx = kart.x - c.x;
      const dz = kart.z - c.z;
      const minD = r + c.half;
      if (Math.abs(dx) < minD && Math.abs(dz) < minD) {
        if (kart.shieldTimer > 0 || kart.boostTimer > 0 || Math.abs(kart.speed) > 28) {
          this.breakCrate(c, particles, audio);
          kart.speed *= 0.94;
        } else {
          if (Math.abs(dx) > Math.abs(dz)) {
            kart.x = c.x + Math.sign(dx || 1) * minD;
          } else {
            kart.z = c.z + Math.sign(dz || 1) * minD;
          }
          kart.speed *= 0.7;
          bumped = true;
        }
      }
    }

    if (bumped && kart.isPlayer && Math.abs(kart.speed) > 8 && kart.bumpSoundCooldown <= 0) {
      kart.bumpSoundCooldown = 0.25;
      audio?.playBump();
    }
  }

  breakCrate(c, particles, audio) {
    if (!c.alive) return;
    c.alive = false;
    c.respawnTimer = CRATE_RESPAWN;
    c.mesh.visible = false;
    particles?.spawnCrateBreak(c.x, c.y + 1.2, c.z, this.theme.crateMain);
    audio?.playBump();
  }

  checkProjectileHit(x, y, z, radius, dmg, particles, audio) {
    if (this.layoutMode === 'race') {
      return this.raceTrack.checkProjectileHit(x, z, radius);
    }
    // Perimeter walls
    if (Math.abs(x) > WALL_POS - radius || Math.abs(z) > WALL_POS - radius) return true;
    const maxSum = WALL_POS * 2 - CORNER_CUT - radius * 1.1;
    if (Math.abs(x) + Math.abs(z) > maxSum) return true;
    if (this.layoutMode === 'sandbox') return false;

    // Solid cover / pillars
    for (const s of this.solids) {
      if (s.isGuardrail) continue;
      if (y + radius < s.yMin || y - radius > s.yMax) continue;
      if (x + radius > s.xMin && x - radius < s.xMax && z + radius > s.zMin && z - radius < s.zMax) {
        return true;
      }
    }

    // Destructible crates
    for (const c of this.crates) {
      if (!c.alive) continue;
      if (y + radius < c.y || y - radius > c.y + c.height) continue;
      if (Math.abs(x - c.x) < c.half + radius && Math.abs(z - c.z) < c.half + radius) {
        c.hp -= dmg;
        if (c.hp <= 0) {
          this.breakCrate(c, particles, audio);
        } else {
          particles?.spawnHitSparks(x, y, z, this.theme.crateMain);
        }
        return true;
      }
    }

    return false;
  }

  // Used by AI wall-avoidance probes
  isPointBlocked(x, y, z, pad = 1.6) {
    if (this.layoutMode === 'race') {
      return this.raceTrack.isPointBlocked(x, z, pad);
    }
    if (Math.abs(x) > WALL_POS - pad || Math.abs(z) > WALL_POS - pad) return true;
    if (Math.abs(x) + Math.abs(z) > WALL_POS * 2 - CORNER_CUT - pad * 1.2) return true;
    if (this.layoutMode === 'sandbox') return false;
    for (const s of this.solids) {
      if (y + 1 < s.yMin || y > s.yMax) continue;
      if (x > s.xMin - pad && x < s.xMax + pad && z > s.zMin - pad && z < s.zMax + pad) return true;
    }
    for (const rm of this.ramps) {
      const loc = this.getRampLocal(rm, x, z);
      if (loc.u <= 0.4) continue;
      const backClosed = rm.isJump || y < rm.yHigh - 0.55;
      if (backClosed && loc.u >= loc.run && loc.u < loc.run + pad && Math.abs(loc.v) < loc.halfW + pad) {
        return true;
      }
      if (loc.u > 0.4 && loc.u <= loc.run + pad * 0.5 && Math.abs(loc.v) <= loc.halfW + pad) {
        if (loc.surfaceY > y + 0.5) return true;
      }
    }
    return false;
  }

  collectItemBox(box, particles, audio, isPlayer) {
    box.active = false;
    box.respawnTimer = ITEM_BOX_RESPAWN;
    box.mesh.visible = false;
    if (box.shadow) box.shadow.visible = false;
    particles?.spawnBoxShatter(box.x, box.y + 1.55, box.z);
    if (isPlayer) audio?.playBoxShatter();
  }

  resetDynamicObjects() {
    for (const box of this.itemBoxes) {
      box.active = true;
      box.respawnTimer = 0;
      box.mesh.visible = true;
      box.mesh.scale.setScalar(1);
      if (box.shadow) box.shadow.visible = true;
      box.ringMat.opacity = 0.72;
      box.ringMat.color.setHex(0xffd147);
    }
    for (const c of this.crates) {
      c.alive = true;
      c.hp = 25;
      c.respawnTimer = 0;
      c.mesh.visible = true;
      c.mesh.scale.setScalar(1);
    }
    this.hidePodium();
  }

  showPodium(topKarts) {
    this._clearGroup(this.podiumGroup);
    const isRace = this.layoutMode === 'race';
    const baseCenter = isRace ? { x: 72, y: 0, z: -2 } : { x: 0, y: 3.2, z: 0 };
    this.podiumCenter = baseCenter;
    const positions = [
      { x: baseCenter.x, z: baseCenter.z, h: 2.3, color: 0xffca28 },   // 1st
      { x: baseCenter.x - 4.2, z: baseCenter.z + 0.6, h: 1.5, color: 0xcbd5e1 }, // 2nd
      { x: baseCenter.x + 4.2, z: baseCenter.z + 0.8, h: 1.0, color: 0xd97706 },  // 3rd
    ];

    positions.forEach((p, idx) => {
      const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.32, metalness: 0.25 });
      const block = new THREE.Mesh(new THREE.BoxGeometry(3.6, p.h, 3.6), mat);
      block.position.set(p.x, baseCenter.y + p.h / 2, p.z);
      block.castShadow = true;
      block.receiveShadow = true;
      this.podiumGroup.add(block);

      const kart = topKarts[idx];
      if (kart) {
        kart.clearCombatEffects?.();
        kart.isShowcasePreview = true;
        kart.alive = true;
        kart.x = p.x;
        kart.y = baseCenter.y + p.h;
        kart.z = p.z;
        kart.heading = 0;
        kart.bodyGroup.position.set(0, 0, 0);
        kart.shieldMesh.visible = false;
        kart.root.visible = true;
        kart.updateVisuals(0.016, 0, baseCenter.y + p.h);
      }
    });

    this.podiumGroup.visible = true;
  }

  hidePodium() {
    this.podiumGroup.visible = false;
  }

  setCenterBoxVisible(visible) {
    const centerBox = this.itemBoxes[0];
    if (!centerBox) return;
    const show = Boolean(visible) && centerBox.active;
    centerBox.mesh.visible = show;
    if (centerBox.shadow) centerBox.shadow.visible = show;
    centerBox.ring.visible = Boolean(visible);
  }

  update(dt) {
    this.decorTime += dt;
    // Animate boost pad scrolling chevrons
    this.boostTex.offset.y -= dt * 2.4;

    // Slowly drift stylized sky clouds around the horizon
    for (const cl of this.clouds) {
      cl.ang += cl.speed * dt;
      cl.grp.position.set(Math.cos(cl.ang) * cl.radius, cl.height, Math.sin(cl.ang) * cl.radius);
      cl.grp.lookAt(0, cl.height, 0);
    }

    // Gently tumble asteroids, spin ringed planet, and pulse orbital satellite beacons in Outer Space
    for (const sp of this.spaceProps) {
      if (sp.kind === 'planet') {
        sp.mesh.rotation.y += sp.spinY * dt;
      } else if (sp.kind === 'asteroid') {
        sp.mesh.rotation.x += sp.spinX * dt;
        sp.mesh.rotation.y += sp.spinY * dt;
        sp.mesh.position.y = sp.baseY + Math.sin(this.decorTime * 0.7 + sp.phase) * 1.4;
      } else if (sp.kind === 'satellite') {
        sp.mesh.position.y = sp.baseY + Math.sin(this.decorTime * 1.1 + sp.phase) * 1.2;
        if (sp.beaconMat) {
          const pulse = 0.55 + 0.45 * Math.sin(this.decorTime * 3.8 + sp.phase);
          sp.beaconMat.color.setHSL(sp.phase % 2 > 1 ? 0.78 : 0.52, 0.95, 0.45 + pulse * 0.35);
        }
      }
    }

    // Smoothly rotate Garage showcase turntable when visible
    if (this.garageGroup.visible && this.garageDisc) {
      this.garageDisc.rotation.y += dt * 0.42;
      if (this.garageCone) {
        this.garageCone.material.opacity = (this.themeId === 'neon' || this.themeId === 'space' ? 0.09 : 0.11) + Math.sin(this.decorTime * 2.2) * 0.025;
      }
    }

    // Animate Mystery Item Boxes & contact shadows
    for (const box of this.itemBoxes) {
      if (box.active) {
        const bob = Math.sin(this.decorTime * 2.8 + box.phaseOffset) * 0.28;
        box.mesh.position.y = box.y + 1.55 + bob;
        box.mesh.rotation.y += dt * 1.9;
        box.mesh.rotation.x = Math.sin(this.decorTime * 1.6 + box.phaseOffset) * 0.22;
        if (box.mesh.scale.x < 1) {
          const s = Math.min(1, box.mesh.scale.x + dt * 4.5);
          box.mesh.scale.setScalar(s);
        }
        if (box.shadow) {
          box.shadow.visible = box.mesh.visible;
          const shScale = (0.88 - bob * 0.22) * box.mesh.scale.x;
          box.shadow.scale.setScalar(shScale);
        }
        box.ring.rotation.y += dt * 0.8;
      } else {
        if (box.shadow) box.shadow.visible = false;
        box.respawnTimer -= dt;
        if (box.respawnTimer <= 0) {
          box.active = true;
          box.mesh.visible = true;
          box.mesh.scale.setScalar(0.1);
          if (box.shadow) box.shadow.visible = true;
          box.ringMat.color.setHex(0xffd147);
          box.ringMat.opacity = 0.72;
          box.ring.scale.setScalar(1);
        } else {
          const prog = 1 - box.respawnTimer / ITEM_BOX_RESPAWN;
          box.ringMat.color.setHex(0x38bdf8);
          box.ringMat.opacity = 0.2 + prog * 0.45;
          box.ring.scale.setScalar(0.45 + prog * 0.55);
        }
      }
    }

    // Respawn destructible crates
    for (const c of this.crates) {
      if (!c.alive) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.alive = true;
          c.hp = 25;
          c.mesh.visible = true;
          c.mesh.scale.setScalar(0.1);
        }
      } else if (c.mesh.scale.x < 1) {
        c.mesh.scale.setScalar(Math.min(1, c.mesh.scale.x + dt * 4));
      }
    }
  }
}
