// Core constants, customization options, arena themes, and weapon definitions

export const MATCH_DURATION = 180; // 3 minutes
export const COUNTDOWN_DURATION = 2.0;
export const RACE_COUNTDOWN_DURATION = 3.0; // 3-2-1-GO!
export const RACE_LAPS = 3;
export const RACE_RESPAWN_DELAY = 2.0;
export const RACE_MP_FINISH_GRACE = 12.0;
export const RESPAWN_DELAY = 3.0;
export const SPAWN_INVULN_DURATION = 2.0;
export const ITEM_BOX_RESPAWN = 6.0;
export const CRATE_RESPAWN = 12.0;
export const BOT_COUNT_OPTIONS = [2, 4, 6];
export const DEFAULT_BOT_COUNT = 4;
export const MIN_BOT_COUNT = 2;
export const MAX_BOT_COUNT = 6;

export function normalizeBotCount(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return DEFAULT_BOT_COUNT;
  if (BOT_COUNT_OPTIONS.includes(n)) return n;
  if (n <= 3) return 2;
  if (n >= 5) return 6;
  return DEFAULT_BOT_COUNT;
}

export function normalizeThemeId(id) {
  return id === 'neon' || id === 'space' ? id : 'sunny';
}

export function normalizeGameMode(m) {
  return m === 'ctf' || m === 'race' ? m : 'ffa';
}

export const ARENA_HALF_SIZE = 64;
export const WALL_POS = 63;
export const CORNER_CUT = 18; // angled chamfer corners

export const CTF_WIN_SCORE = 3;
export const CTF_OVERTIME_MAX = 60;
export const CTF_DROP_AUTO_RETURN = 25;
export const CTF_BASES = {
  red: { x: 0, y: 0, z: 39, color: 0xff3855, hex: '#ff3855', label: 'RED' },
  blue: { x: 0, y: 0, z: -39, color: 0x2488ff, hex: '#2488ff', label: 'BLUE' },
};

export const PHYSICS = {
  MAX_SPEED: 31,
  BOOST_MAX_SPEED: 48,
  NITRO_MAX_SPEED: 51,
  MAX_REVERSE: 14,
  ACCEL: 48,
  BRAKE_DECEL: 55,
  COAST_DECEL: 16,
  TURN_RATE: 2.65,
  DRIFT_TURN_RATE: 2.25,
  GRAVITY: 38,
  HOP_IMPULSE: 8.5,
  KART_RADIUS: 1.65,
  DRIFT_TIER1_TIME: 0.65,
  DRIFT_TIER2_TIME: 1.45,
  DRIFT_MIN_SPEED: 9,
  PAD_BOOST_DURATION: 1.15,
  QUICK_BOOST_COOLDOWN: 6.5,
  QUICK_BOOST_DURATION: 0.85,
  MAX_HP: 100,
  STEP_UP_MAX: 0.65,
};

export const APP_VERSION = 'v1.4.0';
export const DEV_PASS_SHA256 = '010bf5dad4c544743f8a9c3fdaf471710aa29f8c32c150ba461af81f3c42ca5e';

// XP / Level progression & Blitz Coins reward constants
export const XP_PER_MATCH = 50;
export const XP_PER_KO = 25;
export const XP_WIN_BONUS = 100;
export const XP_SECOND_BONUS = 60;
export const XP_THIRD_BONUS = 35;

export const STARTING_COINS = 200;
export const COINS_PER_MATCH = 40;
export const COINS_PER_KO = 15;
export const COINS_PER_CAPTURE = 40;
export const COINS_WIN_BONUS = 60;
export const COINS_SECOND_BONUS = 35;
export const COINS_THIRD_BONUS = 20;

export function computeLevelFromXp(totalXp) {
  let xp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;
  let needed = 100;
  while (xp >= needed) {
    xp -= needed;
    level += 1;
    needed = 100 + (level - 1) * 50;
  }
  return {
    level,
    xpInLevel: xp,
    xpForNext: needed,
    progress: needed > 0 ? xp / needed : 0,
  };
}

export const KART_COLORS = [
  { id: 'crimson', label: 'Crimson', hex: '#ff3855', num: 0xff3855, price: 0 },
  { id: 'cobalt', label: 'Cobalt', hex: '#2488ff', num: 0x2488ff, price: 0 },
  { id: 'tangerine', label: 'Tangerine', hex: '#ff7b1c', num: 0xff7b1c, price: 0 },
  { id: 'lime', label: 'Lime', hex: '#36d956', num: 0x36d956, price: 0 },
  { id: 'violet', label: 'Violet', hex: '#964bff', num: 0x964bff, price: 150 },
  { id: 'pink', label: 'Hot Pink', hex: '#ff38b8', num: 0xff38b8, price: 150 },
  { id: 'gold', label: 'Gold', hex: '#ffca28', num: 0xffca28, price: 250 },
  { id: 'cyan', label: 'Cyan', hex: '#00d4e6', num: 0x00d4e6, price: 150 },
];

export const ACCENT_COLORS = [
  { id: 'white', label: 'White', hex: '#f8fafc', num: 0xf8fafc, price: 0 },
  { id: 'gold', label: 'Gold', hex: '#ffd426', num: 0xffd426, price: 0 },
  { id: 'cyan', label: 'Cyan', hex: '#24e8ff', num: 0x24e8ff, price: 150 },
  { id: 'pink', label: 'Neon Pink', hex: '#ff38b8', num: 0xff38b8, price: 150 },
  { id: 'lime', label: 'Lime', hex: '#36d956', num: 0x36d956, price: 150 },
  { id: 'crimson', label: 'Crimson', hex: '#ff3855', num: 0xff3855, price: 150 },
  { id: 'orange', label: 'Orange', hex: '#ff7b1c', num: 0xff7b1c, price: 150 },
  { id: 'carbon', label: 'Carbon', hex: '#1e293b', num: 0x1e293b, price: 0 },
];

export const SKIN_COLORS = [
  { id: 'peach', label: 'Peach', hex: '#ffd7b5', num: 0xffd7b5, price: 0 },
  { id: 'ivory', label: 'Ivory', hex: '#fff0e2', num: 0xfff0e2, price: 0 },
  { id: 'tan', label: 'Tan', hex: '#df9f6c', num: 0xdf9f6c, price: 0 },
  { id: 'cocoa', label: 'Cocoa', hex: '#8d5524', num: 0x8d5524, price: 0 },
  { id: 'alien', label: 'Alien Mint', hex: '#6be675', num: 0x6be675, price: 200 },
  { id: 'skybot', label: 'Sky Bot', hex: '#7dd3fc', num: 0x7dd3fc, price: 200 },
  { id: 'lavender', label: 'Lavender', hex: '#c4b5fd', num: 0xc4b5fd, price: 250 },
  { id: 'coral', label: 'Coral', hex: '#ff9eb5', num: 0xff9eb5, price: 250 },
];

export const CHARACTER_STYLES = [
  { id: 'classic', label: 'Classic', icon: '🙂', price: 0 },
  { id: 'visor', label: 'Shades', icon: '🕶️', price: 200 },
  { id: 'robot', label: 'Robot', icon: '🤖', price: 500 },
  { id: 'ninja', label: 'Ninja', icon: '🥷', price: 350 },
  { id: 'cat', label: 'Cat', icon: '🐱', price: 400 },
  { id: 'alien', label: 'Alien', icon: '👽', price: 600 },
  {
    id: 'android',
    label: 'Android',
    shortLabel: 'Android',
    icon: '🤖',
    tier: 'LEGENDARY',
    price: 2600,
    desc: 'Satin-matte green mascot · glossy black eyes · twin capsule antennae & pill arms',
  },
];

export const KART_HATS = [
  { id: 'none', label: 'None', icon: '—', price: 0 },
  { id: 'crown', label: 'Crown', icon: '👑', price: 600 },
  { id: 'mohawk', label: 'Mohawk', icon: '🤘', price: 350 },
  { id: 'helmet', label: 'Helmet', icon: '⛑️', price: 400 },
  { id: 'horns', label: 'Horns', icon: '😈', price: 300 },
  { id: 'cap', label: 'Cap', icon: '🧢', price: 200 },
  { id: 'headphones', label: 'Beats', icon: '🎧', price: 450 },
];

export const KART_SKINS = [
  { id: 'none', label: 'Custom Paint', shortLabel: 'Custom', icon: '🎨', price: 0 },
  {
    id: 'prism_nova',
    label: 'Prism Nova',
    shortLabel: 'Prism Nova',
    icon: '💎',
    tier: 'LEGENDARY',
    price: 2500,
    desc: 'Pearl-white & brushed silver prism · triple-lens deck · rose-peach rims & trail',
  },
  {
    id: 'crimson_visor',
    label: 'Crimson Visor',
    shortLabel: 'Crimson Visor',
    icon: '🔥',
    tier: 'LEGENDARY',
    price: 2800,
    desc: 'Satin burgundy flagship · rear OLED visor & dual optics · molten amber rims & trail',
  },
  {
    id: 'mint_breeze',
    label: 'Mint Breeze',
    shortLabel: 'Mint Breeze',
    icon: '✦',
    tier: 'LEGENDARY',
    price: 2600,
    desc: 'Bright pastel-mint finish · soft satin-mint trim & 3-lens pill · mint glow rims & trail',
  },
];

export const KART_CHASSIS = [
  { id: 'classic', label: 'Classic Racer', shortLabel: 'Classic', icon: '🏎️', price: 0 },
  { id: 'formula', label: 'Aero Formula', shortLabel: 'Formula', icon: '⚡', price: 850 },
  { id: 'buggy', label: 'Off-Road Buggy', shortLabel: 'Buggy', icon: '🚙', price: 650 },
  { id: 'cyber', label: 'Cyber Wedge', shortLabel: 'Cyber', icon: '🛸', price: 1000 },
];

export const KART_WHEELS = [
  { id: 'standard', label: 'Standard', icon: '⚫', price: 0 },
  { id: 'gold', label: 'Gold Sport', shortLabel: 'Gold', icon: '✨', price: 450 },
  { id: 'offroad', label: 'Off-Road', shortLabel: 'Off-Road', icon: '🛞', price: 300 },
  { id: 'neon', label: 'Neon Rim', shortLabel: 'Neon', icon: '💠', price: 550 },
];

export const KART_SPOILERS = [
  { id: 'classic', label: 'Classic', icon: '▬', price: 0 },
  { id: 'gt', label: 'Big GT', icon: '🦅', price: 450 },
  { id: 'twinfins', label: 'Twin Fins', icon: '🦈', price: 350 },
  { id: 'none', label: 'None', icon: '—', price: 0 },
];

export const BOOST_TRAILS = [
  { id: 'orange', label: 'Orange', hex: '#ff7b1c', num: 0xff7b1c, cssBg: '#ff7b1c', price: 0 },
  { id: 'cyan', label: 'Cyan', hex: '#00e5ff', num: 0x00e5ff, cssBg: '#00e5ff', price: 0 },
  { id: 'pink', label: 'Neon Pink', shortLabel: 'Pink', hex: '#ff2bd6', num: 0xff2bd6, cssBg: '#ff2bd6', price: 300 },
  { id: 'green', label: 'Toxic Green', shortLabel: 'Toxic', hex: '#39ff14', num: 0x39ff14, cssBg: '#39ff14', price: 300 },
  { id: 'rainbow', label: 'Rainbow', hex: '#ffe033', num: 0xffe033, isRainbow: true, cssBg: 'linear-gradient(135deg,#ff3855,#ffca28,#22e564,#00e5ff,#a855f7)', price: 900 },
];

export const DEFAULT_LOADOUT = {
  character: {
    style: 'classic',
    skinColor: 'peach',
    suitColor: 'crimson',
    hat: 'none',
  },
  kart: {
    skin: 'none',
    chassis: 'classic',
    primaryColor: 'crimson',
    accentColor: 'white',
    wheels: 'standard',
    spoiler: 'classic',
    trail: 'cyan',
  },
};

export const SHOP_CATALOG = {
  charStyle: CHARACTER_STYLES,
  skinColor: SKIN_COLORS,
  suitColor: KART_COLORS,
  hat: KART_HATS,
  kartSkin: KART_SKINS,
  chassis: KART_CHASSIS,
  primaryColor: KART_COLORS,
  accentColor: ACCENT_COLORS,
  wheels: KART_WHEELS,
  spoiler: KART_SPOILERS,
  trail: BOOST_TRAILS,
};

export function shopItemKey(category, id) {
  return `${category}:${id}`;
}

export function getShopItem(category, id) {
  const list = SHOP_CATALOG[category] || [];
  return list.find((item) => item.id === id) || null;
}

export function getItemPrice(category, id) {
  const item = getShopItem(category, id);
  return item ? Number(item.price) || 0 : 0;
}

export function getStarterUnlockedKeys() {
  const keys = [];
  for (const [cat, items] of Object.entries(SHOP_CATALOG)) {
    for (const item of items) {
      if ((item.price || 0) <= 0) keys.push(shopItemKey(cat, item.id));
    }
  }
  return keys;
}

export function getAllShopItemKeys() {
  const keys = [];
  for (const [cat, items] of Object.entries(SHOP_CATALOG)) {
    for (const item of items) {
      keys.push(shopItemKey(cat, item.id));
    }
  }
  return keys;
}

export function isItemUnlocked(cfg, category, id) {
  if (getItemPrice(category, id) <= 0) return true;
  const list = Array.isArray(cfg?.unlockedItems) ? cfg.unlockedItems : [];
  return list.includes(shopItemKey(category, id));
}

const VALID_CHAR_STYLES = new Set(CHARACTER_STYLES.map((s) => s.id));
const VALID_SKINS = new Set(SKIN_COLORS.map((s) => s.id));
const VALID_COLORS = new Set(KART_COLORS.map((s) => s.id));
const VALID_ACCENTS = new Set(ACCENT_COLORS.map((s) => s.id));
const VALID_HATS = new Set(KART_HATS.map((s) => s.id));
const VALID_KART_SKINS = new Set(KART_SKINS.map((s) => s.id));
const VALID_CHASSIS = new Set(KART_CHASSIS.map((s) => s.id));
const VALID_WHEELS = new Set(KART_WHEELS.map((s) => s.id));
const VALID_SPOILERS = new Set(KART_SPOILERS.map((s) => s.id));
const VALID_TRAILS = new Set(BOOST_TRAILS.map((s) => s.id));

export function getSkinById(id) {
  return SKIN_COLORS.find((s) => s.id === id) || SKIN_COLORS[0];
}

export function getAccentById(id) {
  return ACCENT_COLORS.find((a) => a.id === id) || ACCENT_COLORS[0];
}

export function getTrailById(id) {
  return BOOST_TRAILS.find((t) => t.id === id) || BOOST_TRAILS[1];
}

export function migrateLegacyShopKey(key) {
  if (typeof key !== 'string') return '';
  if (key === 'charStyle:droid_bot') return 'charStyle:android';
  if (key.startsWith('kartSkin:') && !VALID_KART_SKINS.has(key.slice('kartSkin:'.length))) {
    return 'kartSkin:prism_nova';
  }
  return key;
}

export function normalizeLoadout(raw = {}, legacyColorId = null, legacyHatId = null) {
  const cIn = raw?.character || {};
  const kIn = raw?.kart || {};
  const fallbackColor = VALID_COLORS.has(legacyColorId) ? legacyColorId : DEFAULT_LOADOUT.kart.primaryColor;
  const fallbackHat = VALID_HATS.has(legacyHatId) ? legacyHatId : DEFAULT_LOADOUT.character.hat;

  const primaryColor = VALID_COLORS.has(kIn.primaryColor) ? kIn.primaryColor : fallbackColor;
  const suitColor = VALID_COLORS.has(cIn.suitColor) ? cIn.suitColor : primaryColor;
  const hat = VALID_HATS.has(cIn.hat) ? cIn.hat : fallbackHat;
  const rawSkin = kIn.skin;
  const migratedSkin =
    VALID_KART_SKINS.has(rawSkin)
      ? rawSkin
      : (typeof rawSkin === 'string' && rawSkin.length > 0 && rawSkin !== 'none' ? 'prism_nova' : DEFAULT_LOADOUT.kart.skin);

  const rawStyle = cIn.style === 'droid_bot' ? 'android' : cIn.style;
  return {
    character: {
      style: VALID_CHAR_STYLES.has(rawStyle) ? rawStyle : DEFAULT_LOADOUT.character.style,
      skinColor: VALID_SKINS.has(cIn.skinColor) ? cIn.skinColor : DEFAULT_LOADOUT.character.skinColor,
      suitColor,
      hat,
    },
    kart: {
      skin: migratedSkin,
      chassis: VALID_CHASSIS.has(kIn.chassis) ? kIn.chassis : DEFAULT_LOADOUT.kart.chassis,
      primaryColor,
      accentColor: VALID_ACCENTS.has(kIn.accentColor) ? kIn.accentColor : DEFAULT_LOADOUT.kart.accentColor,
      wheels: VALID_WHEELS.has(kIn.wheels) ? kIn.wheels : DEFAULT_LOADOUT.kart.wheels,
      spoiler: VALID_SPOILERS.has(kIn.spoiler) ? kIn.spoiler : DEFAULT_LOADOUT.kart.spoiler,
      trail: VALID_TRAILS.has(kIn.trail) ? kIn.trail : DEFAULT_LOADOUT.kart.trail,
    },
  };
}

export function getLoadoutSignature(loadout) {
  const l = normalizeLoadout(loadout);
  const c = l.character;
  const k = l.kart;
  return `${c.style}|${c.skinColor}|${c.suitColor}|${c.hat}|${k.skin}|${k.chassis}|${k.primaryColor}|${k.accentColor}|${k.wheels}|${k.spoiler}|${k.trail}`;
}

export function createRandomBotLoadout(seedIdx = 0, usedPrimaryIds = new Set()) {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const availColors = KART_COLORS.filter((c) => !usedPrimaryIds.has(c.id));
  const primary = availColors.length > 0 ? availColors[seedIdx % availColors.length] : KART_COLORS[seedIdx % KART_COLORS.length];
  usedPrimaryIds.add(primary.id);
  const botStyles = CHARACTER_STYLES.filter((s) => !s.tier);
  const style = botStyles[(seedIdx + Math.floor(Math.random() * botStyles.length)) % botStyles.length].id;
  const skin =
    style === 'alien'
      ? 'alien'
      : style === 'robot'
        ? 'skybot'
        : pick(SKIN_COLORS.slice(0, 4)).id;
  const suit = Math.random() > 0.35 ? primary.id : pick(KART_COLORS).id;
  return {
    character: {
      style,
      skinColor: skin,
      suitColor: suit,
      hat: KART_HATS[(seedIdx + 1 + Math.floor(Math.random() * 2)) % KART_HATS.length].id,
    },
    kart: {
      skin: 'none',
      chassis: KART_CHASSIS[seedIdx % KART_CHASSIS.length].id,
      primaryColor: primary.id,
      accentColor: pick(ACCENT_COLORS).id,
      wheels: KART_WHEELS[(seedIdx + Math.floor(Math.random() * 2)) % KART_WHEELS.length].id,
      spoiler: KART_SPOILERS[seedIdx % KART_SPOILERS.length].id,
      trail: pick(BOOST_TRAILS).id,
    },
  };
}

export const ARENA_THEMES = {
  sunny: {
    id: 'sunny',
    label: 'Sunny Stadium',
    sky: 0x4db5ff,
    fog: 0xaadfff,
    fogDensity: 0.0033,
    fogNear: 110,
    fogFar: 290,
    hemiSky: 0x9cd8ff,
    hemiGround: 0x4b4a8c,
    hemiIntensity: 1.05,
    sunColor: 0xffefc2,
    sunIntensity: 1.58,
    roadBg: '#3c4558',
    roadLine: '#ffffff',
    roadAccent: '#ffd147',
    grass: 0x42b44f,
    wallMain: 0xf4f7fc,
    wallStripeA: 0xff3855,
    wallStripeB: 0xffffff,
    deckMain: 0x5c6880,
    deckTrim: 0xffca28,
    rampSurface: 0x4a556b,
    blockMain: 0xedf2fa,
    blockAccent: 0xff6b35,
    crateMain: 0xd98a3b,
    crateTrim: 0x7c4a1b,
    minimapBg: '#2e3848',
    minimapDeck: '#5f6e86',
    minimapWall: '#f0f4ff',
  },
  neon: {
    id: 'neon',
    label: 'Neon Rooftop',
    sky: 0x0b0e24,
    fog: 0x17143b,
    fogDensity: 0.0044,
    fogNear: 95,
    fogFar: 260,
    hemiSky: 0x56dcff,
    hemiGround: 0x42186e,
    hemiIntensity: 1.05,
    sunColor: 0xcfe0ff,
    sunIntensity: 1.25,
    roadBg: '#1a203c',
    roadLine: '#00f0ff',
    roadAccent: '#ff2bd6',
    grass: 0x10142d,
    wallMain: 0x22294c,
    wallStripeA: 0x00f0ff,
    wallStripeB: 0xff2bd6,
    deckMain: 0x29325d,
    deckTrim: 0x00f0ff,
    rampSurface: 0x242c54,
    blockMain: 0x283159,
    blockAccent: 0xff2bd6,
    crateMain: 0x4b2178,
    crateTrim: 0x00f0ff,
    minimapBg: '#151933',
    minimapDeck: '#303b6b',
    minimapWall: '#00f0ff',
  },
  space: {
    id: 'space',
    label: 'Outer Space',
    sky: 0x050614,
    fog: 0x0b0d26,
    fogDensity: 0.0022,
    fogNear: 120,
    fogFar: 320,
    hemiSky: 0x8bc9ff,
    hemiGround: 0x5c2b99,
    hemiIntensity: 1.22,
    sunColor: 0xedf6ff,
    sunIntensity: 1.56,
    roadBg: '#161f36',
    roadLine: '#38f9ff',
    roadAccent: '#b85cff',
    grass: 0x040614,
    wallMain: 0x1d2745,
    wallStripeA: 0x24e8ff,
    wallStripeB: 0xa855f7,
    deckMain: 0x243154,
    deckTrim: 0x38f9ff,
    rampSurface: 0x1d2a4a,
    blockMain: 0x253359,
    blockAccent: 0xa855f7,
    crateMain: 0x2a3b68,
    crateTrim: 0x38f9ff,
    minimapBg: '#0d1326',
    minimapDeck: '#24345e',
    minimapWall: '#38f9ff',
  },
};

export const WEAPON_ORDER = ['rockets', 'spread', 'minigun', 'mines', 'shield', 'nitro'];

export const WEAPONS = {
  rockets: {
    id: 'rockets',
    name: 'Homing Rockets',
    shortName: 'ROCKETS',
    ammo: 2,
    cooldown: 0.55,
    speed: 56,
    dmg: 48,
    splashDmg: 30,
    splashRadius: 5.8,
    turnRate: 4.3,
    lifetime: 3.6,
    color: 0xff3b30,
    cssColor: '#ff4940',
    desc: 'Locks onto nearby rivals',
  },
  spread: {
    id: 'spread',
    name: 'Spread Cannon',
    shortName: 'SPREAD',
    ammo: 3,
    cooldown: 0.50,
    speed: 50,
    dmg: 28,
    pellets: 3,
    spreadAngle: 0.21,
    lifetime: 1.35,
    color: 0xff9f1c,
    cssColor: '#ff9f1c',
    desc: 'Triple-shot bouncy cannon',
  },
  minigun: {
    id: 'minigun',
    name: 'Machine Gun',
    shortName: 'MINIGUN',
    ammo: 18,
    cooldown: 0.10,
    speed: 78,
    dmg: 12,
    lifetime: 1.0,
    color: 0xffe033,
    cssColor: '#ffe033',
    desc: 'Rapid-fire twin tracers',
  },
  mines: {
    id: 'mines',
    name: 'Proximity Mines',
    shortName: 'MINES',
    ammo: 3,
    cooldown: 0.45,
    armTime: 0.55,
    triggerRadius: 3.6,
    dmg: 58,
    lifetime: 22,
    color: 0xff2a6d,
    cssColor: '#ff2a6d',
    desc: 'Drop behind to ambush',
  },
  shield: {
    id: 'shield',
    name: 'Mega Shield',
    shortName: 'SHIELD',
    ammo: 1,
    cooldown: 0.35,
    duration: 6.0,
    ramDmg: 22,
    ramCooldown: 1.1,
    speedMult: 1.12,
    color: 0x38f9ff,
    cssColor: '#38f9ff',
    desc: 'Invincible + light ram knockback',
  },
  nitro: {
    id: 'nitro',
    name: 'Nitro Boost',
    shortName: 'NITRO',
    ammo: 2,
    cooldown: 0.40,
    duration: 2.2,
    ramDmg: 30,
    color: 0x00ff88,
    cssColor: '#00ff88',
    desc: 'Massive speed surge',
  },
};

export const BOT_NAMES = [
  'TURBO REX',
  'NITRO NOVA',
  'PIXEL DRIFT',
  'CAPTAIN BONK',
  'ZAPPER',
  'BLAZE',
  'GIZMO',
  'KART KING',
  'ROCKET RON',
  'COSMO',
  'SPARKY',
  'VORTEX',
  'TURBO TESS',
  'APEX ACE',
];

export const SKILL_PROFILES = [
  { id: 'rookie', label: 'Rookie', reaction: 0.42, aimError: 0.24, driftChance: 0.25, mineAvoid: 6.5, fireRange: 34 },
  { id: 'pro', label: 'Pro', reaction: 0.24, aimError: 0.12, driftChance: 0.65, mineAvoid: 8.5, fireRange: 42 },
  { id: 'ace', label: 'Ace', reaction: 0.14, aimError: 0.05, driftChance: 0.90, mineAvoid: 10.5, fireRange: 48 },
];

export const STREAK_LABELS = {
  2: 'DOUBLE KILL!',
  3: 'TRIPLE KILL!',
  4: 'MEGA STREAK!',
  5: 'RAMPAGE!',
  6: 'UNSTOPPABLE!',
};

export function getColorById(id) {
  return KART_COLORS.find((c) => c.id === id) || KART_COLORS[0];
}
