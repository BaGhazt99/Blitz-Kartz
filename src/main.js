// Main entry point: renderer, game loop, camera juice, Google Auth + cloud save,
// real-time Firebase multiplayer with room codes, and ramp collision self-tests.

import * as THREE from 'three';
import {
  BOT_NAMES,
  COUNTDOWN_DURATION,
  ITEM_BOX_RESPAWN,
  KART_COLORS,
  MATCH_DURATION,
  PHYSICS,
  STREAK_LABELS,
  WEAPONS,
  computeLevelFromXp,
  getColorById,
} from './config.js';
import {
  createGameState,
  getSortedStandings,
  pushKillFeed,
  recordMatchResults,
  savePlayerConfig,
  showBanner,
} from './state.js';
import { Arena } from './arena.js';
import { Kart, resolveKartPair } from './kart.js';
import { ParticleSystem } from './particles.js';
import { WeaponSystem } from './weapons.js';
import { AIController } from './ai.js';
import { SoundEngine } from './audio.js';
import { InputManager } from './input.js';
import { UIController } from './ui.js';
import { AuthService } from './auth.js';
import { isFirebaseConfigured } from './firebase.js';
import { MultiplayerManager } from './multiplayer.js';
import { CTFManager } from './ctf.js';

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

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 420);

const state = createGameState();
const arena = new Arena(scene);
const particles = new ParticleSystem(scene);
const weapons = new WeaponSystem(scene);
const ctf = new CTFManager(scene);
const ai = new AIController();
const audio = new SoundEngine(state.playerConfig.muted);
const auth = new AuthService();

arena.setTheme(state.theme);

const camPos = new THREE.Vector3(0, 10, 20);
const camLook = new THREE.Vector3(0, 2, 0);
let menuOrbitAngle = 0.55;
let podiumOrbitAngle = 0;
let podiumConfettiTimer = 0;
let fpsEstimate = 60;
let lastFrameTime = performance.now();
let lastStartedMpMatchId = 0;
let honkCooldown = 0;

// Player kart (reused in live Garage & Lobby preview)
const playerColor = getColorById(state.playerConfig.colorId);
const playerKart = new Kart(
  'player',
  state.playerConfig.nickname,
  playerColor.hex,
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
  arena.setCenterBoxVisible(false);
  ctf.setActive(false);
  playerKart.setTeam(null);
  const col = getColorById(state.playerConfig.colorId);
  playerKart.setAppearance(col.hex, state.playerConfig.hatId);
  playerKart.alive = true;
  playerKart.x = 0;
  playerKart.y = 3.2;
  playerKart.z = 0;
  playerKart.heading = 0.3;
  playerKart.speed = 0;
  playerKart.shieldMesh.visible = false;
  playerKart.root.visible = true;
  playerKart.bodyGroup.rotation.set(0, 0, 0);
  playerKart.updateVisuals(0.016, 0, 3.2);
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
  const usedColors = new Set(state.karts.map((k) => k.colorHex));
  const shuffledNames = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const availColors = KART_COLORS.filter((c) => !usedColors.has(c.hex));
  const hats = ['none', 'crown', 'mohawk', 'helmet', 'horns'];

  for (let i = 0; i < targetCount; i++) {
    let name = shuffledNames[i % shuffledNames.length];
    if (usedNames.has(name)) name = `BOT ${i + 1}`;
    usedNames.add(name);
    const col = availColors[i % availColors.length] || KART_COLORS[i % KART_COLORS.length];
    const hat = hats[(i + 1) % hats.length];
    const bot = new Kart(`bot-${i}`, name, col.hex, hat, false, scene, arena.shadowTex);
    bot.level = 1 + (i % 6);
    state.karts.push(bot);
    ai.assignBrain(bot, i);
  }
}

function rebuildSoloBots() {
  removeAllNonPlayerKarts();
  // In Solo CTF, make total karts even (e.g. 6 bots + player -> 7 bots = 4v4) for fair Red vs Blue teams
  let count = state.botCount;
  if (state.gameMode === 'ctf' && (count + 1) % 2 !== 0) {
    count = count < 7 ? count + 1 : count - 1;
  }
  addBotKarts(count);
}

function syncRemoteHumanKarts(playersMap) {
  if (!state.mp.inRoom) return;
  const activeIds = new Set();

  for (const [uid, pData] of Object.entries(playersMap || {})) {
    if (uid === mp.myId) continue;
    activeIds.add(uid);

    let kart = remoteHumanKarts.get(uid);
    const col = getColorById(pData.colorId);
    if (!kart) {
      kart = new Kart(uid, pData.name || 'RIVAL', col.hex, pData.hatId || 'none', false, scene, arena.shadowTex);
      kart.isRemote = true;
      kart.level = pData.level || 1;
      kart.resetForMatch({ x: pData.x || 0, y: pData.y || 0, z: pData.z || 36, heading: pData.heading || 0 });
      remoteHumanKarts.set(uid, kart);
      state.karts.push(kart);
    } else {
      kart.name = pData.name || kart.name;
      if (kart.colorHex !== col.hex || kart.hatId !== (pData.hatId || 'none')) {
        kart.setAppearance(col.hex, pData.hatId || 'none');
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
    let kart = remoteBotKarts.get(botId);
    if (!kart) {
      kart = new Kart(botId, bData.name || 'BOT', bData.colorHex || '#ffca28', bData.hatId || 'none', false, scene, arena.shadowTex);
      kart.isRemote = true;
      kart.level = bData.level || 1;
      kart.resetForMatch({ x: bData.x || 0, y: bData.y || 0, z: bData.z || 0, heading: bData.heading || 0 });
      remoteBotKarts.set(botId, kart);
      state.karts.push(kart);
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
  onRespawnRequest(kart) {
    const sp = getSafeSpawnPoint(kart);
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
    if (meta.theme && meta.theme !== state.theme) {
      state.theme = meta.theme;
      arena.setTheme(meta.theme);
      if (state.phase === 'lobby' || state.phase === 'podium') {
        arena.setCenterBoxVisible(false);
      }
    }
    if (meta.gameMode && meta.gameMode !== state.gameMode) {
      state.gameMode = meta.gameMode === 'ctf' ? 'ctf' : 'ffa';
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
  state.matchId += 1;
  state.matchTime = MATCH_DURATION;
  state.countdownTime = COUNTDOWN_DURATION;
  state.lastCountdownInt = 3;
  state.killFeed = [];
  state.banner = null;
  state.lastMatchReward = null;
  state.ctfWinner = null;
  state.ctfFinalScores = null;
  state.hitmarkerTimer = 0;
  state.damageVignette = 0;
  state.shakeTrauma = 0;

  const col = getColorById(state.playerConfig.colorId);
  playerKart.name = (state.playerConfig.nickname || 'PLAYER').trim() || 'PLAYER';
  playerKart.level = computeLevelFromXp(state.playerConfig.xp).level;
  playerKart.setTeam(null);
  playerKart.setAppearance(col.hex, state.playerConfig.hatId);

  arena.resetDynamicObjects();
  arena.setCenterBoxVisible(true);
  ctf.setActive(state.gameMode === 'ctf');
  weapons.clearAll();
  particles.clear();
}

function startSoloMatch() {
  audio.unlock();
  audio.playUiClick();
  state.mode = 'solo';
  state.gameMode = state.playerConfig.gameMode === 'ctf' ? 'ctf' : 'ffa';
  playerKart.id = 'player';

  beginCommonMatchStart();
  rebuildSoloBots();
  ai.reset();

  if (state.gameMode === 'ctf') {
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
  ui.setPhase('countdown');
  input.updateTouchVisibility(true);
  document.body.classList.toggle('touch-active', input.isTouchDevice || input.forceTouchUI);
  const sub = state.gameMode === 'ctf'
    ? (playerKart.team === 'red' ? 'RED TEAM · CAPTURE BLUE FLAG' : 'BLUE TEAM · CAPTURE RED FLAG')
    : 'GET READY';
  showBanner(state, '3', sub, state.gameMode === 'ctf' ? '#ff495c' : '#ffca28', 0.9);
  audio.playCountdown(false);
}

function beginMultiplayerMatch(meta) {
  audio.unlock();
  state.mode = 'multiplayer';
  state.gameMode = meta.gameMode === 'ctf' ? 'ctf' : 'ffa';
  playerKart.id = mp.myId;

  beginCommonMatchStart();
  removeAllNonPlayerKarts();

  const ids = Object.keys(mp.players).sort();
  const myIdx = Math.max(0, ids.indexOf(mp.myId));
  const myTeam = state.gameMode === 'ctf' ? (mp.players[mp.myId]?.team || (myIdx % 2 === 0 ? 'red' : 'blue')) : null;
  playerKart.setTeam(myTeam);

  if (state.gameMode === 'ctf') {
    const myTeamOrder = ids.filter((id, i) => (mp.players[id]?.team || (i % 2 === 0 ? 'red' : 'blue')) === myTeam).indexOf(mp.myId);
    const spList = arena.ctfSpawns[myTeam];
    playerKart.resetForMatch(spList[Math.max(0, myTeamOrder) % spList.length]);
  } else {
    playerKart.resetForMatch(arena.spawns[myIdx % arena.spawns.length]);
  }

  syncRemoteHumanKarts(mp.players);

  // Host spawns AI bots to fill empty slots (balanced evenly in CTF!)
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
      if (state.gameMode === 'ctf') {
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

  snapCameraBehindPlayer();
  state.phase = 'countdown';
  ui.setPhase('countdown');
  input.updateTouchVisibility(true);
  document.body.classList.toggle('touch-active', input.isTouchDevice || input.forceTouchUI);
  const sub = state.gameMode === 'ctf'
    ? `ROOM ${mp.roomCode} · ${playerKart.team?.toUpperCase()} TEAM`
    : `ROOM ${mp.roomCode}`;
  showBanner(state, '3', sub, '#38f9ff', 0.9);
  audio.playCountdown(false);
}

function snapCameraBehindPlayer() {
  const fx = Math.sin(playerKart.heading);
  const fz = Math.cos(playerKart.heading);
  camPos.set(playerKart.x - fx * 11, playerKart.y + 5.8, playerKart.z - fz * 11);
  camLook.set(playerKart.x + fx * 6, playerKart.y + 1.5, playerKart.z + fz * 6);
  camera.fov = 62;
  camera.updateProjectionMatrix();
}

function finishMatch(broadcast = true) {
  if (state.phase === 'podium') return;
  state.phase = 'podium';
  state.matchTime = 0;
  input.updateTouchVisibility(false);
  audio.updateEngine(0, false, false, 0, false);
  audio.playMatchEnd();

  if (state.mp.inRoom && mp.isHost && broadcast) {
    if (ctf.active) mp.publishCtfState(ctf.serialize(), true);
    mp.publishMatchTimer(0, 'podium', true);
  }

  if (state.gameMode === 'ctf' && !state.ctfWinner) {
    state.ctfWinner = ctf.getWinner(state.karts);
    state.ctfFinalScores = { ...ctf.scores };
  }

  // Record XP, Level, Wins, Total KOs, Total Matches & Cloud Save!
  const sorted = getSortedStandings(state.karts);
  const ffaRank = Math.max(1, sorted.findIndex((k) => k.isPlayer) + 1);
  const effectiveRank =
    state.gameMode === 'ctf'
      ? (state.ctfWinner === playerKart.team ? 1 : 2)
      : ffaRank;
  state.lastMatchReward = recordMatchResults(state, { kills: playerKart.kills, rank: effectiveRank });
  playerKart.level = state.playerConfig.level;
  auth.saveProfileNow(state.playerConfig);

  weapons.clearAll();
  ctf.setActive(false);
  arena.setCenterBoxVisible(false);
  arena.showPodium(sorted.slice(0, 3));
  podiumOrbitAngle = 0.25;
  podiumConfettiTimer = 0;
  ui.setPhase('podium');
  ui.updateAccountUI();
  particles.spawnConfetti(0, 7.5, 0, 26);
}

async function returnToMenu() {
  audio.playUiClick();
  if (state.mp.inRoom) {
    await mp.leaveRoom(true);
  }
  state.phase = 'menu';
  state.mode = 'solo';
  playerKart.id = 'player';
  audio.updateEngine(0, false, false, 0, false);
  input.updateTouchVisibility(false);
  document.body.classList.remove('touch-active');
  weapons.clearAll();
  particles.clear();
  arena.hidePodium();
  removeAllNonPlayerKarts();
  placeMenuShowcaseKart();
  ui.setPhase('menu');
}

function togglePause() {
  if (state.phase === 'playing') {
    state.phase = 'paused';
    audio.updateEngine(0, false, false, 0, false);
    input.updateTouchVisibility(false);
    ui.setPhase('paused');
  } else if (state.phase === 'paused') {
    state.phase = 'playing';
    input.updateTouchVisibility(true);
    ui.setPhase('playing');
  }
}

function toggleMute() {
  audio.unlock();
  state.playerConfig.muted = !state.playerConfig.muted;
  audio.setMuted(state.playerConfig.muted);
  savePlayerConfig(state.playerConfig);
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
  onFirstInteraction: () => audio.unlock(),
  onPauseToggle: () => togglePause(),
  onMuteToggle: () => toggleMute(),
  onScoreboardHold: (show) => ui.setTabScoreboard(show),
});
input.setForceTouchUI(state.playerConfig.forceTouchUI);

const ui = new UIController(state, {
  onConfigChange(cfg) {
    savePlayerConfig(cfg);
    auth.saveProfile(cfg);
    state.botCount = cfg.botCount;
    const col = getColorById(cfg.colorId);
    playerKart.name = (cfg.nickname || 'PLAYER').trim() || 'PLAYER';
    playerKart.setAppearance(col.hex, cfg.hatId);
    if (state.mp.inRoom) mp.updateMyProfile(cfg);
    audio.unlock();
    audio.playUiClick();
  },
  onThemeChange(themeId) {
    state.theme = themeId;
    state.playerConfig.theme = themeId;
    savePlayerConfig(state.playerConfig);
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
    state.gameMode = gameMode === 'ctf' ? 'ctf' : 'ffa';
    state.playerConfig.gameMode = state.gameMode;
    savePlayerConfig(state.playerConfig);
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
    await auth.signOut();
    ui.setAuthStatus('Signed out. Playing in Guest Mode.', false);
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
    savePlayerConfig(state.playerConfig);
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
});

// Initialize Firebase Auth & Cloud Save listener (no-op when placeholder keys are used)
auth.init(state, (authState, cloudProfile) => {
  mp.setMyIdentity(authState.uid);
  if (cloudProfile) {
    Object.assign(state.playerConfig, cloudProfile);
    savePlayerConfig(state.playerConfig);
    const col = getColorById(state.playerConfig.colorId);
    playerKart.name = state.playerConfig.nickname;
    playerKart.level = state.playerConfig.level;
    playerKart.setAppearance(col.hex, state.playerConfig.hatId);
    ui.setAuthStatus('Cloud profile synced!', false);
    setTimeout(() => ui.setAuthStatus('', false), 2200);
  }
  ui.updateAccountUI();
});

// Resize handler with DPR capped at 2 for high-DPI iPads
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  ui.resize();
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));
const onFsChange = () => {
  ui.syncFullscreenButtons(isFullscreenActive());
  setTimeout(handleResize, 80);
};
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);

function updateMenuCamera(dt) {
  menuOrbitAngle += dt * 0.48;
  const radius = 8.4;
  const px = playerKart.x + Math.sin(menuOrbitAngle) * radius;
  const pz = playerKart.z + Math.cos(menuOrbitAngle) * radius;
  const rightX = Math.cos(menuOrbitAngle);
  const rightZ = -Math.sin(menuOrbitAngle);
  camera.position.set(px, playerKart.y + 3.8, pz);
  camera.lookAt(playerKart.x + rightX * 1.9, playerKart.y + 1.4, playerKart.z + rightZ * 1.9);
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
  camera.position.set(Math.sin(podiumOrbitAngle) * dist, 9.2, Math.cos(podiumOrbitAngle) * dist);
  camera.lookAt(0, 5.2, 0);
  if (camera.fov !== 52) {
    camera.fov = 52;
    camera.updateProjectionMatrix();
  }

  podiumConfettiTimer -= dt;
  if (podiumConfettiTimer <= 0) {
    podiumConfettiTimer = 0.25;
    particles.spawnConfetti(0, 9.5, 0, 5);
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  fpsEstimate = fpsEstimate * 0.92 + (1 / Math.max(0.001, rawDt)) * 0.08;

  arena.update(dt);

  if (state.phase === 'menu' || state.phase === 'lobby') {
    playerKart.heading += dt * 0.25;
    playerKart.updateVisuals(dt, 0, 3.2);
    updateMenuCamera(dt);
    particles.update(dt);
  } else if (state.phase === 'countdown') {
    state.countdownTime -= dt;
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
    // Keep remote karts gently interpolated during countdown
    for (const k of state.karts) {
      if (k.isRemote) k.updateRemote(dt, arena, particles);
    }
    if (ctf.active) ctf.update(dt, state.karts, arena, particles, audio, false, ctfCallbacks);
    updateChaseCamera(dt);
    particles.update(dt);
    ui.updateHUD(arena, camera, weapons, dt, ctf);
  } else if (state.phase === 'playing') {
    if (!state.mp.inRoom || mp.isHost) {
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
    const pInput = input.sample();
    if (honkCooldown > 0) honkCooldown = Math.max(0, honkCooldown - dt);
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

    playerKart.update(dt, pInput, arena, particles, audio, combatCallbacks);

    // Update AI bots (local or host-authoritative) and smoothly interpolate remote karts
    const localBots = [];
    for (const k of state.karts) {
      if (k.isPlayer) continue;
      if (k.isRemote) {
        k.updateRemote(dt, arena, particles);
      } else {
        const botInput = ai.computeInput(k, state.karts, arena, weapons, dt, ctf);
        if (botInput.fire && k.weaponId) {
          weapons.fireWeapon(k, state.karts, arena, particles, audio, fireBroadcaster);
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
    ui.updateHUD(arena, camera, weapons, dt, ctf);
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

  // 13. Toppers flush on head & Mohawk runs front-to-back along +Z (not sideways along X, zero floating gap)
  const kHat = mkDummy('tHat');
  kHat.resetForMatch({ x: 0, y: 0, z: 0, heading: 0 });
  kHat.root.updateMatrixWorld(true);
  const headBox = new THREE.Box3().setFromObject(kHat.head);
  let allHatsFlush = kHat.hatAnchor.parent === kHat.head;
  let mohawkAxisOk = false;
  for (const hId of ['crown', 'mohawk', 'helmet', 'horns']) {
    kHat.setAppearance('#ff3855', hId);
    kHat.root.updateMatrixWorld(true);
    const hb = new THREE.Box3().setFromObject(kHat.hatMesh);
    // Bottom of topper must overlap/touch top of head sphere (no vertical air gap!)
    if (hb.min.y > headBox.max.y - 0.01) allHatsFlush = false;
    if (hId === 'mohawk') {
      const spanX = hb.max.x - hb.min.x;
      const spanZ = hb.max.z - hb.min.z;
      mohawkAxisOk = spanZ > spanX * 2.5;
    }
  }
  cleanup(kHat);
  check('All toppers flush & Mohawk front-to-back', allHatsFlush && mohawkAxisOk,
    `childOfHead=${allHatsFlush}, mohawkZ>X=${mohawkAxisOk}`);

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

  // 15. XP / Level calculation & Firebase placeholder guard
  const lv1 = computeLevelFromXp(0);
  const lv3 = computeLevelFromXp(260);
  check('XP progression & Firebase guard', lv1.level === 1 && lv3.level === 3 && lv3.xpInLevel === 10 && !isFirebaseConfigured(),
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
};
