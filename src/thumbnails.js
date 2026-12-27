// Reusable offscreen Three.js 3D thumbnail renderer for Garage customization buttons.
// Renders actual in-game 3D heads, toppers, chassis, wheels, spoilers, and the Prism Nova
// flagship skin onto a transparent canvas, caches data URLs in memory, and disposes the
// temporary WebGL context once both Character & Kart catalogs are cached.

import * as THREE from 'three';
import {
  CHARACTER_STYLES,
  KART_CHASSIS,
  KART_HATS,
  KART_SPOILERS,
  KART_WHEELS,
  shopItemKey,
} from './config.js';
import {
  HEAD_RADIUS,
  buildChassisInto,
  buildCrimsonVisorDetailsInto,
  buildAndroidBodyInto,
  buildMintBreezeDetailsInto,
  buildPrismNovaDetailsInto,
  buildSpoilerInto,
  buildWheelsInto,
  createFaceMesh,
  createHatMesh,
  disposeGroupContents,
} from './kart.js';
import {
  getCrimsonVisorBodyTexture,
  getMintBreezeBodyTexture,
  getPrismNovaTexture,
  updateCrimsonVisorOledClock,
} from './materials.js';

const THUMB_SIZE = 112;

const thumbCache = new Map();
const generatedGroups = new Set();

let offscreenRenderer = null;
let offscreenScene = null;
let offscreenCam = null;
let stageGroup = null;
let rendererFailed = false;

function ensureOffscreenContext() {
  if (rendererFailed) return false;
  if (offscreenRenderer) return true;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;

    offscreenRenderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    offscreenRenderer.setPixelRatio(1);
    offscreenRenderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
    offscreenRenderer.setClearColor(0x000000, 0);
    offscreenRenderer.outputColorSpace = THREE.SRGBColorSpace;
    offscreenRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    offscreenRenderer.toneMappingExposure = 1.08;

    offscreenScene = new THREE.Scene();

    // Match the vibrant Sunny Garage hemisphere + warm sun + cool rim lighting
    const hemi = new THREE.HemisphereLight(0xbbe0ff, 0x3b4875, 1.15);
    offscreenScene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e3, 1.48);
    keyLight.position.set(4.5, 6.2, 5.4);
    offscreenScene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf6f0ea, 0.58);
    rimLight.position.set(-4.5, 3.0, -4.2);
    offscreenScene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfff1cc, 0.72);
    fillLight.position.set(2.5, 1.8, 3.8);
    offscreenScene.add(fillLight);

    stageGroup = new THREE.Group();
    offscreenScene.add(stageGroup);

    offscreenCam = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
    return true;
  } catch (err) {
    console.warn('Thumbnail WebGL renderer unavailable:', err);
    rendererFailed = true;
    return false;
  }
}

function disposeOffscreenContext() {
  if (stageGroup) {
    disposeGroupContents(stageGroup);
  }
  if (offscreenRenderer) {
    try {
      offscreenRenderer.dispose();
      offscreenRenderer.forceContextLoss?.();
    } catch {
      // Ignore WebGL disposal edge cases
    }
  }
  offscreenRenderer = null;
  offscreenScene = null;
  offscreenCam = null;
  stageGroup = null;
}

function makePreviewMats({
  primary = 0xff3855,
  accent = 0xf8fafc,
  headLight = 0xfff8cf,
  prism = false,
  crimson = false,
  mint = false,
} = {}) {
  return {
    primaryMat: prism
      ? new THREE.MeshStandardMaterial({
          color: 0xf4f2ef,
          map: getPrismNovaTexture(),
          roughness: 0.16,
          metalness: 0.36,
        })
      : crimson
        ? new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: getCrimsonVisorBodyTexture(),
            roughness: 0.4,
            metalness: 0.28,
          })
        : mint
          ? new THREE.MeshStandardMaterial({
              color: 0xffffff,
              map: getMintBreezeBodyTexture(),
              roughness: 0.45,
              metalness: 0.1,
              emissive: 0x14332a,
              emissiveIntensity: 0.15,
            })
          : new THREE.MeshStandardMaterial({
              color: primary,
              roughness: 0.26,
              metalness: 0.14,
            }),
    accentMat: new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.24,
      metalness: 0.18,
    }),
    darkMat: new THREE.MeshStandardMaterial({
      color: 0x1b2336,
      roughness: 0.62,
      metalness: 0.2,
    }),
    chromeMat: new THREE.MeshStandardMaterial({
      color: 0xd9e4f2,
      roughness: 0.2,
      metalness: 0.74,
    }),
    rubberMat: new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.85,
      metalness: 0.05,
    }),
    exhaustTipMat: new THREE.MeshBasicMaterial({ color: 0x0b0f18 }),
    headMat: new THREE.MeshBasicMaterial({ color: headLight }),
    tailMat: new THREE.MeshBasicMaterial({ color: 0xff2b45 }),
  };
}

function disposePreviewMats(mats) {
  for (const mat of Object.values(mats)) {
    mat?.dispose?.();
  }
}

function snapStage(camPos, targetPos, fov = 40) {
  offscreenCam.fov = fov;
  offscreenCam.position.set(camPos[0], camPos[1], camPos[2]);
  offscreenCam.lookAt(targetPos[0], targetPos[1], targetPos[2]);
  offscreenCam.updateProjectionMatrix();
  offscreenRenderer.render(offscreenScene, offscreenCam);
  return offscreenRenderer.domElement.toDataURL('image/png');
}

function renderCharacterStyleThumb(styleId) {
  if (styleId === 'android') {
    const androidGrp = new THREE.Group();
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 0.2, 0);
    const face = createFaceMesh('android', null, null, null);
    headHolder.add(face);
    androidGrp.add(headHolder);

    // Flush-width cylindrical green torso (ANDROID_RADIUS === head radius) + thin 0.035u dark neck gap + pill arms
    const bodyHolder = new THREE.Group();
    bodyHolder.position.set(0, -0.78, -0.02);
    buildAndroidBodyInto(bodyHolder, null);
    androidGrp.add(bodyHolder);

    stageGroup.add(androidGrp);
    const url = snapStage([0.58, 0.28, 1.92], [0, 0.04, 0], 40);
    disposeGroupContents(stageGroup);
    return url;
  }

  const presets = {
    classic: { skin: 0xffd7b5, accent: 0xf8fafc, suit: 0xff3855, cam: [0.46, 0.16, 1.36], target: [0, -0.01, 0], fov: 40 },
    visor: { skin: 0xffd7b5, accent: 0xffd426, suit: 0x2488ff, cam: [0.5, 0.15, 1.36], target: [0, -0.01, 0], fov: 40 },
    robot: { skin: 0x7dd3fc, accent: 0x24e8ff, suit: 0x1e293b, cam: [0.5, 0.15, 1.44], target: [0, -0.01, 0], fov: 40 },
    ninja: { skin: 0xffd7b5, accent: 0xff3855, suit: 0x161b29, cam: [0.54, 0.16, 1.4], target: [0, 0.0, 0], fov: 40 },
    cat: { skin: 0xffbe76, accent: 0xff8ab4, suit: 0xff7b1c, cam: [0.48, 0.26, 1.62], target: [0, 0.12, 0], fov: 41 },
    alien: { skin: 0x6be675, accent: 0x38f9ff, suit: 0x964bff, cam: [0.48, 0.28, 1.68], target: [0, 0.15, 0], fov: 41 },
  };
  const cfg = presets[styleId] || presets.classic;

  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.4, metalness: 0.02 });
  const accentMat = new THREE.MeshStandardMaterial({ color: cfg.accent, roughness: 0.24, metalness: 0.16 });
  const suitMat = new THREE.MeshStandardMaterial({ color: cfg.suit, roughness: 0.34, metalness: 0.1 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x1b2336, roughness: 0.6 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS, 20, 16), skinMat);
  head.userData.sharedMat = true;
  const face = createFaceMesh(styleId, skinMat, accentMat);
  head.add(face);
  stageGroup.add(head);

  // Subtle racing collar & shoulder hint grounds the portrait nicely
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 16), collarMat);
  collar.userData.sharedMat = true;
  collar.rotation.x = Math.PI / 2;
  collar.position.y = -HEAD_RADIUS - 0.02;
  stageGroup.add(collar);

  const bust = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.26, 16), suitMat);
  bust.userData.sharedMat = true;
  bust.position.y = -HEAD_RADIUS - 0.16;
  stageGroup.add(bust);

  const url = snapStage(cfg.cam, cfg.target, cfg.fov);
  disposeGroupContents(stageGroup);
  skinMat.dispose();
  accentMat.dispose();
  suitMat.dispose();
  collarMat.dispose();
  return url;
}

function renderHatThumb(hatId) {
  const presets = {
    crown: { cam: [0.54, 0.56, 1.46], target: [0, 0.28, 0], fov: 40 },
    mohawk: { cam: [1.24, 0.52, 0.94], target: [0, 0.30, 0.02], fov: 41 },
    helmet: { cam: [0.68, 0.32, 1.38], target: [0, 0.11, 0], fov: 40 },
    horns: { cam: [0.54, 0.48, 1.58], target: [0, 0.26, 0], fov: 41 },
    cap: { cam: [0.76, 0.36, 1.38], target: [0, 0.16, 0.08], fov: 40 },
    headphones: { cam: [0.84, 0.30, 1.44], target: [0, 0.08, 0], fov: 40 },
  };
  const cfg = presets[hatId] || presets.crown;

  // Clean neutral mannequin head shows exact seating & silhouette of every topper
  const headMat = new THREE.MeshStandardMaterial({ color: 0xe6effc, roughness: 0.52, metalness: 0.04 });
  const primaryMat = new THREE.MeshStandardMaterial({ color: 0xff3855, roughness: 0.25, metalness: 0.15 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS, 20, 16), headMat);
  head.userData.sharedMat = true;
  const hat = createHatMesh(hatId, { primaryMat });
  head.add(hat);
  stageGroup.add(head);

  const url = snapStage(cfg.cam, cfg.target, cfg.fov);
  disposeGroupContents(stageGroup);
  headMat.dispose();
  primaryMat.dispose();
  return url;
}

function renderChassisThumb(chassisId) {
  const presets = {
    classic: { primary: 0xff3855, accent: 0xf8fafc, wheels: 'standard', spoiler: 'classic', headLight: 0xfff8cf },
    formula: { primary: 0x2488ff, accent: 0xffd426, wheels: 'gold', spoiler: 'gt', headLight: 0xfff8cf },
    buggy: { primary: 0xff7b1c, accent: 0xf8fafc, wheels: 'offroad', spoiler: 'none', headLight: 0xfff8cf },
    cyber: { primary: 0x964bff, accent: 0x24e8ff, wheels: 'neon', spoiler: 'twinfins', headLight: 0x38f9ff },
  };
  const cfg = presets[chassisId] || presets.classic;
  const mats = makePreviewMats({
    primary: cfg.primary,
    accent: cfg.accent,
    headLight: cfg.headLight,
  });

  const kartGrp = new THREE.Group();
  buildChassisInto(kartGrp, chassisId, mats);
  buildSpoilerInto(kartGrp, cfg.spoiler, mats);
  const wMeshes = [];
  const fPivots = [];
  buildWheelsInto(kartGrp, cfg.wheels, mats, wMeshes, fPivots);
  stageGroup.add(kartGrp);

  const url = snapStage([3.32, 2.02, 3.35], [0, 0.78, 0.04], 39);
  disposeGroupContents(stageGroup);
  disposePreviewMats(mats);
  return url;
}

function renderKartSkinThumb(skinId) {
  const isPrism = skinId === 'prism_nova';
  const isCrimson = skinId === 'crimson_visor';
  const isMint = skinId === 'mint_breeze';
  const mats = makePreviewMats({
    primary: isPrism ? 0xf4f2ef : isCrimson || isMint ? 0xffffff : 0xff3855,
    accent: isPrism ? 0xe2dfd9 : isCrimson ? 0x5a0e1d : isMint ? 0x5cd6b4 : 0xffd426,
    headLight: isPrism ? 0xfff5e8 : isCrimson ? 0xffb347 : isMint ? 0xd8fff2 : 0xfff8cf,
    prism: isPrism,
    crimson: isCrimson,
    mint: isMint,
  });
  if (isPrism) {
    mats.accentMat.roughness = 0.18;
    mats.accentMat.metalness = 0.62;
  } else if (isMint) {
    mats.accentMat.roughness = 0.4;
    mats.accentMat.metalness = 0.12;
    mats.accentMat.emissive.setHex(0x14332a);
    mats.accentMat.emissiveIntensity = 0.15;
  }

  const kartGrp = new THREE.Group();
  buildChassisInto(kartGrp, 'classic', mats);
  buildSpoilerInto(kartGrp, isPrism || isCrimson ? 'none' : 'classic', mats);
  if (isPrism) {
    buildPrismNovaDetailsInto(kartGrp, 'none');
  } else if (isCrimson) {
    updateCrimsonVisorOledClock(true);
    buildCrimsonVisorDetailsInto(kartGrp, 'none');
  } else if (isMint) {
    buildMintBreezeDetailsInto(kartGrp, 'classic');
  }
  const wMeshes = [];
  const fPivots = [];
  buildWheelsInto(kartGrp, isPrism ? 'prism' : isCrimson ? 'crimson' : isMint ? 'mint' : 'standard', mats, wMeshes, fPivots);
  stageGroup.add(kartGrp);

  // Frame each flagship skin to showcase its signature details:
  // - Prism Nova: rear-side 3/4 showing clean pearl-white squircle right-pointing 3-lens camera module & silver rims
  // - Crimson Visor: rear-side 3/4 showing satin burgundy finish, glowing OLED rear visor, dual optics & amber rims
  // - Mint Breeze: rear-side 3/4 showing glossy pastel-mint finish, centered symmetrical 3-lens pill & mint rims
  const url = isPrism
    ? snapStage([3.12, 2.74, -3.32], [0, 1.08, -0.38], 39)
    : isCrimson
      ? snapStage([2.65, 2.34, -3.68], [0, 1.06, -0.34], 38)
      : isMint
        ? snapStage([3.42, 2.38, -3.52], [0, 0.94, -0.22], 39)
        : snapStage([3.52, 2.12, 3.48], [0, 0.78, 0.04], 39);

  disposeGroupContents(stageGroup);
  disposePreviewMats(mats);
  return url;
}

function renderWheelThumb(wheelId) {
  const accent = wheelId === 'neon' ? 0x24e8ff : wheelId === 'offroad' ? 0xffca28 : 0xf8fafc;
  const mats = makePreviewMats({ primary: 0xff3855, accent });

  const tmpGrp = new THREE.Group();
  const wMeshes = [];
  const fPivots = [];
  buildWheelsInto(tmpGrp, wheelId, mats, wMeshes, fPivots);

  // Extract front-right wheel (index 1, whose outer rim face is oriented toward +X)
  // Keep tmpGrp alive until AFTER snapStage because wheel geometries/materials are shared across all 4 wheels.
  const heroWheel = wMeshes[1] || wMeshes[0];
  if (heroWheel) {
    heroWheel.parent?.remove(heroWheel);
    heroWheel.position.set(0, 0, 0);
    heroWheel.scale.setScalar(1.0);
    stageGroup.add(heroWheel);
  }

  if (wheelId === 'gold' && heroWheel) {
    // Give metallic gold rims a warm specular highlight in the small preview thumbnail
    heroWheel.traverse((obj) => {
      if (obj.isMesh && obj.material?.color?.getHex?.() === 0xffd12a) {
        obj.material.metalness = 0.45;
        obj.material.roughness = 0.22;
        obj.material.emissive?.setHex?.(0x5a3c00);
        obj.material.emissiveIntensity = 0.35;
      }
    });
  }

  const url = snapStage([1.14, 0.34, 0.88], [0, 0, 0], 40);
  disposeGroupContents(stageGroup);
  disposeGroupContents(tmpGrp);
  disposePreviewMats(mats);
  return url;
}

function renderSpoilerThumb(spoilerId) {
  const mats = makePreviewMats({
    primary: 0xff3855,
    accent: spoilerId === 'gt' ? 0xffd426 : 0xf8fafc,
  });

  const grp = new THREE.Group();
  buildSpoilerInto(grp, spoilerId, mats);
  const box = new THREE.Box3().setFromObject(grp);
  const center = new THREE.Vector3();
  box.getCenter(center);
  grp.position.sub(center);
  stageGroup.add(grp);

  const cam = spoilerId === 'gt'
    ? [2.15, 0.76, -2.42]
    : spoilerId === 'twinfins'
      ? [1.85, 0.62, -2.02]
      : [2.02, 0.72, -2.22];
  const url = snapStage(cam, [0, 0, 0], 42);
  disposeGroupContents(stageGroup);
  disposePreviewMats(mats);
  return url;
}

export function getItemThumbnail(category, itemId) {
  return thumbCache.get(shopItemKey(category, itemId)) || null;
}

export function getThumbnailCacheSize() {
  return thumbCache.size;
}

/**
 * Generates & caches 3D thumbnails for 'char', 'kart', or 'all' lazily on first use.
 * Automatically disposes the offscreen WebGL context once both groups are cached so
 * zero extra GPU contexts remain alive during matches.
 */
export function ensureThumbnails(group = 'all') {
  const groups = group === 'all' ? ['char', 'kart'] : [group];
  const needed = groups.filter((g) => !generatedGroups.has(g));
  if (needed.length === 0) return true;
  if (!ensureOffscreenContext()) return false;

  for (const g of needed) {
    if (g === 'char') {
      for (const st of CHARACTER_STYLES) {
        thumbCache.set(shopItemKey('charStyle', st.id), renderCharacterStyleThumb(st.id));
      }
      for (const hat of KART_HATS) {
        if (hat.id === 'none') continue;
        thumbCache.set(shopItemKey('hat', hat.id), renderHatThumb(hat.id));
      }
      generatedGroups.add('char');
    } else if (g === 'kart') {
      thumbCache.set(shopItemKey('kartSkin', 'none'), renderKartSkinThumb('none'));
      thumbCache.set(shopItemKey('kartSkin', 'prism_nova'), renderKartSkinThumb('prism_nova'));
      thumbCache.set(shopItemKey('kartSkin', 'crimson_visor'), renderKartSkinThumb('crimson_visor'));
      thumbCache.set(shopItemKey('kartSkin', 'mint_breeze'), renderKartSkinThumb('mint_breeze'));
      for (const ch of KART_CHASSIS) {
        thumbCache.set(shopItemKey('chassis', ch.id), renderChassisThumb(ch.id));
      }
      for (const wh of KART_WHEELS) {
        thumbCache.set(shopItemKey('wheels', wh.id), renderWheelThumb(wh.id));
      }
      for (const sp of KART_SPOILERS) {
        if (sp.id === 'none') continue;
        thumbCache.set(shopItemKey('spoiler', sp.id), renderSpoilerThumb(sp.id));
      }
      generatedGroups.add('kart');
    }
  }

  // Once both Character & Kart groups are cached in memory, free the offscreen WebGL context!
  if (generatedGroups.has('char') && generatedGroups.has('kart')) {
    disposeOffscreenContext();
  }
  return true;
}
