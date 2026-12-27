// Centralized game state + profile progression + multiplayer room state.

import {
  COINS_PER_CAPTURE,
  COINS_PER_KO,
  COINS_PER_MATCH,
  COINS_SECOND_BONUS,
  COINS_THIRD_BONUS,
  COINS_WIN_BONUS,
  COUNTDOWN_DURATION,
  DEFAULT_BOT_COUNT,
  DEFAULT_LOADOUT,
  MATCH_DURATION,
  MAX_BOT_COUNT,
  MIN_BOT_COUNT,
  STARTING_COINS,
  XP_PER_KO,
  XP_PER_MATCH,
  XP_SECOND_BONUS,
  XP_THIRD_BONUS,
  XP_WIN_BONUS,
  computeLevelFromXp,
  getStarterUnlockedKeys,
  isItemUnlocked,
  migrateLegacyShopKey,
  normalizeBotCount,
  normalizeGameMode,
  normalizeLoadout,
  normalizeThemeId,
  shopItemKey,
} from './config.js';

export const GUEST_STORAGE_KEY = 'blitz_kartz_guest_profile_v4';
const PREFS_STORAGE_KEY = 'blitz_kartz_device_prefs_v1';
const GUEST_ID_KEY = 'blitz_kartz_guest_id_v1';
const DEV_BIND_KEY = 'blitz_kartz_dev_accounts_v1';

const DEFAULT_SETTINGS = {
  sfxVolume: 1.0, // 0..1
  musicVolume: 0.75, // 0..1
  graphicsQuality: 'high', // 'low' | 'medium' | 'high'
  touchSize: 'normal', // 'small' | 'normal' | 'large'
};

function loadDevicePrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    const sIn = p.settings || {};
    return {
      theme: normalizeThemeId(p.theme),
      gameMode: normalizeGameMode(p.gameMode),
      botCount: normalizeBotCount(p.botCount),
      muted: Boolean(p.muted),
      forceTouchUI: Boolean(p.forceTouchUI),
      settings: {
        sfxVolume: Number.isFinite(Number(sIn.sfxVolume)) ? Math.max(0, Math.min(1, Number(sIn.sfxVolume))) : 1.0,
        musicVolume: Number.isFinite(Number(sIn.musicVolume)) ? Math.max(0, Math.min(1, Number(sIn.musicVolume))) : 0.75,
        graphicsQuality: ['low', 'medium', 'high'].includes(sIn.graphicsQuality) ? sIn.graphicsQuality : 'high',
        touchSize: ['small', 'normal', 'large'].includes(sIn.touchSize) ? sIn.touchSize : 'normal',
      },
    };
  } catch {
    return null;
  }
}

function saveDevicePrefs(cfg) {
  try {
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        theme: normalizeThemeId(cfg.theme),
        gameMode: normalizeGameMode(cfg.gameMode),
        botCount: normalizeBotCount(cfg.botCount),
        muted: Boolean(cfg.muted),
        forceTouchUI: Boolean(cfg.forceTouchUI),
        settings: cfg.settings || { ...DEFAULT_SETTINGS },
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function createFreshGuestProfile(preservePrefsFrom = null) {
  const prefs = preservePrefsFrom || loadDevicePrefs() || {};
  const sIn = prefs.settings || {};
  return {
    nickname: 'PLAYER',
    colorId: DEFAULT_LOADOUT.kart.primaryColor,
    hatId: DEFAULT_LOADOUT.character.hat,
    character: { ...DEFAULT_LOADOUT.character },
    kart: { ...DEFAULT_LOADOUT.kart },
    coins: STARTING_COINS,
    unlockedItems: getStarterUnlockedKeys(),
    isDevAccount: false,
    settings: {
      sfxVolume: Number.isFinite(Number(sIn.sfxVolume)) ? Math.max(0, Math.min(1, Number(sIn.sfxVolume))) : 1.0,
      musicVolume: Number.isFinite(Number(sIn.musicVolume)) ? Math.max(0, Math.min(1, Number(sIn.musicVolume))) : 0.75,
      graphicsQuality: ['low', 'medium', 'high'].includes(sIn.graphicsQuality) ? sIn.graphicsQuality : 'high',
      touchSize: ['small', 'normal', 'large'].includes(sIn.touchSize) ? sIn.touchSize : 'normal',
    },
    theme: normalizeThemeId(prefs.theme),
    gameMode: normalizeGameMode(prefs.gameMode),
    botCount: normalizeBotCount(prefs.botCount),
    muted: Boolean(prefs.muted),
    forceTouchUI: Boolean(prefs.forceTouchUI),
    totalKOs: 0,
    totalMatches: 0,
    wins: 0,
    xp: 0,
    level: 1,
  };
}

export function loadDevBoundAccounts() {
  try {
    const raw = localStorage.getItem(DEV_BIND_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveDevBoundAccounts(list) {
  try {
    localStorage.setItem(DEV_BIND_KEY, JSON.stringify([...new Set(list.filter(Boolean))]));
  } catch {
    // Ignore storage errors
  }
}

export function isAccountDevAuthorized(authState, playerConfig) {
  if (authState?.mode !== 'google') return false;
  if (playerConfig?.isDevAccount) return true;
  const bound = loadDevBoundAccounts();
  return Boolean(
    (authState.uid && bound.includes(authState.uid)) ||
    (authState.email && bound.includes(authState.email.toLowerCase()))
  );
}

export function enforceUnlockedLoadout(cfg) {
  const l = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
  const ensure = (cat, val, fallback) => (isItemUnlocked(cfg, cat, val) ? val : fallback);
  l.character.style = ensure('charStyle', l.character.style, DEFAULT_LOADOUT.character.style);
  l.character.skinColor = ensure('skinColor', l.character.skinColor, DEFAULT_LOADOUT.character.skinColor);
  l.character.suitColor = ensure('suitColor', l.character.suitColor, DEFAULT_LOADOUT.character.suitColor);
  l.character.hat = ensure('hat', l.character.hat, DEFAULT_LOADOUT.character.hat);
  l.kart.skin = ensure('kartSkin', l.kart.skin, DEFAULT_LOADOUT.kart.skin);
  l.kart.chassis = ensure('chassis', l.kart.chassis, DEFAULT_LOADOUT.kart.chassis);
  l.kart.primaryColor = ensure('primaryColor', l.kart.primaryColor, DEFAULT_LOADOUT.kart.primaryColor);
  l.kart.accentColor = ensure('accentColor', l.kart.accentColor, DEFAULT_LOADOUT.kart.accentColor);
  l.kart.wheels = ensure('wheels', l.kart.wheels, DEFAULT_LOADOUT.kart.wheels);
  l.kart.spoiler = ensure('spoiler', l.kart.spoiler, DEFAULT_LOADOUT.kart.spoiler);
  l.kart.trail = ensure('trail', l.kart.trail, DEFAULT_LOADOUT.kart.trail);
  cfg.character = l.character;
  cfg.kart = l.kart;
  cfg.colorId = l.kart.primaryColor;
  cfg.hatId = l.character.hat;
  return l;
}

export function getOrCreateGuestId() {
  try {
    let id = localStorage.getItem(GUEST_ID_KEY) || localStorage.getItem('blitz_karts_guest_id_v1');
    if (!id) {
      id = 'g_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    }
    localStorage.setItem(GUEST_ID_KEY, id);
    return id;
  } catch {
    return 'g_' + Math.random().toString(36).slice(2, 10);
  }
}

const LEGACY_SHARED_KEYS = [
  'blitz_kartz_profile_v3',
  'blitz_karts_profile_v2',
  'blitz_karts_profile_v1',
];

export function clearLegacySharedStorage() {
  try {
    for (const k of LEGACY_SHARED_KEYS) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadGuestConfig(preservePrefsFrom = null) {
  try {
    // Never inherit deprecated v1-v3 shared keys that previously mixed signed-in Google
    // account progress with Guest localStorage; signed-in progress lives cleanly in Firestore.
    clearLegacySharedStorage();
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      return createFreshGuestProfile(preservePrefsFrom);
    }
    const parsed = JSON.parse(raw);
    const prefs = preservePrefsFrom || loadDevicePrefs() || parsed;
    const botCount = normalizeBotCount(prefs.botCount ?? parsed.botCount);
    const xp = Math.max(0, Number(parsed.xp) || 0);
    const loadout = normalizeLoadout(parsed, parsed.colorId, parsed.hatId);

    const unlockedSet = new Set(getStarterUnlockedKeys());
    if (Array.isArray(parsed.unlockedItems)) {
      for (const k of parsed.unlockedItems) {
        const migrated = migrateLegacyShopKey(k);
        if (migrated) unlockedSet.add(migrated);
      }
    } else {
      unlockedSet.add(shopItemKey('charStyle', loadout.character.style));
      unlockedSet.add(shopItemKey('skinColor', loadout.character.skinColor));
      unlockedSet.add(shopItemKey('suitColor', loadout.character.suitColor));
      unlockedSet.add(shopItemKey('hat', loadout.character.hat));
      unlockedSet.add(shopItemKey('kartSkin', loadout.kart.skin));
      unlockedSet.add(shopItemKey('chassis', loadout.kart.chassis));
      unlockedSet.add(shopItemKey('primaryColor', loadout.kart.primaryColor));
      unlockedSet.add(shopItemKey('accentColor', loadout.kart.accentColor));
      unlockedSet.add(shopItemKey('wheels', loadout.kart.wheels));
      unlockedSet.add(shopItemKey('spoiler', loadout.kart.spoiler));
      unlockedSet.add(shopItemKey('trail', loadout.kart.trail));
    }

    const sIn = prefs.settings || parsed.settings || {};
    const settings = {
      sfxVolume: Number.isFinite(Number(sIn.sfxVolume)) ? Math.max(0, Math.min(1, Number(sIn.sfxVolume))) : 1.0,
      musicVolume: Number.isFinite(Number(sIn.musicVolume)) ? Math.max(0, Math.min(1, Number(sIn.musicVolume))) : 0.75,
      graphicsQuality: ['low', 'medium', 'high'].includes(sIn.graphicsQuality) ? sIn.graphicsQuality : 'high',
      touchSize: ['small', 'normal', 'large'].includes(sIn.touchSize) ? sIn.touchSize : 'normal',
    };

    const cfg = {
      nickname: (String(parsed.nickname || 'PLAYER').trim().slice(0, 12)) || 'PLAYER',
      colorId: loadout.kart.primaryColor,
      hatId: loadout.character.hat,
      character: loadout.character,
      kart: loadout.kart,
      coins: Number.isFinite(Number(parsed.coins)) ? Math.max(0, Math.floor(Number(parsed.coins))) : STARTING_COINS,
      unlockedItems: [...unlockedSet],
      isDevAccount: false, // Guest never inherits Google account Dev binding
      settings,
      theme: normalizeThemeId(prefs.theme ?? parsed.theme),
      gameMode: normalizeGameMode(prefs.gameMode ?? parsed.gameMode),
      botCount,
      muted: Boolean(prefs.muted ?? parsed.muted),
      forceTouchUI: Boolean(prefs.forceTouchUI ?? parsed.forceTouchUI),
      totalKOs: Math.max(0, Number(parsed.totalKOs) || 0),
      totalMatches: Math.max(0, Number(parsed.totalMatches) || 0),
      wins: Math.max(0, Number(parsed.wins) || 0),
      xp,
      level: computeLevelFromXp(xp).level,
    };
    enforceUnlockedLoadout(cfg);
    return cfg;
  } catch {
    return createFreshGuestProfile(preservePrefsFrom);
  }
}

export function loadPlayerConfig() {
  return loadGuestConfig();
}

// Saves profile safely: device prefs always persist, while Guest localStorage is ONLY
// written when NOT signed into a Google account (prevents account progress leaking to Guest!).
export function savePlayerConfig(cfg, isSignedInAccount = false) {
  try {
    const loadout = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
    cfg.character = loadout.character;
    cfg.kart = loadout.kart;
    cfg.colorId = loadout.kart.primaryColor;
    cfg.hatId = loadout.character.hat;
    cfg.coins = Math.max(0, Math.floor(Number(cfg.coins) || 0));
    const uSet = new Set(getStarterUnlockedKeys());
    if (Array.isArray(cfg.unlockedItems)) {
      for (const k of cfg.unlockedItems) {
        const migrated = migrateLegacyShopKey(k);
        if (migrated) uSet.add(migrated);
      }
    }
    cfg.unlockedItems = [...uSet];
    saveDevicePrefs(cfg);
    if (!isSignedInAccount) {
      localStorage.setItem(
        GUEST_STORAGE_KEY,
        JSON.stringify({
          ...cfg,
          isDevAccount: false,
        })
      );
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function recordMatchResults(state, { kills = 0, captures = 0, rank = 99 }) {
  const cfg = state.playerConfig;
  const oldLevel = computeLevelFromXp(cfg.xp).level;
  const podiumBonus = rank === 1 ? XP_WIN_BONUS : rank === 2 ? XP_SECOND_BONUS : rank === 3 ? XP_THIRD_BONUS : 0;
  const xpGained = XP_PER_MATCH + Math.max(0, kills) * XP_PER_KO + podiumBonus;

  // Blitz Coins breakdown
  const baseCoins = COINS_PER_MATCH;
  const koCoins = Math.max(0, kills) * COINS_PER_KO;
  const captureCoins = Math.max(0, captures) * COINS_PER_CAPTURE;
  const placementCoins = rank === 1 ? COINS_WIN_BONUS : rank === 2 ? COINS_SECOND_BONUS : rank === 3 ? COINS_THIRD_BONUS : 0;
  const coinsGained = baseCoins + koCoins + captureCoins + placementCoins;

  cfg.totalKOs = (Number(cfg.totalKOs) || 0) + Math.max(0, kills);
  cfg.totalMatches = (Number(cfg.totalMatches) || 0) + 1;
  if (rank === 1) cfg.wins = (Number(cfg.wins) || 0) + 1;
  cfg.xp = (Number(cfg.xp) || 0) + xpGained;
  cfg.coins = Math.max(0, Math.floor(Number(cfg.coins) || 0)) + coinsGained;

  const info = computeLevelFromXp(cfg.xp);
  cfg.level = info.level;
  savePlayerConfig(cfg, state.auth?.mode === 'google');

  return {
    xpGained,
    leveledUp: info.level > oldLevel,
    newLevel: info.level,
    podiumBonus,
    coinsGained,
    coinBreakdown: { baseCoins, koCoins, captureCoins, placementCoins, kills, captures, rank },
    totalCoins: cfg.coins,
  };
}

export function createGameState() {
  const playerConfig = loadPlayerConfig();

  const state = {
    phase: 'menu', // 'menu' | 'lobby' | 'countdown' | 'playing' | 'paused' | 'podium'
    mode: 'solo', // 'solo' | 'multiplayer'
    gameMode: normalizeGameMode(playerConfig.gameMode), // 'ffa' | 'ctf' | 'race'
    devSandbox: false,
    matchTime: MATCH_DURATION,
    countdownTime: COUNTDOWN_DURATION,
    lastCountdownInt: 3,
    theme: normalizeThemeId(playerConfig.theme),
    botCount: normalizeBotCount(playerConfig.botCount),
    playerConfig,
    ctfWinner: null, // 'red' | 'blue' | 'tie' | null
    raceFinishWaitTimer: 0,
    auth: {
      mode: 'guest', // 'guest' | 'google'
      uid: null,
      email: null,
      displayName: null,
      photoURL: null,
      configured: false,
      syncing: false,
    },
    mp: {
      inRoom: false,
      roomCode: '',
      isHost: false,
      hostId: null,
      fillBots: true,
      players: {},
      status: 'idle',
      error: '',
    },
    lastMatchReward: null,
    karts: [],
    playerKart: null,
    killFeed: [],
    banner: null,
    hitmarkerTimer: 0,
    shakeTrauma: 0,
    damageVignette: 0,
    matchId: 0,
    nextFeedId: 1,

    serializeSnapshot() {
      return {
        phase: state.phase,
        mode: state.mode,
        matchTime: Number(state.matchTime.toFixed(2)),
        theme: state.theme,
        karts: state.karts.map((k) => ({
          id: k.id,
          name: k.name,
          level: k.level || 1,
          x: Number(k.x.toFixed(2)),
          y: Number(k.y.toFixed(2)),
          z: Number(k.z.toFixed(2)),
          heading: Number(k.heading.toFixed(3)),
          speed: Number(k.speed.toFixed(2)),
          hp: k.hp,
          alive: k.alive,
          weaponId: k.weaponId,
          ammo: k.ammo,
          shield: k.shieldTimer > 0,
          kills: k.kills,
          deaths: k.deaths,
          score: k.score,
        })),
      };
    },

    applySnapshot(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.karts)) return;
      state.matchTime = snapshot.matchTime ?? state.matchTime;
      for (const remote of snapshot.karts) {
        const local = state.karts.find((k) => k.id === remote.id);
        if (!local) continue;
        local.setNetTarget(remote);
      }
    },
  };

  return state;
}

export function pushKillFeed(state, killerName, killerColor, victimName, victimColor, weaponShort) {
  state.killFeed.unshift({
    id: state.nextFeedId++,
    killer: killerName,
    killerColor,
    victim: victimName,
    victimColor,
    weapon: weaponShort || 'KO',
    age: 0,
  });
  if (state.killFeed.length > 4) {
    state.killFeed.length = 4;
  }
}

export function showBanner(state, text, subtext = '', color = '#ffca28', duration = 1.6) {
  state.banner = { text, subtext, color, timer: duration, maxTimer: duration };
}

export function getSortedStandings(karts) {
  return [...karts].sort((a, b) => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (b.score !== a.score) return b.score - a.score;
    return a.deaths - b.deaths;
  });
}
