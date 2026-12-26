// Real-time online multiplayer via Firebase Realtime Database with 4-letter Room Codes,
// host-authoritative timer/boxes/bots/kill-feed, client-side interpolation, and onDisconnect cleanup.

import { MATCH_DURATION, computeLevelFromXp, normalizeGameMode, normalizeLoadout, normalizeThemeId } from './config.js';
import { ensureFirebase, isFirebaseConfigured } from './firebase.js';
import { getOrCreateGuestId } from './state.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPRSTUVWXYZ';
const MAX_ROOM_HUMANS = 8;

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function sanitizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export class MultiplayerManager {
  constructor(state, handlers = {}) {
    this.state = state;
    this.handlers = handlers;
    this.fb = null;
    this.roomCode = '';
    this.myId = getOrCreateGuestId();
    this.isHost = false;
    this.hostId = null;
    this.meta = null;
    this.players = {};
    this.bots = {};
    this.unsubs = [];
    this.disconnectRef = null;
    this.lastLocalPush = 0;
    this.lastBotsPush = 0;
    this.lastTimerPush = 0;
    this.lastCtfPush = 0;
    this.lastRacePush = 0;
    this.seenFireTs = 0;
    this.seenDamageTs = 0;
    this.seenFeedTs = 0;
  }

  setMyIdentity(uid) {
    this.myId = uid || getOrCreateGuestId();
  }

  async _ready() {
    if (!isFirebaseConfigured()) {
      return {
        ok: false,
        reason: 'not_configured',
        message: 'Paste your Firebase Realtime Database config into src/firebase.js to play online with friends.',
      };
    }
    const fb = this.fb || (await ensureFirebase());
    if (!fb.ready) {
      return {
        ok: false,
        reason: 'init_failed',
        message: 'Firebase failed to initialize. Check your keys and network connection.',
      };
    }
    this.fb = fb;
    return { ok: true };
  }

  _buildPlayerEntry(cfg, isHost = false, team = '') {
    const level = computeLevelFromXp(cfg.xp).level;
    const loadout = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
    return {
      id: this.myId,
      name: (String(cfg.nickname || 'PLAYER').trim().slice(0, 12)) || 'PLAYER',
      colorId: loadout.kart.primaryColor,
      hatId: loadout.character.hat,
      character: loadout.character,
      kart: loadout.kart,
      level,
      team,
      isHost,
      joinedAt: Date.now(),
      x: 0,
      y: 0,
      z: 36,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: Math.PI,
      speed: 0,
      steer: 0,
      drifting: false,
      driftTier: 0,
      hp: 100,
      alive: true,
      weaponId: '',
      ammo: 0,
      shieldTimer: 0,
      invulnTimer: 0,
      boostTimer: 0,
      nitroTimer: 0,
      kills: 0,
      deaths: 0,
      streak: 0,
      bestStreak: 0,
      score: 0,
      raceLap: 1,
      raceProgress: 0,
      raceFinished: false,
      raceFinishTime: null,
    };
  }

  async createRoom({ playerConfig, theme = 'sunny', gameMode = 'ffa', fillBots = true }) {
    const check = await this._ready();
    if (!check.ok) return check;

    const { rtdb, dbMod } = this.fb;
    let code = generateRoomCode();
    for (let attempt = 0; attempt < 6; attempt++) {
      const snap = await dbMod.get(dbMod.ref(rtdb, `rooms/${code}/meta`));
      if (!snap.exists()) break;
      code = generateRoomCode();
    }

    this.roomCode = code;
    this.isHost = true;
    this.hostId = this.myId;

    const meta = {
      code,
      hostId: this.myId,
      theme: normalizeThemeId(theme),
      gameMode: normalizeGameMode(gameMode),
      fillBots: Boolean(fillBots),
      status: 'lobby',
      matchTime: MATCH_DURATION,
      matchId: 1,
      createdAt: Date.now(),
    };

    try {
      await dbMod.set(dbMod.ref(rtdb, `rooms/${code}`), {
        meta,
        players: {
          [this.myId]: this._buildPlayerEntry(playerConfig, true, 'red'),
        },
        boxes: {},
        bots: {},
        ctf: null,
        race: null,
      });

      this._attachDisconnect(code);
      this._markEventBaseline();
      this._attachListeners(code);
      this._syncStateFlags();
      return { ok: true, code };
    } catch (err) {
      this.roomCode = '';
      this.isHost = false;
      return { ok: false, reason: 'write_failed', message: err?.message || 'Could not create room.' };
    }
  }

  async joinRoom(rawCode, playerConfig) {
    const code = sanitizeRoomCode(rawCode);
    if (code.length !== 4) {
      return { ok: false, reason: 'invalid_code', message: 'Enter a valid 4-letter room code.' };
    }
    const check = await this._ready();
    if (!check.ok) return check;

    const { rtdb, dbMod } = this.fb;
    try {
      const metaSnap = await dbMod.get(dbMod.ref(rtdb, `rooms/${code}/meta`));
      if (!metaSnap.exists()) {
        return { ok: false, reason: 'not_found', message: `Room "${code}" was not found.` };
      }
      const playersSnap = await dbMod.get(dbMod.ref(rtdb, `rooms/${code}/players`));
      const existing = playersSnap.exists() ? playersSnap.val() : {};
      if (Object.keys(existing).length >= MAX_ROOM_HUMANS && !existing[this.myId]) {
        return { ok: false, reason: 'room_full', message: `Room "${code}" is full (max ${MAX_ROOM_HUMANS} players).` };
      }

      const meta = metaSnap.val();
      this.roomCode = code;
      this.hostId = meta.hostId;
      this.isHost = meta.hostId === this.myId;
      this.meta = meta;

      // Pick balanced team for joining player
      let redCount = 0, blueCount = 0;
      for (const pl of Object.values(existing)) {
        if (pl.team === 'red') redCount++;
        else if (pl.team === 'blue') blueCount++;
      }
      const assignedTeam = redCount <= blueCount ? 'red' : 'blue';

      await dbMod.set(
        dbMod.ref(rtdb, `rooms/${code}/players/${this.myId}`),
        this._buildPlayerEntry(playerConfig, this.isHost, assignedTeam)
      );

      this._attachDisconnect(code);
      this._markEventBaseline();
      this._attachListeners(code);
      this._syncStateFlags();
      return { ok: true, code, meta };
    } catch (err) {
      this.roomCode = '';
      return { ok: false, reason: 'join_failed', message: err?.message || 'Could not join room.' };
    }
  }

  _markEventBaseline() {
    const now = Date.now() - 500;
    this.seenFireTs = now;
    this.seenDamageTs = now;
    this.seenFeedTs = now;
  }

  _attachDisconnect(code) {
    const { rtdb, dbMod } = this.fb;
    const pRef = dbMod.ref(rtdb, `rooms/${code}/players/${this.myId}`);
    this.disconnectRef = pRef;
    dbMod.onDisconnect(pRef).remove().catch(() => {});
  }

  _attachListeners(code) {
    this._detachListeners();
    const { rtdb, dbMod } = this.fb;

    // Room meta (theme, fillBots, hostId, status, matchTime, matchId)
    this.unsubs.push(
      dbMod.onValue(dbMod.ref(rtdb, `rooms/${code}/meta`), (snap) => {
        if (!snap.exists()) {
          this.handlers.onRoomClosed?.();
          this.leaveRoom(false);
          return;
        }
        const prevStatus = this.meta?.status;
        const prevMatchId = this.meta?.matchId;
        this.meta = snap.val();
        this.hostId = this.meta.hostId;
        this.isHost = this.hostId === this.myId;
        this._syncStateFlags();
        this.handlers.onMetaUpdate?.(this.meta, prevStatus, prevMatchId);
      })
    );

    // Connected players
    this.unsubs.push(
      dbMod.onValue(dbMod.ref(rtdb, `rooms/${code}/players`), (snap) => {
        this.players = snap.exists() ? snap.val() : {};
        this._maybeMigrateHost();
        this._syncStateFlags();
        this.handlers.onPlayersUpdate?.(this.players);
      })
    );

    // Host-synced AI bots
    this.unsubs.push(
      dbMod.onValue(dbMod.ref(rtdb, `rooms/${code}/bots`), (snap) => {
        this.bots = snap.exists() ? snap.val() : {};
        if (!this.isHost) {
          this.handlers.onBotsUpdate?.(this.bots);
        }
      })
    );

    // Synced Mystery Item Boxes
    this.unsubs.push(
      dbMod.onValue(dbMod.ref(rtdb, `rooms/${code}/boxes`), (snap) => {
        const boxes = snap.exists() ? snap.val() : {};
        this.handlers.onBoxesUpdate?.(boxes);
      })
    );

    // Synced CTF state (flags, carriers, Red vs Blue scores, overtime)
    this.unsubs.push(
      dbMod.onValue(dbMod.ref(rtdb, `rooms/${code}/ctf`), (snap) => {
        if (!this.isHost && snap.exists()) {
          this.handlers.onCtfUpdate?.(snap.val());
        }
      })
    );

    // Synced Racing state (elapsed race clock & finish deadline)
    this.unsubs.push(
      dbMod.onValue(dbMod.ref(rtdb, `rooms/${code}/race`), (snap) => {
        if (!this.isHost && snap.exists()) {
          this.handlers.onRaceUpdate?.(snap.val());
        }
      })
    );

    // Fired projectile / weapon events
    this.unsubs.push(
      dbMod.onChildAdded(dbMod.ref(rtdb, `rooms/${code}/events/fire`), (snap) => {
        const ev = snap.val();
        if (!ev || (ev.ts && ev.ts < this.seenFireTs)) return;
        if (ev.shooterId === this.myId) return;
        this.handlers.onFireEvent?.(ev);
      })
    );

    // Damage events
    this.unsubs.push(
      dbMod.onChildAdded(dbMod.ref(rtdb, `rooms/${code}/events/damage`), (snap) => {
        const ev = snap.val();
        if (!ev || (ev.ts && ev.ts < this.seenDamageTs)) return;
        this.handlers.onDamageEvent?.(ev);
      })
    );

    // Kill feed events (authoritative from host)
    this.unsubs.push(
      dbMod.onChildAdded(dbMod.ref(rtdb, `rooms/${code}/events/killFeed`), (snap) => {
        const ev = snap.val();
        if (!ev || (ev.ts && ev.ts < this.seenFeedTs)) return;
        this.handlers.onKillFeedEvent?.(ev);
      })
    );
  }

  _maybeMigrateHost() {
    if (!this.roomCode || !this.hostId || !this.fb?.ready) return;
    if (this.players[this.hostId]) return;
    const ids = Object.keys(this.players).sort();
    if (ids.length === 0) return;
    if (ids[0] === this.myId) {
      const { rtdb, dbMod } = this.fb;
      dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/meta`), { hostId: this.myId }).catch(() => {});
      dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/players/${this.myId}`), { isHost: true }).catch(() => {});
    }
  }

  _syncStateFlags() {
    this.state.mp.inRoom = Boolean(this.roomCode);
    this.state.mp.roomCode = this.roomCode;
    this.state.mp.isHost = this.isHost;
    this.state.mp.hostId = this.hostId;
    this.state.mp.fillBots = this.meta ? Boolean(this.meta.fillBots) : this.state.mp.fillBots;
    this.state.mp.players = this.players;
  }

  updateMyProfile(cfg) {
    if (!this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    const loadout = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
    dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/players/${this.myId}`), {
      name: (String(cfg.nickname || 'PLAYER').trim().slice(0, 12)) || 'PLAYER',
      colorId: loadout.kart.primaryColor,
      hatId: loadout.character.hat,
      character: loadout.character,
      kart: loadout.kart,
      level: computeLevelFromXp(cfg.xp).level,
    }).catch(() => {});
  }

  setRoomTheme(theme) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/meta`), {
      theme: normalizeThemeId(theme),
    }).catch(() => {});
  }

  setRoomGameMode(gameMode) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/meta`), {
      gameMode: normalizeGameMode(gameMode),
    }).catch(() => {});
  }

  setFillBots(fillBots) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/meta`), {
      fillBots: Boolean(fillBots),
    }).catch(() => {});
  }

  async startRoomMatch() {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    const nextMatchId = (this.meta?.matchId || 0) + 1;
    const updates = {};
    // Ensure evenly balanced red/blue team assignments for all connected humans
    const ids = Object.keys(this.players || {}).sort();
    ids.forEach((uid, idx) => {
      updates[`rooms/${this.roomCode}/players/${uid}/team`] = idx % 2 === 0 ? 'red' : 'blue';
    });
    updates[`rooms/${this.roomCode}/events`] = null;
    updates[`rooms/${this.roomCode}/boxes`] = null;
    updates[`rooms/${this.roomCode}/bots`] = null;
    updates[`rooms/${this.roomCode}/ctf`] = null;
    updates[`rooms/${this.roomCode}/race`] = null;
    updates[`rooms/${this.roomCode}/meta/status`] = 'countdown';
    updates[`rooms/${this.roomCode}/meta/matchTime`] = MATCH_DURATION;
    updates[`rooms/${this.roomCode}/meta/matchId`] = nextMatchId;
    await dbMod.update(dbMod.ref(rtdb), updates).catch(() => {});
  }

  publishRaceState(racePayload, force = false, now = performance.now()) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    if (!force && now - this.lastRacePush < 160) return;
    this.lastRacePush = now;
    const { rtdb, dbMod } = this.fb;
    dbMod.set(dbMod.ref(rtdb, `rooms/${this.roomCode}/race`), racePayload).catch(() => {});
  }

  publishCtfState(ctfPayload, force = false, now = performance.now()) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    if (!force && now - this.lastCtfPush < 95) return;
    this.lastCtfPush = now;
    const { rtdb, dbMod } = this.fb;
    dbMod.set(dbMod.ref(rtdb, `rooms/${this.roomCode}/ctf`), ctfPayload).catch(() => {});
  }

  publishLocalKart(kart, steer = 0, now = performance.now()) {
    if (!this.roomCode || !this.fb?.ready || now - this.lastLocalPush < 55) return;
    this.lastLocalPush = now;
    const { rtdb, dbMod } = this.fb;
    dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/players/${this.myId}`), {
      x: Math.round(kart.x * 100) / 100,
      y: Math.round(kart.y * 100) / 100,
      z: Math.round(kart.z * 100) / 100,
      vx: Math.round(kart.vx * 10) / 10,
      vy: Math.round(kart.vy * 10) / 10,
      vz: Math.round(kart.vz * 10) / 10,
      heading: Math.round(kart.heading * 1000) / 1000,
      speed: Math.round(kart.speed * 10) / 10,
      steer: Math.round(steer * 100) / 100,
      drifting: Boolean(kart.drifting),
      driftTier: kart.driftTier || 0,
      hp: Math.round(kart.hp),
      alive: Boolean(kart.alive),
      weaponId: kart.weaponId || '',
      ammo: kart.ammo || 0,
      shieldTimer: Math.max(0, Math.round(kart.shieldTimer * 10) / 10),
      invulnTimer: Math.max(0, Math.round(kart.invulnTimer * 10) / 10),
      boostTimer: Math.max(0, Math.round(kart.boostTimer * 10) / 10),
      nitroTimer: Math.max(0, Math.round(kart.nitroTimer * 10) / 10),
      kills: kart.kills || 0,
      deaths: kart.deaths || 0,
      streak: kart.streak || 0,
      bestStreak: kart.bestStreak || 0,
      score: kart.score || 0,
      raceLap: kart.raceLap || 1,
      raceProgress: Math.round((kart.raceProgress || 0) * 10) / 10,
      raceFinished: Boolean(kart.raceFinished),
      raceFinishTime: kart.raceFinishTime !== null && kart.raceFinishTime !== undefined
        ? Math.round(kart.raceFinishTime * 100) / 100
        : null,
    }).catch(() => {});
  }

  publishBots(botKarts, now = performance.now()) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready || now - this.lastBotsPush < 70) return;
    this.lastBotsPush = now;
    const { rtdb, dbMod } = this.fb;
    const payload = {};
    for (const k of botKarts) {
      payload[k.id] = {
        id: k.id,
        name: k.name,
        colorHex: k.colorHex,
        hatId: k.hatId,
        character: k.loadout?.character || null,
        kart: k.loadout?.kart || null,
        level: k.level || 1,
        team: k.team || '',
        x: Math.round(k.x * 100) / 100,
        y: Math.round(k.y * 100) / 100,
        z: Math.round(k.z * 100) / 100,
        vx: Math.round(k.vx * 10) / 10,
        vy: Math.round(k.vy * 10) / 10,
        vz: Math.round(k.vz * 10) / 10,
        heading: Math.round(k.heading * 1000) / 1000,
        speed: Math.round(k.speed * 10) / 10,
        drifting: Boolean(k.drifting),
        driftTier: k.driftTier || 0,
        hp: Math.round(k.hp),
        alive: Boolean(k.alive),
        weaponId: k.weaponId || '',
        ammo: k.ammo || 0,
        shieldTimer: Math.max(0, Math.round(k.shieldTimer * 10) / 10),
        invulnTimer: Math.max(0, Math.round(k.invulnTimer * 10) / 10),
        boostTimer: Math.max(0, Math.round(k.boostTimer * 10) / 10),
        nitroTimer: Math.max(0, Math.round(k.nitroTimer * 10) / 10),
        kills: k.kills || 0,
        deaths: k.deaths || 0,
        streak: k.streak || 0,
        bestStreak: k.bestStreak || 0,
        score: k.score || 0,
        raceLap: k.raceLap || 1,
        raceProgress: Math.round((k.raceProgress || 0) * 10) / 10,
        raceFinished: Boolean(k.raceFinished),
        raceFinishTime: k.raceFinishTime !== null && k.raceFinishTime !== undefined
          ? Math.round(k.raceFinishTime * 100) / 100
          : null,
      };
    }
    dbMod.set(dbMod.ref(rtdb, `rooms/${this.roomCode}/bots`), payload).catch(() => {});
  }

  publishMatchTimer(matchTime, status = null, force = false, now = performance.now()) {
    if (!this.isHost || !this.roomCode || !this.fb?.ready) return;
    if (!force && now - this.lastTimerPush < 500) return;
    this.lastTimerPush = now;
    const { rtdb, dbMod } = this.fb;
    const update = { matchTime: Math.max(0, Math.round(matchTime * 10) / 10) };
    if (status) update.status = status;
    dbMod.update(dbMod.ref(rtdb, `rooms/${this.roomCode}/meta`), update).catch(() => {});
  }

  publishBoxCollected(boxId, respawnAtMs) {
    if (!this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.set(dbMod.ref(rtdb, `rooms/${this.roomCode}/boxes/${boxId}`), {
      respawnAt: respawnAtMs,
    }).catch(() => {});
  }

  publishFire(ev) {
    if (!this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.push(dbMod.ref(rtdb, `rooms/${this.roomCode}/events/fire`), {
      ...ev,
      ts: Date.now(),
    }).catch(() => {});
  }

  publishDamage(ev) {
    if (!this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.push(dbMod.ref(rtdb, `rooms/${this.roomCode}/events/damage`), {
      ...ev,
      ts: Date.now(),
    }).catch(() => {});
  }

  publishKillFeed(ev) {
    if (!this.roomCode || !this.fb?.ready) return;
    const { rtdb, dbMod } = this.fb;
    dbMod.push(dbMod.ref(rtdb, `rooms/${this.roomCode}/events/killFeed`), {
      ...ev,
      ts: Date.now(),
    }).catch(() => {});
  }

  _detachListeners() {
    for (const unsub of this.unsubs) {
      try {
        unsub?.();
      } catch {
        // Ignore unsubscribe failures
      }
    }
    this.unsubs = [];
  }

  async leaveRoom(deleteFromServer = true) {
    const code = this.roomCode;
    this._detachListeners();

    if (deleteFromServer && code && this.fb?.ready) {
      const { rtdb, dbMod } = this.fb;
      try {
        if (this.disconnectRef) {
          await dbMod.onDisconnect(this.disconnectRef).cancel().catch(() => {});
        }
        await dbMod.remove(dbMod.ref(rtdb, `rooms/${code}/players/${this.myId}`));
        const rem = await dbMod.get(dbMod.ref(rtdb, `rooms/${code}/players`));
        if (!rem.exists() || Object.keys(rem.val() || {}).length === 0) {
          await dbMod.remove(dbMod.ref(rtdb, `rooms/${code}`));
        }
      } catch {
        // Ignore cleanup errors on offline exit
      }
    }

    this.disconnectRef = null;
    this.roomCode = '';
    this.isHost = false;
    this.hostId = null;
    this.meta = null;
    this.players = {};
    this.bots = {};
    this._syncStateFlags();
  }
}
