// Core constants, customization options, arena themes, and weapon definitions

export const MATCH_DURATION = 180; // 3 minutes
export const COUNTDOWN_DURATION = 2.0;
export const RESPAWN_DELAY = 3.0;
export const SPAWN_INVULN_DURATION = 2.0;
export const ITEM_BOX_RESPAWN = 6.0;
export const CRATE_RESPAWN = 12.0;
export const DEFAULT_BOT_COUNT = 6;
export const MIN_BOT_COUNT = 5;
export const MAX_BOT_COUNT = 7;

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

// XP / Level progression constants
export const XP_PER_MATCH = 50;
export const XP_PER_KO = 25;
export const XP_WIN_BONUS = 100;
export const XP_SECOND_BONUS = 60;
export const XP_THIRD_BONUS = 35;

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
  { id: 'crimson', label: 'Crimson', hex: '#ff3855', num: 0xff3855 },
  { id: 'cobalt', label: 'Cobalt', hex: '#2488ff', num: 0x2488ff },
  { id: 'tangerine', label: 'Tangerine', hex: '#ff7b1c', num: 0xff7b1c },
  { id: 'lime', label: 'Lime', hex: '#36d956', num: 0x36d956 },
  { id: 'violet', label: 'Violet', hex: '#964bff', num: 0x964bff },
  { id: 'pink', label: 'Hot Pink', hex: '#ff38b8', num: 0xff38b8 },
  { id: 'gold', label: 'Gold', hex: '#ffca28', num: 0xffca28 },
  { id: 'cyan', label: 'Cyan', hex: '#00d4e6', num: 0x00d4e6 },
];

export const KART_HATS = [
  { id: 'none', label: 'None', icon: '—' },
  { id: 'crown', label: 'Crown', icon: '👑' },
  { id: 'mohawk', label: 'Mohawk', icon: '🤘' },
  { id: 'helmet', label: 'Helmet', icon: '⛑️' },
  { id: 'horns', label: 'Horns', icon: '😈' },
];

export const ARENA_THEMES = {
  sunny: {
    id: 'sunny',
    label: 'Sunny Stadium',
    sky: 0x56b8ff,
    fog: 0x8ed4ff,
    fogNear: 110,
    fogFar: 290,
    hemiSky: 0xd8f3ff,
    hemiGround: 0x4ca64c,
    hemiIntensity: 1.05,
    sunColor: 0xfff5d6,
    sunIntensity: 1.25,
    roadBg: '#3e4656',
    roadLine: '#ffffff',
    roadAccent: '#ffd147',
    grass: 0x46b04d,
    wallMain: 0xf4f7fc,
    wallStripeA: 0xff3855,
    wallStripeB: 0xffffff,
    deckMain: 0x5c667a,
    deckTrim: 0xffca28,
    rampSurface: 0x495367,
    blockMain: 0xe8edf5,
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
    fog: 0x121536,
    fogNear: 95,
    fogFar: 260,
    hemiSky: 0x48e5ff,
    hemiGround: 0x3a1458,
    hemiIntensity: 0.95,
    sunColor: 0xb7d5ff,
    sunIntensity: 1.0,
    roadBg: '#1b203a',
    roadLine: '#00f0ff',
    roadAccent: '#ff2bd6',
    grass: 0x11152c,
    wallMain: 0x1f2544,
    wallStripeA: 0x00f0ff,
    wallStripeB: 0xff2bd6,
    deckMain: 0x262e54,
    deckTrim: 0x00f0ff,
    rampSurface: 0x23294d,
    blockMain: 0x252c4e,
    blockAccent: 0xff2bd6,
    crateMain: 0x4b2178,
    crateTrim: 0x00f0ff,
    minimapBg: '#151933',
    minimapDeck: '#303b6b',
    minimapWall: '#00f0ff',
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
