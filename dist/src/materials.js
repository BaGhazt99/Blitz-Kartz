// Procedural offscreen HTML5 <canvas> textures & stylized toon gradient map.
// Zero external asset dependencies; generated once at startup for locked 60 FPS on mobile.

import * as THREE from 'three';

let cachedToonMap = null;
let cachedTireTex = null;
let cachedPrismNovaTex = null;
let cachedPrismEmblemTex = null;
let cachedCrimsonBodyTex = null;
let cachedCrimsonOledTex = null;
let cachedCrimsonOledCanvas = null;
let cachedCrimsonOledBgCanvas = null;
let cachedCrimsonClockSecKey = -1;
let cachedCrimsonClockState = {
  hours: 0,
  minutes: 0,
  seconds: 0,
  hourAngle: 0,
  minAngle: 0,
  pivotX: 572,
  pivotY: 256,
  drawCount: 0,
};
let cachedMintBodyTex = null;

// Crisp 3-step cel-shading gradient map for stylized cartoon surfaces
export function getToonGradientMap() {
  if (cachedToonMap) return cachedToonMap;
  const data = new Uint8Array([92, 92, 92, 255, 176, 176, 176, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonMap = tex;
  return tex;
}

// Deterministic pseudo-random helper for clean repeatable procedural grain
function hash2(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Vibrant gradient sky dome texture (Sunny sun halo, Neon synthwave, or Outer Space starfield + nebula)
export function createSkyDomeTexture(themeId) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  if (themeId === 'space') {
    g.addColorStop(0.0, '#02030d');
    g.addColorStop(0.24, '#080824');
    g.addColorStop(0.46, '#170f42');
    g.addColorStop(0.54, '#0d1f47');
    g.addColorStop(0.72, '#080b24');
    g.addColorStop(1.0, '#02030c');
  } else if (themeId === 'neon') {
    g.addColorStop(0.0, '#06091e');
    g.addColorStop(0.28, '#10143b');
    g.addColorStop(0.46, '#281557');
    g.addColorStop(0.54, '#6d1f7c');
    g.addColorStop(0.60, '#222254');
    g.addColorStop(1.0, '#0d1026');
  } else {
    g.addColorStop(0.0, '#1672ec');
    g.addColorStop(0.26, '#39a6ff');
    g.addColorStop(0.45, '#87dcff');
    g.addColorStop(0.52, '#d8f4ff');
    g.addColorStop(0.57, '#fff2c9');
    g.addColorStop(0.75, '#72c97a');
    g.addColorStop(1.0, '#3e9c49');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  if (themeId === 'space') {
    // Colorful cosmic nebula clouds wrapping smoothly around the sky dome
    // (crisp pinpoint stars are rendered via 3D THREE.Points in arena.js so they never pixel-stretch!)
    const nebulas = [
      { x: 110, y: 175, r: 160, c0: 'rgba(168, 65, 255, 0.46)', c1: 'rgba(92, 24, 180, 0)' },
      { x: 345, y: 160, r: 175, c0: 'rgba(32, 215, 255, 0.38)', c1: 'rgba(18, 95, 195, 0)' },
      { x: 235, y: 235, r: 155, c0: 'rgba(255, 68, 195, 0.32)', c1: 'rgba(160, 20, 120, 0)' },
      { x: 455, y: 245, r: 140, c0: 'rgba(128, 72, 255, 0.36)', c1: 'rgba(60, 20, 140, 0)' },
      { x: 52, y: 270, r: 125, c0: 'rgba(40, 238, 225, 0.28)', c1: 'rgba(10, 80, 110, 0)' },
    ];
    for (const n of nebulas) {
      const ng = ctx.createRadialGradient(n.x, n.y, 12, n.x, n.y, n.r);
      ng.addColorStop(0, n.c0);
      ng.addColorStop(1, n.c1);
      ctx.fillStyle = ng;
      ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }

    // Subtle dusty Milky Way haze band
    ctx.save();
    ctx.translate(256, 200);
    ctx.rotate(-0.22);
    const band = ctx.createLinearGradient(0, -60, 0, 60);
    band.addColorStop(0, 'rgba(120, 180, 255, 0)');
    band.addColorStop(0.5, 'rgba(140, 185, 255, 0.16)');
    band.addColorStop(1, 'rgba(120, 180, 255, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(-320, -60, 640, 120);
    ctx.restore();
  } else if (themeId === 'neon') {
    // Twinkling crisp stars in upper hemisphere
    for (let i = 0; i < 160; i++) {
      const x = hash2(i * 3.1) * 512;
      const y = hash2(i * 7.7) * 235;
      const r = 0.7 + hash2(i * 11.3) * 1.6;
      const alpha = 0.45 + hash2(i * 17.9) * 0.55;
      ctx.fillStyle = i % 5 === 0 ? `rgba(80,245,255,${alpha})` : i % 7 === 0 ? `rgba(255,115,235,${alpha})` : `rgba(255,255,255,${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stylized synthwave horizon glow orb
    const sunG = ctx.createRadialGradient(148, 224, 10, 148, 224, 92);
    sunG.addColorStop(0, 'rgba(255, 80, 210, 0.92)');
    sunG.addColorStop(0.35, 'rgba(255, 168, 76, 0.45)');
    sunG.addColorStop(1, 'rgba(255, 43, 214, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(40, 120, 220, 210);
  } else {
    // Warm sunlit halo high in the sky matching directional sun
    const sunG = ctx.createRadialGradient(135, 152, 8, 135, 152, 108);
    sunG.addColorStop(0, 'rgba(255, 252, 220, 0.98)');
    sunG.addColorStop(0.24, 'rgba(255, 240, 175, 0.58)');
    sunG.addColorStop(0.6, 'rgba(255, 232, 165, 0.16)');
    sunG.addColorStop(1, 'rgba(255, 232, 165, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(20, 40, 230, 230);

    // Subtle soft horizon band clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let i = 0; i < 18; i++) {
      const cx = (i / 18) * 512 + 12;
      const cy = 246 + (i % 3) * 6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 34 + (i % 4) * 10, 10 + (i % 2) * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Track / floor asphalt with subtle grain, weathered grid seams, and painted arcade lane markings
export function createRoadTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const isNeon = theme.id === 'neon';
  const isSpace = theme.id === 'space';

  ctx.fillStyle = theme.roadBg;
  ctx.fillRect(0, 0, 512, 512);

  if (isSpace) {
    // Sleek brushed dark-metallic space station deck plating
    for (let y = 0; y < 512; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(130, 185, 255, 0.035)' : 'rgba(4, 8, 22, 0.14)';
      ctx.fillRect(0, y, 512, 2);
    }
    // Diagonal beveled alloy deck grid
    ctx.strokeStyle = 'rgba(56, 249, 255, 0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 506, 506);

    ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(256, 0); ctx.lineTo(256, 512);
    ctx.moveTo(0, 256); ctx.lineTo(512, 256);
    ctx.stroke();

    // Recessed titanium panel frames & glowing cyan corner deck nodes
    ctx.strokeStyle = 'rgba(8, 12, 28, 0.55)';
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 24, 208, 208);
    ctx.strokeRect(280, 24, 208, 208);
    ctx.strokeRect(24, 280, 208, 208);
    ctx.strokeRect(280, 280, 208, 208);

    // Subtle holographic center lane conduits
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 249, 255, 0.42)';
    ctx.lineWidth = 5;
    ctx.setLineDash([28, 24]);
    ctx.beginPath();
    ctx.moveTo(256, 0); ctx.lineTo(256, 512);
    ctx.moveTo(0, 256); ctx.lineTo(512, 256);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(56, 249, 255, 0.52)';
    for (const nx of [32, 224, 288, 480]) {
      for (const ny of [32, 224, 288, 480]) {
        ctx.fillRect(nx - 3, ny - 3, 6, 6);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Subtle multi-tone asphalt aggregate speckle
  for (let i = 0; i < 1800; i++) {
    const x = hash2(i * 1.9) * 512;
    const y = hash2(i * 4.3) * 512;
    const sz = 1 + (i % 3);
    const bright = i % 2 === 0;
    ctx.fillStyle = isNeon
      ? (bright ? 'rgba(130,170,255,0.055)' : 'rgba(5,6,18,0.16)')
      : (bright ? 'rgba(255,255,255,0.055)' : 'rgba(15,20,32,0.14)');
    ctx.fillRect(x, y, sz, sz);
  }

  // Subtle tire-wear driving track bands
  ctx.fillStyle = isNeon ? 'rgba(0, 0, 0, 0.14)' : 'rgba(18, 22, 32, 0.12)';
  ctx.fillRect(92, 0, 52, 512);
  ctx.fillRect(368, 0, 52, 512);
  ctx.fillRect(0, 92, 512, 52);
  ctx.fillRect(0, 368, 512, 52);

  // Weathered expansion joint / concrete tile grid
  ctx.strokeStyle = isNeon ? 'rgba(0, 240, 255, 0.24)' : 'rgba(255, 255, 255, 0.13)';
  ctx.lineWidth = isNeon ? 4 : 3;
  ctx.strokeRect(2, 2, 508, 508);

  ctx.strokeStyle = isNeon ? 'rgba(0, 240, 255, 0.12)' : 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 0); ctx.lineTo(256, 512);
  ctx.moveTo(0, 256); ctx.lineTo(512, 256);
  ctx.stroke();

  // Painted arcade lane dashes
  ctx.save();
  ctx.strokeStyle = isNeon ? 'rgba(255, 43, 214, 0.34)' : 'rgba(255, 214, 72, 0.42)';
  ctx.lineWidth = 6;
  ctx.setLineDash([34, 30]);
  ctx.beginPath();
  ctx.moveTo(256, 0); ctx.lineTo(256, 512);
  ctx.moveTo(0, 256); ctx.lineTo(512, 256);
  ctx.stroke();

  // Crisp subtle white/cyan corner ticks at tile intersections
  ctx.setLineDash([]);
  ctx.strokeStyle = isNeon ? 'rgba(0, 240, 255, 0.45)' : 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(240, 256); ctx.lineTo(272, 256);
  ctx.moveTo(256, 240); ctx.lineTo(256, 272);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Elevated platform / bridge deck surface with paneled tiles and subtle wear
export function createDeckTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const isNeon = theme.id === 'neon';
  const isSpace = theme.id === 'space';

  ctx.fillStyle = isSpace ? '#1e2a4a' : isNeon ? '#262f58' : '#5f6b82';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle surface grain
  for (let i = 0; i < 420; i++) {
    const x = hash2(i * 2.7) * 256;
    const y = hash2(i * 5.9) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Stylized riveted metal / concrete deck panels
  ctx.strokeStyle = isSpace ? 'rgba(56, 249, 255, 0.42)' : isNeon ? 'rgba(0, 240, 255, 0.28)' : 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 248);
  ctx.strokeStyle = isSpace ? 'rgba(168, 85, 247, 0.35)' : 'rgba(0, 0, 0, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(128, 0); ctx.lineTo(128, 256);
  ctx.moveTo(0, 128); ctx.lineTo(256, 128);
  ctx.stroke();

  // Corner bolts / LED nodes
  ctx.fillStyle = isSpace ? 'rgba(56, 249, 255, 0.72)' : isNeon ? 'rgba(0, 240, 255, 0.4)' : 'rgba(255, 255, 255, 0.24)';
  for (const bx of [16, 116, 140, 240]) {
    for (const by of [16, 116, 140, 240]) {
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Painted racing curb stripes (Red/White Sunny, Cyan/Magenta Neon, Cyan/Purple Outer Space)
export function createCurbTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const isNeon = theme.id === 'neon';
  const isSpace = theme.id === 'space';

  const colA = isSpace ? '#24e8ff' : isNeon ? '#00f0ff' : '#ff334b';
  const colB = isSpace ? '#964bff' : isNeon ? '#ff2bd6' : '#f8fafc';
  ctx.fillStyle = colB;
  ctx.fillRect(0, 0, 256, 64);

  // Diagonal chevron-angled racing stripes
  ctx.fillStyle = colA;
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 32, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 16, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Top edge highlight & lower rubber tire scuff marks
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(0, 0, 256, 6);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fillRect(0, 50, 256, 14);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(hash2(i * 6.1) * 256, 36 + hash2(i * 2.3) * 24, 14, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Painted concrete panels with subtle weathering & edge wear for walls and cover blocks
export function createConcreteWallTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const isNeon = theme.id === 'neon';
  const isSpace = theme.id === 'space';

  ctx.fillStyle = isSpace ? '#1c2644' : isNeon ? '#232b50' : '#eef3fa';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle concrete grain
  for (let i = 0; i < 550; i++) {
    const x = hash2(i * 3.7) * 256;
    const y = hash2(i * 8.1) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,28,48,0.06)';
    ctx.fillRect(x, y, 3, 3);
  }

  // Horizontal painted accent band
  ctx.fillStyle = isSpace ? 'rgba(56, 249, 255, 0.34)' : isNeon ? 'rgba(0, 240, 255, 0.22)' : 'rgba(36, 136, 255, 0.12)';
  ctx.fillRect(0, 178, 256, 30);

  // Panel seams & bevel edge highlight/shadow
  ctx.strokeStyle = isSpace ? 'rgba(168, 85, 247, 0.45)' : isNeon ? 'rgba(0, 240, 255, 0.28)' : 'rgba(30, 41, 68, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 248);
  ctx.beginPath();
  ctx.moveTo(128, 0); ctx.lineTo(128, 256);
  ctx.moveTo(0, 128); ctx.lineTo(256, 128);
  ctx.stroke();

  // Top edge wear highlight & bottom grime shade
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(0, 0, 256, 8);
  const grime = ctx.createLinearGradient(0, 200, 0, 256);
  grime.addColorStop(0, 'rgba(15, 23, 42, 0)');
  grime.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 200, 256, 56);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Hand-crafted wooden plank crate texture (or cyber/orbital cargo pod in Neon & Outer Space)
export function createCrateTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const isNeon = theme.id === 'neon';
  const isSpace = theme.id === 'space';

  if (isSpace) {
    ctx.fillStyle = '#1d294a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#38f9ff';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 8;
    ctx.strokeRect(30, 30, 196, 196);
    ctx.fillStyle = '#38f9ff';
    ctx.beginPath();
    ctx.arc(128, 128, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(128, 128, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (isNeon) {
    ctx.fillStyle = '#3b1c68';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(28, 28); ctx.lineTo(228, 228);
    ctx.moveTo(228, 28); ctx.lineTo(28, 228);
    ctx.stroke();
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(104, 104, 48, 48);
  } else {
    // Rich warm cartoon wood base
    ctx.fillStyle = '#d98636';
    ctx.fillRect(0, 0, 256, 256);

    // Individual horizontal planks with slight tone variation
    const plankTones = ['#d27d2d', '#de8d3e', '#c97426', '#db8a3b'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = plankTones[i];
      ctx.fillRect(0, i * 64, 256, 62);
      // Wood grain streaks
      ctx.fillStyle = 'rgba(92, 42, 8, 0.14)';
      for (let s = 0; s < 6; s++) {
        ctx.fillRect(hash2(i * 19 + s) * 180, i * 64 + 8 + s * 9, 48 + hash2(s * 7) * 60, 2);
      }
      // Dark plank gap
      ctx.fillStyle = '#6e370f';
      ctx.fillRect(0, (i + 1) * 64 - 3, 256, 4);
    }

    // Diagonal cross-brace timber
    ctx.save();
    ctx.strokeStyle = '#b9641f';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(26, 230);
    ctx.lineTo(230, 26);
    ctx.stroke();
    ctx.strokeStyle = '#6e370f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(16, 220); ctx.lineTo(220, 16);
    ctx.moveTo(36, 240); ctx.lineTo(240, 36);
    ctx.stroke();
    ctx.restore();

    // Thick framed outer wood border + corner nails
    ctx.strokeStyle = '#8b4715';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.strokeStyle = '#f5be78';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 208, 208);

    ctx.fillStyle = '#3e2310';
    for (const nx of [14, 242]) {
      for (const ny of [14, 242]) {
        ctx.beginPath();
        ctx.arc(nx, ny, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Upgraded animated scrolling neon chevron boost pad texture
export function createBoostPadTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#091a26';
  ctx.fillRect(0, 0, 256, 256);

  // Side glowing energy rails
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(0, 0, 12, 256);
  ctx.fillRect(244, 0, 12, 256);

  // Outer glow chevrons + crisp white-hot inner core
  const drawChevrons = (width, style) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let y = 36; y <= 292; y += 128) {
      ctx.beginPath();
      ctx.moveTo(34, y + 52);
      ctx.lineTo(128, y - 34);
      ctx.lineTo(222, y + 52);
      ctx.stroke();
    }
  };

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#00ffaa');
  grad.addColorStop(0.5, '#00e5ff');
  grad.addColorStop(1, '#ffea00');
  drawChevrons(36, 'rgba(0, 240, 255, 0.32)');
  drawChevrons(22, grad);
  drawChevrons(7, '#ffffff');

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Glossy golden arcade Mystery Item Box face texture
export function createMysteryBoxTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#fff066');
  g.addColorStop(0.5, '#ffbe1a');
  g.addColorStop(1, '#ff7700');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Glossy diagonal shine streak
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(120, 0); ctx.lineTo(0, 120); ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 22;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.strokeStyle = '#7c2d00';
  ctx.lineWidth = 8;
  ctx.strokeRect(24, 24, 208, 208);

  ctx.font = '900 162px "Fredoka", "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#5c2100';
  ctx.strokeText('?', 128, 138);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('?', 128, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft radial contact blob shadow texture
export function createBlobShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  g.addColorStop(0, 'rgba(12, 16, 36, 0.56)');
  g.addColorStop(0.55, 'rgba(12, 16, 36, 0.28)');
  g.addColorStop(1, 'rgba(12, 16, 36, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Ribbed rubber tire tread texture for kart wheels
export function getTireTreadTexture() {
  if (cachedTireTex) return cachedTireTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181e29';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#2c3648';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(8, y + 2, 46, 9);
    ctx.fillRect(74, y + 8, 46, 9);
  }
  ctx.fillStyle = '#0f131b';
  ctx.fillRect(58, 0, 12, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedTireTex = tex;
  return tex;
}

// Rotating Garage Showroom Turntable texture
export function createTurntableTexture(themeId) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const isNeon = themeId === 'neon';
  const isSpace = themeId === 'space';

  const g = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  g.addColorStop(0, isSpace ? '#251c5e' : isNeon ? '#2a2266' : '#304075');
  g.addColorStop(0.75, isSpace ? '#12183a' : isNeon ? '#15183b' : '#1b2447');
  g.addColorStop(1, '#0c1026');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Concentric arcade showcase rings + segmented chevron ticks
  ctx.strokeStyle = isSpace ? '#38f9ff' : isNeon ? '#00f0ff' : '#ffca28';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isSpace ? 'rgba(168,85,247,0.78)' : isNeon ? 'rgba(255,43,214,0.65)' : 'rgba(56,249,255,0.55)';
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Radial spokes
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 30, 128 + Math.sin(a) * 30);
    ctx.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


// Legendary "Prism Nova": glossy pearl-white (#f4f2ef) & warm brushed champagne-silver (#e2dfd9)
// geometric faceted prism finish with subtle iridescent peach / rose-coral shards (zero blue/cyan).
export function getPrismNovaTexture() {
  if (cachedPrismNovaTex) return cachedPrismNovaTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Warm pearl-white & champagne-silver metallic base gradient
  const base = ctx.createLinearGradient(0, 0, 512, 512);
  base.addColorStop(0.0, '#f8f6f3');
  base.addColorStop(0.32, '#ece9e3');
  base.addColorStop(0.66, '#f6eeeb');
  base.addColorStop(1.0, '#e2dfd9');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle warm iridescent peach & rose-coral prism light reflections
  const peachWash = ctx.createRadialGradient(135, 145, 18, 135, 145, 295);
  peachWash.addColorStop(0, 'rgba(255, 184, 168, 0.42)');
  peachWash.addColorStop(0.55, 'rgba(242, 154, 154, 0.18)');
  peachWash.addColorStop(1, 'rgba(255, 184, 168, 0)');
  ctx.fillStyle = peachWash;
  ctx.fillRect(0, 0, 512, 512);

  const coralWash = ctx.createRadialGradient(388, 368, 18, 388, 368, 305);
  coralWash.addColorStop(0, 'rgba(242, 154, 154, 0.34)');
  coralWash.addColorStop(0.55, 'rgba(255, 206, 188, 0.18)');
  coralWash.addColorStop(1, 'rgba(242, 154, 154, 0)');
  ctx.fillStyle = coralWash;
  ctx.fillRect(0, 0, 512, 512);

  // Sharp geometric faceted prism shards reflecting warm pearl, brushed silver-grey & peach/rose-coral
  const facets = [
    [[0, 0], [260, 0], [160, 210], 'rgba(255, 253, 250, 0.48)'],
    [[260, 0], [512, 0], [370, 190], 'rgba(220, 215, 208, 0.34)'],
    [[260, 0], [370, 190], [160, 210], 'rgba(255, 184, 168, 0.28)'],
    [[0, 0], [160, 210], [0, 340], 'rgba(216, 211, 204, 0.32)'],
    [[160, 210], [370, 190], [290, 385], 'rgba(255, 251, 247, 0.44)'],
    [[370, 190], [512, 0], [512, 290], 'rgba(242, 154, 154, 0.22)'],
    [[370, 190], [512, 290], [290, 385], 'rgba(255, 196, 182, 0.26)'],
    [[0, 340], [160, 210], [290, 385], 'rgba(208, 203, 196, 0.28)'],
    [[0, 340], [290, 385], [140, 512], 'rgba(255, 252, 248, 0.42)'],
    [[290, 385], [512, 290], [512, 512], 'rgba(226, 223, 217, 0.36)'],
    [[140, 512], [290, 385], [512, 512], 'rgba(255, 184, 168, 0.26)'],
  ];

  for (const [p1, p2, p3, fill] of facets) {
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 252, 248, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Crisp warm brushed-silver geometric prism hairlines + satin metal micro-grain
  ctx.strokeStyle = 'rgba(196, 184, 178, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 160); ctx.lineTo(512, 340);
  ctx.moveTo(190, 0); ctx.lineTo(355, 512);
  ctx.moveTo(512, 85); ctx.lineTo(95, 512);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 252, 248, 0.18)';
  for (let y = 0; y < 512; y += 6) {
    ctx.fillRect(0, y, 512, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPrismNovaTex = tex;
  return tex;
}

// Clean original sci-fi geometric prism chevron emblem for Prism Nova side pods & rear wing (pearl/silver/peach, zero blue)
export function getPrismNovaEmblemTexture() {
  if (cachedPrismEmblemTex) return cachedPrismEmblemTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext('2d');

  // Sleek warm charcoal-titanium trim plate with brushed champagne-silver border
  ctx.fillStyle = '#201d21';
  ctx.fillRect(4, 4, 248, 72);
  ctx.strokeStyle = '#e2dfd9';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 244, 68);

  // Warm pearl-white to peach/rose-coral iridescent strip along bottom
  const bar = ctx.createLinearGradient(14, 0, 242, 0);
  bar.addColorStop(0, '#e2dfd9');
  bar.addColorStop(0.35, '#f8f5f0');
  bar.addColorStop(0.7, '#ffb8a8');
  bar.addColorStop(1, '#f29a9a');
  ctx.fillStyle = bar;
  ctx.fillRect(14, 60, 228, 5);

  // Clean original geometric prism diamond + twin speed chevrons
  ctx.save();
  ctx.shadowColor = '#ffb8a8';
  ctx.shadowBlur = 9;

  // Center faceted pearl & champagne prism diamond
  ctx.fillStyle = '#f8f6f2';
  ctx.beginPath();
  ctx.moveTo(128, 14);
  ctx.lineTo(154, 36);
  ctx.lineTo(128, 54);
  ctx.lineTo(102, 36);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffb8a8';
  ctx.beginPath();
  ctx.moveTo(128, 14);
  ctx.lineTo(154, 36);
  ctx.lineTo(128, 36);
  ctx.closePath();
  ctx.fill();

  // Flanking warm silver & rose-coral geometric prism chevrons
  ctx.strokeStyle = '#e8e4dc';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(128 + dir * 40, 22);
    ctx.lineTo(128 + dir * 56, 35);
    ctx.lineTo(128 + dir * 40, 48);
    ctx.stroke();

    ctx.strokeStyle = '#ffb8a8';
    ctx.beginPath();
    ctx.moveTo(128 + dir * 64, 26);
    ctx.lineTo(128 + dir * 78, 35);
    ctx.lineTo(128 + dir * 64, 44);
    ctx.stroke();
    ctx.strokeStyle = '#e8e4dc';
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPrismEmblemTex = tex;
  return tex;
}

// High-contrast racing checkered texture for Start/Finish arch banner and asphalt line
export function createCheckeredTexture(cols = 12, rows = 2) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  const cw = c.width / cols;
  const ch = c.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(col * cw, r * ch, Math.ceil(cw), Math.ceil(ch));
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Stylized banded cosmic gas-giant planet texture for Outer Space theme
export function createPlanetTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, '#4f27a8');
  g.addColorStop(0.22, '#8b3dff');
  g.addColorStop(0.38, '#e14cd6');
  g.addColorStop(0.55, '#6845e8');
  g.addColorStop(0.74, '#24b4ff');
  g.addColorStop(1.0, '#2a166b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle swirling storm bands
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(14, 12, 48, 0.18)';
    ctx.fillRect(0, 6 + i * 10, 256, 4 + (i % 3));
  }
  ctx.fillStyle = 'rgba(255, 195, 240, 0.38)';
  ctx.beginPath();
  ctx.ellipse(152, 54, 28, 10, -0.1, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Concentric glowing planetary ring texture for Outer Space ringed planet
export function createPlanetRingTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0.0, 'rgba(56, 249, 255, 0)');
  g.addColorStop(0.18, 'rgba(56, 249, 255, 0.65)');
  g.addColorStop(0.35, 'rgba(184, 92, 255, 0.22)');
  g.addColorStop(0.55, 'rgba(184, 92, 255, 0.78)');
  g.addColorStop(0.75, 'rgba(116, 240, 255, 0.55)');
  g.addColorStop(1.0, 'rgba(56, 249, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Legendary "Crimson Visor": deep satin/matte crimson-burgundy flagship finish (#7a1426 to #9e1b32)
// with subtle brushed dark-crimson metallic seams and warm molten amber edge accents (zero brand text).
export function getCrimsonVisorBodyTexture() {
  if (cachedCrimsonBodyTex) return cachedCrimsonBodyTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Rich satin burgundy-crimson flagship base gradient
  const base = ctx.createLinearGradient(0, 0, 512, 512);
  base.addColorStop(0.0, '#6a1020');
  base.addColorStop(0.35, '#8c172c');
  base.addColorStop(0.68, '#9e1b32');
  base.addColorStop(1.0, '#640f1e');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Soft sculpted satin light highlight across center contours
  const sheen = ctx.createRadialGradient(256, 210, 24, 256, 210, 290);
  sheen.addColorStop(0, 'rgba(255, 118, 128, 0.24)');
  sheen.addColorStop(0.5, 'rgba(180, 28, 56, 0.10)');
  sheen.addColorStop(1, 'rgba(54, 6, 16, 0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle matte anodized micro-grain texture
  for (let i = 0; i < 1600; i++) {
    const x = hash2(i * 2.13) * 512;
    const y = hash2(i * 5.71) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 195, 185, 0.032)' : 'rgba(28, 2, 8, 0.075)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Brushed metallic dark-crimson flagship contour panel seams
  ctx.strokeStyle = 'rgba(42, 4, 12, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.strokeStyle = 'rgba(255, 122, 68, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 464, 464);

  // Sleek aerodynamic center hood contour lines
  ctx.strokeStyle = 'rgba(255, 152, 84, 0.20)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(192, 0); ctx.lineTo(176, 512);
  ctx.moveTo(320, 0); ctx.lineTo(336, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCrimsonBodyTex = tex;
  return tex;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCrimsonVisorGlassRing(ctx, cx, cy, w, h, r, wall) {
  const x = cx - w * 0.5;
  const y = cy - h * 0.5;

  // Deep ruby-obsidian inner well for crisp white clock readability
  ctx.save();
  drawRoundedRectPath(ctx, x + wall * 0.16, y + wall * 0.16, w - wall * 0.32, h - wall * 0.32, Math.max(10, r - wall * 0.16));
  const innerWell = ctx.createRadialGradient(cx, cy, w * 0.08, cx, cy, Math.max(w, h) * 0.55);
  innerWell.addColorStop(0, '#1b0204');
  innerWell.addColorStop(0.68, '#2b0406');
  innerWell.addColorStop(1, '#460809');
  ctx.fillStyle = innerWell;
  ctx.fill();
  ctx.restore();

  // Outer molten orange bloom shadow behind the sculpted glass wall
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.shadowColor = 'rgba(255, 118, 46, 0.56)';
  ctx.shadowBlur = 30;
  const glassWallGrad = ctx.createLinearGradient(x, y, x + w, y + h);
  glassWallGrad.addColorStop(0.0, '#c8441e');
  glassWallGrad.addColorStop(0.38, '#6e1110');
  glassWallGrad.addColorStop(0.68, '#9e2514');
  glassWallGrad.addColorStop(1.0, '#df5b26');
  ctx.strokeStyle = glassWallGrad;
  ctx.lineWidth = wall;
  ctx.stroke();
  ctx.restore();

  // Luminous molten amber-orange outer rim
  ctx.save();
  drawRoundedRectPath(ctx, x - wall * 0.44, y - wall * 0.44, w + wall * 0.88, h + wall * 0.88, r + wall * 0.44);
  ctx.shadowColor = '#ff7b33';
  ctx.shadowBlur = 16;
  const outerRimGrad = ctx.createLinearGradient(x - wall * 0.4, y - wall * 0.4, x + w + wall * 0.4, y + h + wall * 0.4);
  outerRimGrad.addColorStop(0.0, '#ffc999');
  outerRimGrad.addColorStop(0.24, '#ff7b33');
  outerRimGrad.addColorStop(0.54, '#8f180e');
  outerRimGrad.addColorStop(0.8, '#ff994d');
  outerRimGrad.addColorStop(1.0, '#ffe3c8');
  ctx.strokeStyle = outerRimGrad;
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.restore();

  // Subtle inner glass-lip rim highlight
  ctx.save();
  drawRoundedRectPath(ctx, x + wall * 0.46, y + wall * 0.46, w - wall * 0.92, h - wall * 0.92, Math.max(8, r - wall * 0.46));
  ctx.strokeStyle = 'rgba(255, 200, 152, 0.72)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // Crisp specular rim highlights along top-left & bottom-right curves
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 232, 208, 0.88)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.5 + wall * 0.43, h * 0.5 + wall * 0.43, 0, Math.PI * 1.08, Math.PI * 1.48);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.5 + wall * 0.43, h * 0.5 + wall * 0.43, 0, Math.PI * 0.08, Math.PI * 0.44);
  ctx.stroke();
  ctx.restore();
}

function drawCrimsonVisorClock(ctx, hours, minutes, seconds) {
  const cx = 572;
  const cy = ctx.canvas.height * 0.5;
  const hourAngle = ((hours % 12) + minutes / 60) * ((Math.PI * 2) / 12) - Math.PI / 2;
  const minAngle = (minutes + seconds / 60) * ((Math.PI * 2) / 60) - Math.PI / 2;

  // Long, crisp white minute hand with rounded caps (~46.7% of H=512 display height)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(minAngle);
  ctx.shadowColor = 'rgba(255, 255, 255, 0.72)';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(232, 0);
  ctx.stroke();
  ctx.restore();

  // Thick glowing peach-white rounded-pill hour hand starting just past the center dot (~33.6% of H=512)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(hourAngle);
  ctx.shadowColor = 'rgba(255, 196, 158, 0.8)';
  ctx.shadowBlur = 16;
  const hourGrad = ctx.createLinearGradient(32, 0, 172, 0);
  hourGrad.addColorStop(0.0, '#fff2e8');
  hourGrad.addColorStop(1.0, '#ffe0cc');
  ctx.strokeStyle = hourGrad;
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(49, 0);
  ctx.lineTo(155, 0);
  ctx.stroke();
  ctx.restore();

  // Crisp white center pivot dot (r=27 -> 5.27% of H=512 display height)
  ctx.save();
  ctx.shadowColor = 'rgba(255, 232, 214, 0.8)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return { hourAngle, minAngle, pivotX: cx, pivotY: cy };
}

export function getCrimsonVisorClockState() {
  return {
    hasTexture: Boolean(cachedCrimsonOledTex),
    ...cachedCrimsonClockState,
  };
}

export function updateCrimsonVisorOledClock(force = false) {
  if (!cachedCrimsonOledTex || !cachedCrimsonOledCanvas || !cachedCrimsonOledBgCanvas) return false;

  const now = new Date();
  const hr = now.getHours();
  const min = now.getMinutes();
  const sec = now.getSeconds();
  const secKey = hr * 3600 + min * 60 + sec;
  if (!force && secKey === cachedCrimsonClockSecKey) return false;

  const ctx = cachedCrimsonOledCanvas.getContext('2d');
  ctx.clearRect(0, 0, cachedCrimsonOledCanvas.width, cachedCrimsonOledCanvas.height);
  ctx.drawImage(cachedCrimsonOledBgCanvas, 0, 0);
  const { hourAngle, minAngle, pivotX, pivotY } = drawCrimsonVisorClock(ctx, hr, min, sec);

  cachedCrimsonClockSecKey = secKey;
  cachedCrimsonClockState = {
    hours: hr,
    minutes: min,
    seconds: sec,
    hourAngle,
    minAngle,
    pivotX,
    pivotY,
    drawCount: cachedCrimsonClockState.drawCount + 1,
  };
  cachedCrimsonOledTex.needsUpdate = true;
  return true;
}

// High-resolution procedural edge-to-edge fullscreen rear display texture for Crimson Visor:
// Deep obsidian-crimson gradient, sculpted molten-glass "18" (vertical pill + stacked overlapping rings),
// and minimal live analog clock centered inside the lower-right glass ring (zero brand text).
export function getCrimsonVisorOledTexture() {
  if (cachedCrimsonOledTex) return cachedCrimsonOledTex;

  const W = 1024;
  const H = 512;

  const bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const ctx = bg.getContext('2d');

  // Deep obsidian-crimson horizontal/diagonal backdrop (darkest behind the left lenses)
  const bgGrad = ctx.createLinearGradient(0, 40, W, H - 30);
  bgGrad.addColorStop(0.0, '#140202');
  bgGrad.addColorStop(0.26, '#260404');
  bgGrad.addColorStop(0.56, '#4a0808');
  bgGrad.addColorStop(0.82, '#76150b');
  bgGrad.addColorStop(1.0, '#8a1c0c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Warm molten radial blooms behind the center-left pill & right "8" rings
  const pillBloom = ctx.createRadialGradient(442, 256, 20, 442, 256, 280);
  pillBloom.addColorStop(0.0, 'rgba(255, 112, 42, 0.44)');
  pillBloom.addColorStop(0.45, 'rgba(198, 32, 16, 0.22)');
  pillBloom.addColorStop(1.0, 'rgba(20, 2, 2, 0)');
  ctx.fillStyle = pillBloom;
  ctx.fillRect(0, 0, W, H);

  const eightBloom = ctx.createRadialGradient(768, 256, 28, 768, 256, 330);
  eightBloom.addColorStop(0.0, 'rgba(255, 112, 42, 0.44)');
  eightBloom.addColorStop(0.5, 'rgba(198, 32, 16, 0.22)');
  eightBloom.addColorStop(1.0, 'rgba(20, 2, 2, 0)');
  ctx.fillStyle = eightBloom;
  ctx.fillRect(0, 0, W, H);

  // Subtle dark vignette on the left behind the stacked lenses
  const leftVignette = ctx.createLinearGradient(0, 0, 360, 0);
  leftVignette.addColorStop(0.0, 'rgba(8, 1, 2, 0.68)');
  leftVignette.addColorStop(0.6, 'rgba(14, 2, 3, 0.28)');
  leftVignette.addColorStop(1.0, 'rgba(14, 2, 3, 0)');
  ctx.fillStyle = leftVignette;
  ctx.fillRect(0, 0, 360, H);

  // Center-left sculpted 3D translucent glass pill / capsule ("1")
  const pCx = 442;
  const pCy = 256;
  const pW = 148;
  const pH = 376;
  const pR = 74;
  const pX = pCx - pW * 0.5;
  const pY = pCy - pH * 0.5;

  // 1. Soft outer molten ambient glow + translucent crimson-copper diagonal fill
  ctx.save();
  drawRoundedRectPath(ctx, pX, pY, pW, pH, pR);
  ctx.shadowColor = 'rgba(255, 110, 40, 0.62)';
  ctx.shadowBlur = 32;
  const pillFill = ctx.createLinearGradient(pX, pY, pX + pW, pY + pH);
  pillFill.addColorStop(0.0, '#6b1010');
  pillFill.addColorStop(0.32, '#9e2414');
  pillFill.addColorStop(0.66, '#3a0507');
  pillFill.addColorStop(1.0, '#b83818');
  ctx.fillStyle = pillFill;
  ctx.fill();
  ctx.restore();

  // Upper-left warm radial refraction highlight inside the capsule
  ctx.save();
  drawRoundedRectPath(ctx, pX, pY, pW, pH, pR);
  ctx.clip();
  const pillRef = ctx.createRadialGradient(pX + 42, pY + 72, 6, pX + 42, pY + 72, 175);
  pillRef.addColorStop(0.0, 'rgba(255, 168, 108, 0.32)');
  pillRef.addColorStop(0.55, 'rgba(255, 102, 42, 0.12)');
  pillRef.addColorStop(1.0, 'rgba(58, 5, 7, 0)');
  ctx.fillStyle = pillRef;
  ctx.fillRect(pX, pY, pW, pH);
  ctx.restore();

  // 2. Recessed deep ruby inner core capsule for volumetric glass depth
  ctx.save();
  drawRoundedRectPath(ctx, pX + 24, pY + 24, pW - 48, pH - 48, pR - 24);
  ctx.shadowColor = 'rgba(28, 2, 4, 0.85)';
  ctx.shadowBlur = 22;
  const coreFill = ctx.createLinearGradient(pX + 24, pY + 24, pX + pW - 24, pY + pH - 24);
  coreFill.addColorStop(0.0, '#2e0406');
  coreFill.addColorStop(0.5, '#590c0c');
  coreFill.addColorStop(1.0, '#210305');
  ctx.fillStyle = coreFill;
  ctx.fill();
  ctx.restore();

  // 3. Luminous molten amber-orange rim stroke + crisp bright highlight
  ctx.save();
  drawRoundedRectPath(ctx, pX, pY, pW, pH, pR);
  ctx.shadowColor = '#ff7b33';
  ctx.shadowBlur = 16;
  const pillRim = ctx.createLinearGradient(pX, pY, pX + pW, pY + pH);
  pillRim.addColorStop(0.0, '#ffc999');
  pillRim.addColorStop(0.25, '#ff7b33');
  pillRim.addColorStop(0.52, '#b02012');
  pillRim.addColorStop(0.78, '#ff8c40');
  pillRim.addColorStop(1.0, '#ffe0c2');
  ctx.strokeStyle = pillRim;
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, pX + 2, pY + 2, pW - 4, pH - 4, pR - 2);
  const pillRimSharp = ctx.createLinearGradient(pX, pY, pX + pW, pY + pH);
  pillRimSharp.addColorStop(0.0, '#ffd8b8');
  pillRimSharp.addColorStop(0.45, '#ff7b33');
  pillRimSharp.addColorStop(1.0, '#ffd8b8');
  ctx.strokeStyle = pillRimSharp;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // Right side: two stacked overlapping sculpted glass rings forming a molten-glass "8"
  // centered symmetrically around vertical midpoint (768, 256)
  drawCrimsonVisorGlassRing(ctx, 768, 154, 236, 200, 92, 42);
  drawCrimsonVisorGlassRing(ctx, 768, 358, 252, 212, 98, 44);

  // Soft warm molten refraction glow at the overlap waist so the two rings fuse like molten glass
  const waistGlow = ctx.createRadialGradient(768, 256, 6, 768, 256, 118);
  waistGlow.addColorStop(0.0, 'rgba(255, 168, 96, 0.36)');
  waistGlow.addColorStop(0.5, 'rgba(255, 106, 36, 0.16)');
  waistGlow.addColorStop(1.0, 'rgba(138, 28, 12, 0)');
  ctx.fillStyle = waistGlow;
  ctx.fillRect(620, 146, 296, 220);

  // Subtle glossy edge-to-edge top glass reflection sheen
  const topSheen = ctx.createLinearGradient(0, 0, 0, H * 0.48);
  topSheen.addColorStop(0.0, 'rgba(255, 220, 195, 0.08)');
  topSheen.addColorStop(1.0, 'rgba(255, 220, 195, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(0, 0, W, H * 0.48);

  cachedCrimsonOledBgCanvas = bg;

  const liveCanvas = document.createElement('canvas');
  liveCanvas.width = W;
  liveCanvas.height = H;
  cachedCrimsonOledCanvas = liveCanvas;

  const tex = new THREE.CanvasTexture(liveCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedCrimsonOledTex = tex;

  updateCrimsonVisorOledClock(true);
  return tex;
}

// Legendary "Mint Breeze": bright, clean pastel mint flagship finish (#7ee8c8)
// with soft satin-mint (#5cd6b4) border contour lines and gentle sheen (zero dark green, zero brand text).
export function getMintBreezeBodyTexture() {
  if (cachedMintBodyTex) return cachedMintBodyTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Clean bright pastel-mint base centered on #7ee8c8
  const base = ctx.createLinearGradient(0, 0, 512, 512);
  base.addColorStop(0.0, '#74e3c2');
  base.addColorStop(0.35, '#7ee8c8');
  base.addColorStop(0.7, '#89edd0');
  base.addColorStop(1.0, '#72e0be');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle soft pastel sheen that defines contours without bleaching white
  const sheen = ctx.createLinearGradient(50, 0, 440, 512);
  sheen.addColorStop(0.0, 'rgba(218, 255, 244, 0)');
  sheen.addColorStop(0.4, 'rgba(218, 255, 244, 0.14)');
  sheen.addColorStop(0.5, 'rgba(235, 255, 249, 0.22)');
  sheen.addColorStop(0.62, 'rgba(218, 255, 244, 0.06)');
  sheen.addColorStop(1.0, 'rgba(92, 214, 180, 0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  // Soft satin-mint (#5cd6b4) perimeter border & delicate contour lines
  ctx.strokeStyle = 'rgba(92, 214, 180, 0.72)';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 492);
  ctx.strokeStyle = 'rgba(205, 255, 240, 0.52)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(22, 22, 468, 468);

  // Minimalist geometric hood contour lines (zero logos or text)
  ctx.strokeStyle = 'rgba(92, 214, 180, 0.48)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(188, 0); ctx.lineTo(174, 512);
  ctx.moveTo(324, 0); ctx.lineTo(338, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMintBodyTex = tex;
  return tex;
}
