// Stylized low-poly kart builder, customization toppers, and snappy arcade physics.

import * as THREE from 'three';
import {
  DEFAULT_LOADOUT,
  PHYSICS,
  RESPAWN_DELAY,
  SPAWN_INVULN_DURATION,
  WEAPONS,
  getAccentById,
  getColorById,
  getLoadoutSignature,
  getSkinById,
  getTrailById,
  normalizeLoadout,
} from './config.js';
import {
  getCrimsonVisorBodyTexture,
  getCrimsonVisorOledTexture,
  getMintBreezeBodyTexture,
  getPrismNovaEmblemTexture,
  getPrismNovaTexture,
  getTireTreadTexture,
  getToonGradientMap,
} from './materials.js';

// All toppers are attached directly as children of the driver's head sphere (center 0,0,0, radius R = 0.45)
// so every topper sits flush against the head curvature in both Garage preview and live gameplay.
export const HEAD_RADIUS = 0.45;
export const ANDROID_RADIUS = 0.44;
const RAINBOW_HEXES = [0xff3855, 0xff9500, 0xffe033, 0x36d956, 0x00e5ff, 0x964bff, 0xff38b8];
const PRISM_TRAIL_HEXES = [0xf8f6f2, 0xffd5c8, 0xffb8a8, 0xf29a9a];
const CRIMSON_TRAIL_HEXES = [0xff243b, 0xff5a14, 0xff9f1c, 0xffd04d];
const MINT_TRAIL_HEXES = [0x7fffd4, 0x7ee8c8, 0xffffff, 0xb8ffee];
const UP_VEC = new THREE.Vector3(0, 1, 0);

function addLimbSegment(parent, ax, ay, az, bx, by, bz, radius, mat, castShadow = true) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.04, dir.length() - radius * 0.4);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, len, 6, 10), mat);
  mesh.userData.sharedMat = true;
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP_VEC, dir.normalize());
  mesh.castShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

// Clean satin-matte green "Android" mascot body: smooth cylindrical torso with softly rounded
// bottom & top bevel, small recessed dark neck gap, and simple rounded pill-shaped green arms
// reaching forward to grip the steering wheel (zero ear rings, chest stripes, belts, or seams).
export function buildAndroidBodyInto(parent, androidMatOverride = null) {
  const useSharedAndroidMat = Boolean(androidMatOverride);
  const androidGreenMat = androidMatOverride || new THREE.MeshStandardMaterial({
    color: 0x3ddc84,
    roughness: 0.44,
    metalness: 0.04,
    emissive: 0x0b2a18,
    emissiveIntensity: 0.12,
  });
  const neckGapMat = new THREE.MeshStandardMaterial({
    color: 0x141b1e,
    roughness: 0.9,
    metalness: 0.02,
  });

  // Smooth cylindrical green torso matching ANDROID_RADIUS (100% flush vertically with dome head!)
  const core = new THREE.Mesh(new THREE.CylinderGeometry(ANDROID_RADIUS, ANDROID_RADIUS, 0.62, 28), androidGreenMat);
  core.userData.sharedMat = useSharedAndroidMat;
  core.position.set(0, 0.445, 0);
  core.castShadow = true;
  parent.add(core);

  // Softly rounded lower base flush with cylinder equator
  const lowerCap = new THREE.Mesh(
    new THREE.SphereGeometry(ANDROID_RADIUS, 24, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    androidGreenMat
  );
  lowerCap.userData.sharedMat = useSharedAndroidMat;
  lowerCap.scale.set(1.0, 0.26, 1.0);
  lowerCap.position.set(0, 0.135, 0);
  parent.add(lowerCap);

  // Thin recessed dark neck shadow core spanning the 0.035u horizontal gap (0.755..0.790) under the dome head
  const neckCore = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.09, 20), neckGapMat);
  neckCore.position.set(0, 0.772, 0.01);
  parent.add(neckCore);

  // Rounded pill-shaped green arms seated cleanly outside the wider ANDROID_RADIUS torso (zero clipping)
  for (const side of [-1, 1]) {
    const upperSeg = addLimbSegment(parent, side * 0.565, 0.58, 0.02, side * 0.525, 0.36, 0.29, 0.098, androidGreenMat);
    if (upperSeg) upperSeg.userData.sharedMat = useSharedAndroidMat;

    const foreSeg = addLimbSegment(parent, side * 0.525, 0.36, 0.29, side * 0.24, 0.34, 0.575, 0.09, androidGreenMat);
    if (foreSeg) foreSeg.userData.sharedMat = useSharedAndroidMat;
  }
}

function createRoundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

// Signature 3D flagship details for Legendary "Prism Nova" skin:
// Pearl-white / warm-silver squircle triple-lens module (right-pointing triangle: 2 left, 1 right),
// sculpted raised metallic-white/pearl "rising lines" ribbon bridge & recessed diagonal seam,
// small glossy top-right red dot (#e62222), NO flashlight dot, & geometric prism side/rear emblems.
export function buildPrismNovaDetailsInto(grp, spoilerId) {
  const polishedSilverMat = new THREE.MeshStandardMaterial({
    color: 0xe8e4de,
    roughness: 0.14,
    metalness: 0.85,
  });
  const pearlSquircleMat = new THREE.MeshStandardMaterial({
    color: 0xebe7e0,
    roughness: 0.24,
    metalness: 0.16,
    emissive: 0x383530,
    emissiveIntensity: 0.28,
  });
  const raisedRidgeMat = new THREE.MeshStandardMaterial({
    color: 0xfbf9f6,
    roughness: 0.14,
    metalness: 0.36,
    emissive: 0x5c5852,
    emissiveIntensity: 0.38,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const seamGrooveMat = new THREE.MeshStandardMaterial({
    color: 0x6b6762,
    roughness: 0.38,
    metalness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const redDotMat = new THREE.MeshStandardMaterial({
    color: 0xe62222,
    roughness: 0.12,
    metalness: 0.15,
    emissive: 0x5c0808,
    emissiveIntensity: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lensBarrelMat = new THREE.MeshStandardMaterial({
    color: 0xd9d4cc,
    roughness: 0.16,
    metalness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lensGlassMat = new THREE.MeshStandardMaterial({
    color: 0x070709,
    roughness: 0.03,
    metalness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const reflectionMat = new THREE.MeshBasicMaterial({
    color: 0x171b24,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xeae5de });

  // Pearl-white / warm-silver squircle camera island lifted cleanly above rear exhausts
  const camModule = new THREE.Group();
  const onWing = spoilerId === 'gt' || spoilerId === 'classic';
  const mountY = spoilerId === 'gt' ? 1.98 : spoilerId === 'classic' ? 1.86 : 1.82;
  const mountZ = spoilerId === 'gt' ? -1.87 : spoilerId === 'classic' ? -1.86 : -1.32;
  camModule.position.set(0, mountY, mountZ);
  camModule.rotation.y = Math.PI;
  camModule.rotation.x = onWing ? -0.15 : -0.22;
  camModule.userData.prismSquircle = true;
  camModule.userData.lensCount = 3;
  camModule.userData.hasFlash = false;
  camModule.userData.hasRedDot = true;
  camModule.userData.hasRaisedLines = true;
  camModule.userData.lensNormalOffset = 0.02;

  // Thin polished silver outer border housing
  const borderShape = createRoundedRectShape(0.96, 0.96, 0.24);
  const borderGeo = new THREE.ExtrudeGeometry(borderShape, { depth: 0.1, bevelEnabled: false });
  borderGeo.center();
  const borderMesh = new THREE.Mesh(borderGeo, polishedSilverMat);
  borderMesh.castShadow = true;
  camModule.add(borderMesh);

  // Smooth pearl-white / warm-silver squircle base (front face at z = +0.062)
  const baseShape = createRoundedRectShape(0.88, 0.88, 0.21);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: 0.04, bevelEnabled: false });
  baseGeo.center();
  const squircleBase = new THREE.Mesh(baseGeo, pearlSquircleMat);
  squircleBase.position.z = 0.042;
  camModule.add(squircleBase);

  // Sculpted "rising lines" metallic-white/pearl ribbon ridge wrapping the 3 lenses
  const tlRcLen = Math.hypot(0.41, -0.205);
  const tlRcAng = Math.atan2(-0.205, 0.41);
  const blRcAng = Math.atan2(0.205, 0.41);

  // Lower stepped silver contour connecting bottom-left toward right-center lens
  const lowerStepShape = createRoundedRectShape(tlRcLen + 0.28, 0.25, 0.125);
  const lowerStepGeo = new THREE.ExtrudeGeometry(lowerStepShape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  lowerStepGeo.center();
  const lowerStep = new THREE.Mesh(lowerStepGeo, polishedSilverMat);
  lowerStep.position.set(0.0, -0.1025, 0.067);
  lowerStep.rotation.z = blRcAng;
  camModule.add(lowerStep);

  // Crisp recessed diagonal seam slicing cleanly between the TL->RC upper bridge and BL contour
  const seamBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.018, 0.006), seamGrooveMat);
  seamBar.position.set(-0.078, -0.042, 0.066);
  seamBar.rotation.z = tlRcAng;
  camModule.add(seamBar);

  // Upper diagonal raised ribbon band connecting top-left lens down-right into right-center lens
  const upperBandShape = createRoundedRectShape(tlRcLen + 0.328, 0.328, 0.164);
  const upperBandGeo = new THREE.ExtrudeGeometry(upperBandShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  upperBandGeo.center();
  const upperBand = new THREE.Mesh(upperBandGeo, raisedRidgeMat);
  upperBand.position.set(0.0, 0.1025, 0.072);
  upperBand.rotation.z = tlRcAng;
  camModule.add(upperBand);

  // Matching curved raised contour wrapping around bottom-left lens and sweeping up toward right-center
  const lowerCurveShape = createRoundedRectShape(0.22 + 0.324, 0.324, 0.162);
  const lowerCurveGeo = new THREE.ExtrudeGeometry(lowerCurveShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  lowerCurveGeo.center();
  const lowerCurve = new THREE.Mesh(lowerCurveGeo, raisedRidgeMat);
  lowerCurve.position.set(-0.205 + Math.cos(blRcAng) * 0.11, -0.205 + Math.sin(blRcAng) * 0.11, 0.072);
  lowerCurve.rotation.z = blRcAng;
  camModule.add(lowerCurve);

  // 3 glossy black circular lenses cleanly proud above the z = 0.080 raised ribbon plateaus (2 left, 1 right)
  const lensOffsets = [
    [-0.205, 0.205],  // top-left
    [-0.205, -0.205], // bottom-left
    [0.205, 0.0],     // center-right
  ];
  for (const [lx, ly] of lensOffsets) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.144, 0.15, 0.036, 24), lensBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(lx, ly, 0.098);
    camModule.add(barrel);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.044, 24), lensGlassMat);
    glass.rotation.x = Math.PI / 2;
    glass.position.set(lx, ly, 0.102);
    camModule.add(glass);

    const silverRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.013, 8, 24), polishedSilverMat);
    silverRing.position.set(lx, ly, 0.12);
    camModule.add(silverRing);

    const refl = new THREE.Mesh(new THREE.CircleGeometry(0.078, 18), reflectionMat);
    refl.position.set(lx, ly, 0.125);
    camModule.add(refl);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), glintMat);
    glint.position.set(lx - 0.036, ly + 0.036, 0.128);
    camModule.add(glint);
  }

  // Small crisp glossy red dot (#e62222) in the top-right corner above the right-center lens (NO flashlight dot)
  const redDotBase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.043, 0.02, 18), redDotMat);
  redDotBase.rotation.x = Math.PI / 2;
  redDotBase.position.set(0.245, 0.255, 0.072);
  camModule.add(redDotBase);

  const redDotCap = new THREE.Mesh(new THREE.SphereGeometry(0.039, 12, 8), redDotMat);
  redDotCap.scale.set(1.0, 1.0, 0.36);
  redDotCap.position.set(0.245, 0.255, 0.081);
  camModule.add(redDotCap);

  grp.add(camModule);

  // Clean original geometric prism emblem plates framed strictly inside mid-wheelbase side pods (zero wheel clipping)
  const emblemMat = new THREE.MeshBasicMaterial({ map: getPrismNovaEmblemTexture() });
  const plateBackMat = new THREE.MeshStandardMaterial({ color: 0x201d21, roughness: 0.35, metalness: 0.5 });
  const sideGeo = new THREE.PlaneGeometry(0.7, 0.22);
  for (const side of [-1, 1]) {
    const backing = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.74), plateBackMat);
    backing.position.set(side * 1.26, 0.78, 0.07);
    grp.add(backing);

    const badge = new THREE.Mesh(sideGeo, emblemMat);
    badge.position.set(side * 1.286, 0.78, 0.07);
    badge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    grp.add(badge);
  }

  // Rear << ◆ >> prism plate on solid 3D backing, separated cleanly along Z from taillights, exhausts & wing blades
  const rearPlateGrp = new THREE.Group();
  const rearBacking = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.04), plateBackMat);
  rearPlateGrp.add(rearBacking);
  const rearBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.21), emblemMat);
  rearBadge.position.z = -0.024;
  rearBadge.rotation.y = Math.PI;
  rearPlateGrp.add(rearBadge);

  if (spoilerId === 'gt') {
    rearPlateGrp.position.set(0, 1.91, -1.86);
  } else if (spoilerId === 'classic') {
    rearPlateGrp.position.set(0, 1.75, -1.85);
  } else {
    rearPlateGrp.position.set(0, 0.88, -1.66);
  }
  grp.add(rearPlateGrp);
}

// Signature 3D flagship details for Legendary "Crimson Visor" skin:
// Edge-to-edge fullscreen rear display framed by a sleek thin burgundy-crimson metallic bezel and
// razor-thin glossy black inner border (no thick yellow outer frame). Glowing molten-glass "18"
// wallpaper + live minimal analog clock fills 100% of the rounded-rectangle visor behind two large
// stacked glossy black camera lenses with dark gunmetal rings (top circular aperture, bottom
// rounded-square periscope aperture, zero blue/cyan rings, zero brand text).
export function buildCrimsonVisorDetailsInto(grp, spoilerId) {
  const bezelCrimsonMat = new THREE.MeshStandardMaterial({
    color: 0x7a1426,
    roughness: 0.22,
    metalness: 0.72,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x450915,
    roughness: 0.28,
    metalness: 0.68,
  });
  const innerBezelMat = new THREE.MeshStandardMaterial({
    color: 0x090a0d,
    roughness: 0.08,
    metalness: 0.45,
  });
  const gunmetalRingMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    roughness: 0.22,
    metalness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const gunmetalLipMat = new THREE.MeshStandardMaterial({
    color: 0x2c3038,
    roughness: 0.2,
    metalness: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lensGlassMat = new THREE.MeshStandardMaterial({
    color: 0x050609,
    roughness: 0.03,
    metalness: 0.74,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const opticalDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0d1016,
    roughness: 0.08,
    metalness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const periscopeFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e25,
    roughness: 0.24,
    metalness: 0.76,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const periscopeGlassMat = new THREE.MeshStandardMaterial({
    color: 0x04060a,
    roughness: 0.03,
    metalness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const subtleReflectMat = new THREE.MeshBasicMaterial({
    color: 0x9aa2b0,
    transparent: true,
    opacity: 0.38,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const amberSideMat = new THREE.MeshBasicMaterial({ color: 0xff7b1c });
  const flashLedMat = new THREE.MeshBasicMaterial({ color: 0xfff3d1 });
  const oledMat = new THREE.MeshBasicMaterial({
    map: getCrimsonVisorOledTexture(),
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Wide edge-to-edge fullscreen rear visor module lifted cleanly above exhausts & separated from spoiler mounts
  const visorGrp = new THREE.Group();
  const onWing = spoilerId === 'gt' || spoilerId === 'classic';
  const mountY = spoilerId === 'gt' ? 1.94 : spoilerId === 'classic' ? 1.82 : 1.8;
  const mountZ = spoilerId === 'gt' ? -1.87 : spoilerId === 'classic' ? -1.86 : spoilerId === 'twinfins' ? -1.56 : -1.42;
  visorGrp.position.set(0, mountY, mountZ);
  visorGrp.rotation.x = onWing ? -0.15 : -0.22;
  visorGrp.rotation.y = Math.PI;

  // Sculpted dark-crimson cradle underneath when mounted standalone on the rear deck
  if (!onWing) {
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.22, 0.26), darkTrimMat);
    cradle.position.set(0, -0.47, -0.08);
    cradle.castShadow = true;
    visorGrp.add(cradle);
  }

  // Sleek thin burgundy-crimson metallic outer frame (z = -0.055 .. +0.055)
  const outerBezelGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.54, 0.82, 0.19), {
    depth: 0.11,
    bevelEnabled: false,
  });
  outerBezelGeo.center();
  const outerBezel = new THREE.Mesh(outerBezelGeo, bezelCrimsonMat);
  outerBezel.castShadow = true;
  visorGrp.add(outerBezel);

  // Razor-thin glossy black inner bezel (z = +0.046 .. +0.070)
  const innerBezelGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.48, 0.76, 0.165), {
    depth: 0.024,
    bevelEnabled: false,
  });
  innerBezelGeo.center();
  const innerBezel = new THREE.Mesh(innerBezelGeo, innerBezelMat);
  innerBezel.position.z = 0.058;
  visorGrp.add(innerBezel);

  // Edge-to-edge fullscreen rounded-rectangle OLED screen with normalized [0..1] UVs
  const screenW = 1.44;
  const screenH = 0.72;
  const screenR = 0.148;
  const screenGeo = new THREE.ShapeGeometry(createRoundedRectShape(screenW, screenH, screenR), 20);
  const posAttr = screenGeo.attributes.position;
  const uvAttr = screenGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    uvAttr.setXY(
      i,
      (posAttr.getX(i) + screenW * 0.5) / screenW,
      (posAttr.getY(i) + screenH * 0.5) / screenH
    );
  }
  uvAttr.needsUpdate = true;
  const oledScreen = new THREE.Mesh(screenGeo, oledMat);
  oledScreen.position.z = 0.074;
  visorGrp.add(oledScreen);

  // Two large stacked glossy black camera lenses over the left side of the fullscreen display
  // Barrel front sits at z = 0.110 (+0.036 proud of screen z = 0.074) with polygonOffset for zero z-fighting
  const lx = -0.44;
  for (const [ly, isPeriscope] of [[0.165, false], [-0.165, true]]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.144, 0.148, 0.038, 28), gunmetalRingMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(lx, ly, 0.091);
    visorGrp.add(barrel);

    const lipRing = new THREE.Mesh(new THREE.TorusGeometry(0.141, 0.011, 10, 28), gunmetalLipMat);
    lipRing.position.set(lx, ly, 0.109);
    visorGrp.add(lipRing);

    const lensGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.130, 0.130, 0.012, 28), lensGlassMat);
    lensGlass.rotation.x = Math.PI / 2;
    lensGlass.position.set(lx, ly, 0.107);
    visorGrp.add(lensGlass);

    const stepRing = new THREE.Mesh(new THREE.TorusGeometry(0.100, 0.006, 8, 24), gunmetalRingMat);
    stepRing.position.set(lx, ly, 0.114);
    visorGrp.add(stepRing);

    if (!isPeriscope) {
      // Top lens: circular optical aperture with subtle neutral reflection
      const innerOptic = new THREE.Mesh(new THREE.CircleGeometry(0.062, 24), opticalDarkMat);
      innerOptic.position.set(lx, ly, 0.115);
      visorGrp.add(innerOptic);

      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.030, 20), periscopeGlassMat);
      pupil.position.set(lx, ly, 0.117);
      visorGrp.add(pupil);

      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14), subtleReflectMat);
      glint.position.set(lx - 0.042, ly + 0.042, 0.118);
      visorGrp.add(glint);
    } else {
      // Bottom lens: subtle rounded-square periscope aperture inside the round housing
      const periFrame = new THREE.Mesh(
        new THREE.ShapeGeometry(createRoundedRectShape(0.120, 0.106, 0.018), 10),
        periscopeFrameMat
      );
      periFrame.position.set(lx, ly, 0.115);
      visorGrp.add(periFrame);

      const periGlass = new THREE.Mesh(
        new THREE.ShapeGeometry(createRoundedRectShape(0.090, 0.078, 0.012), 8),
        periscopeGlassMat
      );
      periGlass.position.set(lx, ly, 0.117);
      visorGrp.add(periGlass);

      const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.012), subtleReflectMat);
      streak.rotation.z = Math.PI / 5;
      streak.position.set(lx - 0.012, ly + 0.014, 0.119);
      visorGrp.add(streak);
    }
  }

  // Just below the visor: tiny dark pill sensor + bright warm-white LED flash dot (dark metallic ring)
  const pillBezel = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.14, 4, 8), darkTrimMat);
  pillBezel.rotation.z = Math.PI / 2;
  pillBezel.position.set(-0.14, -0.47, 0.024);
  visorGrp.add(pillBezel);

  const pillSensor = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.13, 4, 8), innerBezelMat);
  pillSensor.rotation.z = Math.PI / 2;
  pillSensor.position.set(-0.14, -0.47, 0.044);
  visorGrp.add(pillSensor);

  const flashDot = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.04, 12), flashLedMat);
  flashDot.rotation.x = Math.PI / 2;
  flashDot.position.set(0.14, -0.47, 0.046);
  visorGrp.add(flashDot);

  const flashRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.01, 6, 14), darkTrimMat);
  flashRing.position.set(0.14, -0.47, 0.058);
  visorGrp.add(flashRing);

  visorGrp.userData.crimsonFullscreenVisor = true;
  visorGrp.userData.fullscreenOled = true;
  visorGrp.userData.hasYellowBorder = false;
  visorGrp.userData.lensCount = 2;
  visorGrp.userData.hasPeriscope = true;
  visorGrp.userData.hasBlueRings = false;
  visorGrp.userData.lensNormalOffset = 0.036;

  grp.add(visorGrp);

  // Sleek brushed dark-crimson metallic side pod accent moldings framed cleanly between wheel wells
  for (const side of [-1, 1]) {
    const molding = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.78), darkTrimMat);
    molding.position.set(side * 1.26, 0.78, 0.07);
    grp.add(molding);

    const glowLine = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.055, 0.7), amberSideMat);
    glowLine.position.set(side * 1.268, 0.78, 0.07);
    grp.add(glowLine);
  }
}

// Signature 3D flagship details for Legendary "Mint Breeze" skin:
// Soft satin-mint (#5cd6b4) perimeter frame & raised side-pod contours + sleek glossy black rounded-pill
// rear camera island containing 3 aligned circular glossy black lenses with brushed silver-mint rings +
// tiny bright white LED flash dot right beside the pill (zero dark green, zero brand logos or text).
export function buildMintBreezeDetailsInto(grp, spoilerId) {
  const satinMintFrameMat = new THREE.MeshStandardMaterial({
    color: 0x5cd6b4,
    roughness: 0.44,
    metalness: 0.12,
    emissive: 0x14332a,
    emissiveIntensity: 0.15,
  });
  const softMintTrimMat = new THREE.MeshStandardMaterial({
    color: 0x7ee8c8,
    roughness: 0.42,
    metalness: 0.12,
    emissive: 0x14332a,
    emissiveIntensity: 0.15,
  });
  const lensRingMat = new THREE.MeshStandardMaterial({
    color: 0xbff5e4,
    roughness: 0.22,
    metalness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pillBlackMat = new THREE.MeshStandardMaterial({
    color: 0x090c10,
    roughness: 0.06,
    metalness: 0.45,
  });
  const lensGlassMat = new THREE.MeshStandardMaterial({
    color: 0x04070a,
    roughness: 0.03,
    metalness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const lensGlintMat = new THREE.MeshBasicMaterial({ color: 0x99ffe0 });
  const mintGlowMat = new THREE.MeshBasicMaterial({ color: 0x7fffd4 });

  // Clean symmetrical rounded-pill rear camera island centered with 3 evenly spaced lenses (zero flash dot/line)
  const pillGrp = new THREE.Group();
  const onWing = spoilerId === 'gt' || spoilerId === 'classic';
  const mountY = spoilerId === 'gt' ? 1.93 : spoilerId === 'classic' ? 1.8 : spoilerId === 'twinfins' ? 1.72 : 1.7;
  const mountZ = spoilerId === 'gt' ? -1.87 : spoilerId === 'classic' ? -1.86 : spoilerId === 'twinfins' ? -1.54 : -1.39;
  pillGrp.position.set(0, mountY, mountZ);
  pillGrp.rotation.x = onWing ? -0.16 : -0.3;
  pillGrp.rotation.y = Math.PI;
  pillGrp.userData.mintCameraPill = true;
  pillGrp.userData.lensCount = 3;
  pillGrp.userData.hasFlash = false;

  // Symmetrical soft satin-mint rounded pill housing base
  const deckBarGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.34, 0.48, 0.24), {
    depth: 0.09,
    bevelEnabled: false,
  });
  deckBarGeo.center();
  const deckBar = new THREE.Mesh(deckBarGeo, satinMintFrameMat);
  deckBar.position.set(0, 0, -0.02);
  deckBar.castShadow = true;
  pillGrp.add(deckBar);

  // Soft satin-mint plinth cradle underneath when no rear spoiler blade sits behind the pill
  if (!onWing) {
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.24, 0.28), satinMintFrameMat);
    cradle.position.set(0, -0.26, -0.07);
    cradle.castShadow = true;
    pillGrp.add(cradle);
  }

  // Soft pastel-mint outer rim framing the glossy black pill (perfectly centered at x = 0)
  const rimGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.22, 0.42, 0.21), {
    depth: 0.056,
    bevelEnabled: false,
  });
  rimGeo.center();
  const pillRim = new THREE.Mesh(rimGeo, softMintTrimMat);
  pillRim.position.set(0, 0, 0.044);
  pillGrp.add(pillRim);

  // Glossy black rounded-pill camera island centered at x = 0
  const pillGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.12, 0.35, 0.175), {
    depth: 0.044,
    bevelEnabled: false,
  });
  pillGeo.center();
  const pillIsland = new THREE.Mesh(pillGeo, pillBlackMat);
  pillIsland.position.set(0, 0, 0.078);
  pillGrp.add(pillIsland);

  // Three circular glossy black lenses centered & evenly spaced across the pill housing
  for (const lx of [-0.34, 0.0, 0.34]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.124, 0.044, 20), lensRingMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(lx, 0, 0.104);
    pillGrp.add(barrel);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.052, 20), lensGlassMat);
    glass.rotation.x = Math.PI / 2;
    glass.position.set(lx, 0, 0.11);
    pillGrp.add(glass);

    const mintRing = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.013, 8, 20), lensRingMat);
    mintRing.position.set(lx, 0, 0.138);
    pillGrp.add(mintRing);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 6), lensGlintMat);
    glint.position.set(lx + 0.032, 0.032, 0.142);
    pillGrp.add(glint);
  }

  grp.add(pillGrp);

  // Soft satin-mint (#5cd6b4) lower front/rear bumper lips (cleanly separated from taillights & chassis boxes)
  const frontFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.09, 0.08), satinMintFrameMat);
  frontFrame.position.set(0, 0.43, 1.83);
  const rearFrame = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.09, 0.08), satinMintFrameMat);
  rearFrame.position.set(0, 0.43, -1.63);
  grp.add(frontFrame, rearFrame);

  // Side lower frame rails & raised side-pod contours strictly framed between front/rear wheel wells
  for (const side of [-1, 1]) {
    const frameRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.82), satinMintFrameMat);
    frameRail.position.set(side * 1.18, 0.55, 0.07);
    grp.add(frameRail);

    const podContour = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.78), satinMintFrameMat);
    podContour.position.set(side * 1.26, 0.78, 0.07);
    podContour.castShadow = true;
    grp.add(podContour);

    const topEdge = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.042, 0.74), softMintTrimMat);
    topEdge.position.set(side * 1.268, 0.88, 0.07);
    grp.add(topEdge);

    const mintStrip = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.038, 0.68), mintGlowMat);
    mintStrip.position.set(side * 1.268, 0.72, 0.07);
    grp.add(mintStrip);
  }
}

export function disposeGroupContents(grp) {
  while (grp.children.length > 0) {
    const ch = grp.children[0];
    grp.remove(ch);
    ch.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && !obj.userData?.sharedMat) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}

export function createHatMesh(hatId, sharedMats) {
  const grp = new THREE.Group();
  const R = HEAD_RADIUS;

  if (hatId === 'crown') {
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffd12a,
      roughness: 0.22,
      metalness: 0.58,
      emissive: 0x5c3b00,
      emissiveIntensity: 0.18,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.33, 0.24, 10), gold);
    base.position.y = R * 0.86;
    grp.add(base);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.28, 4), gold);
      spike.position.set(Math.sin(ang) * 0.31, R * 0.86 + 0.22, Math.cos(ang) * 0.31);
      grp.add(spike);
    }
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      new THREE.MeshStandardMaterial({ color: 0xff3855, roughness: 0.15, metalness: 0.2, emissive: 0x880022, emissiveIntensity: 0.35 })
    );
    gem.position.set(0, R * 0.86 + 0.02, 0.36);
    grp.add(gem);
  } else if (hatId === 'mohawk') {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const mat = new THREE.MeshStandardMaterial({ color: 0xff2b85, roughness: 0.28, metalness: 0.1, emissive: 0x45001e, emissiveIntensity: 0.22 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xffe033, roughness: 0.25, emissive: 0x6b4d00, emissiveIntensity: 0.25 });

    const crest = new THREE.Mesh(new THREE.TorusGeometry(R - 0.02, 0.065, 6, 14, 1.65), baseMat);
    crest.rotation.y = Math.PI / 2;
    crest.rotation.z = Math.PI * 0.5 - 1.65 * 0.5 + 0.08;
    grp.add(crest);

    const spikeAngles = [-0.72, -0.44, -0.16, 0.12, 0.38, 0.62];
    spikeAngles.forEach((theta, idx) => {
      const h = idx === 2 || idx === 3 ? 0.54 : idx === 1 || idx === 4 ? 0.46 : 0.36;
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.115, h, 4), idx === 2 || idx === 3 ? tipMat : mat);
      const rCenter = (R - 0.05) + h * 0.5;
      fin.position.set(0, Math.cos(theta) * rCenter, Math.sin(theta) * rCenter);
      fin.rotation.x = theta;
      grp.add(fin);
    });
  } else if (hatId === 'helmet') {
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(R + 0.065, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.68),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.12 })
    );
    shell.position.y = 0.02;

    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.068, 0.055, 6, 16, Math.PI * 0.82),
      new THREE.MeshStandardMaterial({ color: 0xff3855, roughness: 0.25, metalness: 0.1 })
    );
    stripe.rotation.y = Math.PI / 2;
    stripe.rotation.z = Math.PI * 0.5 - Math.PI * 0.41;
    stripe.position.y = 0.02;

    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.08, R + 0.08, 0.21, 16, 1, true, -0.78, 1.56),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.5, side: THREE.DoubleSide })
    );
    visor.position.y = 0.02;
    grp.add(shell, stripe, visor);
  } else if (hatId === 'horns') {
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.08 });
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(R * 0.86, 0.07, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.1 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = R * 0.54;
    grp.add(band);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.54, 7), hornMat);
      horn.position.set(side * 0.42, R * 0.54 + 0.2, 0.06);
      horn.rotation.z = -side * 0.58;
      horn.rotation.x = 0.22;
      grp.add(horn);
    }
  } else if (hatId === 'cap') {
    // Sporty baseball cap seated flush against the top dome of the head with forward (+Z) brim
    const capMat = new THREE.MeshStandardMaterial({ color: 0x2488ff, roughness: 0.36, metalness: 0.08 });
    const brimMat = new THREE.MeshStandardMaterial({ color: 0x162447, roughness: 0.48 });
    const badgeMat = new THREE.MeshStandardMaterial({ color: 0xffd426, roughness: 0.3 });

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(R + 0.045, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      capMat
    );
    dome.position.y = 0.04;
    grp.add(dome);

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.44, 0.06, 14, 1, false, -0.82, 1.64), brimMat);
    brim.position.set(0, 0.14, 0.3);
    brim.rotation.x = -0.06;
    grp.add(brim);

    const patch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.06), badgeMat);
    patch.position.set(0, 0.28, R + 0.01);
    patch.rotation.x = -0.45;
    grp.add(patch);

    const button = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), badgeMat);
    button.position.set(0, R + 0.08, 0);
    grp.add(button);
  } else if (hatId === 'headphones') {
    // Chunky arcade studio headphones arching cleanly over the top dome + glowing earcups on ±X
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.25 });
    const cupMat = sharedMats?.primaryMat || new THREE.MeshStandardMaterial({ color: 0xff3855, roughness: 0.25, metalness: 0.15 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x38f9ff });

    const arch = new THREE.Mesh(new THREE.TorusGeometry(R + 0.055, 0.052, 8, 18, Math.PI * 1.04), bandMat);
    arch.rotation.z = -0.02 * Math.PI;
    arch.position.y = 0.03;
    grp.add(arch);

    for (const side of [-1, 1]) {
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.09, 14), cushionMat);
      cushion.rotation.z = Math.PI / 2;
      cushion.position.set(side * (R + 0.025), 0.03, 0);
      grp.add(cushion);

      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.185, 0.1, 14), cupMat);
      cup.userData.sharedMat = Boolean(sharedMats?.primaryMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * (R + 0.08), 0.03, 0);
      grp.add(cup);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.024, 6, 14), glowMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(side * (R + 0.132), 0.03, 0);
      grp.add(ring);
    }
  }
  return grp;
}

export function createFaceMesh(styleId, skinMat, accentMat, androidMatOverride = null) {
  const grp = new THREE.Group();
  const R = HEAD_RADIUS;
  const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const darkFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 });

  if (styleId === 'visor') {
    // Cool wraparound dark glossy racing shades + brow bar
    const shades = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.038, R + 0.038, 0.19, 18, 1, true, -0.84, 1.68),
      new THREE.MeshStandardMaterial({ color: 0x0b1020, roughness: 0.1, metalness: 0.65, side: THREE.DoubleSide })
    );
    shades.position.y = 0.05;
    grp.add(shades);

    const brow = new THREE.Mesh(
      new THREE.CylinderGeometry(R + 0.044, R + 0.044, 0.045, 18, 1, true, -0.82, 1.64),
      accentMat
    );
    brow.userData.sharedMat = true;
    brow.position.y = 0.14;
    grp.add(brow);

    const smirk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.05), darkFrameMat);
    smirk.position.set(0.02, -0.14, R - 0.02);
    smirk.rotation.z = 0.12;
    grp.add(smirk);
  } else if (styleId === 'robot') {
    // Metallic cybervisor screen + glowing LED eyes + side ear bolts
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.25, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x263147, roughness: 0.3, metalness: 0.65 })
    );
    housing.position.set(0, 0.05, R - 0.04);
    grp.add(housing);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.17, 0.04), new THREE.MeshBasicMaterial({ color: 0x091322 }));
    screen.position.set(0, 0.05, R + 0.045);
    grp.add(screen);

    const ledMat = new THREE.MeshBasicMaterial({ color: 0x38f9ff });
    for (const side of [-1, 1]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.04), ledMat);
      led.position.set(side * 0.15, 0.05, R + 0.06);
      grp.add(led);

      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 8), darkFrameMat);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(side * (R + 0.02), 0.03, 0);
      grp.add(bolt);
    }

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.05), ledMat);
    mouth.position.set(0, -0.14, R - 0.02);
    grp.add(mouth);
  } else if (styleId === 'ninja') {
    // Dark cloth ninja wrap over lower face & crown + crimson headband with trailing ribbons + sharp eyes
    const hoodMat = new THREE.MeshStandardMaterial({ color: 0x161b29, roughness: 0.85 });
    const lowerMask = new THREE.Mesh(
      new THREE.SphereGeometry(R + 0.024, 16, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      hoodMat
    );
    const upperMask = new THREE.Mesh(
      new THREE.SphereGeometry(R + 0.024, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.36),
      hoodMat
    );
    grp.add(lowerMask, upperMask);

    const headbandMat = new THREE.MeshStandardMaterial({ color: 0xff2a44, roughness: 0.45 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(R + 0.026, 0.05, 6, 18), headbandMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.17;
    grp.add(band);

    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.04), headbandMat);
      tail.position.set(side * 0.08, 0.09, -(R + 0.07));
      tail.rotation.x = 0.45;
      tail.rotation.z = side * 0.28;
      grp.add(tail);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.06), scleraMat);
      eye.position.set(side * 0.15, 0.04, R - 0.015);
      eye.rotation.z = -side * 0.16;
      grp.add(eye);

      const pup = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, 0.072), pupilMat);
      pup.position.set(side * 0.15, 0.04, R - 0.005);
      grp.add(pup);
    }
  } else if (styleId === 'cat') {
    // Pointy cat ears + bright eyes + pink nose + whiskers
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xff8ab4, roughness: 0.5 });
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.32, 4), skinMat);
      ear.userData.sharedMat = true;
      ear.position.set(side * 0.27, R * 0.84, 0.02);
      ear.rotation.z = -side * 0.34;
      ear.rotation.y = Math.PI / 4;
      grp.add(ear);

      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 4), pinkMat);
      inner.position.set(side * 0.27, R * 0.83, 0.07);
      inner.rotation.z = -side * 0.34;
      inner.rotation.y = Math.PI / 4;
      grp.add(inner);

      const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), scleraMat);
      eyeW.scale.set(1, 1.15, 0.5);
      eyeW.position.set(side * 0.16, 0.05, R - 0.02);
      grp.add(eyeW);

      const pup = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), pupilMat);
      pup.scale.set(0.75, 1.1, 0.5);
      pup.position.set(side * 0.16, 0.05, R + 0.012);
      grp.add(pup);

      for (const wy of [-0.05, -0.11]) {
        const whisker = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.02), darkFrameMat);
        whisker.position.set(side * 0.28, wy, R - 0.08);
        whisker.rotation.y = -side * 0.35;
        whisker.rotation.z = wy < -0.08 ? -side * 0.15 : side * 0.08;
        grp.add(whisker);
      }
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.06, 3), pinkMat);
    nose.rotation.x = Math.PI;
    nose.position.set(0, -0.05, R + 0.01);
    grp.add(nose);
  } else if (styleId === 'alien') {
    // Large glossy tilted jet-black alien eyes + twin glowing antennae
    const alienEyeMat = new THREE.MeshStandardMaterial({ color: 0x050812, roughness: 0.06, metalness: 0.4 });
    const glowTipMat = new THREE.MeshBasicMaterial({ color: 0x38f9ff });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), alienEyeMat);
      eye.scale.set(0.92, 1.32, 0.45);
      eye.position.set(side * 0.17, 0.04, R - 0.03);
      eye.rotation.z = -side * 0.32;
      eye.rotation.y = side * 0.25;
      grp.add(eye);

      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), scleraMat);
      shine.position.set(side * 0.14, 0.09, R + 0.025);
      grp.add(shine);

      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 0.34, 6), skinMat);
      stalk.userData.sharedMat = true;
      stalk.position.set(side * 0.2, R + 0.08, 0.02);
      stalk.rotation.z = -side * 0.38;
      grp.add(stalk);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), glowTipMat);
      bulb.position.set(side * 0.27, R + 0.24, 0.02);
      grp.add(bulb);
    }
  } else if (styleId === 'android' || styleId === 'droid_bot') {
    // Clean satin-matte green "Android" mascot head: smooth hemisphere dome (flat bottom,
    // smoothly rounded top), glossy jet-black circular eyes with crisp specular catchlights,
    // and two smooth rounded capsule-shaped green antennae angled outward (zero ear rings/seams).
    const useSharedAndroidMat = Boolean(androidMatOverride);
    const androidGreenMat = androidMatOverride || new THREE.MeshStandardMaterial({
      color: 0x3ddc84,
      roughness: 0.44,
      metalness: 0.04,
      emissive: 0x0b2a18,
      emissiveIntensity: 0.12,
    });
    const jetBlackEyeMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.06,
      metalness: 0.18,
    });
    const specularMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Clean hemisphere dome matching ANDROID_RADIUS (100% flush with torso cylinder, 0.035u horizontal gap)
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(ANDROID_RADIUS, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5),
      androidGreenMat
    );
    dome.userData.sharedMat = useSharedAndroidMat;
    dome.scale.set(1.0, 1.04, 1.0);
    dome.position.y = -0.19;
    dome.castShadow = true;
    grp.add(dome);

    const flatBottom = new THREE.Mesh(new THREE.CircleGeometry(ANDROID_RADIUS, 28), androidGreenMat);
    flatBottom.userData.sharedMat = useSharedAndroidMat;
    flatBottom.rotation.x = Math.PI / 2;
    flatBottom.position.y = -0.19;
    grp.add(flatBottom);

    for (const side of [-1, 1]) {
      // Glossy jet-black circular eyes (#111111) with subtle white specular highlight catchlights
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), jetBlackEyeMat);
      eye.scale.set(1.0, 1.0, 0.5);
      eye.position.set(side * 0.172, 0.005, 0.363);
      eye.rotation.y = side * 0.44;
      eye.rotation.x = -0.4;

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), specularMat);
      glint.position.set(-0.018, 0.02, 0.051);
      eye.add(glint);
      grp.add(eye);

      // Two smooth rounded capsule-shaped green antennae on spring-wobble pivots
      const antPivot = new THREE.Group();
      antPivot.position.set(side * 0.225, 0.165, 0.0);
      antPivot.rotation.z = -side * 0.5;
      antPivot.userData.androidAntenna = side;
      antPivot.userData.baseRotZ = -side * 0.5;

      const antenna = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.23, 8, 12), androidGreenMat);
      antenna.userData.sharedMat = useSharedAndroidMat;
      antenna.position.y = 0.135;
      antenna.castShadow = true;
      antPivot.add(antenna);

      grp.add(antPivot);
    }
  } else {
    // Classic expressive eyes + sporty aviator goggles
    const goggleLensMat = new THREE.MeshStandardMaterial({
      color: 0x38f9ff,
      roughness: 0.12,
      metalness: 0.45,
      transparent: true,
      opacity: 0.72,
    });
    const strap = new THREE.Mesh(new THREE.TorusGeometry(R - 0.01, 0.045, 6, 18), darkFrameMat);
    strap.rotation.x = Math.PI / 2;
    strap.position.y = 0.04;
    grp.add(strap);

    for (const side of [-1, 1]) {
      const eyeWhite = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.06), scleraMat);
      eyeWhite.position.set(side * 0.145, 0.03, R - 0.03);
      grp.add(eyeWhite);

      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.075), pupilMat);
      pupil.position.set(side * 0.145, 0.03, R - 0.015);
      grp.add(pupil);

      const goggleRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 6, 12), darkFrameMat);
      goggleRing.position.set(side * 0.15, 0.04, R + 0.005);
      grp.add(goggleRing);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 10), goggleLensMat);
      lens.position.set(side * 0.15, 0.04, R + 0.012);
      grp.add(lens);
    }
  }
  return grp;
}

function addSharedMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, castShadow = false) {
  const m = new THREE.Mesh(geo, mat);
  m.userData.sharedMat = true;
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  if (castShadow) m.castShadow = true;
  parent.add(m);
  return m;
}

export function buildChassisInto(grp, chassisId, mats) {
  const { primaryMat, accentMat, darkMat, chromeMat, rubberMat, exhaustTipMat, headMat, tailMat } = mats;

  if (chassisId === 'formula') {
    // Aero Formula: sleek pointed needle nose, wide front aero wing, mid-wheelbase sidepods, central F1 airbox
    addSharedMesh(grp, new THREE.BoxGeometry(1.68, 0.26, 3.0), darkMat, 0, 0.48, -0.05, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(1.18, 0.48, 2.05), primaryMat, 0, 0.78, -0.25, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(0.76, 0.34, 1.38), primaryMat, 0, 0.68, 1.12, 0.16, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(0.32, 0.07, 2.85), accentMat, 0, 1.0, 0.26);

    // Wide low front F1 aero wing + endplates positioned cleanly forward of front wheels
    addSharedMesh(grp, new THREE.BoxGeometry(2.18, 0.12, 0.42), accentMat, 0, 0.48, 1.72, 0.08, 0, 0, true);
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.BoxGeometry(0.1, 0.34, 0.5), primaryMat, side * 1.1, 0.56, 1.72);
      // Tapered aero sidepods cleanly framed between front & rear wheel wells
      addSharedMesh(grp, new THREE.BoxGeometry(0.48, 0.38, 0.84), primaryMat, side * 0.84, 0.68, 0.06, 0, 0, 0, true);
      addSharedMesh(grp, new THREE.BoxGeometry(0.08, 0.12, 0.76), accentMat, side * 1.09, 0.72, 0.06);
      addSharedMesh(grp, new THREE.BoxGeometry(0.36, 0.24, 0.08), rubberMat, side * 0.84, 0.68, 0.49);
      // Slim headlights & split rear brake lamps flanking center plate bay
      addSharedMesh(grp, new THREE.BoxGeometry(0.24, 0.1, 0.08), headMat, side * 0.22, 0.72, 1.76);
      addSharedMesh(grp, new THREE.BoxGeometry(0.28, 0.12, 0.08), tailMat, side * 0.62, 0.76, -1.58);
    }
    // Central F1 roll-hoop airbox behind cockpit + twin low diffuser exhausts
    addSharedMesh(grp, new THREE.BoxGeometry(0.56, 0.62, 0.74), primaryMat, 0, 1.34, -0.82, -0.15, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(0.38, 0.28, 0.1), rubberMat, 0, 1.52, -0.44);
    addSharedMesh(grp, new THREE.BoxGeometry(0.92, 0.42, 0.68), chromeMat, 0, 0.96, -1.26, 0, 0, 0, true);
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.CylinderGeometry(0.12, 0.14, 0.62, 10), chromeMat, side * 0.3, 1.06, -1.66, Math.PI / 2 - 0.18);
      addSharedMesh(grp, new THREE.CylinderGeometry(0.085, 0.085, 0.05, 8), exhaustTipMat, side * 0.3, 1.11, -1.94, Math.PI / 2 - 0.18);
    }
  } else if (chassisId === 'buggy') {
    // Off-Road Buggy: tubular bullbar, raised skid plate, open roll-cage arch, rally floodlights & tall exhaust stacks
    addSharedMesh(grp, new THREE.BoxGeometry(1.92, 0.34, 2.94), darkMat, 0, 0.62, -0.05, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(1.74, 0.5, 1.98), primaryMat, 0, 0.92, -0.14, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(1.34, 0.38, 0.95), primaryMat, 0, 0.88, 1.08, 0.12, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(0.52, 0.08, 2.2), accentMat, 0, 1.14, 0.22);

    // Front steel bullbar + angled aluminum skid plate
    addSharedMesh(grp, new THREE.BoxGeometry(1.62, 0.16, 0.5), chromeMat, 0, 0.56, 1.58, -0.45);
    addSharedMesh(grp, new THREE.CylinderGeometry(0.07, 0.07, 1.76, 8), rubberMat, 0, 0.82, 1.72, 0, 0, Math.PI / 2);
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.CylinderGeometry(0.065, 0.065, 0.44, 8), rubberMat, side * 0.64, 0.68, 1.66, 0.32);
      // Exposed tubular nerf bars framed cleanly between front & rear wheel wells
      addSharedMesh(grp, new THREE.CylinderGeometry(0.075, 0.075, 0.82, 8), accentMat, side * 1.1, 0.72, 0.07, Math.PI / 2);
      // Roll-cage side rails arching from cowl to rear deck (leaves driver head & toppers wide open!)
      addSharedMesh(grp, new THREE.CylinderGeometry(0.06, 0.06, 1.55, 8), rubberMat, side * 0.74, 1.5, -0.18, 0.12);
      addSharedMesh(grp, new THREE.CylinderGeometry(0.06, 0.06, 0.92, 8), rubberMat, side * 0.74, 1.24, -1.16, -0.58);
      // Twin round rally headlights + rear lights flanking center bay
      addSharedMesh(grp, new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12), headMat, side * 0.42, 0.96, 1.66, Math.PI / 2);
      addSharedMesh(grp, new THREE.BoxGeometry(0.32, 0.18, 0.1), tailMat, side * 0.66, 0.96, -1.56);
    }
    // Rear crossbar & beefy engine cage with upward angled twin exhaust stacks
    addSharedMesh(grp, new THREE.CylinderGeometry(0.06, 0.06, 1.52, 8), rubberMat, 0, 1.62, -0.84, 0, 0, Math.PI / 2);
    addSharedMesh(grp, new THREE.BoxGeometry(1.16, 0.56, 0.76), chromeMat, 0, 1.18, -1.14, 0, 0, 0, true);
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.CylinderGeometry(0.15, 0.16, 0.88, 10), chromeMat, side * 0.46, 1.46, -1.54, Math.PI / 2 - 0.55);
      addSharedMesh(grp, new THREE.CylinderGeometry(0.11, 0.11, 0.05, 8), exhaustTipMat, side * 0.46, 1.69, -1.84, Math.PI / 2 - 0.55);
    }
  } else if (chassisId === 'cyber') {
    // Cyber Wedge: angular stealth wedge hood, LED visor bar, split rear taillights & wheel-clear flared sidepods
    addSharedMesh(grp, new THREE.BoxGeometry(1.96, 0.3, 3.08), darkMat, 0, 0.52, -0.02, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(1.82, 0.5, 2.02), primaryMat, 0, 0.84, -0.22, 0, 0, 0, true);
    // Razor-sharp sloped wedge nose (cleanly clears full-lock front wheels)
    addSharedMesh(grp, new THREE.BoxGeometry(1.56, 0.36, 1.38), primaryMat, 0, 0.74, 1.08, 0.24, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(0.62, 0.07, 2.75), darkMat, 0, 1.06, 0.15);

    // Full-width glowing LED visor headlight bar + clean recessed rear bumper panel
    addSharedMesh(grp, new THREE.BoxGeometry(1.58, 0.13, 0.14), headMat, 0, 0.64, 1.74);
    addSharedMesh(grp, new THREE.BoxGeometry(1.88, 0.26, 0.1), darkMat, 0, 0.88, -1.53);

    // Split left/right glowing cyber taillight bars flanking center plate bay (zero z-fighting with rear decals!)
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.BoxGeometry(0.46, 0.14, 0.08), tailMat, side * 0.7, 0.88, -1.6);
      // Angular flared stealth sidepods trimmed cleanly between front & rear wheel arches
      addSharedMesh(grp, new THREE.BoxGeometry(0.42, 0.42, 0.84), primaryMat, side * 1.02, 0.76, 0.07, 0, 0, side * 0.14, true);
      addSharedMesh(grp, new THREE.BoxGeometry(0.08, 0.1, 0.76), accentMat, side * 1.24, 0.84, 0.07);
      // Angular rear plasma thruster pods clearly above rear bumper & taillights
      addSharedMesh(grp, new THREE.CylinderGeometry(0.19, 0.23, 0.62, 6), darkMat, side * 0.46, 1.22, -1.52, Math.PI / 2);
      addSharedMesh(grp, new THREE.CylinderGeometry(0.135, 0.135, 0.06, 6), accentMat, side * 0.46, 1.22, -1.84, Math.PI / 2);
    }
    addSharedMesh(grp, new THREE.BoxGeometry(1.24, 0.48, 0.76), darkMat, 0, 1.14, -1.16, 0, 0, 0, true);
  } else {
    // Classic Racer (default)
    addSharedMesh(grp, new THREE.BoxGeometry(1.94, 0.34, 3.02), darkMat, 0, 0.54, -0.02, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(1.86, 0.26, 0.34), rubberMat, 0, 0.54, 1.64, 0, 0, 0, true);
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.CylinderGeometry(0.14, 0.14, 0.26, 8), rubberMat, side * 0.92, 0.54, 1.62);
    }
    addSharedMesh(grp, new THREE.BoxGeometry(1.38, 0.11, 0.12), accentMat, 0, 0.66, 1.74);

    addSharedMesh(grp, new THREE.BoxGeometry(1.74, 0.54, 2.15), primaryMat, 0, 0.84, -0.15, 0, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(1.36, 0.42, 1.12), primaryMat, 0, 0.78, 1.12, 0.15, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(0.46, 0.07, 2.7), accentMat, 0, 1.07, 0.22);

    for (const side of [-1, 1]) {
      // Mid-wheelbase side pods cleanly clear of both front & rear wheel arches
      addSharedMesh(grp, new THREE.BoxGeometry(0.42, 0.4, 0.84), primaryMat, side * 1.02, 0.74, 0.07, 0, 0, 0, true);
      addSharedMesh(grp, new THREE.BoxGeometry(0.06, 0.11, 0.74), accentMat, side * 1.24, 0.78, 0.07);
      addSharedMesh(grp, new THREE.BoxGeometry(0.28, 0.24, 0.08), rubberMat, side * 1.02, 0.73, 0.5);
      addSharedMesh(grp, new THREE.BoxGeometry(0.32, 0.18, 0.1), headMat, side * 0.46, 0.8, 1.66);
      addSharedMesh(grp, new THREE.BoxGeometry(0.34, 0.18, 0.1), tailMat, side * 0.66, 0.86, -1.58);
    }

    addSharedMesh(grp, new THREE.BoxGeometry(1.06, 0.54, 0.72), chromeMat, 0, 1.14, -1.16, 0, 0, 0, true);
    for (const side of [-1, 1]) {
      const pipeGrp = new THREE.Group();
      addSharedMesh(pipeGrp, new THREE.CylinderGeometry(0.145, 0.165, 0.76, 10), chromeMat, 0, 0, 0, 0, 0, 0, true);
      addSharedMesh(pipeGrp, new THREE.CylinderGeometry(0.175, 0.175, 0.11, 10), darkMat, 0, 0.26, 0);
      addSharedMesh(pipeGrp, new THREE.CylinderGeometry(0.105, 0.105, 0.06, 10), exhaustTipMat, 0, -0.37, 0);
      pipeGrp.rotation.x = Math.PI / 2 - 0.34;
      pipeGrp.position.set(side * 0.4, 1.32, -1.58);
      grp.add(pipeGrp);
    }
  }

  // Bucket seat back shared across all chassis silhouettes
  addSharedMesh(grp, new THREE.BoxGeometry(0.88, 0.58, 0.18), rubberMat, 0, 1.24, -0.62, -0.18);
}

export function buildSpoilerInto(grp, spoilerId, mats) {
  if (spoilerId === 'none') return;
  const { primaryMat, accentMat, darkMat } = mats;

  if (spoilerId === 'gt') {
    // Wide dual-plane high-mount Big GT racing wing
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.BoxGeometry(0.12, 0.92, 0.26), darkMat, side * 0.68, 1.54, -1.48, -0.15);
      addSharedMesh(grp, new THREE.BoxGeometry(0.09, 0.54, 0.76), accentMat, side * 1.24, 1.98, -1.55, 0.16);
    }
    addSharedMesh(grp, new THREE.BoxGeometry(2.44, 0.14, 0.54), primaryMat, 0, 1.88, -1.52, 0.15, 0, 0, true);
    addSharedMesh(grp, new THREE.BoxGeometry(2.38, 0.11, 0.34), accentMat, 0, 2.12, -1.62, 0.28, 0, 0, true);
  } else if (spoilerId === 'twinfins') {
    // Twin swept jet-fighter vertical stabilizer fins
    for (const side of [-1, 1]) {
      const fin = addSharedMesh(grp, new THREE.BoxGeometry(0.14, 0.94, 0.76), primaryMat, side * 0.86, 1.52, -1.36, -0.32, 0, -side * 0.22, true);
      fin.castShadow = true;
      addSharedMesh(grp, new THREE.BoxGeometry(0.17, 0.88, 0.16), accentMat, side * 0.92, 1.56, -1.04, -0.32, 0, -side * 0.22);
    }
  } else {
    // Classic rear wing with accent endplates
    for (const side of [-1, 1]) {
      addSharedMesh(grp, new THREE.BoxGeometry(0.12, 0.65, 0.22), darkMat, side * 0.62, 1.38, -1.46);
      addSharedMesh(grp, new THREE.BoxGeometry(0.08, 0.34, 0.62), accentMat, side * 1.1, 1.74, -1.5, 0.18);
    }
    addSharedMesh(grp, new THREE.BoxGeometry(2.16, 0.16, 0.56), primaryMat, 0, 1.72, -1.5, 0.18, 0, 0, true);
  }
}

export function buildWheelsInto(grp, wheelStyle, mats, wheelMeshes, frontWheelPivots) {
  wheelMeshes.length = 0;
  frontWheelPivots.length = 0;

  const { primaryMat, accentMat, chromeMat, darkMat } = mats;
  const isPrism = wheelStyle === 'prism';
  const isCrimson = wheelStyle === 'crimson';
  const isMint = wheelStyle === 'mint';
  const isOffroad = wheelStyle === 'offroad';
  const isGold = wheelStyle === 'gold';
  const isNeon = wheelStyle === 'neon';

  const tireR = isOffroad ? 0.56 : 0.52;
  const tireW = isOffroad ? 0.58 : 0.48;
  const tireGeo = new THREE.CylinderGeometry(tireR, tireR, tireW, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimOuterGeo = new THREE.CylinderGeometry(0.31, 0.31, tireW + 0.025, 12);
  rimOuterGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, tireW + 0.045, 8);
  hubGeo.rotateZ(Math.PI / 2);

  const tireMat = new THREE.MeshStandardMaterial({
    map: getTireTreadTexture(),
    color: isNeon || isPrism || isCrimson || isMint ? 0x201c24 : 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
  });
  const goldMat = isGold
    ? new THREE.MeshStandardMaterial({ color: 0xffd12a, roughness: 0.18, metalness: 0.78 })
    : null;
  const neonMat = isNeon
    ? new THREE.MeshBasicMaterial({ color: accentMat.color.getHex() })
    : null;
  const prismPearlGlowMat = isPrism ? new THREE.MeshBasicMaterial({ color: 0xf8f5f0 }) : null;
  const prismSilverMat = isPrism ? new THREE.MeshStandardMaterial({ color: 0xe2dfd9, roughness: 0.16, metalness: 0.68 }) : null;
  const prismPeachMat = isPrism ? new THREE.MeshBasicMaterial({ color: 0xffb8a8 }) : null;
  const crimsonRimMat = isCrimson ? new THREE.MeshStandardMaterial({ color: 0x26141d, roughness: 0.24, metalness: 0.76 }) : null;
  const crimsonAmberMat = isCrimson ? new THREE.MeshBasicMaterial({ color: 0xff7a18 }) : null;
  const crimsonGlowMat = isCrimson ? new THREE.MeshBasicMaterial({ color: 0xff2644 }) : null;
  const mintGraphiteMat = isMint ? new THREE.MeshStandardMaterial({ color: 0x262e34, roughness: 0.28, metalness: 0.68 }) : null;
  const mintSatinMat = isMint ? new THREE.MeshStandardMaterial({ color: 0x5cd6b4, roughness: 0.36, metalness: 0.2 }) : null;
  const mintNeonMat = isMint ? new THREE.MeshBasicMaterial({ color: 0x7fffd4 }) : null;

  // Wide track wheelbase keeps all 4 wheels cleanly outside fenders & side pods even at full steering lock
  const frontX = isOffroad ? 1.44 : 1.38;
  const rearX = isOffroad ? 1.5 : 1.44;
  const wheelCoords = [
    { x: -frontX, y: tireR, z: 1.06, front: true, scale: 0.95 },
    { x: frontX, y: tireR, z: 1.06, front: true, scale: 0.95 },
    { x: -rearX, y: tireR + 0.06, z: -0.98, front: false, scale: 1.12 },
    { x: rearX, y: tireR + 0.06, z: -0.98, front: false, scale: 1.12 },
  ];

  // Solid front & rear axle shafts bridge the wide-stance wheels cleanly to the chassis
  addSharedMesh(grp, new THREE.CylinderGeometry(0.065, 0.065, frontX * 1.88, 8), darkMat, 0, tireR, 1.06, 0, 0, Math.PI / 2);
  addSharedMesh(grp, new THREE.CylinderGeometry(0.075, 0.075, rearX * 1.88, 8), darkMat, 0, tireR + 0.06, -0.98, 0, 0, Math.PI / 2);

  for (const wc of wheelCoords) {
    const wheelGrp = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    wheelGrp.add(tire);

    if (isPrism) {
      // Brushed champagne-silver + warm pearl-white flagship rims with subtle rose-gold/peach accent ring
      const rim = new THREE.Mesh(rimOuterGeo, prismSilverMat);
      const outerSide = wc.x < 0 ? -(tireW * 0.5 + 0.015) : (tireW * 0.5 + 0.015);
      const pearlRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.044, 8, 18), prismPearlGlowMat);
      pearlRing.rotation.y = Math.PI / 2;
      pearlRing.position.x = outerSide;
      const peachRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 6, 16), prismPeachMat);
      peachRing.rotation.y = Math.PI / 2;
      peachRing.position.x = outerSide + (wc.x < 0 ? -0.008 : 0.008);
      const hub = new THREE.Mesh(hubGeo, prismPearlGlowMat);
      wheelGrp.add(rim, pearlRing, peachRing, hub);
    } else if (isCrimson) {
      // Deep dark-metallic rims with glowing fiery amber-orange & crimson neon rings
      const rim = new THREE.Mesh(rimOuterGeo, crimsonRimMat);
      const outerSide = wc.x < 0 ? -(tireW * 0.5 + 0.015) : (tireW * 0.5 + 0.015);
      const amberRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.045, 8, 18), crimsonAmberMat);
      amberRing.rotation.y = Math.PI / 2;
      amberRing.position.x = outerSide;
      const crimsonRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.026, 6, 16), crimsonGlowMat);
      crimsonRing.rotation.y = Math.PI / 2;
      crimsonRing.position.x = outerSide + (wc.x < 0 ? -0.008 : 0.008);
      const hub = new THREE.Mesh(hubGeo, crimsonAmberMat);
      wheelGrp.add(rim, amberRing, crimsonRing, hub);
    } else if (isMint) {
      // Dark-graphite rims with crisp pastel-mint glow ring (#7fffd4) & soft satin-mint inner accent
      const rim = new THREE.Mesh(rimOuterGeo, mintGraphiteMat);
      const outerSide = wc.x < 0 ? -(tireW * 0.5 + 0.015) : (tireW * 0.5 + 0.015);
      const mintRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.045, 8, 18), mintNeonMat);
      mintRing.rotation.y = Math.PI / 2;
      mintRing.position.x = outerSide;
      const satinInnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.026, 6, 16), mintSatinMat);
      satinInnerRing.rotation.y = Math.PI / 2;
      satinInnerRing.position.x = outerSide + (wc.x < 0 ? -0.008 : 0.008);
      const hub = new THREE.Mesh(hubGeo, mintNeonMat);
      wheelGrp.add(rim, mintRing, satinInnerRing, hub);
    } else if (isGold) {
      const rim = new THREE.Mesh(rimOuterGeo, goldMat);
      const hub = new THREE.Mesh(hubGeo, darkMat);
      hub.userData.sharedMat = true;
      wheelGrp.add(rim, hub);
      for (const ang of [0, Math.PI / 2]) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(tireW + 0.04, 0.56, 0.08), goldMat);
        spoke.rotation.x = ang;
        wheelGrp.add(spoke);
      }
    } else if (isOffroad) {
      const rim = new THREE.Mesh(rimOuterGeo, darkMat);
      rim.userData.sharedMat = true;
      const bead = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 6, 12), accentMat);
      bead.userData.sharedMat = true;
      bead.rotation.y = Math.PI / 2;
      bead.position.x = wc.x < 0 ? -(tireW * 0.5 + 0.01) : (tireW * 0.5 + 0.01);
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      hub.userData.sharedMat = true;
      wheelGrp.add(rim, bead, hub);
    } else if (isNeon) {
      const rim = new THREE.Mesh(rimOuterGeo, darkMat);
      rim.userData.sharedMat = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.048, 8, 18), neonMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = wc.x < 0 ? -(tireW * 0.5 + 0.015) : (tireW * 0.5 + 0.015);
      const hub = new THREE.Mesh(hubGeo, neonMat);
      wheelGrp.add(rim, ring, hub);
    } else {
      const rim = new THREE.Mesh(rimOuterGeo, primaryMat);
      rim.userData.sharedMat = true;
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      hub.userData.sharedMat = true;
      wheelGrp.add(rim, hub);
    }

    wheelGrp.scale.setScalar(wc.scale);
    if (wc.front) {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, wc.y, wc.z);
      pivot.add(wheelGrp);
      grp.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      wheelGrp.position.set(wc.x, wc.y, wc.z);
      grp.add(wheelGrp);
    }
    wheelMeshes.push(wheelGrp);
  }
}

export class Kart {
  constructor(id, name, loadoutOrColorHex, hatId, isPlayer, scene, shadowTex) {
    this.id = id;
    this.name = name;
    const isLoadoutObj = loadoutOrColorHex && typeof loadoutOrColorHex === 'object';
    this.loadout = isLoadoutObj
      ? normalizeLoadout(loadoutOrColorHex)
      : normalizeLoadout(DEFAULT_LOADOUT, null, hatId || 'none');
    this.colorHex = isLoadoutObj
      ? getColorById(this.loadout.kart.primaryColor).hex
      : (loadoutOrColorHex || '#ff3855');
    this.hatId = this.loadout.character.hat;
    this.loadoutSig = '';
    this.isPlayer = isPlayer;
    this.isRemote = false;
    this.isShowcasePreview = false;
    this.level = 1;
    this.team = null; // null in FFA/Race, 'red' | 'blue' in CTF
    this.carryingFlag = null; // null | 'red' | 'blue'
    this.aiSpeedMult = 1.0;
    this.aiAccelMult = 1.0;
    this.raceLap = 1;
    this.raceProgress = 0;
    this.raceFinished = false;
    this.raceFinishTime = null;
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
    this.aiSpeedMult = 1.0;
    this.aiAccelMult = 1.0;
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
    this.squashTimer = 0;
    this.squashAmp = 0;
    this.garageJumpTimer = 0;
    this.prevSpeed = 0;
    this.accelPitch = 0;
    this.skidTimer = 0;
    this.smokeTimer = 0;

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
    this.captures = 0;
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
    this.steeringWheel = null;
    this.chassisGroup = new THREE.Group();
    this.spoilerGroup = new THREE.Group();
    this.wheelsGroup = new THREE.Group();
    this.skinDetailGroup = new THREE.Group();
    this.faceGroup = new THREE.Group();
    this.hatAnchor = new THREE.Group();
    this.hatMesh = null;

    this.builtChassis = '';
    this.builtSpoiler = '';
    this.builtWheels = '';
    this.builtSkin = '';
    this.builtFace = '';
    this.builtHat = '';
    this.androidAntennaPivots = [];
    this.antennaPhase = Math.random() * Math.PI * 2;

    this._buildMesh();

    // Soft blob contact shadow kept in world space so it hugs ground cleanly even during jumps
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 4.6), shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadowMesh);

    this.scene.add(this.root);
    this.setLoadout(this.loadout, isLoadoutObj ? null : this.colorHex);
  }

  _makePaintMat(colorHex) {
    // Glossy painted finish contrasts crisply against matte asphalt track!
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.22,
      metalness: 0.14,
    });
    this.paintMats.push(mat);
    return mat;
  }

  triggerGarageBounce() {
    this.squashTimer = 0.46;
    this.squashAmp = 0.22;
    this.garageJumpTimer = 0.34;
  }

  getBoostFlameColor() {
    if (this.loadout?.kart?.skin === 'prism_nova') {
      const idx = Math.floor(performance.now() * 0.015) % PRISM_TRAIL_HEXES.length;
      return PRISM_TRAIL_HEXES[idx];
    }
    if (this.loadout?.kart?.skin === 'crimson_visor') {
      const idx = Math.floor(performance.now() * 0.016) % CRIMSON_TRAIL_HEXES.length;
      return CRIMSON_TRAIL_HEXES[idx];
    }
    if (this.loadout?.kart?.skin === 'mint_breeze') {
      const idx = Math.floor(performance.now() * 0.016) % MINT_TRAIL_HEXES.length;
      return MINT_TRAIL_HEXES[idx];
    }
    const trail = getTrailById(this.loadout?.kart?.trail);
    if (trail.isRainbow) {
      const idx = Math.floor(performance.now() * 0.012) % RAINBOW_HEXES.length;
      return RAINBOW_HEXES[idx];
    }
    return trail.num;
  }

  _buildMesh() {
    this.primaryMat = this._makePaintMat(this.colorHex);
    this.accentMat = this._makePaintMat('#f8fafc');
    this.suitMat = this._makePaintMat(this.colorHex);
    this.androidGreenMat = new THREE.MeshStandardMaterial({
      color: 0x3ddc84,
      roughness: 0.44,
      metalness: 0.04,
      emissive: 0x0b2a18,
      emissiveIntensity: 0.12,
    });
    this.androidGreenMat.userData.baseEmissiveHex = 0x0b2a18;
    this.androidGreenMat.userData.baseEmissiveIntensity = 0.12;
    this.paintMats.push(this.androidGreenMat);
    this.skinMat = new THREE.MeshToonMaterial({ color: 0xffd7b5, gradientMap: getToonGradientMap() });
    this.sharedMats = {
      primaryMat: this.primaryMat,
      accentMat: this.accentMat,
      suitMat: this.suitMat,
      skinMat: this.skinMat,
      darkMat: new THREE.MeshStandardMaterial({ color: 0x1a2234, roughness: 0.78, metalness: 0.08 }),
      chromeMat: new THREE.MeshStandardMaterial({ color: 0xdce4f0, roughness: 0.2, metalness: 0.72 }),
      rubberMat: new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.92, metalness: 0.02 }),
      exhaustTipMat: new THREE.MeshBasicMaterial({ color: 0x0b0f18 }),
      headMat: new THREE.MeshBasicMaterial({ color: 0xfff8c2 }),
      tailMat: new THREE.MeshBasicMaterial({ color: 0xff2a44 }),
    };

    this.bodyGroup.add(this.chassisGroup, this.spoilerGroup, this.wheelsGroup, this.skinDetailGroup);

    // Angled steering column + rotatable 3-spoke steering wheel
    const steerCol = addSharedMesh(this.bodyGroup, new THREE.CylinderGeometry(0.06, 0.07, 0.52, 8), this.sharedMats.darkMat, 0, 1.18, 0.62, -0.58);
    steerCol.castShadow = false;

    this.steeringWheel = new THREE.Group();
    this.steeringWheel.position.set(0, 1.38, 0.45);
    this.steeringWheel.rotation.x = -0.52;
    addSharedMesh(this.steeringWheel, new THREE.TorusGeometry(0.24, 0.048, 8, 16), this.sharedMats.rubberMat, 0, 0, 0);
    addSharedMesh(this.steeringWheel, new THREE.BoxGeometry(0.42, 0.05, 0.04), this.sharedMats.chromeMat, 0, 0, 0);
    addSharedMesh(this.steeringWheel, new THREE.BoxGeometry(0.05, 0.22, 0.04), this.sharedMats.chromeMat, 0, -0.1, 0);
    addSharedMesh(this.steeringWheel, new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10), this.primaryMat, 0, 0, 0, Math.PI / 2);
    this.bodyGroup.add(this.steeringWheel);

    // Sculpted rounded arcade racer driver (standard torso + swappable Legendary Android mascot torso)
    this.driverUpperGroup = new THREE.Group();
    this.driverUpperGroup.position.set(0, 1.04, -0.15);
    this.bodyGroup.add(this.driverUpperGroup);

    this.standardTorsoGroup = new THREE.Group();
    this.driverUpperGroup.add(this.standardTorsoGroup);

    // Tapered athletic torso + rounded chest shoulder dome + rounded waist base
    addSharedMesh(this.standardTorsoGroup, new THREE.CylinderGeometry(0.365, 0.285, 0.54, 16), this.suitMat, 0, 0.28, 0, 0, 0, 0, true);
    const chestCap = addSharedMesh(this.standardTorsoGroup, new THREE.SphereGeometry(0.365, 16, 10), this.suitMat, 0, 0.53, 0, 0, 0, 0, true);
    chestCap.scale.set(1.04, 0.5, 0.88);
    const hipCap = addSharedMesh(this.standardTorsoGroup, new THREE.SphereGeometry(0.285, 14, 8), this.suitMat, 0, 0.03, 0);
    hipCap.scale.set(1.0, 0.55, 0.92);

    // Subtle curved front racing chest stripe + racing waist belt & silver buckle
    addSharedMesh(
      this.standardTorsoGroup,
      new THREE.CylinderGeometry(0.373, 0.293, 0.46, 14, 1, true, -0.22, 0.44),
      this.accentMat,
      0,
      0.29,
      0
    );
    addSharedMesh(this.standardTorsoGroup, new THREE.TorusGeometry(0.305, 0.044, 8, 18), this.sharedMats.darkMat, 0, 0.11, 0, Math.PI / 2);
    addSharedMesh(this.standardTorsoGroup, new THREE.BoxGeometry(0.15, 0.1, 0.055), this.sharedMats.chromeMat, 0, 0.11, 0.32);

    // Contoured racing collar + rounded neck
    addSharedMesh(this.standardTorsoGroup, new THREE.TorusGeometry(0.215, 0.062, 8, 16), this.accentMat, 0, 0.63, 0.01, Math.PI / 2);
    addSharedMesh(this.standardTorsoGroup, new THREE.CylinderGeometry(0.145, 0.165, 0.2, 12), this.skinMat, 0, 0.72, 0.02);

    // Sculpted shoulders + articulated rounded upper arms + elbows + forearms + gloved hands gripping the steering wheel
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 });
    for (const side of [-1, 1]) {
      // Shoulder pad
      addSharedMesh(this.standardTorsoGroup, new THREE.SphereGeometry(0.155, 12, 10), this.suitMat, side * 0.37, 0.49, 0.01, 0, 0, 0, true);
      // Upper arm: shoulder -> elbow
      addLimbSegment(this.standardTorsoGroup, side * 0.38, 0.48, 0.02, side * 0.42, 0.3, 0.27, 0.095, this.suitMat);
      // Rounded elbow joint
      addSharedMesh(this.standardTorsoGroup, new THREE.SphereGeometry(0.092, 10, 8), this.suitMat, side * 0.42, 0.3, 0.27);
      // Forearm: elbow -> wrist right behind steering wheel rim
      addLimbSegment(this.standardTorsoGroup, side * 0.42, 0.3, 0.27, side * 0.25, 0.34, 0.55, 0.082, this.suitMat);
      // Accent wrist cuff
      addSharedMesh(this.standardTorsoGroup, new THREE.TorusGeometry(0.085, 0.024, 6, 12), this.accentMat, side * 0.26, 0.34, 0.53, 0, -side * 0.45);
      // Rounded gloved hand gripping the steering wheel rim
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), gloveMat);
      glove.position.set(side * 0.23, 0.34, 0.58);
      glove.castShadow = true;
      this.standardTorsoGroup.add(glove);
    }

    // Legendary "Android" clean green mascot torso & pill arms (toggled on when style === 'android')
    this.androidTorsoGroup = new THREE.Group();
    buildAndroidBodyInto(this.androidTorsoGroup, this.androidGreenMat);
    this.androidTorsoGroup.visible = false;
    this.driverUpperGroup.add(this.androidTorsoGroup);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.98, 0.02);
    this.driverUpperGroup.add(this.head);

    this.headSphere = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS, 16, 12), this.skinMat);
    this.headSphere.castShadow = true;
    this.head.add(this.headSphere);

    this.head.add(this.faceGroup);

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

    // Fixed calibrated physical kart length (classic racer = 3.80u -> 1.8m go-kart) so all cosmetic chassis stay balanced
    this.kartLengthUnits = 3.8;
    this.metersPerUnit = 1.8 / this.kartLengthUnits;
  }

  _applyTeamOrCustomColors(overrideHex = null) {
    const isPrism = this.loadout.kart.skin === 'prism_nova' && !overrideHex;
    const isCrimson = this.loadout.kart.skin === 'crimson_visor' && !overrideHex;
    const isMint = this.loadout.kart.skin === 'mint_breeze' && !overrideHex;
    const customPrimary = overrideHex || getColorById(this.loadout.kart.primaryColor).hex;
    const customSuit = overrideHex || getColorById(this.loadout.character.suitColor).hex;
    const accentHex = isPrism
      ? '#e2dfd9'
      : isCrimson
        ? '#5a0e1d'
        : isMint
          ? '#5cd6b4'
          : getAccentById(this.loadout.kart.accentColor).hex;
    const skinHex = getSkinById(this.loadout.character.skinColor).hex;

    const activePrimary =
      this.team === 'red'
        ? '#ff3855'
        : this.team === 'blue'
          ? '#2488ff'
          : isPrism
            ? '#f4f2ef'
            : isCrimson || isMint
              ? '#ffffff'
              : customPrimary;
    const activeSuit = this.team === 'red' ? '#ff3855' : this.team === 'blue' ? '#2488ff' : customSuit;

    this.colorHex =
      isPrism && !this.team
        ? '#f2c2b6'
        : isCrimson && !this.team
          ? '#ff5a36'
          : isMint && !this.team
            ? '#7fffd4'
            : activePrimary;
    const nextMap = isPrism
      ? getPrismNovaTexture()
      : isCrimson
        ? getCrimsonVisorBodyTexture()
        : isMint
          ? getMintBreezeBodyTexture()
          : null;
    if (this.primaryMat.map !== nextMap) {
      this.primaryMat.map = nextMap;
      this.primaryMat.needsUpdate = true;
    }
    this.primaryMat.roughness = isPrism ? 0.16 : isCrimson ? 0.42 : isMint ? 0.45 : 0.22;
    this.primaryMat.metalness = isPrism ? 0.36 : isCrimson ? 0.28 : isMint ? 0.1 : 0.14;
    this.primaryMat.color.set(
      (isPrism || isMint) && this.team === 'red'
        ? '#ffd4dc'
        : (isPrism || isMint) && this.team === 'blue'
          ? '#cce8ff'
          : isCrimson && this.team === 'blue'
            ? '#9bb8ff'
            : activePrimary
    );
    const primEmHex = isMint ? 0x14332a : 0x000000;
    const primEmInt = isMint ? 0.15 : 0;
    this.primaryMat.userData.baseEmissiveHex = primEmHex;
    this.primaryMat.userData.baseEmissiveIntensity = primEmInt;
    this.primaryMat.emissive.setHex(primEmHex);
    this.primaryMat.emissiveIntensity = primEmInt;

    this.suitMat.color.set(activeSuit);
    this.suitMat.userData.baseEmissiveHex = 0x000000;
    this.suitMat.userData.baseEmissiveIntensity = 0;

    this.accentMat.color.set(accentHex);
    this.accentMat.roughness = isPrism ? 0.18 : isMint ? 0.4 : 0.22;
    this.accentMat.metalness = isPrism ? 0.62 : isMint ? 0.12 : 0.14;
    const accEmHex = isPrism ? 0x2c2724 : isCrimson ? 0x3b1208 : isMint ? 0x14332a : 0x000000;
    const accEmInt = isPrism ? 0.24 : isCrimson ? 0.35 : isMint ? 0.15 : 0;
    this.accentMat.userData.baseEmissiveHex = accEmHex;
    this.accentMat.userData.baseEmissiveIntensity = accEmInt;
    this.accentMat.emissive.setHex(accEmHex);
    this.accentMat.emissiveIntensity = accEmInt;
    this.skinMat.color.set(skinHex);
  }

  setLoadout(rawLoadout, overridePrimaryHex = null) {
    this.loadout = normalizeLoadout(rawLoadout);
    this.hatId = this.loadout.character.hat;
    this.loadoutSig = getLoadoutSignature(this.loadout);

    this._applyTeamOrCustomColors(overridePrimaryHex);

    const k = this.loadout.kart;
    const c = this.loadout.character;
    const isPrism = k.skin === 'prism_nova';
    const isCrimson = k.skin === 'crimson_visor';
    const isMint = k.skin === 'mint_breeze';

    if (this.builtChassis !== k.chassis) {
      disposeGroupContents(this.chassisGroup);
      buildChassisInto(this.chassisGroup, k.chassis, this.sharedMats);
      this.builtChassis = k.chassis;
    }

    if (this.builtSpoiler !== k.spoiler) {
      disposeGroupContents(this.spoilerGroup);
      buildSpoilerInto(this.spoilerGroup, k.spoiler, this.sharedMats);
      this.builtSpoiler = k.spoiler;
    }

    const effWheel = isPrism ? 'prism' : isCrimson ? 'crimson' : isMint ? 'mint' : k.wheels;
    const wheelKey = effWheel === 'neon' ? `${effWheel}:${k.accentColor}` : effWheel;
    if (this.builtWheels !== wheelKey) {
      disposeGroupContents(this.wheelsGroup);
      buildWheelsInto(this.wheelsGroup, effWheel, this.sharedMats, this.wheelMeshes, this.frontWheelPivots);
      this.builtWheels = wheelKey;
    }

    const skinKey = isPrism
      ? `prism_nova:${k.spoiler}`
      : isCrimson
        ? `crimson_visor:${k.spoiler}`
        : isMint
          ? `mint_breeze:${k.spoiler}`
          : 'none';
    if (this.builtSkin !== skinKey) {
      disposeGroupContents(this.skinDetailGroup);
      if (isPrism) buildPrismNovaDetailsInto(this.skinDetailGroup, k.spoiler);
      else if (isCrimson) buildCrimsonVisorDetailsInto(this.skinDetailGroup, k.spoiler);
      else if (isMint) buildMintBreezeDetailsInto(this.skinDetailGroup, k.spoiler);
      this.builtSkin = skinKey;
    }

    const isAndroid = c.style === 'android';
    let hatChanged = false;

    if (this.builtFace !== c.style) {
      disposeGroupContents(this.faceGroup);
      const faceMesh = createFaceMesh(c.style, this.skinMat, this.accentMat, this.androidGreenMat);
      this.faceGroup.add(faceMesh);
      this.builtFace = c.style;

      if (this.headSphere) this.headSphere.visible = !isAndroid;
      if (this.standardTorsoGroup) this.standardTorsoGroup.visible = !isAndroid;
      if (this.androidTorsoGroup) this.androidTorsoGroup.visible = isAndroid;

      this.androidAntennaPivots = [];
      if (isAndroid) {
        faceMesh.traverse((obj) => {
          if (obj.userData?.androidAntenna) {
            this.androidAntennaPivots.push(obj);
          }
        });
      }
      hatChanged = true;
    }

    if (this.builtHat !== c.hat) {
      disposeGroupContents(this.hatAnchor);
      this.hatMesh = createHatMesh(c.hat, this.sharedMats);
      this.hatAnchor.add(this.hatMesh);
      this.builtHat = c.hat;
      hatChanged = true;
    }

    // Seat toppers cleanly on Android's dome head (nestling Crown between the twin antennae)
    if (hatChanged) {
      if (isAndroid) {
        if (c.hat === 'crown') {
          this.hatAnchor.position.set(0, -0.04, 0);
          this.hatAnchor.scale.setScalar(0.82);
        } else if (c.hat === 'mohawk') {
          this.hatAnchor.position.set(0, -0.12, 0);
          this.hatAnchor.scale.setScalar(0.92);
        } else if (c.hat === 'horns') {
          this.hatAnchor.position.set(0, -0.07, 0);
          this.hatAnchor.scale.setScalar(0.92);
        } else if (c.hat === 'cap') {
          this.hatAnchor.position.set(0, -0.18, 0);
          this.hatAnchor.scale.setScalar(1.0);
        } else if (c.hat === 'helmet') {
          this.hatAnchor.position.set(0, -0.19, 0);
          this.hatAnchor.scale.setScalar(1.0);
        } else if (c.hat === 'headphones') {
          this.hatAnchor.position.set(0, -0.19, 0);
          this.hatAnchor.scale.setScalar(1.0);
        } else {
          this.hatAnchor.position.set(0, 0, 0);
          this.hatAnchor.scale.setScalar(1.0);
        }
      } else {
        this.hatAnchor.position.set(0, 0, 0);
        this.hatAnchor.scale.setScalar(1.0);
      }
    }

    if (this.isShowcasePreview && this.shieldMesh) {
      this.shieldMesh.visible = false;
    }
  }

  // Backward-compatible appearance helper
  setAppearance(colorHex, hatId) {
    const next = normalizeLoadout(this.loadout, null, hatId ?? this.hatId);
    if (hatId != null) next.character.hat = hatId;
    this.setLoadout(next, colorHex || null);
  }

  setTeam(team) {
    this.team = team || null;
    if (this.team === 'red') {
      this.teamRingMat.color.setHex(0xff3855);
      this.teamRing.visible = true;
    } else if (this.team === 'blue') {
      this.teamRingMat.color.setHex(0x2488ff);
      this.teamRing.visible = true;
    } else {
      this.teamRing.visible = false;
    }
    this._applyTeamOrCustomColors();
  }

  clearCombatEffects() {
    this.alive = true;
    this.hp = this.maxHp;
    this.respawnTimer = 0;
    this.invulnTimer = 0;
    this.shieldTimer = 0;
    this.hitFlashTimer = 0;
    this.boostTimer = 0;
    this.nitroTimer = 0;
    this.quickBoostCooldown = 0;
    this.drifting = false;
    this.driftDir = 0;
    this.driftTime = 0;
    this.driftTier = 0;
    this.hopSquash = 0;
    this.weaponId = null;
    this.ammo = 0;
    this.fireCooldown = 0;
    this.rouletteTimer = 0;
    this.rouletteStepTimer = 0;
    this.pendingWeaponId = null;
    this.carryingFlag = null;
    this.lastAttacker = null;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.rawKmh = 0;
    this.displayKmh = 0;
    this.steerAngle = 0;
    this.accelPitch = 0;
    this.ramCooldowns.clear();
    if (this.shieldMesh) this.shieldMesh.visible = false;
    this.root.visible = true;
    this.shadowMesh.visible = true;
    this.bodyGroup.rotation.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);
    this._setEmissive(0x000000, 0);
  }

  resetForMatch(spawn) {
    this.isShowcasePreview = false;
    this.x = spawn.x;
    this.y = spawn.y || 0;
    this.z = spawn.z;
    this.heading = spawn.heading || 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.aiSpeedMult = 1.0;
    this.aiAccelMult = 1.0;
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
    this.squashTimer = 0;
    this.squashAmp = 0;
    this.garageJumpTimer = 0;
    this.prevSpeed = 0;
    this.accelPitch = 0;
    this.skidTimer = 0;
    this.smokeTimer = 0;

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
    this.captures = 0;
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
    this.aiSpeedMult = 1.0;
    this.aiAccelMult = 1.0;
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
    this.weaponId = null;
    this.ammo = 0;
    this.fireCooldown = 0;
    this.rouletteTimer = 0;
    this.pendingWeaponId = null;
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
      if (intensity <= 0) {
        mat.emissive.setHex(mat.userData?.baseEmissiveHex ?? 0x000000);
        mat.emissiveIntensity = mat.userData?.baseEmissiveIntensity ?? 0;
      } else {
        mat.emissive.setHex(hex);
        mat.emissiveIntensity = intensity;
      }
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
      this.respawnTimer = callbacks?.respawnDelay ?? RESPAWN_DELAY;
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
    if (this.bumpSoundCooldown > 0) this.bumpSoundCooldown = Math.max(0, this.bumpSoundCooldown - dt);
    if (!Number.isFinite(this.fireCooldown) || this.fireCooldown <= 0) this.fireCooldown = 0;
    else this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.quickBoostCooldown > 0) this.quickBoostCooldown = Math.max(0, this.quickBoostCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);
    if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);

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
    const aiMult = this.isPlayer ? 1.0 : (this.aiSpeedMult || 1.0);
    const aiAccel = this.isPlayer ? 1.0 : (this.aiAccelMult || 1.0);
    const maxSpd = (this.nitroTimer > 0
      ? PHYSICS.NITRO_MAX_SPEED
      : this.boostTimer > 0
        ? PHYSICS.BOOST_MAX_SPEED
        : PHYSICS.MAX_SPEED * shieldMult) * aiMult;

    if (throttle > 0.05) {
      this.speed += PHYSICS.ACCEL * aiAccel * (isBoosting ? 1.55 : 1.0) * throttle * dt;
    } else if (throttle < -0.05) {
      if (this.speed > 1) this.speed += PHYSICS.BRAKE_DECEL * throttle * dt;
      else this.speed += PHYSICS.ACCEL * 0.65 * throttle * dt;
    } else {
      const decel = PHYSICS.COAST_DECEL * dt;
      if (Math.abs(this.speed) <= decel) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * decel;
    }
    this.speed = Math.max(-PHYSICS.MAX_REVERSE, Math.min(maxSpd, this.speed));

    // Hop & Drift mechanic (with snappy stretch-bounce!)
    if (input.driftJustPressed && this.grounded) {
      this.vy = PHYSICS.HOP_IMPULSE;
      this.grounded = false;
      this.hopSquash = 0.24;
      this.squashTimer = 0.34;
      this.squashAmp = 0.17;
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
    const wasGroundedBefore = this.grounded;
    const preImpactVy = this.vy;
    const stepTravel = Math.hypot(this.vx, this.vz) * dt;
    const steps = Math.min(4, Math.max(dt > 0.025 ? 2 : 1, Math.ceil(stepTravel / 0.65)));
    const sdt = dt / steps;
    let newSurf = surf;
    let peakFallVy = Math.min(0, preImpactVy);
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
      if (this.vy < peakFallVy) peakFallVy = this.vy;
      this.y += this.vy * sdt;

      // 4. Sample surface respecting STEP_UP_MAX (forgiving seam handoff when already on a ramp)
      newSurf = arena.sampleSurface(this.x, this.z, Math.max(prevY, this.y), PHYSICS.STEP_UP_MAX, this.wasOnRamp || curSurf.onRamp);
      this.groundY = newSurf.groundY;

      if (this.y <= newSurf.groundY + 0.05) {
        if (curSurf.isJumpLip && !newSurf.onRamp && this.speed > 18) {
          this.vy = Math.max(10.5, this.speed * 0.34);
          this.grounded = false;
          this.squashTimer = 0.32;
          this.squashAmp = 0.16;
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

    // Touchdown squash-and-stretch impact bounce after ramp jumps or hops!
    if (!wasGroundedBefore && this.grounded && peakFallVy < -4.5) {
      const impact = Math.min(1, Math.abs(peakFallVy) / 18);
      this.squashTimer = 0.38;
      this.squashAmp = -(0.12 + impact * 0.14);
      particles?.spawnExhaust(this.x, this.y + 0.25, this.z, -fx, -fz);
      particles?.spawnExhaust(this.x, this.y + 0.25, this.z, fx, fz);
    }

    // Longitudinal acceleration pitch tilt (nose lifts on punchy accel/boost, dips on braking)
    const rawAccel = (this.speed - this.prevSpeed) / Math.max(0.008, dt);
    this.prevSpeed = this.speed;
    const boostKick = isBoosting ? -0.075 : 0;
    const targetAccelPitch = Math.max(-0.115, Math.min(0.095, -rawAccel * 0.0022 + boostKick));
    this.accelPitch += (targetAccelPitch - this.accelPitch) * Math.min(1, dt * 10);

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

    // Twin Exhaust Smoke, Boost Flames, Drift Tire Skid Marks, Color-Shifting Drift Smoke & Sparks
    const rx = this.x - fx * 1.78;
    const rz = this.z - fz * 1.78;
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);
    this.exhaustTimer -= dt;
    this.sparkTimer -= dt;
    this.skidTimer -= dt;
    this.smokeTimer -= dt;

    if (isBoosting && this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.032;
      const flameCol = this.getBoostFlameColor();
      particles.spawnBoostFlames(rx + rightX * 0.4, this.y + 1.2, rz + rightZ * 0.4, fx, fz, flameCol);
      particles.spawnBoostFlames(rx - rightX * 0.4, this.y + 1.2, rz - rightZ * 0.4, fx, fz, flameCol);
    } else if (Math.abs(this.speed) > 9 && this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.095;
      const side = Math.random() > 0.5 ? 0.4 : -0.4;
      particles.spawnExhaust(rx + rightX * side, this.y + 1.2, rz + rightZ * side, fx, fz);
    }

    if (this.drifting && this.grounded) {
      const wheelBackX = this.x - fx * 1.05;
      const wheelBackZ = this.z - fz * 1.05;
      if (this.skidTimer <= 0) {
        this.skidTimer = 0.028;
        particles.spawnSkidMark(wheelBackX + rightX * 1.18, this.groundY + 0.038, wheelBackZ + rightZ * 1.18, this.heading);
        particles.spawnSkidMark(wheelBackX - rightX * 1.18, this.groundY + 0.038, wheelBackZ - rightZ * 1.18, this.heading);
      }
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.052;
        particles.spawnDriftSmoke(wheelBackX + rightX * 1.15, this.y + 0.25, wheelBackZ + rightZ * 1.15, fx, fz, this.driftTier);
        particles.spawnDriftSmoke(wheelBackX - rightX * 1.15, this.y + 0.25, wheelBackZ - rightZ * 1.15, fx, fz, this.driftTier);
      }
      if (this.sparkTimer <= 0) {
        this.sparkTimer = 0.038;
        particles.spawnDriftSparks(wheelBackX + rightX * 1.15, this.y + 0.28, wheelBackZ + rightZ * 1.15, fx, fz, this.driftTier);
        particles.spawnDriftSparks(wheelBackX - rightX * 1.15, this.y + 0.28, wheelBackZ - rightZ * 1.15, fx, fz, this.driftTier);
      }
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
    if (data.raceLap != null) this.raceLap = data.raceLap;
    if (data.raceProgress != null) this.raceProgress = data.raceProgress;
    if (data.raceFinished != null) this.raceFinished = Boolean(data.raceFinished);
    if (data.raceFinishTime !== undefined) this.raceFinishTime = data.raceFinishTime;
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
      particles?.spawnBoostFlames(rx, this.y + 1.15, rz, fx, fz, this.getBoostFlameColor());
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
    // Optional fun vertical hop bounce when swapping colors/toppers in the Garage
    let garageHopY = 0;
    if (this.garageJumpTimer > 0) {
      this.garageJumpTimer = Math.max(0, this.garageJumpTimer - dt);
      const prog = 1 - this.garageJumpTimer / 0.34;
      garageHopY = Math.sin(prog * Math.PI) * 0.72;
    }

    this.root.position.set(this.x, this.y + garageHopY, this.z);
    this.root.rotation.y = this.heading;

    // Auto-uprighting + responsive slope pitch, accel/brake pitch tilt, turning roll, and drift kick
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    let targetPitch = this.accelPitch;
    let bankRoll = 0;
    if (surf && this.grounded && (surf.slopeX !== 0 || surf.slopeZ !== 0)) {
      const slopeAlong = surf.slopeX * fx + surf.slopeZ * fz;
      const slopeRight = surf.slopeX * (-fz) + surf.slopeZ * fx;
      targetPitch += -Math.atan(slopeAlong);
      bankRoll = -Math.atan(slopeRight);
    }
    const targetRoll = -steer * Math.min(1, Math.abs(this.speed) / 22) * (this.drifting ? 0.21 : 0.16) + bankRoll;
    const driftYawKick = this.drifting ? this.driftDir * 0.34 : 0;

    const damp = Math.min(1, dt * 11);
    this.bodyGroup.rotation.x += (targetPitch - this.bodyGroup.rotation.x) * damp;
    this.bodyGroup.rotation.z += (targetRoll - this.bodyGroup.rotation.z) * damp;
    this.bodyGroup.rotation.y += (driftYawKick - this.bodyGroup.rotation.y) * damp;

    // Damped spring squash & stretch (hopping, ramp landing impact, and Garage swap bounce)
    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const decay = this.squashTimer / 0.42;
      const osc = Math.sin((1 - decay) * Math.PI * 3.0) * this.squashAmp * decay;
      this.bodyGroup.scale.set(1 - osc * 0.65, 1 + osc, 1 - osc * 0.65);
    } else if (this.hopSquash > 0) {
      this.hopSquash = Math.max(0, this.hopSquash - dt * 1.4);
      const s = Math.sin(this.hopSquash * Math.PI * 4) * 0.12;
      this.bodyGroup.scale.set(1 - s * 0.6, 1 + s, 1 - s * 0.6);
    } else {
      this.bodyGroup.scale.set(1, 1, 1);
    }

    // Spin wheels, turn front wheels, rotate steering wheel, and lean driver torso/arms/head smoothly into turns
    const wheelSpin = (this.speed * dt) / 0.52;
    for (const w of this.wheelMeshes) w.rotation.x += wheelSpin;
    for (const p of this.frontWheelPivots) p.rotation.y = this.steerAngle;
    if (this.steeringWheel) this.steeringWheel.rotation.z = this.steerAngle * 2.1;
    if (this.driverUpperGroup) {
      this.driverUpperGroup.rotation.z = -this.steerAngle * 0.24;
      this.driverUpperGroup.rotation.y = this.steerAngle * 0.16;
    }
    if (this.head) {
      this.head.rotation.y = this.steerAngle * 0.34;
      this.head.rotation.z = -this.steerAngle * 0.1;
    }

    // Playful spring wobble / bob on Legendary Android antennae while driving, drifting, boosting, or hopping
    if (this.androidAntennaPivots && this.androidAntennaPivots.length > 0) {
      const speedNorm = Math.min(1.5, Math.abs(this.speed) / 28);
      const isBoosting = this.boostTimer > 0 || this.nitroTimer > 0;
      const bounceBoost = this.garageJumpTimer > 0 ? 1.0 : this.squashTimer > 0 ? 0.65 : 0;
      this.antennaPhase += dt * (4.6 + speedNorm * 10.5 + (isBoosting ? 8.5 : 0) + (this.drifting ? 5.2 : 0) + bounceBoost * 9.0);
      const antDamp = Math.min(1, dt * 16);
      const ampZ = 0.055 + speedNorm * 0.1 + (isBoosting ? 0.095 : 0) + (this.drifting ? 0.075 : 0) + bounceBoost * 0.16;
      const ampX = 0.04 + speedNorm * 0.075 + (isBoosting ? 0.085 : 0) + bounceBoost * 0.14;
      const turnLagZ = -this.steerAngle * 0.26 - (this.drifting ? this.driftDir * 0.16 : 0);
      const windBendX = -speedNorm * 0.24 - (isBoosting ? 0.26 : 0);

      for (const pivot of this.androidAntennaPivots) {
        const side = pivot.userData.androidAntenna || 1;
        const baseZ = pivot.userData.baseRotZ ?? (-side * 0.52);
        const phaseOff = side > 0 ? 0.55 : 0;
        const targetZ = baseZ + turnLagZ + Math.sin(this.antennaPhase + phaseOff) * ampZ;
        const targetX = windBendX + Math.cos(this.antennaPhase * 1.32 + phaseOff) * ampX;
        pivot.rotation.z += (targetZ - pivot.rotation.z) * antDamp;
        pivot.rotation.x += (targetX - pivot.rotation.x) * antDamp;
      }
    }

    // Invincibility shield visual (always hidden on Garage showcase preview!)
    if (this.isShowcasePreview) {
      this.shieldMesh.visible = false;
      this.root.visible = true;
    } else {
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
    }

    // Soft blob contact shadow hugs surface below kart and shrinks smoothly during jumps/hops
    const airHeight = Math.max(0, this.y + garageHopY - groundY);
    this.shadowMesh.visible = this.alive;
    this.shadowMesh.position.set(this.x, groundY + 0.045, this.z);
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
