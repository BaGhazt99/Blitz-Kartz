// Centralized game state + profile progression + multiplayer room state.

import {
  COUNTDOWN_DURATION,
  DEFAULT_BOT_COUNT,
  MATCH_DURATION,
  MAX_BOT_COUNT,
  MIN_BOT_COUNT,
  XP_PER_KO,
  XP_PER_MATCH,
  XP_SECOND_BONUS,
  XP_THIRD_BONUS,
  XP_WIN_BONUS,
  computeLevelFromXp,
} from './config.js';

const STORAGE_KEY = 'blitz_karts_profile_v2';
const GUEST_ID_KEY = 'blitz_karts_guest_id_v1';

const DEFAULT_PROFILE = {
  nickname: 'PLAYER',
  colorId: 'crimson',
  hatId: 'crown',
  theme: 'sunny',
  gameMode: 'ffa', // 'ffa' | 'ctf'
  botCount: DEFAULT_BOT_COUNT,
  muted: false,
  forceTouchUI: false,
  totalKOs: 0,
  totalMatches: 0,
  wins: 0,
  xp: 0,
  level: 1,
};

export function getOrCreateGuestId() {
  try {
    let id = localStorage.getItem(GUEST_ID_KEY);
    if (!id) {
      id = 'g_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem(GUEST_ID_KEY, id);
    }
    return id;
  } catch {
    return 'g_' + Math.random().toString(36).slice(2, 10);
  }
}

export function loadPlayerConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('blitz_karts_profile_v1');
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw);
    const botCount = Math.max(MIN_BOT_COUNT, Math.min(MAX_BOT_COUNT, Number(parsed.botCount) || DEFAULT_BOT_COUNT));
    const xp = Math.max(0, Number(parsed.xp) || 0);
    return {
      nickname: (String(parsed.nickname || 'PLAYER').trim().slice(0, 12)) || 'PLAYER',
      colorId: parsed.colorId || 'crimson',
      hatId: parsed.hatId || 'crown',
      theme: parsed.theme === 'neon' ? 'neon' : 'sunny',
      gameMode: parsed.gameMode === 'ctf' ? 'ctf' : 'ffa',
      botCount,
      muted: Boolean(parsed.muted),
      forceTouchUI: Boolean(parsed.forceTouchUI),
      totalKOs: Math.max(0, Number(parsed.totalKOs) || 0),
      totalMatches: Math.max(0, Number(parsed.totalMatches) || 0),
      wins: Math.max(0, Number(parsed.wins) || 0),
      xp,
      level: computeLevelFromXp(xp).level,
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function savePlayerConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function recordMatchResults(state, { kills = 0, rank = 99 }) {
  const cfg = state.playerConfig;
  const oldLevel = computeLevelFromXp(cfg.xp).level;
  const podiumBonus = rank === 1 ? XP_WIN_BONUS : rank === 2 ? XP_SECOND_BONUS : rank === 3 ? XP_THIRD_BONUS : 0;
  const xpGained = XP_PER_MATCH + Math.max(0, kills) * XP_PER_KO + podiumBonus;

  cfg.totalKOs = (Number(cfg.totalKOs) || 0) + Math.max(0, kills);
  cfg.totalMatches = (Number(cfg.totalMatches) || 0) + 1;
  if (rank === 1) cfg.wins = (Number(cfg.wins) || 0) + 1;
  cfg.xp = (Number(cfg.xp) || 0) + xpGained;

  const info = computeLevelFromXp(cfg.xp);
  cfg.level = info.level;
  savePlayerConfig(cfg);

  return {
    xpGained,
    leveledUp: info.level > oldLevel,
    newLevel: info.level,
    podiumBonus,
  };
}

export function createGameState() {
  const playerConfig = loadPlayerConfig();

  const state = {
    phase: 'menu', // 'menu' | 'lobby' | 'countdown' | 'playing' | 'paused' | 'podium'
    mode: 'solo', // 'solo' | 'multiplayer'
    gameMode: playerConfig.gameMode || 'ffa', // 'ffa' | 'ctf'
    matchTime: MATCH_DURATION,
    countdownTime: COUNTDOWN_DURATION,
    lastCountdownInt: 3,
    theme: playerConfig.theme,
    botCount: playerConfig.botCount,
    playerConfig,
    ctfWinner: null, // 'red' | 'blue' | 'tie' | null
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
