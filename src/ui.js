// UI controller: customization menu, diffed HUD updates, 2D floating health bars + lock reticle, minimap, scoreboard, and podium.

import * as THREE from 'three';
import {
  ARENA_HALF_SIZE,
  ARENA_THEMES,
  CORNER_CUT,
  KART_COLORS,
  KART_HATS,
  WALL_POS,
  WEAPONS,
  WEAPON_ORDER,
  computeLevelFromXp,
  getColorById,
} from './config.js';
import { getSortedStandings } from './state.js';

const WEAPON_SVGS = {
  rockets: `<svg viewBox="0 0 48 48"><path d="M24 4c7 8 10 18 10 26l-10-4-10 4c0-8 3-18 10-26z" fill="#ff3b30" stroke="#fff" stroke-width="2.5"/><path d="M24 4c3 4 5 8 6 12H18c1-4 3-8 6-12z" fill="#fff"/><path d="M14 26l-6 8 8-2zm20 0l6 8-8-2z" fill="#ffca28"/><path d="M20 34l4 10 4-10z" fill="#ff9f1c"/></svg>`,
  spread: `<svg viewBox="0 0 48 48"><circle cx="11" cy="20" r="6" fill="#ff9f1c" stroke="#fff" stroke-width="2.5"/><circle cx="24" cy="14" r="7" fill="#ffe033" stroke="#fff" stroke-width="2.5"/><circle cx="37" cy="20" r="6" fill="#ff9f1c" stroke="#fff" stroke-width="2.5"/><path d="M13 38l11-16 11 16" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`,
  minigun: `<svg viewBox="0 0 48 48"><rect x="10" y="18" width="22" height="14" rx="4" fill="#ffe033" stroke="#fff" stroke-width="2.5"/><rect x="30" y="16" width="12" height="5" rx="2" fill="#e2e8f0"/><rect x="30" y="25" width="12" height="5" rx="2" fill="#e2e8f0"/><circle cx="44" cy="18.5" r="2.5" fill="#ff9f1c"/><circle cx="44" cy="27.5" r="2.5" fill="#ff9f1c"/><path d="M16 32l-3 10h7l2-10z" fill="#94a3b8"/></svg>`,
  mines: `<svg viewBox="0 0 48 48"><circle cx="24" cy="26" r="14" fill="#1e293b" stroke="#ff2a6d" stroke-width="3"/><circle cx="24" cy="26" r="6" fill="#ff2a6d"/><path d="M24 6v7M24 39v7M4 26h7M37 26h7M10 12l5 5M33 35l5 5M38 12l-5 5M15 35l-5 5" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`,
  shield: `<svg viewBox="0 0 48 48"><path d="M24 5l16 6v12c0 10-7 17-16 20-9-3-16-10-16-20V11l16-6z" fill="#38f9ff" fill-opacity="0.4" stroke="#38f9ff" stroke-width="3.5"/><path d="M24 12l9 3.5v7c0 6-4 10.5-9 12.5-5-2-9-6.5-9-12.5v-7L24 12z" fill="#ffffff" fill-opacity="0.85"/></svg>`,
  nitro: `<svg viewBox="0 0 48 48"><path d="M27 4L10 27h12l-3 17 19-24H26l1-16z" fill="#00ff88" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
};

// Empty equipped-item slot icon: subtle dashed reticle + arcade horn ("Honk / Empty")
const EMPTY_ITEM_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true">
  <circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 5" opacity="0.45"/>
  <path d="M13 21h6l10-6v18l-10-6h-6a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2z" fill="currentColor" opacity="0.72"/>
  <path d="M33 19.5a6.5 6.5 0 0 1 0 9M36.5 16a11 11 0 0 1 0 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity="0.58"/>
</svg>`;

function getFlagItemSvg(team) {
  const fill = team === 'red' ? '#ff3855' : '#2488ff';
  const hi = team === 'red' ? '#ff8fa0' : '#7cc4ff';
  return `<svg viewBox="0 0 48 48" aria-hidden="true">
    <line x1="14" y1="8" x2="14" y2="41" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="14" cy="8" r="3" fill="#ffe047"/>
    <path d="M16 11c6-2.5 11 2.5 19 0v15c-8 2.5-13-2.5-19 0V11z" fill="${fill}" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M18 14c4-1.2 8 1.2 14 0" fill="none" stroke="${hi}" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

function formatOrdinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export class UIController {
  constructor(state, callbacks) {
    this.state = state;
    this.callbacks = callbacks;

    // Screen overlays
    this.menuOverlay = document.getElementById('menu-overlay');
    this.lobbyOverlay = document.getElementById('lobby-overlay');
    this.hudLayer = document.getElementById('hud-layer');
    this.scoreboardOverlay = document.getElementById('scoreboard-overlay');
    this.podiumOverlay = document.getElementById('podium-overlay');
    this.rotateOverlay = document.getElementById('rotate-overlay');

    // Account bar
    this.accountAvatar = document.getElementById('account-avatar');
    this.accountLabel = document.getElementById('account-label');
    this.accountLevel = document.getElementById('account-level');
    this.accountStats = document.getElementById('account-stats');
    this.xpBarFill = document.getElementById('xp-bar-fill');
    this.btnGoogleSignIn = document.getElementById('btn-google-signin');
    this.btnSignOut = document.getElementById('btn-signout');
    this.authStatus = document.getElementById('auth-status');

    // Mode tabs & Multiplayer controls
    this.gamemodeGrid = document.getElementById('gamemode-grid');
    this.lobbyGamemodeGrid = document.getElementById('lobby-gamemode-grid');
    this.tabSolo = document.getElementById('tab-solo');
    this.tabMp = document.getElementById('tab-mp');
    this.panelSolo = document.getElementById('panel-solo');
    this.panelMp = document.getElementById('panel-mp');
    this.chkMpFillBots = document.getElementById('chk-mp-fill-bots');
    this.btnCreateRoom = document.getElementById('btn-create-room');
    this.inputRoomCode = document.getElementById('input-room-code');
    this.btnJoinRoom = document.getElementById('btn-join-room');
    this.mpStatus = document.getElementById('mp-status');

    // CTF HUD elements
    this.ctfScoreRed = document.getElementById('ctf-score-red');
    this.ctfScoreBlue = document.getElementById('ctf-score-blue');
    this.ctfRedVal = document.getElementById('ctf-red-val');
    this.ctfBlueVal = document.getElementById('ctf-blue-val');
    this.ctfRedStatus = document.getElementById('ctf-red-status');
    this.ctfBlueStatus = document.getElementById('ctf-blue-status');
    this.lastCtfSig = '';

    // Lobby controls
    this.lobbyRoomCode = document.getElementById('lobby-room-code');
    this.lobbyPlayerCount = document.getElementById('lobby-player-count');
    this.lobbyPlayersList = document.getElementById('lobby-players-list');
    this.lobbyHostControls = document.getElementById('lobby-host-controls');
    this.lobbyThemeGrid = document.getElementById('lobby-theme-grid');
    this.chkLobbyFillBots = document.getElementById('chk-lobby-fill-bots');
    this.lobbyGuestWait = document.getElementById('lobby-guest-wait');
    this.btnLobbyStart = document.getElementById('btn-lobby-start');
    this.podiumXpPill = document.getElementById('podium-xp-pill');

    // Menu inputs
    this.nicknameInput = document.getElementById('input-nickname');
    this.colorGrid = document.getElementById('color-grid');
    this.hatGrid = document.getElementById('hat-grid');
    this.themeGrid = document.getElementById('theme-grid');
    this.botCountBtns = document.getElementById('bot-count-group');
    this.btnPlay = document.getElementById('btn-play');

    // HUD elements
    this.hudTimer = document.getElementById('hud-timer');
    this.hudRank = document.getElementById('hud-rank');
    this.hudKills = document.getElementById('hud-kills');
    this.hudDeaths = document.getElementById('hud-deaths');
    this.hudStreak = document.getElementById('hud-streak');
    this.killFeedEl = document.getElementById('kill-feed');
    this.weaponSlot = document.getElementById('weapon-slot');
    this.weaponIcon = document.getElementById('weapon-icon');
    this.weaponName = document.getElementById('weapon-name');
    this.weaponAmmo = document.getElementById('weapon-ammo');
    this.weaponPips = document.getElementById('weapon-pips');
    this.centerBanner = document.getElementById('center-banner');
    this.bannerTitle = document.getElementById('banner-title');
    this.bannerSub = document.getElementById('banner-sub');
    this.respawnBadge = document.getElementById('respawn-badge');
    this.respawnCount = document.getElementById('respawn-count');
    this.damageVignette = document.getElementById('damage-vignette');
    this.hitmarker = document.getElementById('hitmarker');
    this.btnBoost = document.getElementById('btn-boost');
    this.btnDrift = document.getElementById('btn-drift');
    this.btnFire = document.getElementById('btn-fire');
    this.touchItemIcon = document.getElementById('touch-item-icon');
    this.touchItemAmmo = document.getElementById('touch-item-ammo');
    this.fsToast = document.getElementById('fs-toast');
    this.fsToastTimer = null;
    this.honkPulseTimer = null;
    this.speedometer = document.getElementById('hud-speed');

    // Scoreboard & Podium
    this.scoreboardTitle = document.getElementById('scoreboard-title');
    this.scoreboardBody = document.getElementById('scoreboard-body');
    this.scoreboardActions = document.getElementById('scoreboard-actions');
    this.podiumRankBadge = document.getElementById('podium-rank-badge');
    this.podiumBody = document.getElementById('podium-body');
    this.chkTouchUI = document.getElementById('chk-touch-ui');

    // Canvases
    this.overlayCanvas = document.getElementById('overlay-canvas');
    this.overlayCtx = this.overlayCanvas.getContext('2d');
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    // Diff caches to avoid DOM churn
    this.lastTimerStr = '';
    this.lastRankStr = '';
    this.lastKills = -1;
    this.lastDeaths = -1;
    this.lastStreak = -1;
    this.lastWeaponKey = '';
    this.lastFeedSig = '';
    this.lastSpeedStr = '';
    this.lastRespawnSec = -1;

    this.tmpProj = new THREE.Vector3();
    this.tmpFwd = new THREE.Vector3();

    this._buildMenuControls();
    this._bindButtons();
    this.resize();
    this.syncMuteButtons(state.playerConfig.muted);
    this.syncFullscreenButtons(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    if (this.touchItemIcon) this.touchItemIcon.innerHTML = EMPTY_ITEM_SVG;
  }

  _buildMenuControls() {
    const cfg = this.state.playerConfig;
    this.nicknameInput.value = cfg.nickname;
    this.nicknameInput.addEventListener('input', () => {
      cfg.nickname = this.nicknameInput.value.toUpperCase().slice(0, 12);
      this.callbacks.onConfigChange?.(cfg);
    });

    // Color swatches
    this.colorGrid.innerHTML = '';
    for (const col of KART_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (col.id === cfg.colorId ? ' active' : '');
      btn.style.background = col.hex;
      btn.title = col.label;
      btn.setAttribute('aria-label', col.label);
      btn.addEventListener('click', () => {
        cfg.colorId = col.id;
        for (const el of this.colorGrid.children) el.classList.remove('active');
        btn.classList.add('active');
        this.callbacks.onConfigChange?.(cfg);
      });
      this.colorGrid.appendChild(btn);
    }

    // Hat toppers
    this.hatGrid.innerHTML = '';
    for (const hat of KART_HATS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn' + (hat.id === cfg.hatId ? ' active' : '');
      btn.innerHTML = `<span class="chip-icon">${hat.icon}</span><span>${hat.label}</span>`;
      btn.addEventListener('click', () => {
        cfg.hatId = hat.id;
        for (const el of this.hatGrid.children) el.classList.remove('active');
        btn.classList.add('active');
        this.callbacks.onConfigChange?.(cfg);
      });
      this.hatGrid.appendChild(btn);
    }

    // Arena theme cards
    this.themeGrid.innerHTML = '';
    for (const key of ['sunny', 'neon']) {
      const theme = ARENA_THEMES[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `theme-btn theme-${key}` + (key === cfg.theme ? ' active' : '');
      btn.innerHTML = `<span class="theme-dot"></span><span>${theme.label}</span>`;
      btn.addEventListener('click', () => {
        cfg.theme = key;
        for (const el of this.themeGrid.children) el.classList.remove('active');
        btn.classList.add('active');
        this.callbacks.onThemeChange?.(key);
      });
      this.themeGrid.appendChild(btn);
    }

    // Bot count selector
    if (this.botCountBtns) {
      for (const btn of this.botCountBtns.querySelectorAll('button')) {
        const val = Number(btn.dataset.bots);
        btn.classList.toggle('active', val === cfg.botCount);
        btn.addEventListener('click', () => {
          cfg.botCount = val;
          for (const b of this.botCountBtns.querySelectorAll('button')) b.classList.remove('active');
          btn.classList.add('active');
          this.callbacks.onConfigChange?.(cfg);
        });
      }
    }

    if (this.chkTouchUI) {
      this.chkTouchUI.checked = cfg.forceTouchUI;
      this.chkTouchUI.addEventListener('change', () => {
        cfg.forceTouchUI = this.chkTouchUI.checked;
        this.callbacks.onForceTouchToggle?.(cfg.forceTouchUI);
      });
    }

    // Lobby host theme buttons
    if (this.lobbyThemeGrid) {
      this.lobbyThemeGrid.innerHTML = '';
      for (const key of ['sunny', 'neon']) {
        const theme = ARENA_THEMES[key];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.theme = key;
        btn.className = `theme-btn theme-${key}` + (key === cfg.theme ? ' active' : '');
        btn.innerHTML = `<span class="theme-dot"></span><span>${theme.label}</span>`;
        btn.addEventListener('click', () => {
          this.callbacks.onLobbyThemeChange?.(key);
        });
        this.lobbyThemeGrid.appendChild(btn);
      }
    }

    // Game Mode selector (FFA vs CTF)
    if (this.gamemodeGrid) {
      for (const btn of this.gamemodeGrid.querySelectorAll('button')) {
        const gm = btn.dataset.gamemode;
        btn.classList.toggle('active', gm === (cfg.gameMode || 'ffa'));
        btn.addEventListener('click', () => {
          cfg.gameMode = gm;
          for (const b of this.gamemodeGrid.querySelectorAll('button')) b.classList.remove('active');
          btn.classList.add('active');
          this.callbacks.onGameModeChange?.(gm);
        });
      }
    }
    if (this.lobbyGamemodeGrid) {
      for (const btn of this.lobbyGamemodeGrid.querySelectorAll('button')) {
        const gm = btn.dataset.gamemode;
        btn.addEventListener('click', () => {
          this.callbacks.onLobbyGameModeChange?.(gm);
        });
      }
    }

    this.updateAccountUI();
  }

  _bindButtons() {
    this.btnPlay.addEventListener('click', () => this.callbacks.onPlay?.());

    this.btnGoogleSignIn?.addEventListener('click', () => this.callbacks.onGoogleSignIn?.());
    this.btnSignOut?.addEventListener('click', () => this.callbacks.onSignOut?.());

    this.tabSolo?.addEventListener('click', () => this.setMenuMode('solo'));
    this.tabMp?.addEventListener('click', () => this.setMenuMode('multiplayer'));

    this.btnCreateRoom?.addEventListener('click', () => {
      this.callbacks.onCreateRoom?.(this.chkMpFillBots ? this.chkMpFillBots.checked : true);
    });
    this.inputRoomCode?.addEventListener('input', () => {
      this.inputRoomCode.value = this.inputRoomCode.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    });
    this.btnJoinRoom?.addEventListener('click', () => {
      this.callbacks.onJoinRoom?.(this.inputRoomCode?.value || '');
    });

    document.getElementById('btn-copy-code')?.addEventListener('click', async () => {
      const code = this.lobbyRoomCode?.textContent || '';
      if (!code) return;
      try {
        await navigator.clipboard?.writeText(code);
        const b = document.getElementById('btn-copy-code');
        if (b) {
          b.textContent = 'COPIED!';
          setTimeout(() => { b.textContent = 'COPY'; }, 1200);
        }
      } catch {
        // Ignore clipboard denial
      }
    });
    this.chkLobbyFillBots?.addEventListener('change', () => {
      this.callbacks.onLobbyFillBotsChange?.(this.chkLobbyFillBots.checked);
    });
    this.btnLobbyStart?.addEventListener('click', () => this.callbacks.onLobbyStart?.());
    document.getElementById('btn-lobby-leave')?.addEventListener('click', () => this.callbacks.onLobbyLeave?.());

    document.querySelectorAll('[data-action="mute"]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onMuteToggle?.());
    });
    document.querySelectorAll('[data-action="fullscreen"]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onFullscreenToggle?.());
    });
    document.getElementById('btn-pause')?.addEventListener('click', () => this.callbacks.onPauseToggle?.());
    document.getElementById('btn-resume')?.addEventListener('click', () => this.callbacks.onResume?.());
    document.getElementById('btn-menu-return')?.addEventListener('click', () => this.callbacks.onReturnToMenu?.());
    document.getElementById('btn-play-again')?.addEventListener('click', () => this.callbacks.onPlayAgain?.());
    document.getElementById('btn-podium-garage')?.addEventListener('click', () => this.callbacks.onReturnToMenu?.());
    document.getElementById('btn-dismiss-rotate')?.addEventListener('click', () => {
      this.rotateOverlay.classList.add('dismissed');
    });
  }

  setMenuMode(mode) {
    const isMp = mode === 'multiplayer';
    this.state.mode = isMp ? 'multiplayer' : 'solo';
    this.tabSolo?.classList.toggle('active', !isMp);
    this.tabSolo?.setAttribute('aria-selected', String(!isMp));
    this.tabMp?.classList.toggle('active', isMp);
    this.tabMp?.setAttribute('aria-selected', String(isMp));
    this.panelSolo?.classList.toggle('hidden', isMp);
    this.panelMp?.classList.toggle('hidden', !isMp);
  }

  setAuthStatus(msg, isError = false) {
    if (!this.authStatus) return;
    if (!msg) {
      this.authStatus.classList.add('hidden');
      this.authStatus.textContent = '';
      return;
    }
    this.authStatus.textContent = msg;
    this.authStatus.classList.toggle('error', isError);
    this.authStatus.classList.remove('hidden');
  }

  setMpStatus(msg, isError = false) {
    if (!this.mpStatus) return;
    if (!msg) {
      this.mpStatus.classList.add('hidden');
      this.mpStatus.textContent = '';
      return;
    }
    this.mpStatus.textContent = msg;
    this.mpStatus.classList.toggle('error', isError);
    this.mpStatus.classList.remove('hidden');
  }

  updateAccountUI() {
    const cfg = this.state.playerConfig;
    const auth = this.state.auth;
    const lv = computeLevelFromXp(cfg.xp);
    cfg.level = lv.level;

    if (this.accountLevel) this.accountLevel.textContent = `LVL ${lv.level}`;
    if (this.xpBarFill) this.xpBarFill.style.width = `${Math.round(lv.progress * 100)}%`;
    if (this.accountStats) {
      this.accountStats.textContent = `${cfg.totalKOs || 0} KO · ${cfg.wins || 0} W · ${cfg.totalMatches || 0} MP`;
    }
    if (this.nicknameInput && document.activeElement !== this.nicknameInput) {
      this.nicknameInput.value = cfg.nickname;
    }

    const signedIn = auth.mode === 'google';
    if (this.accountLabel) {
      this.accountLabel.textContent = signedIn
        ? (auth.displayName || auth.email || 'Google')
        : 'Guest';
    }
    if (this.accountAvatar) {
      if (signedIn && auth.photoURL) {
        this.accountAvatar.textContent = '';
        this.accountAvatar.style.backgroundImage = `url(${auth.photoURL})`;
      } else {
        this.accountAvatar.style.backgroundImage = '';
        this.accountAvatar.textContent = signedIn ? (auth.displayName?.[0] || 'U').toUpperCase() : 'G';
      }
    }
    this.btnGoogleSignIn?.classList.toggle('hidden', signedIn);
    this.btnSignOut?.classList.toggle('hidden', !signedIn);
  }

  updateLobbyUI(meta, players, isHost) {
    if (this.lobbyRoomCode) this.lobbyRoomCode.textContent = meta?.code || this.state.mp.roomCode || '----';
    const list = Object.values(players || {}).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    if (this.lobbyPlayerCount) this.lobbyPlayerCount.textContent = String(list.length);

    if (this.lobbyPlayersList) {
      const hatIcons = Object.fromEntries(KART_HATS.map((h) => [h.id, h.icon]));
      this.lobbyPlayersList.innerHTML = list
        .map((pl) => {
          const col = getColorById(pl.colorId);
          const hat = pl.hatId && pl.hatId !== 'none' ? (hatIcons[pl.hatId] || '') : '';
          const hostPill = pl.id === meta?.hostId ? '<span class="lobby-host-pill">HOST</span>' : '';
          return `<div class="lobby-player-row">
            <span class="name-dot" style="background:${col.hex}"></span>
            <span>${hat} ${this._esc(pl.name || 'PLAYER')}</span>
            <span class="lvl-badge">LV.${pl.level || 1}</span>
            ${hostPill}
          </div>`;
        })
        .join('');
    }

    this.lobbyHostControls?.classList.toggle('hidden', !isHost);
    this.lobbyGuestWait?.classList.toggle('hidden', Boolean(isHost));
    if (this.chkLobbyFillBots && meta) {
      this.chkLobbyFillBots.checked = Boolean(meta.fillBots);
    }
    if (this.lobbyThemeGrid && meta) {
      for (const b of this.lobbyThemeGrid.querySelectorAll('button')) {
        b.classList.toggle('active', b.dataset.theme === meta.theme);
      }
    }
    if (this.lobbyGamemodeGrid && meta) {
      const gm = meta.gameMode === 'ctf' ? 'ctf' : 'ffa';
      for (const b of this.lobbyGamemodeGrid.querySelectorAll('button')) {
        b.classList.toggle('active', b.dataset.gamemode === gm);
      }
    }
  }

  syncMuteButtons(muted) {
    document.querySelectorAll('[data-action="mute"]').forEach((btn) => {
      btn.classList.toggle('muted', muted);
      btn.title = muted ? 'Unmute (M)' : 'Mute (M)';
      btn.innerHTML = muted
        ? `<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`
        : `<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9.5 9.5 0 0 1 0 14"/></svg>`;
    });
  }

  syncFullscreenButtons(isFullscreen) {
    document.querySelectorAll('[data-action="fullscreen"]').forEach((btn) => {
      btn.classList.toggle('fs-active', Boolean(isFullscreen));
      btn.title = isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen';
      btn.setAttribute('aria-label', isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen');
      btn.innerHTML = isFullscreen
        ? `<svg viewBox="0 0 24 24"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`
        : `<svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
    });
  }

  showToast(message, durationMs = 3400) {
    if (!this.fsToast) return;
    this.fsToast.textContent = message;
    this.fsToast.classList.remove('hidden');
    clearTimeout(this.fsToastTimer);
    this.fsToastTimer = setTimeout(() => {
      this.fsToast?.classList.add('hidden');
    }, durationMs);
  }

  triggerHonkPulse() {
    if (!this.btnFire) return;
    this.btnFire.classList.remove('honk-pop');
    // Force reflow so rapid honk taps re-trigger the pulse
    void this.btnFire.offsetWidth;
    this.btnFire.classList.add('honk-pop');
    clearTimeout(this.honkPulseTimer);
    this.honkPulseTimer = setTimeout(() => {
      this.btnFire?.classList.remove('honk-pop');
    }, 260);
  }

  setPhase(phase) {
    this.menuOverlay.classList.toggle('hidden', phase !== 'menu');
    this.lobbyOverlay?.classList.toggle('hidden', phase !== 'lobby');
    this.hudLayer.classList.toggle('hidden', phase !== 'countdown' && phase !== 'playing' && phase !== 'paused');
    this.scoreboardOverlay.classList.toggle('hidden', phase !== 'paused');
    this.podiumOverlay.classList.toggle('hidden', phase !== 'podium');

    if (phase === 'menu') {
      const gmActive = this.state.playerConfig.gameMode || 'ffa';
      if (this.gamemodeGrid) {
        for (const btn of this.gamemodeGrid.querySelectorAll('button')) {
          btn.classList.toggle('active', btn.dataset.gamemode === gmActive);
        }
      }
      this.updateAccountUI();
    } else if (phase === 'paused') {
      this.scoreboardTitle.textContent = 'PAUSED — SCOREBOARD';
      this.scoreboardActions.classList.remove('hidden');
      this.renderScoreboardTable(this.scoreboardBody);
    } else if (phase === 'podium') {
      if (this.state.gameMode === 'ctf' && this.state.ctfWinner) {
        const w = this.state.ctfWinner;
        const sc = this.state.ctfFinalScores || { red: 0, blue: 0 };
        if (w === 'red') {
          this.podiumRankBadge.textContent = `RED TEAM WINS! (${sc.red} – ${sc.blue})`;
          this.podiumRankBadge.className = 'podium-rank red-win';
        } else if (w === 'blue') {
          this.podiumRankBadge.textContent = `BLUE TEAM WINS! (${sc.blue} – ${sc.red})`;
          this.podiumRankBadge.className = 'podium-rank blue-win';
        } else {
          this.podiumRankBadge.textContent = `DRAW! (${sc.red} – ${sc.blue})`;
          this.podiumRankBadge.className = 'podium-rank silver';
        }
      } else {
        const sorted = getSortedStandings(this.state.karts);
        const pRank = sorted.findIndex((k) => k.isPlayer) + 1;
        this.podiumRankBadge.textContent = `${formatOrdinal(pRank)} PLACE!`;
        this.podiumRankBadge.className = 'podium-rank ' + (pRank === 1 ? 'gold' : pRank === 2 ? 'silver' : pRank === 3 ? 'bronze' : '');
      }
      this.renderScoreboardTable(this.podiumBody);
      const rw = this.state.lastMatchReward;
      if (this.podiumXpPill) {
        if (rw) {
          this.podiumXpPill.textContent = rw.leveledUp
            ? `+${rw.xpGained} XP · LEVEL UP! LVL ${rw.newLevel}`
            : `+${rw.xpGained} XP · LVL ${rw.newLevel}`;
          this.podiumXpPill.classList.toggle('level-up', Boolean(rw.leveledUp));
          this.podiumXpPill.classList.remove('hidden');
        } else {
          this.podiumXpPill.classList.add('hidden');
        }
      }
      const playAgainBtn = document.getElementById('btn-play-again');
      if (playAgainBtn) {
        if (this.state.mp.inRoom && !this.state.mp.isHost) {
          playAgainBtn.textContent = 'WAITING HOST...';
          playAgainBtn.disabled = true;
        } else {
          playAgainBtn.textContent = 'PLAY AGAIN';
          playAgainBtn.disabled = false;
        }
      }
    }

    if (phase === 'menu' || phase === 'lobby' || phase === 'podium') {
      this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }
  }

  setTabScoreboard(show) {
    if (this.state.phase !== 'playing') return;
    if (show) {
      this.scoreboardTitle.textContent = 'LIVE SCOREBOARD';
      this.scoreboardActions.classList.add('hidden');
      this.renderScoreboardTable(this.scoreboardBody);
      this.scoreboardOverlay.classList.remove('hidden');
    } else {
      this.scoreboardOverlay.classList.add('hidden');
    }
  }

  renderScoreboardTable(tbody) {
    const sorted = getSortedStandings(this.state.karts);
    tbody.innerHTML = sorted
      .map((k, idx) => {
        const cls = k.isPlayer ? ' class="row-player"' : '';
        const teamTag = k.team ? `<span class="team-pill ${k.team}">${k.team.toUpperCase()}</span>` : '';
        return `<tr${cls}>
          <td class="col-rank">${idx + 1}</td>
          <td class="col-name"><span class="name-dot" style="background:${k.colorHex}"></span>${this._esc(k.name)} <span class="lvl-badge">LV.${k.level || 1}</span>${teamTag}</td>
          <td>${k.kills}</td>
          <td>${k.deaths}</td>
          <td>${k.bestStreak}</td>
          <td class="col-score">${k.score}</td>
        </tr>`;
      })
      .join('');
  }

  _esc(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.overlayW = window.innerWidth;
    this.overlayH = window.innerHeight;
    this.overlayCanvas.width = Math.floor(this.overlayW * dpr);
    this.overlayCanvas.height = Math.floor(this.overlayH * dpr);
    this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  updateHUD(arena, camera, weapons, dt, ctf = null) {
    const s = this.state;
    const p = s.playerKart;
    if (!p) return;

    const isCtf = Boolean(ctf && ctf.active);

    // Timer (shows OT during CTF sudden-death overtime!)
    const timerStr = isCtf && ctf.overtime ? `OT ${Math.ceil(ctf.overtimeLeft)}` : formatClock(s.matchTime);
    if (timerStr !== this.lastTimerStr) {
      this.lastTimerStr = timerStr;
      this.hudTimer.textContent = timerStr;
      this.hudTimer.classList.toggle('urgent', (isCtf && ctf.overtime) || (s.matchTime <= 30 && s.matchTime > 0));
    }

    // FFA Rank pill vs CTF Red-vs-Blue Score & Flag Status HUD
    this.hudRank.classList.toggle('hidden', isCtf);
    this.ctfScoreRed?.classList.toggle('hidden', !isCtf);
    this.ctfScoreBlue?.classList.toggle('hidden', !isCtf);

    const sorted = getSortedStandings(s.karts);
    if (isCtf) {
      const rSt = ctf.flags.red.status;
      const bSt = ctf.flags.blue.status;
      const sig = `${ctf.scores.red}-${ctf.scores.blue}-${rSt}-${bSt}`;
      if (sig !== this.lastCtfSig) {
        this.lastCtfSig = sig;
        if (this.ctfRedVal) this.ctfRedVal.textContent = `${ctf.scores.red}/${ctf.winScore}`;
        if (this.ctfBlueVal) this.ctfBlueVal.textContent = `${ctf.scores.blue}/${ctf.winScore}`;
        const setPill = (el, status) => {
          if (!el) return;
          el.className = 'ctf-flag-pill ' + (status === 'carried' ? 'taken' : status === 'dropped' ? 'dropped' : 'base');
          el.textContent = status === 'carried' ? 'TAKEN!' : status === 'dropped' ? 'DROPPED!' : 'AT BASE';
        };
        setPill(this.ctfRedStatus, rSt);
        setPill(this.ctfBlueStatus, bSt);
      }
    } else {
      const rank = sorted.findIndex((k) => k.isPlayer) + 1;
      const rankStr = `${formatOrdinal(rank)} / ${s.karts.length}`;
      if (rankStr !== this.lastRankStr) {
        this.lastRankStr = rankStr;
        this.hudRank.textContent = rankStr;
      }
    }

    // Kills / Deaths / Streak
    if (p.kills !== this.lastKills) { this.lastKills = p.kills; this.hudKills.textContent = String(p.kills); }
    if (p.deaths !== this.lastDeaths) { this.lastDeaths = p.deaths; this.hudDeaths.textContent = String(p.deaths); }
    if (p.streak !== this.lastStreak) { this.lastStreak = p.streak; this.hudStreak.textContent = String(p.streak); }

    // Calibrated speed readout (true displacement/sec scaled by 1.8m / kartLengthUnits)
    const kmh = Math.round(p.displayKmh || 0);
    const spdStr = `${kmh}`;
    if (spdStr !== this.lastSpeedStr) {
      this.lastSpeedStr = spdStr;
      this.speedometer.textContent = spdStr;
    }

    // Weapon Slot (supports roulette reel animation + flag-carrier indicator!)
    let wKey = 'empty';
    if (p.carryingFlag && !p.weaponId && p.rouletteTimer <= 0) {
      wKey = `flag:${p.carryingFlag}`;
    } else if (p.rouletteTimer > 0) {
      const spinId = WEAPON_ORDER[p.rouletteIndex % WEAPON_ORDER.length];
      wKey = `spin:${spinId}`;
    } else if (p.weaponId && WEAPONS[p.weaponId]) {
      wKey = `hold:${p.weaponId}:${p.ammo}`;
    }

    if (wKey !== this.lastWeaponKey) {
      this.lastWeaponKey = wKey;
      if (wKey.startsWith('flag:')) {
        const fTeam = wKey.slice(5);
        const col = fTeam === 'red' ? '#ff3855' : '#2488ff';
        this.weaponSlot.classList.add('active');
        this.weaponSlot.classList.remove('spinning');
        this.weaponSlot.style.setProperty('--weapon-accent', col);
        this.weaponIcon.innerHTML = getFlagItemSvg(fTeam);
        this.weaponName.textContent = 'CARRYING FLAG';
        this.weaponAmmo.textContent = 'RETURN TO BASE';
        this.weaponPips.innerHTML = '';

        if (this.btnFire) {
          this.btnFire.classList.remove('empty', 'armed', 'spinning');
          this.btnFire.classList.add('flag-carry');
          this.btnFire.style.setProperty('--weapon-accent', col);
          this.btnFire.setAttribute('aria-label', 'Carrying enemy flag — return to base');
        }
        if (this.touchItemIcon) this.touchItemIcon.innerHTML = getFlagItemSvg(fTeam);
        if (this.touchItemAmmo) {
          this.touchItemAmmo.textContent = 'FLAG';
          this.touchItemAmmo.classList.remove('hidden');
        }
      } else if (wKey === 'empty') {
        this.weaponSlot.classList.remove('active', 'spinning');
        this.weaponSlot.style.setProperty('--weapon-accent', 'rgba(255,255,255,0.28)');
        this.weaponIcon.innerHTML = `<span class="empty-q">?</span>`;
        this.weaponName.textContent = 'NO ITEM';
        this.weaponAmmo.textContent = '';
        this.weaponPips.innerHTML = '';

        if (this.btnFire) {
          this.btnFire.classList.remove('armed', 'spinning', 'flag-carry');
          this.btnFire.classList.add('empty');
          this.btnFire.style.setProperty('--weapon-accent', 'rgba(255,255,255,0.28)');
          this.btnFire.setAttribute('aria-label', 'Honk horn (no item equipped)');
        }
        if (this.touchItemIcon) this.touchItemIcon.innerHTML = EMPTY_ITEM_SVG;
        if (this.touchItemAmmo) {
          this.touchItemAmmo.textContent = '';
          this.touchItemAmmo.classList.add('hidden');
        }
      } else if (wKey.startsWith('spin:')) {
        const spinId = wKey.slice(5);
        const def = WEAPONS[spinId];
        this.weaponSlot.classList.add('active', 'spinning');
        this.weaponSlot.style.setProperty('--weapon-accent', def.cssColor);
        this.weaponIcon.innerHTML = WEAPON_SVGS[spinId];
        this.weaponName.textContent = 'ROLLING...';
        this.weaponAmmo.textContent = '';
        this.weaponPips.innerHTML = '';

        if (this.btnFire) {
          this.btnFire.classList.remove('empty', 'armed', 'flag-carry');
          this.btnFire.classList.add('spinning');
          this.btnFire.style.setProperty('--weapon-accent', def.cssColor);
          this.btnFire.setAttribute('aria-label', 'Rolling mystery item');
        }
        if (this.touchItemIcon) this.touchItemIcon.innerHTML = WEAPON_SVGS[spinId];
        if (this.touchItemAmmo) {
          this.touchItemAmmo.textContent = '';
          this.touchItemAmmo.classList.add('hidden');
        }
      } else {
        const def = WEAPONS[p.weaponId];
        this.weaponSlot.classList.add('active');
        this.weaponSlot.classList.remove('spinning');
        this.weaponSlot.style.setProperty('--weapon-accent', def.cssColor);
        this.weaponIcon.innerHTML = WEAPON_SVGS[p.weaponId];
        this.weaponName.textContent = def.shortName;
        this.weaponAmmo.textContent = `x${p.ammo}`;
        const pips = Math.min(6, def.ammo);
        const lit = Math.ceil((p.ammo / def.ammo) * pips);
        this.weaponPips.innerHTML = Array.from({ length: pips }, (_, i) =>
          `<span class="pip${i < lit ? ' on' : ''}"></span>`
        ).join('');

        if (this.btnFire) {
          this.btnFire.classList.remove('empty', 'spinning', 'flag-carry');
          this.btnFire.classList.add('armed');
          this.btnFire.style.setProperty('--weapon-accent', def.cssColor);
          this.btnFire.setAttribute('aria-label', `Use ${def.name}`);
        }
        if (this.touchItemIcon) this.touchItemIcon.innerHTML = WEAPON_SVGS[p.weaponId];
        if (this.touchItemAmmo) {
          this.touchItemAmmo.textContent = def.ammo > 1 ? `x${p.ammo}` : 'USE';
          this.touchItemAmmo.classList.remove('hidden');
        }
      }
    }

    // Touch button charge feedback
    if (this.btnDrift) {
      this.btnDrift.classList.toggle('tier1', p.drifting && p.driftTier === 1);
      this.btnDrift.classList.toggle('tier2', p.drifting && p.driftTier === 2);
    }
    if (this.btnBoost) {
      const ready = p.quickBoostCooldown <= 0 || p.weaponId === 'nitro';
      this.btnBoost.classList.toggle('ready', ready);
    }

    // Kill feed expiration & render
    let feedDirty = false;
    for (let i = s.killFeed.length - 1; i >= 0; i--) {
      s.killFeed[i].age += dt;
      if (s.killFeed[i].age > 4.5) {
        s.killFeed.splice(i, 1);
        feedDirty = true;
      }
    }
    const feedSig = s.killFeed.map((e) => e.id).join(',');
    if (feedDirty || feedSig !== this.lastFeedSig) {
      this.lastFeedSig = feedSig;
      this.killFeedEl.innerHTML = s.killFeed
        .map(
          (e) => `<div class="feed-item">
            <span style="color:${e.killerColor}">${this._esc(e.killer)}</span>
            <span class="feed-tag">${this._esc(e.weapon)}</span>
            <span style="color:${e.victimColor}">${this._esc(e.victim)}</span>
          </div>`
        )
        .join('');
    }

    // Center Banner (Countdown / Streaks)
    if (s.banner && s.banner.timer > 0) {
      s.banner.timer -= dt;
      this.centerBanner.classList.remove('hidden');
      this.bannerTitle.textContent = s.banner.text;
      this.bannerTitle.style.color = s.banner.color;
      this.bannerSub.textContent = s.banner.subtext || '';
      const alpha = Math.min(1, s.banner.timer * 3);
      this.centerBanner.style.opacity = String(alpha);
    } else {
      this.centerBanner.classList.add('hidden');
    }

    // Respawn countdown badge
    if (!p.alive && s.phase === 'playing') {
      const sec = Math.max(1, Math.ceil(p.respawnTimer));
      this.respawnBadge.classList.remove('hidden');
      if (sec !== this.lastRespawnSec) {
        this.lastRespawnSec = sec;
        this.respawnCount.textContent = String(sec);
      }
    } else {
      this.respawnBadge.classList.add('hidden');
      this.lastRespawnSec = -1;
    }

    // Damage vignette & hitmarker
    if (s.damageVignette > 0) {
      s.damageVignette = Math.max(0, s.damageVignette - dt * 2.4);
      this.damageVignette.style.opacity = String(s.damageVignette * 0.72);
    } else {
      this.damageVignette.style.opacity = '0';
    }

    if (s.hitmarkerTimer > 0) {
      s.hitmarkerTimer = Math.max(0, s.hitmarkerTimer - dt);
      this.hitmarker.classList.add('show');
    } else {
      this.hitmarker.classList.remove('show');
    }

    // 2D Overlay Canvas (floating health bars, leader crown, rocket lock-on, CTF flag indicators)
    this._renderOverlayCanvas(camera, weapons, sorted[0], ctf);

    // Minimap
    this._renderMinimap(arena, weapons, ctf);
  }

  _renderOverlayCanvas(camera, weapons, leaderKart, ctf = null) {
    const ctx = this.overlayCtx;
    const w = this.overlayW;
    const h = this.overlayH;
    ctx.clearRect(0, 0, w, h);

    const p = this.state.playerKart;
    const lockTarget = weapons.getPlayerLockTarget(p, this.state.karts);

    for (const k of this.state.karts) {
      if (!k.alive) continue;
      const isPlayer = k.isPlayer;
      const dist = p ? Math.hypot(k.x - p.x, k.z - p.z) : 0;
      if (!isPlayer && dist > 92) continue;

      this.tmpProj.set(k.x, k.y + 3.45, k.z);
      this.tmpProj.project(camera);
      if (this.tmpProj.z > 1 || this.tmpProj.z < -1) continue;

      const sx = (this.tmpProj.x * 0.5 + 0.5) * w;
      const sy = (-this.tmpProj.y * 0.5 + 0.5) * h;
      if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) continue;

      // Floating HP bar
      const bw = isPlayer ? 56 : 48;
      const bh = isPlayer ? 7 : 6;
      const ratio = Math.max(0, Math.min(1, k.hp / k.maxHp));
      const bx = sx - bw / 2;
      const by = sy - bh / 2;

      if (!isPlayer) {
        ctx.font = '800 10px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        const lvlTag = `LV.${k.level || 1} `;
        const flagTag = k.carryingFlag ? '🚩 ' : '';
        const crownTag = !k.team && k === leaderKart && k.kills > 0 ? '👑 ' : '';
        const label = flagTag + crownTag + lvlTag + k.name;
        ctx.strokeText(label, sx, by - 5);
        ctx.fillStyle = k.team === 'red' ? '#ff7084' : k.team === 'blue' ? '#60bcff' : '#ffffff';
        ctx.fillText(label, sx, by - 5);
      } else if (k.carryingFlag) {
        ctx.font = '900 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🚩', sx, by - 6);
      } else if (!k.team && k === leaderKart && k.kills > 0) {
        ctx.font = '800 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('👑', sx, by - 6);
      }

      ctx.fillStyle = 'rgba(10, 14, 26, 0.78)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = ratio > 0.55 ? '#22e564' : ratio > 0.28 ? '#ffca28' : '#ff3855';
      ctx.fillRect(bx, by, bw * ratio, bh);

      // Shield bar tint
      if (k.shieldTimer > 0) {
        ctx.strokeStyle = '#38f9ff';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 4);
      }

      // Homing Rocket lock-on diamond!
      if (k === lockTarget) {
        this.tmpProj.set(k.x, k.y + 1.4, k.z);
        this.tmpProj.project(camera);
        if (this.tmpProj.z < 1) {
          const lx = (this.tmpProj.x * 0.5 + 0.5) * w;
          const ly = (-this.tmpProj.y * 0.5 + 0.5) * h;
          const rad = 22 + Math.sin(performance.now() * 0.018) * 3;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(Math.PI / 4);
          ctx.strokeStyle = '#ff3855';
          ctx.lineWidth = 3;
          ctx.strokeRect(-rad / 2, -rad / 2, rad, rad);
          ctx.restore();
          ctx.font = '900 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ff3855';
          ctx.fillText('LOCK', lx, ly + rad + 8);
        }
      }
    }

    // Glowing 3D-projected / screen-edge clamped CTF Flag & Home Base indicators!
    if (ctf && ctf.active && p && p.team) {
      const drawMarker = (wx, wy, wz, color, text) => {
        this.tmpProj.set(wx, wy, wz);
        this.tmpProj.project(camera);
        const behind = this.tmpProj.z > 1;
        let mx = (this.tmpProj.x * 0.5 + 0.5) * w;
        let my = (-this.tmpProj.y * 0.5 + 0.5) * h;
        if (behind) {
          mx = w - mx;
          my = h - 42;
        }
        const pad = 42;
        const clampedX = Math.max(pad, Math.min(w - pad, mx));
        const clampedY = Math.max(66, Math.min(h - 62, my));
        const offscreen = behind || mx < pad || mx > w - pad || my < 66 || my > h - 62;

        ctx.save();
        ctx.translate(clampedX, clampedY);
        ctx.fillStyle = 'rgba(10, 14, 26, 0.84)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-34, -12, 68, 22, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = '900 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, 0, -1);

        if (offscreen) {
          const ang = Math.atan2(my - clampedY, mx - clampedX);
          ctx.rotate(ang);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(42, 0);
          ctx.lineTo(35, -5);
          ctx.lineTo(35, 5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      };

      const ownTeam = p.team;
      const enemyTeam = ctf.getEnemyTeam(ownTeam);
      const ownFlag = ctf.flags[ownTeam];
      const enemyFlag = ctf.flags[enemyTeam];
      const ownBase = ctf.bases[ownTeam];

      // Always highlight enemy flag (unless player is already carrying it -> highlight home base to score!)
      if (p.carryingFlag === enemyTeam) {
        drawMarker(ownBase.x, ownBase.y + 4.5, ownBase.z, ownBase.hex, '🏁 SCORE!');
      } else {
        const eLabel = enemyFlag.status === 'carried' ? '🚩 ESCORT' : enemyFlag.status === 'dropped' ? '🚩 GRAB!' : '🚩 STEAL';
        drawMarker(enemyFlag.x, enemyFlag.y + 5.2, enemyFlag.z, ctf.bases[enemyTeam].hex, eLabel);
      }

      // Highlight own flag whenever it is dropped or stolen!
      if (ownFlag.status === 'dropped') {
        drawMarker(ownFlag.x, ownFlag.y + 5.2, ownFlag.z, '#ffca28', '⚡ RETURN');
      } else if (ownFlag.status === 'carried') {
        drawMarker(ownFlag.x, ownFlag.y + 5.2, ownFlag.z, ownBase.hex, '⚠️ STOP!');
      }
    }
  }

  // Maps any kart's world position and actual 3D forward vector to minimap canvas (mapX, mapY, angleRad)
  computeMinimapPose(kart) {
    const size = this.minimapCanvas ? this.minimapCanvas.width : 108;
    const toM = (val) => ((val + ARENA_HALF_SIZE) / (ARENA_HALF_SIZE * 2)) * size;

    // Kart mesh nose/headlights point along local +Z; extract actual world forward vector from root quaternion
    this.tmpFwd.set(0, 0, 1).applyQuaternion(kart.root.quaternion);
    const mapFwdX = this.tmpFwd.x; // +X -> right on minimap
    const mapFwdY = this.tmpFwd.z; // +Z -> down on minimap, -Z -> up on minimap
    const angle = Math.atan2(mapFwdY, mapFwdX);

    return {
      mapX: toM(kart.x),
      mapY: toM(kart.z),
      mapFwdX,
      mapFwdY,
      angle,
    };
  }

  _renderMinimap(arena, weapons, ctf = null) {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const t = arena.theme;
    ctx.clearRect(0, 0, size, size);

    // Arena floor
    ctx.fillStyle = t.minimapBg;
    ctx.fillRect(0, 0, size, size);

    const toM = (val) => ((val + ARENA_HALF_SIZE) / (ARENA_HALF_SIZE * 2)) * size;
    const scale = size / (ARENA_HALF_SIZE * 2);

    // Ramps (drawn slightly lighter than floor so every ramp position is readable on the minimap)
    ctx.fillStyle = t.id === 'neon' ? 'rgba(0, 240, 255, 0.22)' : 'rgba(255, 255, 255, 0.18)';
    for (const r of arena.ramps) {
      ctx.fillRect(toM(r.xMin), toM(r.zMin), (r.xMax - r.xMin) * scale, (r.zMax - r.zMin) * scale);
    }

    // Elevated decks (central plaza + 4 corner bridges)
    ctx.fillStyle = t.minimapDeck;
    for (const d of arena.decks) {
      ctx.fillRect(toM(d.xMin), toM(d.zMin), (d.xMax - d.xMin) * scale, (d.zMax - d.zMin) * scale);
    }

    // CTF Team Base pads on minimap
    if (ctf && ctf.active) {
      for (const team of ['red', 'blue']) {
        const b = ctf.bases[team];
        ctx.fillStyle = team === 'red' ? 'rgba(255, 56, 85, 0.42)' : 'rgba(36, 136, 255, 0.42)';
        ctx.strokeStyle = b.hex;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(toM(b.x), toM(b.z), 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Mystery Item Boxes (gold dots)
    ctx.fillStyle = '#ffd147';
    for (const box of arena.itemBoxes) {
      if (!box.active) continue;
      ctx.beginPath();
      ctx.arc(toM(box.x), toM(box.z), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Armed Proximity Mines (tiny red blink)
    ctx.fillStyle = '#ff2a6d';
    for (const m of weapons.mines) {
      if (!m.active || !m.armed) continue;
      ctx.fillRect(toM(m.x) - 1.5, toM(m.z) - 1.5, 3, 3);
    }

    // Rival / Teammate karts
    for (const k of this.state.karts) {
      if (!k.alive || k.isPlayer) continue;
      ctx.fillStyle = k.team === 'red' ? '#ff3855' : k.team === 'blue' ? '#2488ff' : k.colorHex;
      ctx.beginPath();
      ctx.arc(toM(k.x), toM(k.z), 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = k.carryingFlag ? '#ffe033' : '#ffffff';
      ctx.lineWidth = k.carryingFlag ? 2 : 1;
      ctx.stroke();
    }

    // CTF Flag markers on minimap (bright glowing diamonds)
    if (ctf && ctf.active) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.01);
      for (const team of ['red', 'blue']) {
        const f = ctf.flags[team];
        const fx = toM(f.x);
        const fy = toM(f.z);
        const rad = f.status === 'base' ? 4.2 : 4.8 + pulse * 1.6;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = team === 'red' ? '#ff3855' : '#38bdf8';
        ctx.strokeStyle = f.status === 'dropped' ? '#ffe033' : '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-rad * 0.5, -rad * 0.5, rad, rad);
        ctx.strokeRect(-rad * 0.5, -rad * 0.5, rad, rad);
        ctx.restore();
      }
    }

    // Player directional chevron + forward sight cone (tip along +X in local canvas space, rotated by atan2(mapFwdY, mapFwdX))
    const p = this.state.playerKart;
    if (p && p.alive) {
      const pose = this.computeMinimapPose(p);
      ctx.save();
      ctx.translate(pose.mapX, pose.mapY);
      ctx.rotate(pose.angle);

      // Subtle forward direction cone so facing direction is unmistakable at a glance
      ctx.fillStyle = p.team === 'red' ? 'rgba(255, 56, 85, 0.3)' : p.team === 'blue' ? 'rgba(56, 189, 248, 0.3)' : 'rgba(56, 249, 255, 0.26)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(16, -6.5);
      ctx.lineTo(16, 6.5);
      ctx.closePath();
      ctx.fill();

      // Crisp directional arrow
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = p.team === 'red' ? '#ff3855' : p.team === 'blue' ? '#2488ff' : '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(7.6, 0);
      ctx.lineTo(-4.8, -4.8);
      ctx.lineTo(-2.0, 0);
      ctx.lineTo(-4.8, 4.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Chamfered arena perimeter wall outline matching world WALL_POS & CORNER_CUT
    const w = WALL_POS;
    const c = WALL_POS - CORNER_CUT;
    ctx.strokeStyle = t.minimapWall;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toM(-c), toM(-w));
    ctx.lineTo(toM(c), toM(-w));
    ctx.lineTo(toM(w), toM(-c));
    ctx.lineTo(toM(w), toM(c));
    ctx.lineTo(toM(c), toM(w));
    ctx.lineTo(toM(-c), toM(w));
    ctx.lineTo(toM(-w), toM(c));
    ctx.lineTo(toM(-w), toM(-c));
    ctx.closePath();
    ctx.stroke();
  }
}
