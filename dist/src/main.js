// Main entry point: renderer, game loop, camera juice, Google Auth + cloud save,
// real-time Firebase multiplayer with room codes, and ramp collision self-tests.

import * as THREE from 'three';
import {
  APP_VERSION,
  ARENA_THEMES,
  BOT_NAMES,
  BOOST_TRAILS,
  CHARACTER_STYLES,
  COUNTDOWN_DURATION,
  DEFAULT_BOT_COUNT,
  DEV_PASS_SHA256,
  ITEM_BOX_RESPAWN,
  KART_CHASSIS,
  KART_COLORS,
  KART_HATS,
  KART_SKINS,
  KART_SPOILERS,
  KART_WHEELS,
  MATCH_DURATION,
  PHYSICS,
  RACE_COUNTDOWN_DURATION,
  RACE_LAPS,
  RACE_MP_FINISH_GRACE,
  RACE_RESPAWN_DELAY,
  STREAK_LABELS,
  WEAPONS,
  computeLevelFromXp,
  createRandomBotLoadout,
  getAllShopItemKeys,
  getColorById,
  getLoadoutSignature,
  getStarterUnlockedKeys,
  isItemUnlocked,
  migrateLegacyShopKey,
  normalizeBotCount,
  normalizeGameMode,
  normalizeLoadout,
  normalizeThemeId,
  shopItemKey,
} from './config.js';
import {
  GUEST_STORAGE_KEY,
  createFreshGuestProfile,
  createGameState,
  enforceUnlockedLoadout,
  getSortedStandings,
  isAccountDevAuthorized,
  loadDevBoundAccounts,
  loadGuestConfig,
  pushKillFeed,
  recordMatchResults,
  saveDevBoundAccounts,
  savePlayerConfig,
  showBanner,
} from './state.js';
import { Arena } from './arena.js';
import { ANDROID_RADIUS, Kart, resolveKartPair } from './kart.js';
import { ParticleSystem } from './particles.js';
import { WeaponSystem } from './weapons.js';
import { AIController } from './ai.js';
import { HURRY_TEMPO_MULT, MUSIC_TRACKS, SoundEngine } from './audio.js';
import { InputManager } from './input.js';
import { UIController } from './ui.js';
import { AuthService } from './auth.js';
import { isFirebaseConfigured } from './firebase.js';
import { MultiplayerManager } from './multiplayer.js';
import { CTFManager } from './ctf.js';
import { RaceManager, formatRaceTime } from './race.js';
import { ensureThumbnails, getThumbnailCacheSize } from './thumbnails.js';
import { getCrimsonVisorClockState, updateCrimsonVisorOledClock } from './materials.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.6, 420);

const state = createGameState();
const arena = new Arena(scene);
const particles = new ParticleSystem(scene);
const weapons = new WeaponSystem(scene);
const ctf = new CTFManager(scene);
const race = new RaceManager(arena.raceTrack);
const ai = new AIController();
const audio = new SoundEngine(
  state.playerConfig.muted,
  state.playerConfig.settings?.sfxVolume ?? 1.0,
  state.playerConfig.settings?.musicVolume ?? 0.75
);

// Clean user-interaction AudioContext unlock & auto-recovery (handles suspended/interrupted states)
const recoverAudioOnInteraction = () => {
  audio.unlock();
};
window.addEventListener('pointerdown', recoverAudioOnInteraction, { capture: true, passive: true });
window.addEventListener('touchstart', recoverAudioOnInteraction, { capture: true, passive: true });
window.addEventListener('touchend', recoverAudioOnInteraction, { capture: true, passive: true });
window.addEventListener('keydown', recoverAudioOnInteraction, { capture: true, passive: true });
window.addEventListener('click', recoverAudioOnInteraction, { capture: true, passive: true });

// Automatically pause soundtrack & engine audio when tab is hidden, resume smoothly when visible
document.addEventListener('visibilitychange', () => {
  audio.setTabHidden(document.hidden);
});
window.addEventListener('pagehide', () => audio.setTabHidden(true));
window.addEventListener('pageshow', () => audio.setTabHidden(document.hidden));

function syncSoundtrack() {
  if (state.phase === 'menu' || state.phase === 'lobby' || state.phase === 'podium') {
    audio.setMusicTrack('garage');
    audio.setMusicTempoBoost(false);
    audio.setMusicDuck(1.0);
    return;
  }
  // Free For All uses the exclusive 160 BPM "Arcade Boss Battle" rock/metal track;
  // Capture Flag, Racing & Dev Sandbox use the active arena theme track ('sunny' | 'neon' | 'space').
  const activeTrack = state.gameMode === 'ffa' && !state.devSandbox ? 'boss_ffa' : arena.themeId;
  audio.setMusicTrack(activeTrack);
  if (state.phase === 'paused') {
    audio.setMusicDuck(0.45);
    return;
  }
  audio.setMusicDuck(1.0);

  let hurryUp = false;
  if (state.phase === 'playing' && !state.devSandbox) {
    if (race.active) {
      const pRacer = race.getRacer(playerKart.id);
      const curLap = pRacer?.lap || playerKart.raceLap || 1;
      hurryUp = curLap >= RACE_LAPS && !playerKart.raceFinished;
    } else {
      hurryUp = (state.matchTime <= 30 && state.matchTime > 0) || Boolean(ctf.active && ctf.overtime);
    }
  }
  audio.setMusicTempoBoost(hurryUp);
}
const auth = new AuthService();
let devSessionUnlocked = false;

// SHA-256 verification via Web Crypto API (with pure-JS fallback only for non-secure LAN HTTP contexts)
async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str));
  if (globalThis.crypto?.subtle?.digest) {
    const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal FIPS 180-4 SHA-256 fallback when crypto.subtle is unavailable on plain HTTP LAN
  const K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ]);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const bitLen = bytes.length * 8;
  const padLen = (((bytes.length + 9 + 63) >> 6) << 6);
  const msg = new Uint8Array(padLen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(padLen - 4, bitLen >>> 0, false);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map((v) => v.toString(16).padStart(8, '0')).join('');
}

async function verifyDevPasscode(raw) {
  if (!raw) return false;
  const digest = await sha256Hex(raw);
  return digest === DEV_PASS_SHA256;
}

arena.setTheme(state.theme);

const camPos = new THREE.Vector3(0, 10, 20);
const camLook = new THREE.Vector3(0, 2, 0);
const MENU_ORBIT_RADIUS = 8.4;
const MENU_PITCH_DEFAULT = 0.255;
const MENU_PITCH_MIN = 0.04;
const MENU_PITCH_MAX = 0.72;
const MENU_AUTO_SPIN_SPEED = 0.28;
const MENU_AUTO_RESUME_DELAY = 2.5;

let menuOrbitAngle = 0.55;
let menuOrbitPitch = MENU_PITCH_DEFAULT;
let menuOrbitYawVel = 0;
let menuOrbitPitchVel = 0;
let menuAutoSpinDelay = 0;
let menuAutoSpinBlend = 1;
let menuBobPhase = 0;
const menuDrag = {
  active: false,
  pointerId: null,
  lastX: 0,
  lastY: 0,
  lastTime: 0,
};
let podiumOrbitAngle = 0;
let podiumConfettiTimer = 0;
let fpsEstimate = 60;
let lastFrameTime = performance.now();
let lastStartedMpMatchId = 0;
let honkCooldown = 0;

// Player kart (reused in live Garage & Lobby preview)
const playerKart = new Kart(
  'player',
  state.playerConfig.nickname,
  normalizeLoadout(state.playerConfig, state.playerConfig.colorId, state.playerConfig.hatId),
  state.playerConfig.hatId,
  true,
  scene,
  arena.shadowTex
);
playerKart.level = computeLevelFromXp(state.playerConfig.xp).level;
state.playerKart = playerKart;
state.karts = [playerKart];

// Separate maps for synced multiplayer entities
const remoteHumanKarts = new Map(); // uid -> Kart
const remoteBotKarts = new Map();   // botId -> Kart (non-host clients only)

function placeMenuShowcaseKart() {
  arena.setLayoutMode('arena');
  arena.setCenterBoxVisible(false);
  arena.setGarageTurntableVisible(true);
  ctf.setActive(false);
  race.setActive(false);
  playerKart.isShowcasePreview = true;
  playerKart.clearCombatEffects();
  playerKart.setTeam(null);
  playerKart.setLoadout(normalizeLoadout(state.playerConfig, state.playerConfig.colorId, state.playerConfig.hatId));
  playerKart.x = 0;
  playerKart.y = 3.46;
  playerKart.z = 0;
  playerKart.heading = 0.3;
  playerKart.shieldMesh.visible = false;
  playerKart.root.visible = true;
  playerKart.updateVisuals(0.016, 0, 3.46);
}
placeMenuShowcaseKart();

function removeAllNonPlayerKarts() {
  for (let i = state.karts.length - 1; i >= 0; i--) {
    const k = state.karts[i];
    if (k.isPlayer) continue;
    scene.remove(k.root);
    scene.remove(k.shadowMesh);
    state.karts.splice(i, 1);
  }
  remoteHumanKarts.clear();
  remoteBotKarts.clear();
}

function addBotKarts(targetCount) {
  const usedNames = new Set(state.karts.map((k) => k.name.toUpperCase()));
  const usedPrimaryIds = new Set(
    state.karts.map((k) => k.loadout?.kart?.primaryColor).filter(Boolean)
  );
  const shuffledNames = [...BOT_NAMES].sort(() => Math.random() - 0.5);

  for (let i = 0; i < targetCount; i++) {
    let name = shuffledNames[i % shuffledNames.length];
    if (usedNames.has(name)) name = `BOT ${i + 1}`;
    usedNames.add(name);
    const botLoadout = createRandomBotLoadout(i, usedPrimaryIds);
    const bot = new Kart(`bot-${i}`, name, botLoadout, botLoadout.character.hat, false, scene, arena.shadowTex);
    bot.level = 1 + (i % 6);
    state.karts.push(bot);
    ai.assignBrain(bot, i);
  }
}

function rebuildSoloBots() {
  removeAllNonPlayerKarts();
  // Always spawn the exact selected AI Opponent count (2, 4, or 6) across FFA, CTF, and Racing
  addBotKarts(normalizeBotCount(state.botCount));
}

function syncRemoteHumanKarts(playersMap) {
  if (!state.mp.inRoom) return;
  const activeIds = new Set();

  for (const [uid, pData] of Object.entries(playersMap || {})) {
    if (uid === mp.myId) continue;
    activeIds.add(uid);

    const remoteLoadout = normalizeLoadout(pData, pData.colorId, pData.hatId);
    const remoteSig = getLoadoutSignature(remoteLoadout);
    let kart = remoteHumanKarts.get(uid);
    if (!kart) {
      kart = new Kart(uid, pData.name || 'RIVAL', remoteLoadout, remoteLoadout.character.hat, false, scene, arena.shadowTex);
      kart.isRemote = true;
      kart.level = pData.level || 1;
      kart.resetForMatch({ x: pData.x || 0, y: pData.y || 0, z: pData.z || 36, heading: pData.heading || 0 });
      remoteHumanKarts.set(uid, kart);
      state.karts.push(kart);
    } else {
      kart.name = pData.name || kart.name;
      if (kart.loadoutSig !== remoteSig) {
        kart.setLoadout(remoteLoadout);
      }
      kart.level = pData.level || 1;
    }
    if (state.gameMode === 'ctf' && pData.team) {
      if (kart.team !== pData.team) kart.setTeam(pData.team);
    } else if (state.gameMode !== 'ctf' && kart.team) {
      kart.setTeam(null);
    }
    kart.setNetTarget(pData);
  }

  // Cleanly remove disconnected players (ghost kart prevention + drop carried flag!)
  for (const [uid, kart] of remoteHumanKarts.entries()) {
    if (!activeIds.has(uid)) {
      ctf.onCarrierDisconnected(uid, arena, particles, ctfCallbacks);
      scene.remove(kart.root);
      scene.remove(kart.shadowMesh);
      const idx = state.karts.indexOf(kart);
      if (idx >= 0) state.karts.splice(idx, 1);
      remoteHumanKarts.delete(uid);
    }
  }
}

function syncRemoteBots(botsMap) {
  if (!state.mp.inRoom || mp.isHost) return;
  const activeIds = new Set();

  for (const [botId, bData] of Object.entries(botsMap || {})) {
    activeIds.add(botId);
    const botLoadout = normalizeLoadout(bData, null, bData.hatId);
    const botSig = getLoadoutSignature(botLoadout);
    let kart = remoteBotKarts.get(botId);
    if (!kart) {
      kart = new Kart(botId, bData.name || 'BOT', botLoadout, botLoadout.character.hat, false, scene, arena.shadowTex);
      if (!bData.kart && bData.colorHex) kart.setLoadout(botLoadout, bData.colorHex);
      kart.isRemote = true;
      kart.level = bData.level || 1;
      kart.resetForMatch({ x: bData.x || 0, y: bData.y || 0, z: bData.z || 0, heading: bData.heading || 0 });
      remoteBotKarts.set(botId, kart);
      state.karts.push(kart);
    } else if (kart.loadoutSig !== botSig) {
      kart.setLoadout(botLoadout, !bData.kart && bData.colorHex ? bData.colorHex : null);
    }
    if (state.gameMode === 'ctf' && bData.team && kart.team !== bData.team) {
      kart.setTeam(bData.team);
    }
    kart.setNetTarget(bData);
  }

  for (const [botId, kart] of remoteBotKarts.entries()) {
    if (!activeIds.has(botId)) {
      scene.remove(kart.root);
      scene.remove(kart.shadowMesh);
      const idx = state.karts.indexOf(kart);
      if (idx >= 0) state.karts.splice(idx, 1);
      remoteBotKarts.delete(botId);
    }
  }
}

function getSafeSpawnPoint(excludeKart) {
  const pool =
    state.gameMode === 'ctf' && excludeKart?.team && arena.ctfSpawns?.[excludeKart.team]
      ? arena.ctfSpawns[excludeKart.team]
      : arena.spawns;
  let best = pool[0];
  let bestMinDist = -1;
  for (const sp of pool) {
    let minD = Infinity;
    for (const k of state.karts) {
      if (k === excludeKart || !k.alive) continue;
      const d = Math.hypot(k.x - sp.x, k.z - sp.z);
      if (d < minD) minD = d;
    }
    if (minD > bestMinDist) {
      bestMinDist = minD;
      best = sp;
    }
  }
  return best;
}

const ctfCallbacks = {
  onFlagEvent(ev) {
    const fName = ev.flagTeam === 'red' ? 'RED FLAG' : 'BLUE FLAG';
    const fColor = ev.flagTeam === 'red' ? '#ff495c' : '#38bdf8';
    if (ev.type === 'stolen') {
      broadcastKillFeedEntry(ev.actorName, ev.actorColor, fName, fColor, 'STOLE');
      if (ev.isPlayer) {
        showBanner(state, 'FLAG STOLEN!', 'BRING IT BACK TO YOUR BASE!', '#ffe033', 1.7);
      } else if (ev.flagTeam === playerKart.team) {
        showBanner(state, 'YOUR FLAG TAKEN!', `STOP ${ev.actorName}!`, '#ff495c', 1.6);
      }
    } else if (ev.type === 'dropped') {
      broadcastKillFeedEntry(ev.actorName, ev.actorColor, fName, fColor, 'DROPPED');
      showBanner(state, `${fName} DROPPED!`, ev.flagTeam === playerKart.team ? 'TOUCH TO RETURN!' : 'GRAB IT!', '#ffca28', 1.35);
    } else if (ev.type === 'returned') {
      broadcastKillFeedEntry(ev.actorName, ev.actorColor, fName, fColor, 'RETURNED');
      if (ev.isPlayer || ev.flagTeam === playerKart.team) {
        showBanner(state, `${fName} RETURNED!`, 'SAFE AT BASE', '#22e564', 1.3);
      }
    } else if (ev.type === 'captured') {
      const tLabel = ev.scoringTeam === 'red' ? 'RED TEAM' : 'BLUE TEAM';
      const tCol = ev.scoringTeam === 'red' ? '#ff495c' : '#38bdf8';
      broadcastKillFeedEntry(ev.actorName, ev.actorColor, tLabel, tCol, 'SCORE!');
      showBanner(state, `${tLabel} SCORES!`, `${ev.scores.red} – ${ev.scores.blue}`, tCol, 2.0);
    }
    if (state.mp.inRoom && mp.isHost) {
      mp.publishCtfState(ctf.serialize(), true);
    }
  },
  onOwnFlagMissingNotice() {
    showBanner(state, 'RETURN YOUR FLAG!', 'YOUR FLAG MUST BE AT BASE TO SCORE', '#ffca28', 1.8);
  },
  onMatchWin(winnerTeam) {
    state.ctfWinner = winnerTeam;
    state.ctfFinalScores = { ...ctf.scores };
    finishMatch(true);
  },
};

function broadcastKillFeedEntry(killerName, killerColor, victimName, victimColor, weaponShort) {
  pushKillFeed(state, killerName, killerColor, victimName, victimColor, weaponShort);
  if (state.mp.inRoom) {
    mp.publishKillFeed({ killerName, killerColor, victimName, victimColor, weaponShort });
  }
}

const combatCallbacks = {
  onBoxCollect(kart, box) {
    const sorted = getSortedStandings(state.karts);
    const rankIdx = Math.max(0, sorted.indexOf(kart));
    weapons.startRoulette(kart, rankIdx, state.karts.length);
    if (state.mp.inRoom && box) {
      mp.publishBoxCollected(box.id, Date.now() + ITEM_BOX_RESPAWN * 1000);
    }
  },
  onRemoteDamage(targetKart, attackerKart, amount, knockVec, weaponShort) {
    if (!state.mp.inRoom || !targetKart) return;
    if (attackerKart && attackerKart.isPlayer) {
      state.hitmarkerTimer = 0.16;
      state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.16);
      audio.playHit(true);
    }
    particles.spawnHitSparks(targetKart.x, targetKart.y + 1.2, targetKart.z, 0xffdd33);
    mp.publishDamage({
      targetId: targetKart.id,
      attackerId: attackerKart ? attackerKart.id : '',
      amount: Math.round(amount),
      kx: Math.round((knockVec?.x || 0) * 10) / 10,
      ky: Math.round((knockVec?.y || 0) * 10) / 10,
      kz: Math.round((knockVec?.z || 0) * 10) / 10,
      weaponShort: weaponShort || 'HIT',
    });
  },
  onHit(victim, attacker) {
    if (victim.isPlayer) {
      state.damageVignette = Math.min(1, state.damageVignette + 0.7);
      state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.45);
      audio.playHit(false);
    }
    if (attacker && attacker.isPlayer && victim !== attacker) {
      state.hitmarkerTimer = 0.16;
      state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.18);
      audio.playHit(true);
    }
  },
  onKO(victim, attacker) {
    // Drop carried flag right where carrier exploded!
    if (ctf.active && (!state.mp.inRoom || mp.isHost)) {
      ctf.onKartKO(victim, arena, particles, ctfCallbacks);
    }
    particles.spawnExplosion(victim.x, victim.y + 1.0, victim.z, new THREE.Color(victim.colorHex).getHex(), true);
    const dist = Math.hypot(victim.x - playerKart.x, victim.z - playerKart.z);
    audio.playExplosion(Math.max(0.25, 1 - dist / 80));

    if (victim.isPlayer) {
      state.damageVignette = 1;
      state.shakeTrauma = 1;
    }

    const credit = attacker && attacker !== victim ? attacker : victim.lastAttacker;
    if (credit && credit !== victim) {
      if (!credit.isRemote) {
        credit.kills += 1;
        credit.streak += 1;
        credit.bestStreak = Math.max(credit.bestStreak, credit.streak);
        credit.score += 100 + Math.max(0, credit.streak - 1) * 25;
      }

      const wLabel = credit.weaponId && WEAPONS[credit.weaponId] ? WEAPONS[credit.weaponId].shortName : 'KO';
      broadcastKillFeedEntry(credit.name, credit.colorHex, victim.name, victim.colorHex, wLabel);

      if (credit.isPlayer) {
        state.hitmarkerTimer = 0.28;
        state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.4);
        const streakMsg = STREAK_LABELS[credit.streak];
        if (streakMsg) showBanner(state, streakMsg, `${credit.streak} KO STREAK`, '#ffe033', 1.7);
        else showBanner(state, 'KNOCKOUT!', victim.name, '#ffca28', 1.15);
      }
    } else {
      broadcastKillFeedEntry('ARENA', '#94a3b8', victim.name, victim.colorHex, 'BOOM');
    }
  },
  get respawnDelay() {
    return race.active ? RACE_RESPAWN_DELAY : undefined;
  },
  onRespawnRequest(kart) {
    const sp = race.active ? race.getRespawnPoint(kart) : getSafeSpawnPoint(kart);
    kart.respawn(sp);
    particles.spawnRing(sp.x, sp.y + 0.25, sp.z, 0.5, 4.2, 0.45, 0x38f9ff);
  },
  onShake(amount) {
    state.shakeTrauma = Math.min(1, state.shakeTrauma + amount);
  },
};

// Multiplayer Manager wired to RTDB callbacks
const mp = new MultiplayerManager(state, {
  onMetaUpdate(meta) {
    if (!meta) return;
    const nextTheme = normalizeThemeId(meta.theme);
    if (nextTheme !== state.theme) {
      state.theme = nextTheme;
      arena.setTheme(nextTheme);
      if (state.phase === 'lobby' || state.phase === 'podium') {
        arena.setCenterBoxVisible(false);
      }
    }
    const nextMode = normalizeGameMode(meta.gameMode);
    if (nextMode !== state.gameMode) {
      state.gameMode = nextMode;
    }
    if (state.phase === 'lobby') {
      ui.updateLobbyUI(meta, mp.players, mp.isHost);
    }
    if (meta.status === 'countdown' && meta.matchId && meta.matchId !== lastStartedMpMatchId) {
      lastStartedMpMatchId = meta.matchId;
      beginMultiplayerMatch(meta);
    } else if (meta.status === 'playing' && !mp.isHost && typeof meta.matchTime === 'number') {
      state.matchTime = meta.matchTime;
    } else if (meta.status === 'podium' && state.phase === 'playing') {
      finishMatch(false);
    }
  },
  onPlayersUpdate(players) {
    if (state.phase === 'lobby') {
      ui.updateLobbyUI(mp.meta, players, mp.isHost);
    } else if (state.phase === 'countdown' || state.phase === 'playing' || state.phase === 'paused') {
      syncRemoteHumanKarts(players);
    }
  },
  onBotsUpdate(bots) {
    if (state.phase === 'countdown' || state.phase === 'playing' || state.phase === 'paused') {
      syncRemoteBots(bots);
    }
  },
  onBoxesUpdate(boxesMap) {
    if (!boxesMap) return;
    const now = Date.now();
    for (const [idStr, bState] of Object.entries(boxesMap)) {
      const box = arena.itemBoxes[Number(idStr)];
      if (!box || !bState) continue;
      const remaining = ((bState.respawnAt || 0) - now) / 1000;
      if (remaining > 0 && box.active) {
        box.active = false;
        box.respawnTimer = remaining;
        box.mesh.visible = false;
        particles.spawnBoxShatter(box.x, box.y + 1.55, box.z);
      }
    }
  },
  onCtfUpdate(ctfData) {
    if (!ctf.active || mp.isHost) return;
    ctf.applyRemoteState(ctfData, state.karts);
  },
  onRaceUpdate(raceData) {
    if (!race.active || mp.isHost) return;
    race.applyRemoteMeta(raceData);
  },
  onFireEvent(ev) {
    if (state.phase !== 'playing') return;
    const shooter = state.karts.find((k) => k.id === ev.shooterId);
    if (!shooter) return;
    const target = ev.targetId ? state.karts.find((k) => k.id === ev.targetId) : null;
    weapons.spawnVisualFire(shooter, ev.weaponId, ev.x, ev.y, ev.z, ev.heading, target, arena, particles, audio);
  },
  onDamageEvent(ev) {
    if (state.phase !== 'playing') return;
    const victim = state.karts.find((k) => k.id === ev.targetId);
    if (!victim || victim.isRemote) return;
    const attacker = state.karts.find((k) => k.id === ev.attackerId) || null;
    victim.takeDamage(
      ev.amount || 10,
      attacker,
      { x: ev.kx || 0, y: ev.ky || 0, z: ev.kz || 0 },
      combatCallbacks
    );
  },
  onKillFeedEvent(ev) {
    if (!ev) return;
    // Avoid duplicating our own locally pushed kill feed entry
    const top = state.killFeed[0];
    if (top && top.killer === ev.killerName && top.victim === ev.victimName && top.age < 0.6) return;
    pushKillFeed(state, ev.killerName, ev.killerColor, ev.victimName, ev.victimColor, ev.weaponShort);
  },
  onRoomClosed() {
    ui.setMpStatus('Room was closed.', true);
    returnToMenu();
  },
});

function beginCommonMatchStart() {
  document.activeElement?.blur?.();
  input.clearInputs();
  const isRace = state.gameMode === 'race';
  state.matchId += 1;
  state.matchTime = MATCH_DURATION;
  state.countdownTime = isRace ? RACE_COUNTDOWN_DURATION : COUNTDOWN_DURATION;
  state.lastCountdownInt = 3;
  state.raceFinishWaitTimer = 0;
  state.killFeed = [];
  state.banner = null;
  state.lastMatchReward = null;
  state.ctfWinner = null;
  state.ctfFinalScores = null;
  state.hitmarkerTimer = 0;
  state.damageVignette = 0;
  state.shakeTrauma = 0;

  playerKart.name = (state.playerConfig.nickname || 'PLAYER').trim() || 'PLAYER';
  playerKart.level = computeLevelFromXp(state.playerConfig.xp).level;
  playerKart.setTeam(null);
  playerKart.setLoadout(normalizeLoadout(state.playerConfig, state.playerConfig.colorId, state.playerConfig.hatId));

  arena.setLayoutMode(isRace ? 'race' : 'arena');
  arena.resetDynamicObjects();
  arena.setGarageTurntableVisible(false);
  if (!isRace) arena.setCenterBoxVisible(true);
  ctf.setActive(state.gameMode === 'ctf');
  race.setActive(isRace);
  if (isRace) arena.raceTrack.setCountdownLightStage(3);
  weapons.clearAll();
  particles.clear();
  audio.ensureTrackPlaying(true);
}

function startSoloMatch() {
  audio.unlock();
  audio.playUiClick();
  state.devSandbox = false;
  state.mode = 'solo';
  state.gameMode = normalizeGameMode(state.playerConfig.gameMode);
  playerKart.id = 'player';

  beginCommonMatchStart();
  rebuildSoloBots();
  ai.reset();

  if (state.gameMode === 'race') {
    const grid = arena.raceTrack.data.gridSpawns;
    state.karts.forEach((k, idx) => {
      k.setTeam(null);
      k.resetForMatch(grid[idx % grid.length]);
    });
    race.reset(state.karts);
  } else if (state.gameMode === 'ctf') {
    let redIdx = 0, blueIdx = 0;
    state.karts.forEach((k, idx) => {
      const team = idx % 2 === 0 ? 'red' : 'blue';
      k.setTeam(team);
      const spList = arena.ctfSpawns[team];
      const sp = team === 'red' ? spList[redIdx++ % spList.length] : spList[blueIdx++ % spList.length];
      k.resetForMatch(sp);
    });
  } else {
    const shuffledSpawns = [...arena.spawns].sort(() => Math.random() - 0.5);
    state.karts.forEach((k, idx) => {
      k.setTeam(null);
      k.resetForMatch(shuffledSpawns[idx % shuffledSpawns.length]);
    });
  }

  snapCameraBehindPlayer();
  state.phase = 'countdown';
  syncSoundtrack();
  ui.setPhase('countdown');
  input.updateTouchVisibility(true);
  document.body.classList.toggle('touch-active', input.isTouchDevice || input.forceTouchUI);
  const sub = state.gameMode === 'race'
    ? `${RACE_LAPS}-LAP GRAND PRIX · GET READY!`
    : state.gameMode === 'ctf'
      ? (playerKart.team === 'red' ? 'RED TEAM · CAPTURE BLUE FLAG' : 'BLUE TEAM · CAPTURE RED FLAG')
      : 'GET READY';
  const bannerCol = state.gameMode === 'race' ? '#ff3855' : state.gameMode === 'ctf' ? '#ff495c' : '#ffca28';
  showBanner(state, '3', sub, bannerCol, 0.95);
  audio.playCountdown(false);
}

function beginMultiplayerMatch(meta) {
  audio.unlock();
  state.devSandbox = false;
  state.mode = 'multiplayer';
  state.gameMode = normalizeGameMode(meta.gameMode);
  playerKart.id = mp.myId;

  beginCommonMatchStart();
  removeAllNonPlayerKarts();

  const ids = Object.keys(mp.players).sort();
  const myIdx = Math.max(0, ids.indexOf(mp.myId));
  const myTeam = state.gameMode === 'ctf' ? (mp.players[mp.myId]?.team || (myIdx % 2 === 0 ? 'red' : 'blue')) : null;
  playerKart.setTeam(myTeam);

  if (state.gameMode === 'race') {
    const grid = arena.raceTrack.data.gridSpawns;
    playerKart.resetForMatch(grid[myIdx % grid.length]);
  } else if (state.gameMode === 'ctf') {
    const myTeamOrder = ids.filter((id, i) => (mp.players[id]?.team || (i % 2 === 0 ? 'red' : 'blue')) === myTeam).indexOf(mp.myId);
    const spList = arena.ctfSpawns[myTeam];
    playerKart.resetForMatch(spList[Math.max(0, myTeamOrder) % spList.length]);
  } else {
    playerKart.resetForMatch(arena.spawns[myIdx % arena.spawns.length]);
  }

  syncRemoteHumanKarts(mp.players);

  // Host spawns AI bots to fill empty slots (balanced evenly in CTF, or staggered on grid in Racing!)
  if (mp.isHost && meta.fillBots) {
    const targetTotal = state.gameMode === 'ctf' ? 8 : 7;
    const needed = Math.max(0, targetTotal - ids.length);
    addBotKarts(needed);
    ai.reset();
    let redCount = state.karts.filter((k) => k.team === 'red').length;
    let blueCount = state.karts.filter((k) => k.team === 'blue').length;
    let botSpawnCursor = ids.length;
    for (const k of state.karts) {
      if (k.isPlayer || k.isRemote) continue;
      if (state.gameMode === 'race') {
        k.setTeam(null);
        const grid = arena.raceTrack.data.gridSpawns;
        k.resetForMatch(grid[botSpawnCursor % grid.length]);
        botSpawnCursor += 1;
      } else if (state.gameMode === 'ctf') {
        const t = redCount <= blueCount ? 'red' : 'blue';
        k.setTeam(t);
        const spList = arena.ctfSpawns[t];
        k.resetForMatch(spList[(t === 'red' ? redCount++ : blueCount++) % spList.length]);
      } else {
        k.setTeam(null);
        k.resetForMatch(arena.spawns[botSpawnCursor % arena.spawns.length]);
        botSpawnCursor += 1;
      }
    }
    if (state.gameMode === 'ctf') {
      mp.publishCtfState(ctf.serialize(), true);
    }
  } else if (!mp.isHost) {
    syncRemoteBots(mp.bots);
  }

  if (state.gameMode === 'race') {
    race.reset(state.karts);
    if (mp.isHost) mp.publishRaceState(race.serialize(), true);
  }

  snapCameraBehindPlayer();
  state.phase = 'countdown';
  syncSoundtrack();
  ui.setPhase('countdown');
  input.updateTouchVisibility(true);
  document.body.classList.toggle('touch-active', input.isTouchDevice || input.forceTouchUI);
  const sub = state.gameMode === 'race'
    ? `ROOM ${mp.roomCode} · ${RACE_LAPS}-LAP RACE`
    : state.gameMode === 'ctf'
      ? `ROOM ${mp.roomCode} · ${playerKart.team?.toUpperCase()} TEAM`
      : `ROOM ${mp.roomCode}`;
  showBanner(state, '3', sub, state.gameMode === 'race' ? '#ff3855' : '#38f9ff', 0.95);
  audio.playCountdown(false);
}

async function startDevSandbox() {
  document.activeElement?.blur?.();
  input.clearInputs();
  audio.unlock();
  audio.playUiClick();
  ui.closeAllPopups();
  if (state.mp.inRoom) {
    await mp.leaveRoom(true);
  }
  state.devSandbox = true;
  state.mode = 'solo';
  state.gameMode = 'ffa';
  state.matchTime = MATCH_DURATION;
  state.killFeed = [];
  state.banner = null;
  state.lastMatchReward = null;
  state.ctfWinner = null;
  state.ctfFinalScores = null;
  state.hitmarkerTimer = 0;
  state.damageVignette = 0;
  state.shakeTrauma = 0;

  playerKart.id = 'player';
  playerKart.name = (state.playerConfig.nickname || 'PLAYER').trim() || 'PLAYER';
  playerKart.level = computeLevelFromXp(state.playerConfig.xp).level;
  playerKart.setTeam(null);
  playerKart.setLoadout(normalizeLoadout(state.playerConfig, state.playerConfig.colorId, state.playerConfig.hatId));

  // Switch arena temporarily to Neon Rooftop + empty Sandbox layout without altering saved playerConfig.theme
  arena.setTheme('neon');
  arena.setLayoutMode('sandbox');
  arena.setGarageTurntableVisible(false);
  arena.hidePodium();
  ctf.setActive(false);
  race.setActive(false);
  weapons.clearAll();
  particles.clear();
  audio.ensureTrackPlaying(true);

  // Zero AI opponents (overrides Play tab bot count completely)
  removeAllNonPlayerKarts();
  playerKart.resetForMatch({ x: 0, y: 0, z: 18, heading: Math.PI });

  snapCameraBehindPlayer();
  state.phase = 'playing';
  ui.setPhase('playing');
  input.updateTouchVisibility(true);
  document.body.classList.toggle('touch-active', input.isTouchDevice || input.forceTouchUI);
  showBanner(state, 'NEON SANDBOX', 'DEV FREE-ROAM · 0 BOTS · NO OBSTACLES', '#00f0ff', 1.9);
  ui.updateHUD(arena, camera, weapons, 0.016, null, null);
}

function snapCameraBehindPlayer() {
  cancelMenuOrbitDrag();
  canvas.classList.remove('orbit-ready');
  const fx = Math.sin(playerKart.heading);
  const fz = Math.cos(playerKart.heading);
  camPos.set(playerKart.x - fx * 11, playerKart.y + 5.8, playerKart.z - fz * 11);
  camLook.set(playerKart.x + fx * 6, playerKart.y + 1.5, playerKart.z + fz * 6);
  camera.fov = 62;
  camera.updateProjectionMatrix();
}

function finishMatch(broadcast = true) {
  if (state.devSandbox || state.phase === 'podium') return;
  state.phase = 'podium';
  state.matchTime = 0;
  input.updateTouchVisibility(false);
  audio.updateEngine(0, false, false, 0, false);
  audio.playMatchEnd();

  if (state.mp.inRoom && mp.isHost && broadcast) {
    if (ctf.active) mp.publishCtfState(ctf.serialize(), true);
    if (race.active) mp.publishRaceState(race.serialize(), true);
    mp.publishMatchTimer(0, 'podium', true);
  }

  if (state.gameMode === 'ctf' && !state.ctfWinner) {
    state.ctfWinner = ctf.getWinner(state.karts);
    state.ctfFinalScores = { ...ctf.scores };
  }

  // Record XP, Level, Blitz Coins, Wins, Total KOs, Total Matches & Cloud Save!
  const sorted = state.gameMode === 'race' && race.active
    ? race.getStandings(state.karts)
    : getSortedStandings(state.karts);
  const rank = Math.max(1, sorted.findIndex((k) => k.isPlayer) + 1);
  const effectiveRank =
    state.gameMode === 'ctf'
      ? (state.ctfWinner === playerKart.team ? 1 : 2)
      : rank;
  state.lastMatchReward = recordMatchResults(state, {
    kills: playerKart.kills,
    captures: playerKart.captures || 0,
    rank: effectiveRank,
  });
  playerKart.level = state.playerConfig.level;
  auth.saveProfileNow(state.playerConfig);

  weapons.clearAll();
  ctf.setActive(false);
  arena.setGarageTurntableVisible(false);
  if (arena.layoutMode !== 'race') arena.setCenterBoxVisible(false);
  arena.showPodium(sorted.slice(0, 3));
  podiumOrbitAngle = 0.25;
  podiumConfettiTimer = 0;
  ui.activeRace = state.gameMode === 'race' ? race : null;
  ui.setPhase('podium');
  ui.updateAccountUI();
  const pc = arena.podiumCenter || { x: 0, y: 3.2, z: 0 };
  particles.spawnConfetti(pc.x, pc.y + 4.3, pc.z, 26);
}

async function returnToMenu() {
  audio.playUiClick();
  if (state.mp.inRoom) {
    await mp.leaveRoom(true);
  }
  const wasSandbox = state.devSandbox;
  state.devSandbox = false;
  state.phase = 'menu';
  state.mode = 'solo';
  playerKart.id = 'player';
  audio.updateEngine(0, false, false, 0, false);
  input.updateTouchVisibility(false);
  document.body.classList.remove('touch-active');
  weapons.clearAll();
  particles.clear();
  playerKart.clearCombatEffects();
  arena.hidePodium();
  removeAllNonPlayerKarts();
  if (wasSandbox) {
    state.theme = normalizeThemeId(state.playerConfig.theme);
    arena.setTheme(state.theme);
  }
  placeMenuShowcaseKart();
  ui.setPhase('menu');
}

function togglePause() {
  if (state.phase === 'playing') {
    state.phase = 'paused';
    input.clearInputs();
    audio.updateEngine(0, false, false, 0, false);
    input.updateTouchVisibility(false);
    ui.setPhase('paused');
  } else if (state.phase === 'paused') {
    document.activeElement?.blur?.();
    input.clearInputs();
    state.phase = 'playing';
    input.updateTouchVisibility(true);
    ui.setPhase('playing');
  }
}

function persistActiveProfile(syncCloudNow = false) {
  const isGoogle = state.auth.mode === 'google';
  savePlayerConfig(state.playerConfig, isGoogle);
  if (isGoogle) {
    if (syncCloudNow) auth.saveProfileNow(state.playerConfig);
    else auth.saveProfile(state.playerConfig);
  }
}

function applyProfileToLiveGarage(nextProfile, bounce = false) {
  Object.assign(state.playerConfig, nextProfile);
  enforceUnlockedLoadout(state.playerConfig);
  playerKart.name = (state.playerConfig.nickname || 'PLAYER').trim() || 'PLAYER';
  playerKart.level = computeLevelFromXp(state.playerConfig.xp).level;
  playerKart.setLoadout(normalizeLoadout(state.playerConfig, state.playerConfig.colorId, state.playerConfig.hatId));
  if (bounce && (state.phase === 'menu' || state.phase === 'lobby')) {
    playerKart.triggerGarageBounce();
  }
  ui.updateAccountUI();
  ui.syncCustomizationUI();
  ui.syncSettingsUI();
  ui.updateCoinsUI();
}

function resetLiveStateToGuest() {
  devSessionUnlocked = false;
  state.auth.mode = 'guest';
  state.auth.uid = null;
  state.auth.email = null;
  state.auth.displayName = null;
  state.auth.photoURL = null;
  state.auth.syncing = false;
  mp.setMyIdentity(null);
  ui.closeAllPopups();
  const guestProfile = loadGuestConfig(state.playerConfig);
  applyProfileToLiveGarage(guestProfile, true);
}

function toggleMute() {
  audio.unlock();
  state.playerConfig.muted = !state.playerConfig.muted;
  audio.setMuted(state.playerConfig.muted);
  if (!state.playerConfig.muted) {
    syncSoundtrack();
    audio.ensureTrackPlaying(false);
    audio.playUiClick();
  }
  persistActiveProfile(false);
  ui.syncMuteButtons(state.playerConfig.muted);
}

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

async function toggleFullscreen() {
  audio.unlock();
  audio.playUiClick();
  const docEl = document.documentElement;
  try {
    if (!isFullscreenActive()) {
      const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      if (!req) {
        ui.showToast('iOS / iPadOS Safari: Tap Share → Add to Home Screen for Fullscreen');
        return;
      }
      const res = req.call(docEl);
      if (res && typeof res.then === 'function') await res;
      try {
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape');
        }
      } catch {
        // Orientation lock is optional and restricted on desktop / iOS Safari
      }
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        const res = exit.call(document);
        if (res && typeof res.then === 'function') await res;
      }
    }
  } catch {
    ui.showToast('Fullscreen blocked — Add to Home Screen on iOS/iPadOS for edge-to-edge mode');
  } finally {
    ui.syncFullscreenButtons(isFullscreenActive());
    setTimeout(handleResize, 120);
  }
}

const input = new InputManager({
  isGameplayActive: () => state.phase === 'playing' || state.phase === 'countdown',
  onFirstInteraction: () => audio.unlock(),
  onPauseToggle: () => togglePause(),
  onMuteToggle: () => toggleMute(),
  onScoreboardHold: (show) => ui.setTabScoreboard(show),
});
input.setForceTouchUI(state.playerConfig.forceTouchUI);

const ui = new UIController(state, {
  onUiTabClick() {
    audio.unlock();
    audio.playUiClick();
  },
  onConfigChange(cfg, changeGroup = '') {
    persistActiveProfile(false);
    state.botCount = cfg.botCount;
    const nextLoadout = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
    const nextSig = getLoadoutSignature(nextLoadout);
    const appearanceChanged = playerKart.loadoutSig !== nextSig;
    playerKart.name = (cfg.nickname || 'PLAYER').trim() || 'PLAYER';
    playerKart.setLoadout(nextLoadout);
    if (appearanceChanged && (state.phase === 'menu' || state.phase === 'lobby')) {
      playerKart.triggerGarageBounce();
      const sparkCol = changeGroup === 'trail' ? playerKart.getBoostFlameColor() : getColorById(nextLoadout.kart.primaryColor).num;
      particles.spawnHitSparks(playerKart.x, playerKart.y + 1.5, playerKart.z, sparkCol);
      if (changeGroup === 'trail') {
        const fx = Math.sin(playerKart.heading);
        const fz = Math.cos(playerKart.heading);
        for (let b = 0; b < 8; b++) {
          particles.spawnBoostFlames(playerKart.x - fx * 1.75, playerKart.y + 1.2, playerKart.z - fz * 1.75, fx, fz, playerKart.getBoostFlameColor());
        }
      }
    }
    if (state.mp.inRoom) mp.updateMyProfile(cfg);
    audio.unlock();
    audio.playUiClick();
  },
  onThemeChange(themeId) {
    state.theme = themeId;
    state.playerConfig.theme = themeId;
    persistActiveProfile(false);
    arena.setTheme(themeId);
    if (state.phase === 'menu' || state.phase === 'lobby' || state.phase === 'podium') {
      arena.setCenterBoxVisible(false);
    }
    audio.unlock();
    audio.playUiClick();
  },
  onLobbyThemeChange(themeId) {
    mp.setRoomTheme(themeId);
  },
  onGameModeChange(gameMode) {
    state.gameMode = normalizeGameMode(gameMode);
    state.playerConfig.gameMode = state.gameMode;
    persistActiveProfile(false);
    audio.unlock();
    audio.playUiClick();
  },
  onLobbyGameModeChange(gameMode) {
    mp.setRoomGameMode(gameMode);
  },
  onLobbyFillBotsChange(fill) {
    mp.setFillBots(fill);
  },
  async onLobbyStart() {
    if (!mp.isHost) return;
    audio.unlock();
    audio.playUiClick();
    await mp.startRoomMatch();
  },
  async onLobbyLeave() {
    await returnToMenu();
  },
  async onGoogleSignIn() {
    audio.unlock();
    ui.setAuthStatus('Opening Google Sign-In...', false);
    const res = await auth.signInWithGoogle();
    if (!res.ok) {
      ui.setAuthStatus(res.message, res.reason !== 'not_configured');
    } else {
      ui.setAuthStatus('', false);
    }
  },
  async onSignOut() {
    audio.unlock();
    audio.playUiClick();
    await auth.signOut();
    resetLiveStateToGuest();
    ui.setAuthStatus('Signed out — switched to Guest profile.', false);
    setTimeout(() => ui.setAuthStatus('', false), 2600);
  },
  async onCreateRoom(fillBots) {
    audio.unlock();
    ui.setMpStatus('Creating room...', false);
    const res = await mp.createRoom({
      playerConfig: state.playerConfig,
      theme: state.theme,
      gameMode: state.gameMode,
      fillBots,
    });
    if (!res.ok) {
      ui.setMpStatus(res.message, res.reason !== 'not_configured');
      return;
    }
    ui.setMpStatus('', false);
    state.phase = 'lobby';
    placeMenuShowcaseKart();
    ui.updateLobbyUI(mp.meta, mp.players, mp.isHost);
    ui.setPhase('lobby');
  },
  async onJoinRoom(code) {
    audio.unlock();
    ui.setMpStatus(`Joining room ${String(code).toUpperCase()}...`, false);
    const res = await mp.joinRoom(code, state.playerConfig);
    if (!res.ok) {
      ui.setMpStatus(res.message, res.reason !== 'not_configured');
      return;
    }
    ui.setMpStatus('', false);
    state.phase = 'lobby';
    placeMenuShowcaseKart();
    ui.updateLobbyUI(mp.meta, mp.players, mp.isHost);
    ui.setPhase('lobby');
  },
  onForceTouchToggle(enabled) {
    persistActiveProfile(false);
    input.setForceTouchUI(enabled);
    document.body.classList.toggle('touch-active', input.isTouchDevice || enabled);
  },
  onPlay: startSoloMatch,
  onPlayAgain() {
    if (state.mp.inRoom) {
      if (mp.isHost) mp.startRoomMatch();
    } else {
      startSoloMatch();
    }
  },
  onPauseToggle: togglePause,
  onResume: togglePause,
  onReturnToMenu: returnToMenu,
  onMuteToggle: toggleMute,
  onFullscreenToggle: toggleFullscreen,
  onPurchaseItem(category, itemId, price) {
    const cfg = state.playerConfig;
    const cost = Math.max(0, Math.floor(Number(price) || 0));
    if ((cfg.coins || 0) < cost) return false;
    cfg.coins = Math.max(0, Math.floor(cfg.coins) - cost);
    const key = shopItemKey(category, itemId);
    if (!Array.isArray(cfg.unlockedItems)) cfg.unlockedItems = getStarterUnlockedKeys();
    if (!cfg.unlockedItems.includes(key)) cfg.unlockedItems.push(key);
    persistActiveProfile(true);
    audio.unlock();
    audio.playUnlock();
    playerKart.triggerGarageBounce();
    particles.spawnConfetti(playerKart.x, playerKart.y + 3.2, playerKart.z, 18);
    ui.updateCoinsUI();
    return true;
  },
  onSettingsChange(settings) {
    state.playerConfig.settings = settings;
    persistActiveProfile(false);
    audio.unlock();
    applySettings(settings);
  },
  onDevTrigger() {
    audio.unlock();
    audio.playUiClick();
    if (devSessionUnlocked || isAccountDevAuthorized(state.auth, state.playerConfig)) {
      ui.openDevMenu();
    } else {
      ui.openDevAuthModal();
    }
  },
  async onDevPasscodeSubmit(passcode) {
    const ok = await verifyDevPasscode(passcode);
    if (ok) {
      devSessionUnlocked = true;
      audio.unlock();
      audio.playUnlock();
    }
    return ok;
  },
  onDevUnlockAll() {
    const cfg = state.playerConfig;
    cfg.unlockedItems = getAllShopItemKeys();
    persistActiveProfile(true);
    ui.syncCustomizationUI();
    audio.unlock();
    audio.playUnlock();
    particles.spawnConfetti(playerKart.x, playerKart.y + 3.2, playerKart.z, 22);
    return `Unlocked all ${cfg.unlockedItems.length} customizations (incl. Android, Prism Nova, Crimson Visor & Mint Breeze)!`;
  },
  onDevAddCoins(amount = 10000) {
    const cfg = state.playerConfig;
    cfg.coins = Math.max(0, Math.floor(Number(cfg.coins) || 0)) + amount;
    persistActiveProfile(true);
    ui.updateCoinsUI();
    audio.unlock();
    audio.playUnlock();
    return `Balance updated: ${cfg.coins.toLocaleString()} Coins.`;
  },
  onDevResetCoins() {
    const cfg = state.playerConfig;
    cfg.coins = 0;
    persistActiveProfile(true);
    ui.updateCoinsUI();
    audio.unlock();
    audio.playUiClick();
    return 'Coins reset to 0.';
  },
  onDevLockAll() {
    const cfg = state.playerConfig;
    cfg.unlockedItems = getStarterUnlockedKeys();
    enforceUnlockedLoadout(cfg);
    persistActiveProfile(true);
    playerKart.setLoadout(normalizeLoadout(cfg, cfg.colorId, cfg.hatId));
    playerKart.triggerGarageBounce();
    ui.syncCustomizationUI();
    audio.unlock();
    audio.playUiClick();
    return 'Shop reset to starter items only (Test Shop mode).';
  },
  onDevLaunchSandbox: startDevSandbox,
  onDevToggleBindAccount() {
    if (state.auth.mode !== 'google' || !state.auth.uid) {
      return { ok: false, message: 'Sign in with Google first to bind Dev Access to your account.' };
    }
    const bound = loadDevBoundAccounts();
    const uid = state.auth.uid;
    const email = (state.auth.email || '').toLowerCase();
    const already = isAccountDevAuthorized(state.auth, state.playerConfig);
    if (already) {
      const next = bound.filter((x) => x !== uid && x !== email);
      saveDevBoundAccounts(next);
      state.playerConfig.isDevAccount = false;
      persistActiveProfile(true);
      return { ok: true, message: 'Dev Access unbound from this Google account.' };
    }
    const next = [...bound, uid];
    if (email) next.push(email);
    saveDevBoundAccounts(next);
    state.playerConfig.isDevAccount = true;
    persistActiveProfile(true);
    audio.unlock();
    audio.playUnlock();
    return { ok: true, message: `Dev Access bound to ${state.auth.email || state.auth.displayName || uid}!` };
  },
});

function applySettings(settings) {
  const s = settings || { sfxVolume: 1, musicVolume: 0.75, graphicsQuality: 'high', touchSize: 'normal' };
  audio.setVolume(s.sfxVolume ?? 1);
  audio.setMusicVolume(s.musicVolume ?? 0.75);

  const q = s.graphicsQuality || 'high';
  const shadowsOn = q !== 'low';
  renderer.shadowMap.enabled = shadowsOn;
  arena.dirLight.castShadow = shadowsOn;
  handleResize();

  const touchEl = document.getElementById('touch-controls');
  if (touchEl) {
    touchEl.classList.remove('touch-size-small', 'touch-size-normal', 'touch-size-large');
    touchEl.classList.add(`touch-size-${s.touchSize || 'normal'}`);
  }
}

// Initialize Firebase Auth & Cloud Save listener (keeps Guest localStorage isolated from Google account!)
auth.init(state, (authState, cloudProfile, meta = {}) => {
  mp.setMyIdentity(authState.uid);
  if (meta.event === 'signed_in' && cloudProfile) {
    applyProfileToLiveGarage(cloudProfile, true);
    ui.setAuthStatus('Cloud profile synced!', false);
    setTimeout(() => ui.setAuthStatus('', false), 2200);
  } else if (meta.event === 'signed_out') {
    resetLiveStateToGuest();
  } else {
    ui.updateAccountUI();
    ui.syncSettingsUI();
  }
});

// Resize handler respecting Graphics Quality DPR cap (max 2 for high-DPI iPads)
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const q = state.playerConfig.settings?.graphicsQuality || 'high';
  const maxDpr = q === 'low' ? 1.0 : q === 'medium' ? 1.5 : 2.0;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(w, h);
  ui.resize();
}
applySettings(state.playerConfig.settings);
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));
const onFsChange = () => {
  ui.syncFullscreenButtons(isFullscreenActive());
  setTimeout(handleResize, 80);
};
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);

function cancelMenuOrbitDrag() {
  if (menuDrag.active && menuDrag.pointerId !== null) {
    try {
      canvas.releasePointerCapture?.(menuDrag.pointerId);
    } catch {
      // Ignore if pointer capture already ended
    }
  }
  menuDrag.active = false;
  menuDrag.pointerId = null;
  document.body.classList.remove('orbit-dragging');
}

function isGarageOrbitPhase() {
  return state.phase === 'menu' || state.phase === 'lobby';
}

function hasOpenModalOverlay() {
  return Boolean(document.querySelector('.modal-backdrop:not(.hidden)'));
}

function syncGarageOrbitCursor() {
  const ready = isGarageOrbitPhase() && !hasOpenModalOverlay();
  canvas.classList.toggle('orbit-ready', ready);
  if (!ready && menuDrag.active) {
    cancelMenuOrbitDrag();
  }
}

// Mouse & touch click/touch-and-drag 360° orbit + gentle vertical tilt on the 3D Garage preview
// Ignores interactions inside the right Garage UI panel (.menu-card) or open modals.
canvas.addEventListener('pointerdown', (e) => {
  if (!isGarageOrbitPhase() || hasOpenModalOverlay()) return;
  if (e.target !== canvas) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (menuDrag.active) return;

  menuDrag.active = true;
  menuDrag.pointerId = e.pointerId;
  menuDrag.lastX = e.clientX;
  menuDrag.lastY = e.clientY;
  menuDrag.lastTime = performance.now();
  menuOrbitYawVel = 0;
  menuOrbitPitchVel = 0;
  menuAutoSpinDelay = MENU_AUTO_RESUME_DELAY;
  menuAutoSpinBlend = 0;
  document.body.classList.add('orbit-dragging');
  try {
    canvas.setPointerCapture?.(e.pointerId);
  } catch {
    // Fallback works via window listeners
  }
});

function handleMenuOrbitMove(e) {
  if (!menuDrag.active || e.pointerId !== menuDrag.pointerId) return;
  if (!isGarageOrbitPhase()) {
    cancelMenuOrbitDrag();
    return;
  }
  const now = performance.now();
  const dx = e.clientX - menuDrag.lastX;
  const dy = e.clientY - menuDrag.lastY;
  const moveDt = Math.max(0.008, Math.min(0.06, (now - menuDrag.lastTime) / 1000));
  menuDrag.lastX = e.clientX;
  menuDrag.lastY = e.clientY;
  menuDrag.lastTime = now;

  const yawStep = -dx * 0.0085;
  const pitchStep = dy * 0.0055;
  menuOrbitAngle += yawStep;
  menuOrbitPitch = Math.max(MENU_PITCH_MIN, Math.min(MENU_PITCH_MAX, menuOrbitPitch + pitchStep));

  const instYawVel = Math.max(-7.5, Math.min(7.5, yawStep / moveDt));
  const instPitchVel = Math.max(-4.5, Math.min(4.5, pitchStep / moveDt));
  menuOrbitYawVel = menuOrbitYawVel * 0.45 + instYawVel * 0.55;
  menuOrbitPitchVel = menuOrbitPitchVel * 0.45 + instPitchVel * 0.55;
  menuAutoSpinDelay = MENU_AUTO_RESUME_DELAY;
  menuAutoSpinBlend = 0;
}

function handleMenuOrbitEnd(e) {
  if (!menuDrag.active) return;
  if (e && e.pointerId !== undefined && e.pointerId !== menuDrag.pointerId) return;
  // If the pointer stopped moving briefly before release, bleed down stale throw velocity
  if (performance.now() - menuDrag.lastTime > 90) {
    menuOrbitYawVel *= 0.25;
    menuOrbitPitchVel *= 0.25;
  }
  menuAutoSpinDelay = MENU_AUTO_RESUME_DELAY;
  cancelMenuOrbitDrag();
}

canvas.addEventListener('lostpointercapture', handleMenuOrbitEnd);
window.addEventListener('pointermove', handleMenuOrbitMove);
window.addEventListener('pointerup', handleMenuOrbitEnd);
window.addEventListener('pointercancel', handleMenuOrbitEnd);
window.addEventListener('blur', () => cancelMenuOrbitDrag());

function updateMenuCamera(dt) {
  syncGarageOrbitCursor();

  if (!menuDrag.active) {
    // Smooth rotational inertia & damping after releasing a drag
    if (Math.abs(menuOrbitYawVel) > 0.002 || Math.abs(menuOrbitPitchVel) > 0.002) {
      menuOrbitAngle += menuOrbitYawVel * dt;
      menuOrbitPitch += menuOrbitPitchVel * dt;
      if (menuOrbitPitch < MENU_PITCH_MIN) {
        menuOrbitPitch = MENU_PITCH_MIN;
        menuOrbitPitchVel = 0;
      } else if (menuOrbitPitch > MENU_PITCH_MAX) {
        menuOrbitPitch = MENU_PITCH_MAX;
        menuOrbitPitchVel = 0;
      }
      const damp = Math.exp(-dt * 5.2);
      menuOrbitYawVel *= damp;
      menuOrbitPitchVel *= damp;
      if (Math.abs(menuOrbitYawVel) < 0.002) menuOrbitYawVel = 0;
      if (Math.abs(menuOrbitPitchVel) < 0.002) menuOrbitPitchVel = 0;
    }

    // Pause automatic turntable spin while interacting, then gently resume after ~2.5s idle
    if (menuAutoSpinDelay > 0) {
      menuAutoSpinDelay = Math.max(0, menuAutoSpinDelay - dt);
      menuAutoSpinBlend = 0;
    } else {
      menuAutoSpinBlend = Math.min(1, menuAutoSpinBlend + dt / 1.4);
      menuOrbitAngle += MENU_AUTO_SPIN_SPEED * menuAutoSpinBlend * dt;
      menuBobPhase += dt * 0.4 * menuAutoSpinBlend;
      // Gently ease tilted pitch back toward showcase angle once idle spin resumes
      menuOrbitPitch += (MENU_PITCH_DEFAULT - menuOrbitPitch) * Math.min(1, dt * 1.1 * menuAutoSpinBlend);
    }
  }

  const lookY = playerKart.y + 1.35;
  const horizDist = Math.cos(menuOrbitPitch) * MENU_ORBIT_RADIUS;
  const vertOffset = Math.sin(menuOrbitPitch) * MENU_ORBIT_RADIUS;
  const px = playerKart.x + Math.sin(menuOrbitAngle) * horizDist;
  const pz = playerKart.z + Math.cos(menuOrbitAngle) * horizDist;
  const rightX = Math.cos(menuOrbitAngle);
  const rightZ = -Math.sin(menuOrbitAngle);
  const bobY = Math.sin(menuBobPhase) * 0.18 * menuAutoSpinBlend;
  const camY = Math.max(playerKart.y + 1.55, lookY + vertOffset + bobY);

  camera.position.set(px, camY, pz);
  camera.lookAt(playerKart.x + rightX * 1.85, lookY, playerKart.z + rightZ * 1.85);
  if (camera.fov !== 50) {
    camera.fov = 50;
    camera.updateProjectionMatrix();
  }
}

function updateChaseCamera(dt) {
  const p = playerKart;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const isBoosting = p.boostTimer > 0 || p.nitroTimer > 0;

  const targetDist = isBoosting ? 12.2 : 10.6;
  const targetHeight = p.alive ? 5.6 : 9.5;
  const desiredPosX = p.x - fx * targetDist;
  const desiredPosY = Math.max(2.5, p.y) + targetHeight;
  const desiredPosZ = p.z - fz * targetDist;

  const posDamp = 1 - Math.exp(-dt * 8.5);
  camPos.x += (desiredPosX - camPos.x) * posDamp;
  camPos.y += (desiredPosY - camPos.y) * posDamp;
  camPos.z += (desiredPosZ - camPos.z) * posDamp;

  const lookDamp = 1 - Math.exp(-dt * 14);
  camLook.x += (p.x + fx * 6.5 - camLook.x) * lookDamp;
  camLook.y += (Math.max(0.8, p.y) + 1.5 - camLook.y) * lookDamp;
  camLook.z += (p.z + fz * 6.5 - camLook.z) * lookDamp;

  const speedRatio = Math.min(1, Math.abs(p.speed) / PHYSICS.MAX_SPEED);
  const targetFov = 60 + speedRatio * 7 + (isBoosting ? 11 : 0);
  if (Math.abs(targetFov - camera.fov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
    camera.updateProjectionMatrix();
  }

  let sx = 0, sy = 0;
  if (state.shakeTrauma > 0) {
    state.shakeTrauma = Math.max(0, state.shakeTrauma - dt * 2.6);
    const amp = state.shakeTrauma * state.shakeTrauma * 0.85;
    sx = (Math.random() * 2 - 1) * amp;
    sy = (Math.random() * 2 - 1) * amp;
  }

  camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
  camera.lookAt(camLook);
}

function updatePodiumCamera(dt) {
  podiumOrbitAngle += dt * 0.36;
  const dist = 13.5;
  const pc = arena.podiumCenter || { x: 0, y: 3.2, z: 0 };
  camera.position.set(pc.x + Math.sin(podiumOrbitAngle) * dist, pc.y + 6.0, pc.z + Math.cos(podiumOrbitAngle) * dist);
  camera.lookAt(pc.x, pc.y + 2.0, pc.z);
  if (camera.fov !== 52) {
    camera.fov = 52;
    camera.updateProjectionMatrix();
  }

  podiumConfettiTimer -= dt;
  if (podiumConfettiTimer <= 0) {
    podiumConfettiTimer = 0.25;
    particles.spawnConfetti(pc.x, pc.y + 6.3, pc.z, 5);
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  fpsEstimate = fpsEstimate * 0.92 + (1 / Math.max(0.001, rawDt)) * 0.08;

  arena.update(dt);
  syncSoundtrack();
  updateCrimsonVisorOledClock();

  if (state.phase === 'menu' || state.phase === 'lobby') {
    playerKart.heading += dt * 0.42;
    playerKart.updateVisuals(dt, 0, 3.46);
    updateMenuCamera(dt);
    particles.update(dt);
  } else if (state.phase === 'countdown') {
    state.countdownTime -= dt;
    if (race.active) {
      // Exact 3-2-1-GO! race countdown with traffic lights and locked movement
      const step = Math.ceil(state.countdownTime);
      if (step !== state.lastCountdownInt && step >= 1 && step <= 3) {
        state.lastCountdownInt = step;
        arena.raceTrack.setCountdownLightStage(step);
        const col = step === 1 ? '#ffe033' : '#ff3855';
        showBanner(state, String(step), 'REV YOUR ENGINES!', col, 0.95);
        audio.playCountdown(false);
      }
      if (state.countdownTime <= 0) {
        state.phase = 'playing';
        ui.setPhase('playing');
        arena.raceTrack.setCountdownLightStage(0);
        if (state.mp.inRoom && mp.isHost) {
          mp.publishMatchTimer(state.matchTime, 'playing', true, now);
          mp.publishRaceState(race.serialize(), true, now);
        }
        showBanner(state, 'GO!', `${RACE_LAPS}-LAP RACE — FULL THROTTLE!`, '#00ff88', 1.1);
        audio.playCountdown(true);
      }
    } else {
      const step = Math.ceil(state.countdownTime / (COUNTDOWN_DURATION / 2));
      if (step !== state.lastCountdownInt && step > 0) {
        state.lastCountdownInt = step;
        showBanner(state, String(step + 1), 'GET READY', '#ffca28', 0.9);
        audio.playCountdown(false);
      }
      if (state.countdownTime <= 0) {
        state.phase = 'playing';
        ui.setPhase('playing');
        if (state.mp.inRoom && mp.isHost) {
          mp.publishMatchTimer(state.matchTime, 'playing', true, now);
        }
        showBanner(state, 'GO!', 'SMASH YOUR RIVALS!', '#00ff88', 1.0);
        audio.playCountdown(true);
      }
    }
    // Keep remote karts gently interpolated during countdown
    for (const k of state.karts) {
      if (k.isRemote) k.updateRemote(dt, arena, particles);
    }
    if (ctf.active) ctf.update(dt, state.karts, arena, particles, audio, false, ctfCallbacks);
    updateChaseCamera(dt);
    particles.update(dt);
    ui.updateHUD(arena, camera, weapons, dt, ctf, race);
  } else if (state.phase === 'playing') {
    if (!state.devSandbox && !race.active && (!state.mp.inRoom || mp.isHost)) {
      if (!(ctf.active && ctf.overtime)) {
        state.matchTime -= dt;
        if (state.matchTime <= 0) {
          if (ctf.active && ctf.scores.red === ctf.scores.blue) {
            // Tied at 0:00 in CTF -> sudden-death Overtime!
            state.matchTime = 0;
            ctf.overtime = true;
            showBanner(state, 'OVERTIME!', 'NEXT CAPTURE WINS!', '#ffe033', 2.2);
            audio.playCountdown(true);
            if (state.mp.inRoom) mp.publishCtfState(ctf.serialize(), true);
          } else {
            finishMatch(true);
            renderer.render(scene, camera);
            return;
          }
        }
      }
      if (state.mp.inRoom && mp.isHost) {
        mp.publishMatchTimer(state.matchTime, null, false, now);
      }
    }

    const fireBroadcaster = state.mp.inRoom ? (ev) => mp.publishFire(ev) : null;
    const pInput = (race.active && playerKart.raceFinished)
      ? ai.computeInput(playerKart, state.karts, arena, weapons, dt, null, race)
      : input.sample();
    if (honkCooldown > 0) honkCooldown = Math.max(0, honkCooldown - dt);
    if (!playerKart.raceFinished) {
      if (pInput.fire && playerKart.weaponId) {
        weapons.fireWeapon(playerKart, state.karts, arena, particles, audio, fireBroadcaster);
      } else if (
        pInput.fireJustPressed &&
        !playerKart.weaponId &&
        playerKart.rouletteTimer <= 0 &&
        playerKart.alive &&
        honkCooldown <= 0
      ) {
        honkCooldown = 0.52;
        audio.playHonk();
        ui.triggerHonkPulse();
        particles.spawnRing(playerKart.x, playerKart.y + 2.15, playerKart.z, 0.4, 3.0, 0.34, 0xffe047);
      }
      if (pInput.boostJustPressed) {
        if (playerKart.weaponId === 'nitro') {
          weapons.fireWeapon(playerKart, state.karts, arena, particles, audio, fireBroadcaster);
        } else if (playerKart.quickBoostCooldown <= 0 && playerKart.alive) {
          playerKart.quickBoostCooldown = PHYSICS.QUICK_BOOST_COOLDOWN;
          playerKart.triggerBoost(PHYSICS.QUICK_BOOST_DURATION, 0x00ffaa, false);
          audio.playBoost();
        }
      }
    }

    playerKart.update(dt, pInput, arena, particles, audio, combatCallbacks);

    // Update AI bots (local or host-authoritative) and smoothly interpolate remote karts
    const localBots = [];
    for (const k of state.karts) {
      if (k.isPlayer) continue;
      if (k.isRemote) {
        k.updateRemote(dt, arena, particles);
      } else {
        const botInput = ai.computeInput(k, state.karts, arena, weapons, dt, ctf, race);
        if (botInput.fire && k.weaponId) {
          weapons.fireWeapon(k, state.karts, arena, particles, audio, fireBroadcaster);
        }
        if (botInput.boost && k.quickBoostCooldown <= 0 && k.alive) {
          k.quickBoostCooldown = PHYSICS.QUICK_BOOST_COOLDOWN;
          k.triggerBoost(PHYSICS.QUICK_BOOST_DURATION, 0x00ffaa, false);
        }
        k.update(dt, botInput, arena, particles, audio, combatCallbacks);
        localBots.push(k);
      }
    }

    // Kart-vs-Kart collisions (local vs others; host resolves bots), followed by hard wall clamp so ramming never shoves a kart inside a ramp
    for (let i = 0; i < state.karts.length; i++) {
      for (let j = i + 1; j < state.karts.length; j++) {
        const a = state.karts[i];
        const b = state.karts[j];
        if (a.isRemote && b.isRemote) continue;
        const ax = a.x, ay = a.y, az = a.z;
        const bx = b.x, by = b.y, bz = b.z;
        resolveKartPair(a, b, particles, audio, combatCallbacks);
        if (!a.isRemote && a.alive) arena.resolveKartCollisions(a, null, null, ax, ay, az);
        if (!b.isRemote && b.alive) arena.resolveKartCollisions(b, null, null, bx, by, bz);
      }
    }

    weapons.update(dt, state.karts, arena, particles, audio, playerKart, combatCallbacks);

    // Update 3-Lap Racing checkpoints, laps, finish celebration & MP finish grace window
    if (race.active) {
      race.update(dt, state.karts, {
        onLapAdvance(k, lap, total) {
          if (k.isPlayer) {
            const isFinal = lap >= total;
            showBanner(
              state,
              isFinal ? 'FINAL LAP!' : `LAP ${lap} / ${total}`,
              isFinal ? 'PUSH FOR 1ST PLACE!' : 'KEEP GOING!',
              isFinal ? '#ffe033' : '#38f9ff',
              1.6
            );
            audio.playUnlock();
          }
        },
        onKartFinish(k, r) {
          if (k.isPlayer) {
            const place = race.getPlacement(k, state.karts);
            const ord = place === 1 ? '1ST' : place === 2 ? '2ND' : place === 3 ? '3RD' : `${place}TH`;
            showBanner(
              state,
              'FINISH!',
              `${ord} PLACE · ${formatRaceTime(r.finishTime)}`,
              place === 1 ? '#ffe033' : '#38f9ff',
              2.2
            );
            particles.spawnConfetti(k.x, k.y + 3.2, k.z, 28);
            audio.playMatchEnd();
            if (!state.mp.inRoom) {
              state.raceFinishWaitTimer = 1.4;
            }
          }
        },
      });

      if (!state.mp.inRoom && state.raceFinishWaitTimer > 0) {
        state.raceFinishWaitTimer -= dt;
        if (state.raceFinishWaitTimer <= 0) {
          finishMatch(false);
          renderer.render(scene, camera);
          return;
        }
      } else if (state.mp.inRoom && mp.isHost) {
        mp.publishRaceState(race.serialize(), false, now);
        const humanIds = Object.keys(mp.players || {});
        const allHumansDone = humanIds.length > 0 && humanIds.every((uid) => {
          const hk = state.karts.find((k) => k.id === uid);
          return hk && hk.raceFinished;
        });
        const graceExpired = race.firstFinishTime !== null && (race.elapsed - race.firstFinishTime) >= RACE_MP_FINISH_GRACE;
        if (allHumansDone || graceExpired) {
          finishMatch(true);
          renderer.render(scene, camera);
          return;
        }
      }
    }

    // Update CTF flags, captures, returns & waving animations
    if (ctf.active) {
      const isAuth = !state.mp.inRoom || mp.isHost;
      ctf.update(dt, state.karts, arena, particles, audio, isAuth, ctfCallbacks);
      if (state.phase !== 'playing') {
        renderer.render(scene, camera);
        return;
      }
      if (state.mp.inRoom && mp.isHost) {
        const hasMovingFlag = ctf.flags.red.status === 'carried' || ctf.flags.blue.status === 'carried';
        if (ctf.dirty || hasMovingFlag) {
          mp.publishCtfState(ctf.serialize(), ctf.dirty, now);
          ctf.dirty = false;
        }
      }
    }

    particles.update(dt);

    // Real-time multiplayer publishes
    if (state.mp.inRoom) {
      mp.publishLocalKart(playerKart, pInput.steer, now);
      if (mp.isHost && localBots.length > 0) {
        mp.publishBots(localBots, now);
      }
    }

    audio.updateEngine(
      Math.abs(playerKart.speed) / PHYSICS.MAX_SPEED,
      playerKart.boostTimer > 0 || playerKart.nitroTimer > 0,
      playerKart.drifting && playerKart.grounded,
      playerKart.driftTier,
      playerKart.alive
    );

    updateChaseCamera(dt);
    ui.updateHUD(arena, camera, weapons, dt, ctf, race);
  } else if (state.phase === 'paused') {
    // Allow remote karts to keep syncing quietly in multiplayer while scoreboard is open
    if (state.mp.inRoom) {
      for (const k of state.karts) {
        if (k.isRemote) k.updateRemote(dt, arena, particles);
      }
    }
  } else if (state.phase === 'podium') {
    updatePodiumCamera(dt);
    particles.update(dt);
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(tick);

// Optional ?selftest=1 physics & progression verification harness (non-intrusive!)
function runSelfTests() {
  const results = [];
  const check = (name, cond, detail) => results.push({ name, pass: Boolean(cond), detail });

  // Build isolated dummy karts so we don't disturb visible preview kart
  const mkDummy = (id) => {
    const k = new Kart(id, id, '#ff3855', 'none', false, scene, arena.shadowTex);
    k.root.visible = false;
    k.shadowMesh.visible = false;
    return k;
  };
  const cleanup = (k) => { scene.remove(k.root); scene.remove(k.shadowMesh); };

  // 1. All 4 Central Plaza Ramps -> straight onto plaza & through central Mystery Box (0, 3.2, 0)
  let centralOk = true;
  let centralFail = '';
  const centralRamps = arena.ramps.filter((rm) => rm.connectedDeckId === 'center');
  for (let idx = 0; idx < centralRamps.length; idx++) {
    const rm = centralRamps[idx];
    const loc = arena.getRampLocal(rm, (rm.xMin + rm.xMax) / 2, (rm.zMin + rm.zMax) / 2);
    const startX = (rm.xMin + rm.xMax) / 2 - loc.fwdX * (loc.run * 0.5 + 3.2);
    const startZ = (rm.zMin + rm.zMax) / 2 - loc.fwdZ * (loc.run * 0.5 + 3.2);
    const heading = Math.atan2(loc.fwdX, loc.fwdZ);
    const k = mkDummy(`c-${idx}`);
    k.resetForMatch({ x: startX, y: 0, z: startZ, heading });
    k.speed = 24;
    k.vx = loc.fwdX * 24;
    k.vz = loc.fwdZ * 24;
    let minSpd = 999, reachedBox = false, maxY = 0;
    for (let i = 0; i < 60; i++) {
      k.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
      if (k.speed < minSpd) minSpd = k.speed;
      if (k.y > maxY) maxY = k.y;
      if (Math.hypot(k.x - 0, k.z - 0) < 2.5 && k.y >= 3.1) reachedBox = true;
    }
    cleanup(k);
    if (!reachedBox || minSpd < 15 || maxY < 3.15) {
      centralOk = false;
      centralFail = `dir=${rm.dir}, maxY=${maxY.toFixed(2)}, minSpd=${minSpd.toFixed(1)}, box=${reachedBox}`;
      break;
    }
  }
  check('All 4 central ramps -> plaza box', centralOk, centralOk ? '4/4 clear, smooth' : centralFail);

  // 2. All 8 Bridge Ramps (all 4 corner bridges, both directions) -> straight through bridge Mystery Box
  let bridgeOk = true;
  let bridgeFail = '';
  const bridgeRamps = arena.ramps.filter((rm) => rm.connectedDeckId && rm.connectedDeckId.startsWith('bridge-'));
  for (let idx = 0; idx < bridgeRamps.length; idx++) {
    const rm = bridgeRamps[idx];
    const deck = arena.decks.find((d) => d.id === rm.connectedDeckId);
    const bx = (deck.xMin + deck.xMax) / 2;
    const bz = (deck.zMin + deck.zMax) / 2;
    const loc = arena.getRampLocal(rm, (rm.xMin + rm.xMax) / 2, (rm.zMin + rm.zMax) / 2);
    const startX = (rm.xMin + rm.xMax) / 2 - loc.fwdX * (loc.run * 0.5 + 3.2);
    const startZ = (rm.zMin + rm.zMax) / 2 - loc.fwdZ * (loc.run * 0.5 + 3.2);
    const heading = Math.atan2(loc.fwdX, loc.fwdZ);
    const k = mkDummy(`b-${idx}`);
    k.resetForMatch({ x: startX, y: 0, z: startZ, heading });
    k.speed = 24;
    k.vx = loc.fwdX * 24;
    k.vz = loc.fwdZ * 24;
    let minSpd = 999, reachedBox = false, maxY = 0;
    for (let i = 0; i < 65; i++) {
      k.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
      if (k.speed < minSpd) minSpd = k.speed;
      if (k.y > maxY) maxY = k.y;
      if (Math.hypot(k.x - bx, k.z - bz) < 2.5 && k.y >= 3.1) reachedBox = true;
    }
    cleanup(k);
    if (!reachedBox || minSpd < 15 || maxY < 3.15) {
      bridgeOk = false;
      bridgeFail = `${rm.connectedDeckId} ${rm.dir}: maxY=${maxY.toFixed(2)}, minSpd=${minSpd.toFixed(1)}, box=${reachedBox}`;
      break;
    }
  }
  check('All 8 bridge ramps -> bridge box', bridgeOk, bridgeOk ? '8/8 clear, smooth' : bridgeFail);

  // 3. All 4 Outer Jump Ramps climb smoothly from low entrance
  let jumpOk = true;
  let jumpFail = '';
  const jumpRamps = arena.ramps.filter((rm) => rm.isJump);
  for (let idx = 0; idx < jumpRamps.length; idx++) {
    const rm = jumpRamps[idx];
    const loc = arena.getRampLocal(rm, (rm.xMin + rm.xMax) / 2, (rm.zMin + rm.zMax) / 2);
    const startX = (rm.xMin + rm.xMax) / 2 - loc.fwdX * (loc.run * 0.5 + 3.0);
    const startZ = (rm.zMin + rm.zMax) / 2 - loc.fwdZ * (loc.run * 0.5 + 3.0);
    const heading = Math.atan2(loc.fwdX, loc.fwdZ);
    const k = mkDummy(`j-${idx}`);
    k.resetForMatch({ x: startX, y: 0, z: startZ, heading });
    k.speed = 24;
    k.vx = loc.fwdX * 24;
    k.vz = loc.fwdZ * 24;
    let maxY = 0;
    for (let i = 0; i < 45; i++) {
      k.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
      if (k.y > maxY) maxY = k.y;
    }
    cleanup(k);
    if (maxY < 2.2) {
      jumpOk = false;
      jumpFail = `dir=${rm.dir}, maxY=${maxY.toFixed(2)}`;
      break;
    }
  }
  check('All 4 outer jump ramps climb', jumpOk, jumpOk ? '4/4 clear, smooth' : jumpFail);

  // 4. Sustained Nitro full-throttle head-on & angled grinding into tall ramp SIDE (player & AI) — never penetrates!
  const k1 = mkDummy('t1');
  k1.resetForMatch({ x: -7.0, y: 0, z: -14, heading: Math.PI / 2 });
  k1.nitroTimer = 3.0;
  k1.speed = 50;
  k1.vx = 50;
  let maxX1 = -999, maxY1 = 0;
  for (let i = 0; i < 120; i++) {
    k1.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
    if (k1.x > maxX1) maxX1 = k1.x;
    if (k1.y > maxY1) maxY1 = k1.y;
  }
  check('Nitro full-throttle side hard-clamp', maxY1 < 0.08 && maxX1 <= -3.8 - k1.radius + 0.03, `maxX=${maxX1.toFixed(2)}, maxY=${maxY1.toFixed(2)}`);
  cleanup(k1);

  // Angled 45-degree side grind along low-to-high ramp wall (z=-22 -> -12)
  const kGrind = mkDummy('tGrind');
  kGrind.resetForMatch({ x: 6.2, y: 0, z: -22.2, heading: -Math.PI * 0.25 });
  kGrind.nitroTimer = 3.0;
  kGrind.speed = 46;
  let minXGrind = 999, maxYGrind = 0;
  for (let i = 0; i < 90; i++) {
    kGrind.update(0.016, { throttle: 1, steer: -0.25 }, arena, particles, null, {});
    if (kGrind.z > -22.0 && kGrind.z < -11.0 && kGrind.x < minXGrind) minXGrind = kGrind.x;
    if (kGrind.y > maxYGrind) maxYGrind = kGrind.y;
  }
  check('Angled side grind never clips under', maxYGrind < 0.08 && minXGrind >= 3.8 + kGrind.radius - 0.05, `minX=${minXGrind.toFixed(2)}, maxY=${maxYGrind.toFixed(2)}`);
  cleanup(kGrind);

  // 5. Bridge underpass -> tall BACK of connected bridge ramp blocks ground kart completely!
  const kUnder = mkDummy('tUnder');
  kUnder.resetForMatch({ x: -31, y: 0, z: -30, heading: -Math.PI / 2 }); // under bridge-nw driving West into ramp back at x=-40
  kUnder.nitroTimer = 3.0;
  kUnder.speed = 48;
  kUnder.vx = -48;
  let minXUnder = 999, maxYUnder = 0;
  for (let i = 0; i < 90; i++) {
    kUnder.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
    if (kUnder.x < minXUnder) minXUnder = kUnder.x;
    if (kUnder.y > maxYUnder) maxYUnder = kUnder.y;
  }
  check('Bridge underpass ramp-back hard-clamp', maxYUnder < 0.08 && minXUnder >= -40 + kUnder.radius - 0.03, `minX=${minXUnder.toFixed(2)}, maxY=${maxYUnder.toFixed(2)}`);
  cleanup(kUnder);

  // 6. Sustained Nitro full-throttle into tall BACK of outer jump ramp
  const k2 = mkDummy('t2');
  k2.resetForMatch({ x: -52, y: 0, z: 8.0, heading: Math.PI });
  k2.nitroTimer = 3.0;
  k2.speed = 50;
  k2.vz = -50;
  let minZ2 = 999, maxY2 = 0;
  for (let i = 0; i < 120; i++) {
    k2.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
    if (k2.z < minZ2) minZ2 = k2.z;
    if (k2.y > maxY2) maxY2 = k2.y;
  }
  check('Jump ramp tall back hard-clamp', maxY2 < 0.08 && minZ2 >= 5.0 + k2.radius - 0.03, `minZ=${minZ2.toFixed(2)}, maxY=${maxY2.toFixed(2)}`);
  cleanup(k2);

  // 7. Under-ramp interior ejection safety net (kart teleported underneath ramp mesh is immediately ejected out side wall)
  const kEj = mkDummy('tEj');
  kEj.resetForMatch({ x: 1.2, y: 0, z: -15, heading: 0 }); // directly underneath central North ramp (surfaceY ~ 2.13)
  kEj.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
  check('Under-ramp kart immediately ejected', kEj.y < 0.08 && Math.abs(kEj.x) >= 3.8 + kEj.radius - 0.03, `x=${kEj.x.toFixed(2)}, y=${kEj.y.toFixed(2)}`);
  cleanup(kEj);

  // 8. Top bridge deck downhill exit onto connected ramp works smoothly
  const kDown = mkDummy('tDown');
  kDown.resetForMatch({ x: -34, y: 3.2, z: -30, heading: -Math.PI / 2 }); // on bridge-nw driving West down ramp (-40 -> -51)
  kDown.speed = 24;
  kDown.vx = -24;
  for (let i = 0; i < 55; i++) kDown.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
  check('Bridge top downhill ramp exit smooth', kDown.x < -51.5 && kDown.y < 0.25, `x=${kDown.x.toFixed(2)}, y=${kDown.y.toFixed(2)}`);
  cleanup(kDown);

  // 9. Unconnected side of central platform blocks ground kart
  const kU = mkDummy('tU');
  kU.resetForMatch({ x: -14.0, y: 0, z: -8, heading: Math.PI / 2 });
  kU.nitroTimer = 3.0;
  kU.speed = 48;
  kU.vx = 48;
  for (let i = 0; i < 90; i++) kU.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
  check('Unconnected platform side hard-clamp', kU.y < 0.08 && kU.x <= -11.0 - kU.radius + 0.03, `x=${kU.x.toFixed(2)}, y=${kU.y.toFixed(2)}`);
  cleanup(kU);

  // 10. Falling onto ramp from above lands cleanly on ramp surface
  const sDrop = arena.sampleSurface(0, -14, 4.5, PHYSICS.STEP_UP_MAX, false);
  check('Falling from above lands on ramp', sDrop.onRamp && sDrop.groundY > 2.0, `onRamp=${sDrop.onRamp}, y=${sDrop.groundY.toFixed(2)}`);

  // 11. Minimap player arrow direction & corner/ramp coordinate projection
  const kMap = mkDummy('tMap');
  // Facing -Z (straight toward TOP of minimap)
  kMap.resetForMatch({ x: -45, y: 0, z: -45, heading: Math.PI });
  const poseUp = ui.computeMinimapPose(kMap);
  const upOk = Math.abs(poseUp.angle - (-Math.PI / 2)) < 0.01 && poseUp.mapX < 25 && poseUp.mapY < 25;
  // Turn LEFT in-game (steer = +1) for 10 frames -> arrow must rotate counter-clockwise (angle decreases in Canvas 2D)
  kMap.speed = 18;
  for (let i = 0; i < 10; i++) kMap.update(0.016, { throttle: 1, steer: 1 }, arena, particles, null, {});
  const poseLeft = ui.computeMinimapPose(kMap);
  const leftCcwOk = poseLeft.angle < poseUp.angle - 0.1;
  // Turn RIGHT in-game (steer = -1) from -Z -> arrow must rotate clockwise (angle increases in Canvas 2D)
  kMap.resetForMatch({ x: 31, y: 3.2, z: 30, heading: Math.PI });
  kMap.speed = 18;
  for (let i = 0; i < 10; i++) kMap.update(0.016, { throttle: 1, steer: -1 }, arena, particles, null, {});
  const poseRight = ui.computeMinimapPose(kMap);
  const rightCwOk = poseRight.angle > -Math.PI / 2 + 0.1 && poseRight.mapX > 75 && poseRight.mapY > 75;
  cleanup(kMap);
  check('Minimap arrow UP + CCW/CW + coords', upOk && leftCcwOk && rightCwOk,
    `up=${(poseUp.angle * 180 / Math.PI).toFixed(0)}°, L=${(poseLeft.angle * 180 / Math.PI).toFixed(0)}°, R=${(poseRight.angle * 180 / Math.PI).toFixed(0)}°`);

  // 12. Speedometer KM/H calibration (1.8m kart length: normal ~45-55, boost ~75-88, wall block -> 0)
  const kSpd = mkDummy('tSpd');
  // Normal full throttle along open outer straightaway (z=-40 is clear of boost pads)
  kSpd.resetForMatch({ x: -25, y: 0, z: -40, heading: Math.PI / 2 });
  for (let i = 0; i < 75; i++) kSpd.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
  const cruiseKmh = Math.round(kSpd.displayKmh);
  // Drift/Pad boost full throttle
  kSpd.resetForMatch({ x: -25, y: 0, z: -40, heading: Math.PI / 2 });
  kSpd.boostTimer = 2.0;
  for (let i = 0; i < 55; i++) kSpd.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
  const boostKmh = Math.round(kSpd.displayKmh);
  // Blocked head-on against perimeter wall while still holding full throttle -> must drop to 0 KM/H
  kSpd.resetForMatch({ x: 60.5, y: 0, z: 0, heading: Math.PI / 2 });
  for (let i = 0; i < 45; i++) kSpd.update(0.016, { throttle: 1, steer: 0 }, arena, particles, null, {});
  const wallKmh = Math.round(kSpd.displayKmh);
  const lenU = kSpd.kartLengthUnits;
  cleanup(kSpd);
  check('Speedometer calibrated KM/H',
    cruiseKmh >= 45 && cruiseKmh <= 56 && boostKmh >= 72 && boostKmh <= 88 && wallKmh === 0,
    `len=${lenU.toFixed(2)}u, cruise=${cruiseKmh}, boost=${boostKmh}, wall=${wallKmh}`);

  // 13. All 6 toppers flush on head & Mohawk front-to-back along +Z (zero floating gap)
  const kHat = mkDummy('tHat');
  kHat.resetForMatch({ x: 0, y: 0, z: 0, heading: 0 });
  kHat.root.updateMatrixWorld(true);
  const headSphereTopY = kHat.head.getWorldPosition(new THREE.Vector3()).y + 0.45;
  let allHatsFlush = kHat.hatAnchor.parent === kHat.head;
  let mohawkAxisOk = false;
  for (const hId of ['crown', 'mohawk', 'helmet', 'horns', 'cap', 'headphones']) {
    kHat.setAppearance('#ff3855', hId);
    kHat.root.updateMatrixWorld(true);
    const hb = new THREE.Box3().setFromObject(kHat.hatMesh);
    if (hb.min.y > headSphereTopY - 0.01) allHatsFlush = false;
    if (hId === 'mohawk') {
      const spanX = hb.max.x - hb.min.x;
      const spanZ = hb.max.z - hb.min.z;
      mohawkAxisOk = spanZ > spanX * 2.5;
    }
  }
  cleanup(kHat);
  check('All 6 toppers flush & Mohawk front-to-back', allHatsFlush && mohawkAxisOk,
    `childOfHead=${allHatsFlush}, mohawkZ>X=${mohawkAxisOk}`);

  // 13b. Full Blitz Kartz branding & Character/Kart customization builders
  const kCust = mkDummy('tCust');
  let custOk = document.title.toUpperCase().includes('BLITZ KARTZ');
  for (const st of CHARACTER_STYLES) {
    for (const ch of KART_CHASSIS) {
      kCust.setLoadout({
        character: { style: st.id, skinColor: 'alien', suitColor: 'cobalt', hat: 'cap' },
        kart: { chassis: ch.id, primaryColor: 'lime', accentColor: 'gold', wheels: 'neon', spoiler: 'gt', trail: 'rainbow' },
      });
      if (kCust.chassisGroup.children.length === 0 || kCust.faceGroup.children.length === 0) custOk = false;
    }
  }
  for (const wh of KART_WHEELS) {
    kCust.setLoadout({ ...kCust.loadout, kart: { ...kCust.loadout.kart, wheels: wh.id } });
    if (kCust.wheelMeshes.length !== 4 || kCust.frontWheelPivots.length !== 2) custOk = false;
  }
  for (const sp of KART_SPOILERS) {
    kCust.setLoadout({ ...kCust.loadout, kart: { ...kCust.loadout.kart, spoiler: sp.id } });
    if (sp.id === 'none' ? kCust.spoilerGroup.children.length !== 0 : kCust.spoilerGroup.children.length === 0) custOk = false;
  }
  for (const tr of BOOST_TRAILS) {
    kCust.setLoadout({ ...kCust.loadout, kart: { ...kCust.loadout.kart, trail: tr.id } });
    if (typeof kCust.getBoostFlameColor() !== 'number') custOk = false;
  }
  cleanup(kCust);
  check('Blitz Kartz branding & full customization', custOk,
    `styles=${CHARACTER_STYLES.length}, chassis=${KART_CHASSIS.length}, wheels=${KART_WHEELS.length}, trails=${BOOST_TRAILS.length}`);

  // 14. CTF rules: steal enemy flag, block box pickup while carrying, drop on KO, instant teammate return, score only when own flag at base
  const testCtf = new CTFManager(scene);
  testCtf.setActive(true);
  const kRed = mkDummy('ctfR');
  const kBlue = mkDummy('ctfB');
  kRed.setTeam('red');
  kBlue.setTeam('blue');
  kRed.resetForMatch({ x: 0, y: 0, z: -39, heading: 0 }); // On Blue Base -> steals Blue Flag!
  kBlue.resetForMatch({ x: 20, y: 0, z: 0, heading: 0 });
  testCtf.update(0.016, [kRed, kBlue], arena, particles, null, true, {});
  const stolenOk = kRed.carryingFlag === 'blue' && testCtf.flags.blue.status === 'carried';
  // Drop on KO (victim is dead!) -> Blue teammate touches dropped Blue Flag -> instant return to Blue Base
  kRed.alive = false;
  testCtf.onKartKO(kRed, arena, particles, {});
  const droppedOk = kRed.carryingFlag === null && testCtf.flags.blue.status === 'dropped';
  kBlue.x = testCtf.flags.blue.x; kBlue.z = testCtf.flags.blue.z;
  testCtf.update(0.016, [kRed, kBlue], arena, particles, null, true, {});
  const returnedOk = testCtf.flags.blue.status === 'base';
  // Steal again & carry to Red Base while Red Flag is at base -> scores 1!
  kRed.alive = true;
  kRed.x = 0; kRed.z = -39;
  testCtf.update(0.016, [kRed, kBlue], arena, particles, null, true, {});
  // Verify flag carrier cannot pick up Mystery Item Box while carrying
  let boxBlockedOk = true;
  kRed.x = 0; kRed.z = -28; // on top of Mystery Box #5
  kRed.update(0.016, { throttle: 0, steer: 0 }, arena, particles, null, { onBoxCollect: () => { boxBlockedOk = false; } });
  kRed.x = 0; kRed.z = 39;
  testCtf.update(0.016, [kRed, kBlue], arena, particles, null, true, {});
  const scoredOk = testCtf.scores.red === 1 && testCtf.flags.blue.status === 'base';
  testCtf.setActive(false);
  scene.remove(testCtf.bases.red.visual.grp, testCtf.bases.blue.visual.grp, testCtf.flags.red.visual.grp, testCtf.flags.blue.visual.grp);
  cleanup(kRed);
  cleanup(kBlue);
  check('CTF steal/drop/return/score/no-box', stolenOk && droppedOk && returnedOk && boxBlockedOk && scoredOk,
    `steal=${stolenOk}, drop=${droppedOk}, ret=${returnedOk}, noBox=${boxBlockedOk}, score=${scoredOk}`);

  // 15. XP / Level calculation & Firebase config check
  const lv1 = computeLevelFromXp(0);
  const lv3 = computeLevelFromXp(260);
  check('XP progression & Firebase config', lv1.level === 1 && lv3.level === 3 && lv3.xpInLevel === 10 && isFirebaseConfigured(),
    `lv1=${lv1.level}, lv3=${lv3.level}(+${lv3.xpInLevel}), fb=${isFirebaseConfigured()}`);

  // 16. Mobile Fullscreen controls, PWA meta tags & Dynamic Equipped-Weapon Touch Button
  const fsBtns = document.querySelectorAll('[data-action="fullscreen"]');
  const hasAppleCapable = Boolean(document.querySelector('meta[name="apple-mobile-web-app-capable"][content="yes"]'));
  const hasViewportCover = (document.querySelector('meta[name="viewport"]')?.content || '').includes('viewport-fit=cover');
  const hasManifest = Boolean(document.querySelector('link[rel="manifest"]'));
  const itemBtn = document.getElementById('btn-fire');
  const itemIcon = document.getElementById('touch-item-icon');
  const itemAmmo = document.getElementById('touch-item-ammo');
  const noPlainFireText = itemBtn && !itemBtn.textContent.trim().toUpperCase().includes('FIRE');
  // Exercise empty -> roulette -> armed states directly through UIController.updateHUD
  const savedWep = playerKart.weaponId;
  const savedAmmo = playerKart.ammo;
  const savedRoulette = playerKart.rouletteTimer;
  playerKart.weaponId = null; playerKart.ammo = 0; playerKart.rouletteTimer = 0;
  ui.lastWeaponKey = '__force__';
  ui.updateHUD(arena, camera, weapons, 0.016, null);
  const emptyStateOk = itemBtn?.classList.contains('empty') && itemIcon?.innerHTML.includes('<svg') && itemAmmo?.classList.contains('hidden');
  playerKart.rouletteTimer = 0.5; playerKart.rouletteIndex = 1;
  ui.updateHUD(arena, camera, weapons, 0.016, null);
  const spinStateOk = itemBtn?.classList.contains('spinning') && itemIcon?.innerHTML.includes('<svg');
  playerKart.rouletteTimer = 0; playerKart.weaponId = 'rockets'; playerKart.ammo = 2;
  ui.updateHUD(arena, camera, weapons, 0.016, null);
  const armedStateOk = itemBtn?.classList.contains('armed') && itemAmmo?.textContent === 'x2' && !itemAmmo?.classList.contains('hidden');
  // Restore clean empty state & clear test overlay canvas
  playerKart.weaponId = savedWep; playerKart.ammo = savedAmmo; playerKart.rouletteTimer = savedRoulette;
  ui.lastWeaponKey = '__force__';
  ui.updateHUD(arena, camera, weapons, 0.016, null);
  ui.overlayCtx.clearRect(0, 0, ui.overlayCanvas.width, ui.overlayCanvas.height);
  check('Fullscreen UI & dynamic item button',
    fsBtns.length >= 3 && hasAppleCapable && hasViewportCover && hasManifest && noPlainFireText && emptyStateOk && spinStateOk && armedStateOk,
    `fsBtns=${fsBtns.length}, pwa=${hasAppleCapable && hasViewportCover && hasManifest}, btn=${emptyStateOk && spinStateOk && armedStateOk}`);

  // 17. Legendary Prism Nova, Crimson Visor & Mint Breeze skins, sculpted rounded driver, Blitz Coins Shop & Hidden Dev UI
  const kPrism = mkDummy('tPrism');
  kPrism.setLoadout({
    character: { style: 'classic', skinColor: 'peach', suitColor: 'cobalt', hat: 'none' },
    kart: { skin: 'prism_nova', chassis: 'cyber', primaryColor: 'crimson', accentColor: 'white', wheels: 'standard', spoiler: 'gt', trail: 'cyan' },
  });
  const prismTexOk = Boolean(kPrism.primaryMat.map);
  const prismCamMod = kPrism.skinDetailGroup.children.find((ch) => ch.userData?.prismSquircle);
  const prismDetailsOk =
    kPrism.skinDetailGroup.children.length >= 4 &&
    Boolean(prismCamMod) &&
    prismCamMod.userData.lensCount === 3 &&
    prismCamMod.userData.hasFlash === false &&
    prismCamMod.userData.hasRaisedLines === true &&
    prismCamMod.userData.hasRedDot === true &&
    (prismCamMod.userData.lensNormalOffset || 0) >= 0.02;
  const prismFlameOk = [0xf8f6f2, 0xffd5c8, 0xffb8a8, 0xf29a9a].includes(kPrism.getBoostFlameColor());
  const driverSculptedOk =
    Boolean(kPrism.driverUpperGroup) &&
    Boolean(kPrism.standardTorsoGroup) &&
    kPrism.standardTorsoGroup.children.length >= 16 &&
    Boolean(kPrism.androidTorsoGroup) &&
    kPrism.androidTorsoGroup.children.length >= 6;
  cleanup(kPrism);

  const kCrimson = mkDummy('tCrimson');
  kCrimson.setLoadout({
    character: { style: 'visor', skinColor: 'peach', suitColor: 'crimson', hat: 'none' },
    kart: { skin: 'crimson_visor', chassis: 'classic', primaryColor: 'cobalt', accentColor: 'white', wheels: 'standard', spoiler: 'classic', trail: 'cyan' },
  });
  const crimsonTexOk = Boolean(kCrimson.primaryMat.map);
  const crimsonVisorMod = kCrimson.skinDetailGroup.children.find((ch) => ch.userData?.crimsonFullscreenVisor);
  const clockSnap = getCrimsonVisorClockState();
  const nowRef = new Date();
  const expHourAng = ((nowRef.getHours() % 12) + nowRef.getMinutes() / 60) * ((Math.PI * 2) / 12) - Math.PI / 2;
  const expMinAng = (nowRef.getMinutes() + nowRef.getSeconds() / 60) * ((Math.PI * 2) / 60) - Math.PI / 2;
  const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const crimsonClockOk =
    clockSnap.hasTexture &&
    clockSnap.drawCount >= 1 &&
    clockSnap.pivotX === 572 &&
    clockSnap.pivotY === 256 &&
    angleDiff(clockSnap.hourAngle, expHourAng) < 0.02 &&
    angleDiff(clockSnap.minAngle, expMinAng) < 0.05;
  const crimsonDetailsOk =
    kCrimson.skinDetailGroup.children.length >= 5 &&
    Boolean(crimsonVisorMod) &&
    crimsonVisorMod.userData.fullscreenOled === true &&
    crimsonVisorMod.userData.hasYellowBorder === false &&
    crimsonVisorMod.userData.lensCount === 2 &&
    crimsonVisorMod.userData.hasPeriscope === true &&
    crimsonVisorMod.userData.hasBlueRings === false &&
    (crimsonVisorMod.userData.lensNormalOffset || 0) >= 0.025 &&
    crimsonClockOk;
  const crimsonFlameOk = [0xff243b, 0xff5a14, 0xff9f1c, 0xffd04d].includes(kCrimson.getBoostFlameColor());
  cleanup(kCrimson);

  const kMint = mkDummy('tMint');
  kMint.setLoadout({
    character: { style: 'classic', skinColor: 'peach', suitColor: 'lime', hat: 'none' },
    kart: { skin: 'mint_breeze', chassis: 'classic', primaryColor: 'crimson', accentColor: 'white', wheels: 'standard', spoiler: 'classic', trail: 'cyan' },
  });
  const mintTexOk = Boolean(kMint.primaryMat.map);
  const mintPillMod = kMint.skinDetailGroup.children.find((ch) => ch.userData?.mintCameraPill);
  const mintDetailsOk =
    kMint.skinDetailGroup.children.length >= 7 &&
    Boolean(mintPillMod) &&
    mintPillMod.userData.lensCount === 3 &&
    mintPillMod.userData.hasFlash === false;
  const mintFlameOk = [0x7fffd4, 0x7ee8c8, 0xffffff, 0xb8ffee].includes(kMint.getBoostFlameColor());
  cleanup(kMint);

  const starterMock = { unlockedItems: getStarterUnlockedKeys() };
  const allMock = { unlockedItems: getAllShopItemKeys() };
  const shopLocksOk =
    isItemUnlocked(starterMock, 'chassis', 'classic') &&
    !isItemUnlocked(starterMock, 'kartSkin', 'prism_nova') &&
    !isItemUnlocked(starterMock, 'kartSkin', 'crimson_visor') &&
    !isItemUnlocked(starterMock, 'kartSkin', 'mint_breeze') &&
    !isItemUnlocked(starterMock, 'chassis', 'cyber') &&
    isItemUnlocked(allMock, 'kartSkin', 'prism_nova') &&
    isItemUnlocked(allMock, 'kartSkin', 'crimson_visor') &&
    isItemUnlocked(allMock, 'kartSkin', 'mint_breeze');
  const settingsUiOk =
    Boolean(document.getElementById('btn-settings')) &&
    document.getElementById('settings-version')?.textContent === APP_VERSION &&
    Boolean(document.getElementById('dev-auth-modal')) &&
    Boolean(document.getElementById('dev-menu-modal')) &&
    DEV_PASS_SHA256.length === 64;
  check('Legendary skins (Prism Nova, Crimson Visor & Mint Breeze), driver & shop UI',
    prismTexOk && prismDetailsOk && prismFlameOk && crimsonTexOk && crimsonDetailsOk && crimsonFlameOk && mintTexOk && mintDetailsOk && mintFlameOk && driverSculptedOk && shopLocksOk && settingsUiOk,
    `prism=${prismTexOk && prismDetailsOk && prismFlameOk}, crimson=${crimsonTexOk && crimsonDetailsOk && crimsonFlameOk}, mint=${mintTexOk && mintDetailsOk && mintFlameOk}, driver=${driverSculptedOk}, shop=${shopLocksOk}`);

  // 18. Isolated Guest vs Google account storage & Sign-Out reset (account progress never leaks to Guest!)
  const prevGuestRaw = localStorage.getItem(GUEST_STORAGE_KEY);
  const prevCfgSnap = JSON.parse(JSON.stringify(state.playerConfig));
  const prevAuthSnap = { ...state.auth };
  const freshGuest = createFreshGuestProfile(state.playerConfig);
  savePlayerConfig(freshGuest, false);
  // Seed a deprecated shared v3 key to verify old mixed data never bleeds into Guest
  localStorage.setItem('blitz_kartz_profile_v3', JSON.stringify({ coins: 88888, totalKOs: 77, xp: 5000 }));
  // Simulate signed-in Google account with high stats, coins, Prism Nova unlocked, and Dev Access
  state.auth.mode = 'google';
  state.auth.uid = 'test-google-uid';
  state.auth.email = 'test@example.com';
  devSessionUnlocked = true;
  applyProfileToLiveGarage({
    ...freshGuest,
    nickname: 'CLOUDPRO',
    coins: 99999,
    xp: 2500,
    level: computeLevelFromXp(2500).level,
    totalKOs: 88,
    wins: 12,
    totalMatches: 20,
    unlockedItems: getAllShopItemKeys(),
    kart: { ...freshGuest.kart, skin: 'prism_nova' },
    isDevAccount: true,
  });
  persistActiveProfile(false); // Must NOT overwrite GUEST_STORAGE_KEY!
  const guestStillCleanBeforeSignOut = JSON.parse(localStorage.getItem(GUEST_STORAGE_KEY) || '{}').coins === freshGuest.coins;
  // Simulate Sign Out -> live state must reset immediately back to clean Guest profile!
  resetLiveStateToGuest();
  const signOutResetOk =
    state.auth.mode === 'guest' &&
    state.playerConfig.coins === freshGuest.coins &&
    state.playerConfig.totalKOs === 0 &&
    state.playerConfig.level === 1 &&
    state.playerConfig.isDevAccount === false &&
    state.playerConfig.kart.skin === 'none' &&
    !isItemUnlocked(state.playerConfig, 'kartSkin', 'prism_nova') &&
    devSessionUnlocked === false &&
    localStorage.getItem('blitz_kartz_profile_v3') === null;
  // Restore original state & guest localStorage cleanly
  if (prevGuestRaw === null) localStorage.removeItem(GUEST_STORAGE_KEY);
  else localStorage.setItem(GUEST_STORAGE_KEY, prevGuestRaw);
  Object.assign(state.auth, prevAuthSnap);
  applyProfileToLiveGarage(prevCfgSnap, false);
  check('Guest vs Google isolation & Sign-Out reset',
    guestStillCleanBeforeSignOut && signOutResetOk,
    `guestIsolated=${guestStillCleanBeforeSignOut}, resetOk=${signOutResetOk}`);

  // 19. Auto-generated 3D customization thumbnails & emoji-free vector Garage UI
  const thumbsGenerated = ensureThumbnails('all');
  ui.syncCustomizationUI();
  const thumbCount = getThumbnailCacheSize();
  const renderedImgs = [...document.querySelectorAll('#menu-overlay img.thumb-3d')]
    .filter((img) => img.getAttribute('src')?.startsWith('data:image/png'));
  const tabSvgs = document.querySelectorAll('.garage-tab svg.tab-svg').length;
  const menuText = document.getElementById('menu-overlay')?.innerText || '';
  const noMenuEmojis = !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(menuText);
  check('3D Garage thumbnails & vector UI icons',
    thumbsGenerated && thumbCount >= 27 && renderedImgs.length >= 27 && tabSvgs === 3 && noMenuEmojis,
    `cached=${thumbCount}, imgs=${renderedImgs.length}, tabSvgs=${tabSvgs}, emojiFree=${noMenuEmojis}`);

  // 20. Garage 3D preview mouse/touch orbit, vertical tilt clamp, inertia & auto-spin resume
  const prevOrbitSnap = {
    angle: menuOrbitAngle,
    pitch: menuOrbitPitch,
    yv: menuOrbitYawVel,
    pv: menuOrbitPitchVel,
    delay: menuAutoSpinDelay,
    blend: menuAutoSpinBlend,
  };
  updateMenuCamera(0.016);
  const hasGrabCursorClass = canvas.classList.contains('orbit-ready');
  // Dragging inside the right Garage panel must NOT start orbit drag
  const menuCardEl = document.querySelector('#menu-overlay .menu-card');
  menuCardEl?.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 91, clientX: 900, clientY: 300, button: 0, bubbles: true }));
  const ignoresPanelDrag = !menuDrag.active;
  // Dragging on the left 3D preview canvas must rotate yaw & pitch and set grabbing cursor
  const angleBeforeDrag = menuOrbitAngle;
  const pitchBeforeDrag = menuOrbitPitch;
  canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 92, pointerType: 'mouse', clientX: 240, clientY: 340, button: 0, bubbles: true }));
  const grabbingOnDown = menuDrag.active && document.body.classList.contains('orbit-dragging');
  menuDrag.lastTime = performance.now() - 25;
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 92, pointerType: 'mouse', clientX: 380, clientY: 390, bubbles: true }));
  const angleAfterDrag = menuOrbitAngle;
  const pitchAfterDrag = menuOrbitPitch;
  const yawMoved = angleAfterDrag < angleBeforeDrag - 0.8;
  const pitchTiltedSafely = pitchAfterDrag > pitchBeforeDrag + 0.1 && pitchAfterDrag <= MENU_PITCH_MAX;
  // Extreme downward drag up-tilt / upward drag down-tilt stays clamped above floor
  menuDrag.lastTime = performance.now() - 25;
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 92, pointerType: 'mouse', clientX: 460, clientY: -2000, bubbles: true }));
  const minPitchSafe = menuOrbitPitch === MENU_PITCH_MIN && camera.position.y > playerKart.y;
  menuDrag.lastTime = performance.now() - 20;
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 92, pointerType: 'mouse', clientX: 540, clientY: 380, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 92, pointerType: 'mouse', clientX: 540, clientY: 380, bubbles: true }));
  const releasedCleanly = !menuDrag.active && !document.body.classList.contains('orbit-dragging');
  // Inertia coasts and damps smoothly while auto-spin stays paused during 2.5s delay
  const velAtRelease = Math.abs(menuOrbitYawVel);
  const angleAtRelease = menuOrbitAngle;
  for (let i = 0; i < 15; i++) updateMenuCamera(0.05); // 0.75s elapsed (< 2.5s)
  const inertiaCoasted = Math.abs(menuOrbitAngle - angleAtRelease) > 0.05 && Math.abs(menuOrbitYawVel) < velAtRelease;
  const autoPausedDuringDelay = menuAutoSpinDelay > 1.0 && menuAutoSpinBlend === 0;
  // After ~2.5s total idle, auto-spin gently resumes
  for (let i = 0; i < 45; i++) updateMenuCamera(0.06); // +2.7s elapsed
  const angleBeforeResume = menuOrbitAngle;
  updateMenuCamera(0.1);
  const autoResumed = menuAutoSpinBlend > 0.15 && menuOrbitAngle > angleBeforeResume;
  // Restore camera orbit state
  menuOrbitAngle = prevOrbitSnap.angle;
  menuOrbitPitch = prevOrbitSnap.pitch;
  menuOrbitYawVel = prevOrbitSnap.yv;
  menuOrbitPitchVel = prevOrbitSnap.pv;
  menuAutoSpinDelay = prevOrbitSnap.delay;
  menuAutoSpinBlend = prevOrbitSnap.blend;
  updateMenuCamera(0.016);
  check('Garage 3D preview orbit, tilt, inertia & auto-resume',
    hasGrabCursorClass && ignoresPanelDrag && grabbingOnDown && yawMoved && pitchTiltedSafely && minPitchSafe && releasedCleanly && inertiaCoasted && autoPausedDuringDelay && autoResumed,
    `grab=${hasGrabCursorClass && grabbingOnDown}, uiSafe=${ignoresPanelDrag}, tilt=${pitchTiltedSafely && minPitchSafe}, inertia=${inertiaCoasted}, resume=${autoPausedDuringDelay && autoResumed}`);

  // 21. AI Opponents options (2, 4, 6; default 4) & exact Solo bot spawn across FFA, CTF, Racing
  const botBtns = [...document.querySelectorAll('#bot-count-group button')].map((b) => b.dataset.bots);
  const botBtnsOk = botBtns.join(',') === '2,4,6' && DEFAULT_BOT_COUNT === 4;
  const prevBots = state.botCount;
  const prevGm = state.gameMode;
  let exactSpawnsOk = true;
  for (const gm of ['ffa', 'ctf', 'race']) {
    for (const cnt of [2, 4, 6]) {
      state.gameMode = gm;
      state.botCount = cnt;
      rebuildSoloBots();
      const spawnedBots = state.karts.filter((k) => !k.isPlayer).length;
      if (spawnedBots !== cnt) exactSpawnsOk = false;
    }
  }
  removeAllNonPlayerKarts();
  state.botCount = prevBots;
  state.gameMode = prevGm;
  check('AI Opponents 2/4/6 & exact Solo spawn count',
    botBtnsOk && exactSpawnsOk,
    `btns=[${botBtns.join(',')}], def=${DEFAULT_BOT_COUNT}, exactAllModes=${exactSpawnsOk}`);

  // 22. Outer Space theme visuals (starfield, ringed planet, asteroids, satellites) across Arena & Racing
  const prevThemeId = arena.themeId;
  const themeBtns = [...document.querySelectorAll('#theme-grid button')].map((b) => b.dataset.theme);
  arena.setTheme('space');
  const spaceArenaProps = arena.spaceProps.length;
  const noCloudsInSpace = arena.clouds.length === 0;
  arena.setLayoutMode('race');
  const spaceRaceProps = arena.spaceProps.length;
  const spaceRaceBoxes = arena.itemBoxes.length;
  arena.setLayoutMode('arena');
  arena.setTheme(prevThemeId);
  arena.setCenterBoxVisible(false);
  check('Outer Space theme visuals & arena/race support',
    themeBtns.includes('space') && spaceArenaProps >= 26 && noCloudsInSpace && spaceRaceProps >= 26 && spaceRaceBoxes === 12,
    `themes=[${themeBtns.join(',')}], spaceProps=${spaceArenaProps}, raceBoxes=${spaceRaceBoxes}`);

  // 23. Racing 3-lap circuit, anti-skip checkpoints, guardrail clamp & AI rubber-banding
  arena.setLayoutMode('race');
  race.setActive(true);
  const rKart = mkDummy('tRacer');
  const rBot = mkDummy('tRaceBot');
  const grid = arena.raceTrack.data.gridSpawns;
  rKart.resetForMatch(grid[0]);
  rBot.resetForMatch(grid[1]);
  race.reset([rKart, rBot]);
  // Reverse across start line must NOT skip a lap
  const sf = arena.raceTrack.data.checkpoints[0];
  rKart.x = sf.x - sf.tx * 8;
  rKart.z = sf.z - sf.tz * 8;
  race.update(0.05, [rKart, rBot]);
  rKart.x = sf.x + sf.tx * 8;
  rKart.z = sf.z + sf.tz * 8;
  race.update(0.05, [rKart, rBot]);
  const antiSkipOk = rKart.raceLap === 1 && !rKart.raceFinished;
  // Advance cleanly through all ordered checkpoints for 3 full laps
  const cps = arena.raceTrack.data.checkpoints;
  let lapAdvanceCount = 0;
  let finishedRace = false;
  for (let lapIdx = 0; lapIdx < RACE_LAPS; lapIdx++) {
    for (let cpIdx = 1; cpIdx < cps.length; cpIdx++) {
      rKart.x = cps[cpIdx].x + cps[cpIdx].tx * 4;
      rKart.z = cps[cpIdx].z + cps[cpIdx].tz * 4;
      race.update(0.05, [rKart, rBot]);
    }
    rKart.x = sf.x + sf.tx * 8;
    rKart.z = sf.z + sf.tz * 8;
    race.update(0.05, [rKart, rBot], {
      onLapAdvance: () => { lapAdvanceCount += 1; },
      onKartFinish: () => { finishedRace = true; },
    });
  }
  // Guardrail spline collision clamps out-of-bounds kart cleanly inside track width
  rBot.x = sf.x + sf.rx * 25;
  rBot.z = sf.z + sf.rz * 25;
  arena.resolveKartCollisions(rBot, null, null);
  const clampedProj = arena.raceTrack.projectPoint(rBot.x, rBot.z);
  const railClampOk = Math.abs(clampedProj.lat) <= arena.raceTrack.data.halfWidth - rBot.radius + 0.05;
  // AI racing steering, balanced competitive speed/accel/rubber-band & FFA/CTF isolation check
  rKart.isPlayer = true;
  rBot.raceProgress = 100;
  rKart.raceProgress = 100;
  ai.assignBrain(rBot, 0); // pack rival (90%-93%)
  ai.computeInput(rBot, [rKart, rBot], arena, weapons, 0.016, null, race);
  const packSpeedOk = rBot.aiSpeedMult >= 0.9 && rBot.aiSpeedMult <= 0.931;
  ai.assignBrain(rBot, 2); // lead rival (95%-96%)
  const rAiBase = ai.computeInput(rBot, [rKart, rBot], arena, weapons, 0.016, null, race);
  const leadSpeedOk = rBot.aiSpeedMult >= 0.95 && rBot.aiSpeedMult <= 0.961 && rBot.aiAccelMult >= 0.92;
  // Far behind player -> gentle catch-up rubber-banding capped <= 102%
  rBot.raceProgress = 50;
  rKart.raceProgress = 260;
  ai.computeInput(rBot, [rKart, rBot], arena, weapons, 0.016, null, race);
  const behindCapOk = rBot.aiSpeedMult > 0.96 && rBot.aiSpeedMult <= 1.021;
  // Far ahead of player -> holds steady competitive 91%-93% pace (never drops to 78%)
  rBot.raceProgress = 320;
  rKart.raceProgress = 120;
  ai.computeInput(rBot, [rKart, rBot], arena, weapons, 0.016, null, race);
  const aheadPaceOk = rBot.aiSpeedMult >= 0.91 && rBot.aiSpeedMult <= 0.935;
  // FFA/CTF AI remains untouched (1.0 / 1.0)
  ai.computeInput(rBot, [rKart, rBot], arena, weapons, 0.016, null, null);
  const ffaUntouchedOk = rBot.aiSpeedMult === 1 && rBot.aiAccelMult === 1;
  const aiRaceOk = rAiBase.throttle > 0.5 && Number.isFinite(rAiBase.steer) && packSpeedOk && leadSpeedOk && behindCapOk && aheadPaceOk && ffaUntouchedOk;
  const raceBtnOk = Boolean(document.querySelector('#gamemode-grid button[data-gamemode="race"] svg'));
  cleanup(rKart);
  cleanup(rBot);
  race.setActive(false);
  arena.setLayoutMode('arena');
  arena.setCenterBoxVisible(false);
  check('Racing 3-lap circuit, anti-skip checkpoints & balanced competitive AI',
    antiSkipOk && lapAdvanceCount === 2 && finishedRace && railClampOk && aiRaceOk && raceBtnOk,
    `antiSkip=${antiSkipOk}, laps=${lapAdvanceCount + 1}, finish=${finishedRace}, rail=${railClampOk}, bal=${packSpeedOk && leadSpeedOk && behindCapOk && aheadPaceOk && ffaUntouchedOk}`);

  // 24. Dev-Only "Neon Sandbox" empty test map (hidden from public themes, 0 bots, 0 obstacles, stats protected)
  const publicThemesOnly = [...document.querySelectorAll('#theme-grid button')].every((b) => b.dataset.theme !== 'sandbox') &&
    !Object.prototype.hasOwnProperty.call(ARENA_THEMES, 'sandbox');
  const devBtnPresent = Boolean(document.querySelector('#dev-menu-modal #btn-dev-neon-sandbox'));
  const statsBefore = {
    mp: state.playerConfig.totalMatches,
    wins: state.playerConfig.wins,
    kos: state.playerConfig.totalKOs,
    coins: state.playerConfig.coins,
    savedTheme: state.playerConfig.theme,
  };
  startDevSandbox();
  const sbModeOk = state.devSandbox && state.phase === 'playing' && arena.layoutMode === 'sandbox' && arena.themeId === 'neon';
  const sbZeroBotsOk = state.karts.length === 1 && state.karts[0].isPlayer;
  const sbZeroObsOk = arena.solids.length === 0 && arena.crates.length === 0 && arena.itemBoxes.length === 0 && arena.boostPads.length === 0;
  const sbFlatFloorOk = arena.sampleSurface(0, 0, 0).groundY === 0 && arena.sampleSurface(-31, -30, 0).groundY === 0;
  const kWall = mkDummy('tSbWall');
  kWall.resetForMatch({ x: 75, y: 0, z: 0, heading: Math.PI / 2 });
  arena.resolveKartCollisions(kWall, null, null);
  const sbPerimeterOk = kWall.x <= 63 - kWall.radius + 0.05;
  cleanup(kWall);
  const sbHudOk = !document.getElementById('hud-sandbox-bar')?.classList.contains('hidden') &&
    document.getElementById('hud-timer')?.classList.contains('hidden');
  finishMatch(false); // Must be blocked in Dev Sandbox so stats/coins never change!
  const sbStatsProtected =
    state.phase === 'playing' &&
    state.playerConfig.totalMatches === statsBefore.mp &&
    state.playerConfig.wins === statsBefore.wins &&
    state.playerConfig.totalKOs === statsBefore.kos &&
    state.playerConfig.coins === statsBefore.coins &&
    state.playerConfig.theme === statsBefore.savedTheme;
  // Cleanly restore Garage menu state after sandbox self-test
  state.devSandbox = false;
  state.phase = 'menu';
  state.theme = normalizeThemeId(statsBefore.savedTheme);
  arena.setTheme(state.theme);
  placeMenuShowcaseKart();
  ui.setPhase('menu');
  input.updateTouchVisibility(false);
  document.body.classList.remove('touch-active');
  check('Dev-only Neon Sandbox (0 bots, 0 obstacles, stats safe)',
    publicThemesOnly && devBtnPresent && sbModeOk && sbZeroBotsOk && sbZeroObsOk && sbFlatFloorOk && sbPerimeterOk && sbHudOk && sbStatsProtected,
    `hidden=${publicThemesOnly && devBtnPresent}, mode=${sbModeOk}, bots=0:${sbZeroBotsOk}, obs=0:${sbZeroObsOk && sbFlatFloorOk}, wall=${sbPerimeterOk}, hud=${sbHudOk}, statsSafe=${sbStatsProtected}`);

  // 25. Garage showcase resets shield/invincibility wireframe bubble, boost & active combat states
  playerKart.isShowcasePreview = false;
  playerKart.shieldTimer = 4.5;
  playerKart.invulnTimer = 1.6;
  playerKart.boostTimer = 2.0;
  playerKart.nitroTimer = 1.8;
  playerKart.hitFlashTimer = 0.12;
  playerKart.weaponId = 'shield';
  playerKart.ammo = 1;
  playerKart.shieldMesh.visible = true;
  placeMenuShowcaseKart();
  playerKart.updateVisuals(0.016, 0, 3.46);
  playerKart.setLoadout(playerKart.loadout);
  const garageFxCleared =
    playerKart.isShowcasePreview === true &&
    playerKart.shieldTimer === 0 &&
    playerKart.invulnTimer === 0 &&
    playerKart.boostTimer === 0 &&
    playerKart.nitroTimer === 0 &&
    playerKart.hitFlashTimer === 0 &&
    playerKart.weaponId === null &&
    playerKart.shieldMesh.visible === false &&
    playerKart.root.visible === true;
  check('Garage showcase clears shield bubble & power-up FX',
    garageFxCleared,
    `shieldVis=${playerKart.shieldMesh.visible}, timersZero=${playerKart.shieldTimer === 0 && playerKart.invulnTimer === 0 && playerKart.boostTimer === 0}`);

  // 26. Dynamic procedural Web Audio soundtrack (5 tracks incl. 160 BPM FFA Boss Battle, +12% tempo, volume & tab pause)
  const expectedTracks = ['garage', 'sunny', 'neon', 'space', 'boss_ffa'];
  const allTracksDefined = expectedTracks.every((id) => {
    const tr = MUSIC_TRACKS[id];
    const hasMelody = Array.isArray(tr?.lead) || Array.isArray(tr?.guitarLead);
    return tr && tr.steps >= 64 && tr.bpm >= 100 && Array.isArray(tr.kick) && Array.isArray(tr.bass) && hasMelody;
  });
  const bossTrack = MUSIC_TRACKS.boss_ffa;
  const bossArraysOk = Boolean(
    bossTrack &&
    ['kick', 'snare', 'hat', 'crash', 'tom', 'bass', 'guitarRiff', 'guitarLead', 'guitarHarmony', 'arp'].every(
      (k) => Array.isArray(bossTrack[k]) && bossTrack[k].length === 896
    )
  );
  const bossSectionsOk = Boolean(
    bossTrack?.sections?.length === 5 &&
    bossTrack.sections.reduce((sum, s) => sum + s.bars, 0) === 56
  );
  const hasHarmony = bossTrack?.guitarHarmony?.some((n) => n > 0);
  const hasCrash = bossTrack?.crash?.some((n) => n > 0);
  const hasTom = bossTrack?.tom?.some((n) => n > 0);
  const breakdownRests = bossTrack?.guitarRiff?.slice(32 * 16, 40 * 16).filter((n) => n === 0).length || 0;
  const a1Riff = bossTrack?.guitarRiff?.slice(0, 64).join(',');
  const a2Riff = bossTrack?.guitarRiff?.slice(64, 128).join(',');
  const fillsAll4thOk = [3, 7, 11, 15, 19, 23, 27, 31, 35, 39, 43, 47, 51, 55].every((bar) => {
    const off = bar * 16 + 8;
    let tomHits = 0;
    let snareHits = 0;
    for (let s = 0; s < 8; s++) {
      if (bossTrack.tom[off + s] > 0) tomHits += 1;
      if (bossTrack.snare[off + s] > 0) snareHits += 1;
    }
    return tomHits + snareHits >= 2;
  });
  const bossSpecOk = Boolean(
    bossTrack &&
    bossTrack.bpm === 160 &&
    bossTrack.bars === 56 &&
    bossTrack.steps === 896 &&
    bossArraysOk &&
    bossSectionsOk &&
    hasHarmony &&
    hasCrash &&
    hasTom &&
    breakdownRests >= 50 &&
    a1Riff !== a2Riff &&
    fillsAll4thOk
  );
  const distinctBpms = new Set(expectedTracks.map((id) => MUSIC_TRACKS[id].bpm)).size === 5;
  const savedTrack = audio.currentTrackId;
  const savedHurry = audio.musicHurry;
  const savedMVol = audio.musicVolume;
  const savedHidden = audio.tabHidden;
  audio.setMusicTrack('boss_ffa');
  audio.setMusicTempoBoost(false);
  const normalBpm = audio.getEffectiveBpm();
  audio.setMusicTempoBoost(true);
  const hurryBpm = audio.getEffectiveBpm();
  const tempoBoostOk = Math.abs(hurryBpm / normalBpm - HURRY_TEMPO_MULT) < 0.005;
  audio.setMusicVolume(0.5);
  const musicVolOk = Math.abs(audio.musicVolume - 0.5) < 0.001;
  audio.setTabHidden(true);
  const tabPauseOk = audio.tabHidden === true && audio.schedulerTimer === null;
  audio.setTabHidden(savedHidden);
  audio.setMusicVolume(savedMVol);
  audio.setMusicTrack(savedTrack);
  audio.setMusicTempoBoost(savedHurry);
  const musicUiOk = Boolean(document.getElementById('input-music-vol')) && Boolean(document.getElementById('btn-music-toggle'));
  check('Procedural soundtrack (5 tracks incl. 56-bar FFA Boss Battle, +12% tempo, tab pause)',
    allTracksDefined && bossSpecOk && distinctBpms && tempoBoostOk && musicVolOk && tabPauseOk && musicUiOk,
    `tracks=5:${allTracksDefined && distinctBpms}, boss56=${bossSpecOk}, rests=${breakdownRests}, fills=${fillsAll4thOk}, bpm=${normalBpm}->${hurryBpm}`);

  // 27. Spacebar focus blur, quick-tap & hold firing for all 6 power-ups (incl. Minigun)
  const prevPhaseForFire = state.phase;
  const prevPlayerPos = { x: playerKart.x, y: playerKart.y, z: playerKart.z, h: playerKart.heading };
  state.phase = 'playing';
  playerKart.resetForMatch({ x: 0, y: 0, z: 20, heading: Math.PI });
  // Simulate a UI button still holding focus when Spacebar is pressed during an active match
  document.getElementById('btn-play')?.focus();
  let allSixFiredOk = true;
  let minigunBurstOk = false;
  for (const wId of ['minigun', 'rockets', 'spread', 'mines', 'shield', 'nitro']) {
    weapons.grantWeaponImmediate(playerKart, wId);
    const startAmmo = playerKart.ammo;
    // Test quick tap (keydown + keyup before sample()) using e.code === 'Space' / e.key === ' '
    input.clearInputs();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
    const tapSample = input.sample();
    const firedTap = tapSample.fire && weapons.fireWeapon(playerKart, state.karts, arena, particles, null);
    if (!firedTap || playerKart.ammo !== startAmmo - 1) allSixFiredOk = false;

    // Test holding Spacebar for rapid-fire Minigun bursts
    if (wId === 'minigun') {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
      let extraShots = 0;
      for (let f = 0; f < 10; f++) {
        playerKart.fireCooldown = Math.max(0, playerKart.fireCooldown - 0.04);
        const holdSample = input.sample();
        if (holdSample.fire && weapons.fireWeapon(playerKart, state.karts, arena, particles, null)) {
          extraShots += 1;
        }
      }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
      minigunBurstOk = extraShots >= 3 && playerKart.ammo === startAmmo - 1 - extraShots;
    }
  }
  const focusBlurredOk = document.activeElement !== document.getElementById('btn-play');
  weapons.clearAll();
  input.clearInputs();
  state.phase = prevPhaseForFire;
  playerKart.x = prevPlayerPos.x; playerKart.y = prevPlayerPos.y; playerKart.z = prevPlayerPos.z; playerKart.heading = prevPlayerPos.h;
  placeMenuShowcaseKart();
  check('Spacebar focus blur, tap/hold firing & Minigun burst (all 6 items)',
    allSixFiredOk && minigunBurstOk && focusBlurredOk,
    `all6=${allSixFiredOk}, minigunBurst=${minigunBurstOk}, blurred=${focusBlurredOk}`);

  // 28. Web Audio resilience: limiter, onstatechange recovery, NaN/zero-ramp immunity, clean unmute restart & node cleanup
  const prevAudioMuted = audio.muted;
  const prevSfxVol = audio.volume;
  const prevMusicVol = audio.musicVolume;
  const prevTrack = audio.currentTrackId;
  audio.unlock();
  let audioSafeOk = true;
  try {
    // Hammer all AudioParam paths with NaN / 0 / negative values to confirm zero throws & zero NaN bus poisoning
    audio.setMuted(false);
    audio.setVolume(NaN);
    audio.setMusicVolume(NaN);
    audio.setMusicDuck(NaN);
    audio.updateEngine(NaN, true, true, NaN, true);
    audio.playExplosion(NaN);
    audio._tone(0, NaN, 0, 'sine', 0, NaN);
    audio._noiseBurst(0, NaN, NaN, 0, NaN);
    audio._mKick(NaN, 0);
    audio._mSnare(NaN, 0, false);
    audio._mHat(NaN, false, 0);
    audio._mSynth(0, NaN, 0, { vol: 0, cutoff: 0, cutoffPeak: NaN });
    audio._mPad(NaN, NaN, 0, { vol: 0 });
    audio._mGuitarChord(NaN, NaN, 0, 0, true);
    audio._mGuitarLead(NaN, NaN, 0, 0);
    audio._mGuitarHarmony(NaN, NaN, 0, 0);
    audio._mTom(NaN, 1, 0);
    audio._mCrash(NaN, 0);
  } catch {
    audioSafeOk = false;
  }
  const finiteBusOk =
    Number.isFinite(audio.volume) &&
    Number.isFinite(audio.musicVolume) &&
    Number.isFinite(audio.musicDuck) &&
    (!audio.masterMuteGain || Number.isFinite(audio.masterMuteGain.gain.value)) &&
    (!audio.masterGain || Number.isFinite(audio.masterGain.gain.value)) &&
    (!audio.musicGain || Number.isFinite(audio.musicGain.gain.value)) &&
    (!audio.engineGain || Number.isFinite(audio.engineGain.gain.value));

  // Verify Mute -> Unmute safely stops and restarts a single scheduler loop with fresh clock
  audio.setVolume(prevSfxVol);
  audio.setMusicVolume(Math.max(0.5, prevMusicVol));
  audio.setMuted(true);
  const stoppedOnMute = audio.schedulerTimer === null;
  audio.setMuted(false);
  const timerAfterUnmute1 = audio.schedulerTimer;
  audio.ensureTrackPlaying(true);
  const timerAfterRestart = audio.schedulerTimer;
  const singleLoopOk = stoppedOnMute && timerAfterUnmute1 !== null && timerAfterRestart !== null && timerAfterRestart !== timerAfterUnmute1;

  // Verify Tab Hide -> Return resets stale nextNoteTime so notes never stall or burst-fire
  audio.setTabHidden(true);
  audio.nextNoteTime = -999;
  audio.setTabHidden(false);
  const clockRecoveredOk = !audio.ctx || (Number.isFinite(audio.nextNoteTime) && audio.nextNoteTime >= audio.ctx.currentTime);

  const diag = audio.getDiagnostics();
  const limiterHookOk = !audio.ctx || (diag.hasLimiter && diag.hasStateChangeHook);

  // Restore original audio preferences
  audio.setMusicTrack(prevTrack);
  audio.setVolume(prevSfxVol);
  audio.setMusicVolume(prevMusicVol);
  audio.setMuted(prevAudioMuted);

  check('Web Audio resilience: limiter, onstatechange, NaN/zero guard & unmute recovery',
    audioSafeOk && finiteBusOk && singleLoopOk && clockRecoveredOk && limiterHookOk,
    `safe=${audioSafeOk}, finite=${finiteBusOk}, singleLoop=${singleLoopOk}, clock=${clockRecoveredOk}, limiter=${limiterHookOk}`);

  // 29. Legendary Character "Android" (shop, migration, 3D thumb, antennae wobble, crown nesting & UI)
  const androidDef = CHARACTER_STYLES.find((s) => s.id === 'android');
  const androidKey = shopItemKey('charStyle', 'android');
  const androidInAll = getAllShopItemKeys().includes(androidKey);
  const androidNotStarter = !getStarterUnlockedKeys().includes(androidKey);
  const legacyMigratedOk =
    migrateLegacyShopKey('charStyle:droid_bot') === 'charStyle:android' &&
    normalizeLoadout({ character: { style: 'droid_bot' } }).character.style === 'android';
  const androidShopOk = Boolean(
    androidDef &&
    androidDef.label === 'Android' &&
    androidDef.tier === 'LEGENDARY' &&
    androidDef.price === 2600 &&
    androidInAll &&
    androidNotStarter &&
    legacyMigratedOk &&
    !isItemUnlocked({ unlockedItems: getStarterUnlockedKeys() }, 'charStyle', 'android') &&
    isItemUnlocked({ unlockedItems: getAllShopItemKeys() }, 'charStyle', 'android')
  );
  const prevLoadoutForAndroid = normalizeLoadout(playerKart.loadout);
  const androidTestLoadout = normalizeLoadout({ character: { style: 'android', hat: 'crown' } });
  playerKart.setLoadout(androidTestLoadout);
  const androidMeshOk = Boolean(
    playerKart.androidTorsoGroup?.visible === true &&
    playerKart.standardTorsoGroup?.visible === false &&
    playerKart.headSphere?.visible === false &&
    playerKart.androidAntennaPivots?.length === 2
  );
  const crownOffsetOk = Boolean(
    ANDROID_RADIUS === 0.44 &&
    Math.abs(playerKart.hatAnchor.position.y - (-0.04)) < 0.001 &&
    Math.abs(playerKart.hatAnchor.scale.x - 0.82) < 0.001
  );
  const antBefore = playerKart.androidAntennaPivots.map((p) => p.rotation.z);
  const prevSpdForAnt = playerKart.speed;
  const prevBoostForAnt = playerKart.boostTimer;
  playerKart.speed = 34;
  playerKart.boostTimer = 1.0;
  for (let i = 0; i < 6; i++) playerKart.updateVisuals(0.05, 0.35, 3.46);
  const antAfter = playerKart.androidAntennaPivots.map((p) => p.rotation.z);
  const antMovedOk = antAfter.some((val, idx) => Math.abs(val - antBefore[idx]) > 0.02);
  playerKart.speed = prevSpdForAnt;
  playerKart.boostTimer = prevBoostForAnt;
  playerKart.setLoadout(prevLoadoutForAndroid);
  placeMenuShowcaseKart();

  const androidCard = document.querySelector('#char-style-grid .chip-android.legendary');
  const androidThumbSrc = androidCard?.querySelector('img.thumb-3d')?.getAttribute('src') || '';
  const androidUiOk = Boolean(
    androidCard &&
    androidCard.querySelector('.chip-label')?.textContent === 'Android' &&
    androidCard.querySelector('.legendary-tag')?.textContent === 'LEGENDARY' &&
    androidThumbSrc.startsWith('data:image/png') &&
    !/droid\s*bot/i.test(androidCard.innerText || '') &&
    !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(androidCard.innerText || '')
  );

  check('Legendary Android character (shop, migration, 3D thumb, antennae & hat)',
    androidShopOk && androidMeshOk && crownOffsetOk && antMovedOk && androidUiOk,
    `shop=${androidShopOk}, mesh=${androidMeshOk}, hat=${crownOffsetOk}, antWobble=${antMovedOk}, ui=${androidUiOk}`);

  // 30. Arena ramp single solid wedge mesh, +0.065 boost normal offset & camera near >= 0.5
  let rampWedgeCount = 0;
  let rampSlabCount = 0;
  let rampBoostCount = 0;
  let rampWedgeOk = true;
  let rampBoostOk = true;
  arena.group.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.userData?.isRampWedge) {
      rampWedgeCount += 1;
      const g = obj.geometry;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const allDoubleSide = mats.every((m) => m?.side === THREE.DoubleSide);
      if (
        obj.userData.singleSolidRamp !== true ||
        obj.frustumCulled !== false ||
        !allDoubleSide ||
        !g?.boundingBox ||
        !g?.boundingSphere ||
        !g?.attributes?.normal
      ) {
        rampWedgeOk = false;
      }
    } else if (obj.userData?.isRampSlab) {
      rampSlabCount += 1;
    } else if (obj.userData?.isRampBoost) {
      rampBoostCount += 1;
      if (
        obj.frustumCulled !== false ||
        obj.material?.polygonOffset !== true ||
        (obj.userData.normalOffset || 0) < 0.06 ||
        obj.position.y < 0.06
      ) {
        rampBoostOk = false;
      }
    }
  });
  const camNearOk = camera.near >= 0.5;
  check('Arena ramp single solid wedge, +0.065 boost offset & cam near>=0.5',
    rampWedgeCount === arena.ramps.length &&
    rampSlabCount === 0 &&
    rampBoostCount >= 8 &&
    rampWedgeOk &&
    rampBoostOk &&
    camNearOk,
    `wedges=${rampWedgeCount}:${rampWedgeOk}, dupSlabs=${rampSlabCount}, boosts=${rampBoostCount}:${rampBoostOk}, near=${camera.near}`);

  // 31. iPadOS / iOS Safari Web Audio unlock (playback audioSession, 1-sample silent buffer & sync touchend)
  window.dispatchEvent(new Event('touchend'));
  const iosDiag = audio.getDiagnostics();
  const iosAudioOk =
    audio.unlocked === true &&
    iosDiag.silentUnlockCount >= 1 &&
    iosDiag.silentUnlockPlayed === true &&
    typeof audio._enablePlaybackAudioSession === 'function' &&
    typeof audio._playSilentUnlockBuffer === 'function';
  check('iPadOS Safari audio unlock (audioSession, silent buffer & touchend)',
    iosAudioOk,
    `unlocked=${audio.unlocked}, silentCount=${iosDiag.silentUnlockCount}, session=${iosDiag.audioSessionType}`);

  // 32. Floating thumbstick pixel-exact alignment across touch sizes (zero transform/scale offset)
  const touchEl = document.getElementById('touch-controls');
  const joyZoneEl = document.getElementById('joystick-zone');
  const joyBaseEl = document.getElementById('joystick-base');
  const joyKnobEl = document.getElementById('joystick-knob');
  const hudLayerEl = document.getElementById('hud-layer');
  const prevTouchHidden = touchEl ? touchEl.classList.contains('hidden') : true;
  const prevSizeClasses = ['touch-size-small', 'touch-size-normal', 'touch-size-large']
    .filter((cls) => touchEl?.classList.contains(cls));
  let joyAlignOk = true;
  let joyAlignDetail = '';
  if (touchEl && joyZoneEl && joyBaseEl && joyKnobEl && hudLayerEl) {
    touchEl.classList.remove('hidden');
    const zHud = parseInt(getComputedStyle(hudLayerEl).zIndex || '0', 10);
    const zTouch = parseInt(getComputedStyle(touchEl).zIndex || '0', 10);
    const zoneStyle = getComputedStyle(joyZoneEl);
    const zoneRect = joyZoneEl.getBoundingClientRect();
    const layoutOk =
      zoneStyle.position === 'fixed' &&
      zoneStyle.transform === 'none' &&
      zoneStyle.touchAction === 'none' &&
      zoneRect.width >= window.innerWidth - 1 &&
      zoneRect.height >= window.innerHeight - 1 &&
      zHud > zTouch;
    if (!layoutOk) {
      joyAlignOk = false;
      joyAlignDetail = `layout(pos=${zoneStyle.position},xf=${zoneStyle.transform},ta=${zoneStyle.touchAction},z=${zHud}>${zTouch})`;
    }
    const maxErr = { base: 0, knob: 0 };
    for (const sz of ['touch-size-small', 'touch-size-normal', 'touch-size-large']) {
      touchEl.classList.remove('touch-size-small', 'touch-size-normal', 'touch-size-large');
      touchEl.classList.add(sz);
      const startX = 220;
      const startY = Math.min(460, window.innerHeight - 120);
      const moveX = startX + 30;
      const moveY = startY - 25;
      joyZoneEl.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 77, pointerType: 'mouse', clientX: startX, clientY: startY, bubbles: true }));
      const baseRect = joyBaseEl.getBoundingClientRect();
      const baseErr = Math.hypot((baseRect.left + baseRect.width * 0.5) - startX, (baseRect.top + baseRect.height * 0.5) - startY);
      joyZoneEl.dispatchEvent(new PointerEvent('pointermove', { pointerId: 77, pointerType: 'mouse', clientX: moveX, clientY: moveY, bubbles: true }));
      const knobRect = joyKnobEl.getBoundingClientRect();
      const knobErr = Math.hypot((knobRect.left + knobRect.width * 0.5) - moveX, (knobRect.top + knobRect.height * 0.5) - moveY);
      joyZoneEl.dispatchEvent(new PointerEvent('pointerup', { pointerId: 77, pointerType: 'mouse', clientX: moveX, clientY: moveY, bubbles: true }));
      maxErr.base = Math.max(maxErr.base, baseErr);
      maxErr.knob = Math.max(maxErr.knob, knobErr);
      if (baseErr >= 1.5 || knobErr >= 1.5 || input.joyActive) {
        joyAlignOk = false;
        joyAlignDetail = `${sz}: baseErr=${baseErr.toFixed(2)}, knobErr=${knobErr.toFixed(2)}, activeAfterUp=${input.joyActive}`;
      }
    }
    // Right-side taps must never spawn the floating joystick
    joyZoneEl.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 78, pointerType: 'mouse', clientX: window.innerWidth - 100, clientY: 420, bubbles: true }));
    const rightIgnored = !input.joyActive;
    joyZoneEl.dispatchEvent(new PointerEvent('pointerup', { pointerId: 78, pointerType: 'mouse', clientX: window.innerWidth - 100, clientY: 420, bubbles: true }));
    if (!rightIgnored) {
      joyAlignOk = false;
      joyAlignDetail = 'rightSideActivated=true';
    }
    if (!joyAlignDetail) {
      joyAlignDetail = `baseErr=${maxErr.base.toFixed(2)}px, knobErr=${maxErr.knob.toFixed(2)}px, z=${zHud}>${zTouch}, rightIgn=${rightIgnored}`;
    }
    touchEl.classList.remove('touch-size-small', 'touch-size-normal', 'touch-size-large');
    for (const cls of prevSizeClasses) touchEl.classList.add(cls);
    touchEl.classList.toggle('hidden', prevTouchHidden);
  } else {
    joyAlignOk = false;
    joyAlignDetail = 'missingDOM';
  }
  check('Floating thumbstick pixel-exact alignment (all touch sizes)', joyAlignOk, joyAlignDetail);

  const allPass = results.every((r) => r.pass);
  const box = document.createElement('div');
  box.id = 'selftest-report';
  box.className = 'selftest-badge' + (allPass ? '' : ' fail');
  box.innerHTML = `<h3>${allPass ? '✅' : '❌'} SELFTEST ${results.filter((r) => r.pass).length}/${results.length} PASSED</h3>` +
    results.map((r) => `<div>${r.pass ? 'PASS' : 'FAIL'} · ${r.name} (${r.detail})</div>`).join('');
  document.body.appendChild(box);
  return { allPass, results };
}

if (location.search.includes('selftest=1')) {
  setTimeout(runSelfTests, 120);
}

// Debug helper for development / verification
window.__BLITZ_DEBUG__ = {
  runSelfTests,
  getState: () => ({
    phase: state.phase,
    mode: state.mode,
    theme: state.theme,
    matchTime: state.matchTime,
    fps: Math.round(fpsEstimate),
    kartCount: state.karts.length,
    auth: state.auth,
    mp: { inRoom: state.mp.inRoom, roomCode: state.mp.roomCode, isHost: state.mp.isHost },
    player: {
      name: playerKart.name,
      level: playerKart.level,
      colorId: state.playerConfig.colorId,
      hatId: state.playerConfig.hatId,
      x: Number(playerKart.x.toFixed(2)),
      y: Number(playerKart.y.toFixed(2)),
      z: Number(playerKart.z.toFixed(2)),
      speed: Number(playerKart.speed.toFixed(2)),
      hp: playerKart.hp,
      kills: playerKart.kills,
      weaponId: playerKart.weaponId,
      ammo: playerKart.ammo,
      alive: playerKart.alive,
    },
    snapshot: state.serializeSnapshot(),
  }),
  grantWeapon: (weaponId) => {
    weapons.grantWeaponImmediate(playerKart, weaponId);
    return playerKart.weaponId;
  },
  fireNow: () => weapons.fireWeapon(playerKart, state.karts, arena, particles, audio),
  damageBot: (amount = 100) => {
    const bot = state.karts.find((k) => !k.isPlayer && k.alive);
    if (!bot) return false;
    return bot.takeDamage(amount, playerKart, { x: 0, y: 12, z: 0 }, combatCallbacks);
  },
  endMatchNow: () => finishMatch(true),
  getFps: () => Math.round(fpsEstimate),
  getCrimsonClockState: () => getCrimsonVisorClockState(),
  getMenuOrbit: () => ({
    angle: Number(menuOrbitAngle.toFixed(3)),
    pitch: Number(menuOrbitPitch.toFixed(3)),
    yawVel: Number(menuOrbitYawVel.toFixed(3)),
    autoDelay: Number(menuAutoSpinDelay.toFixed(2)),
    autoBlend: Number(menuAutoSpinBlend.toFixed(2)),
    dragging: menuDrag.active,
  }),
};
