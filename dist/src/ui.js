// UI controller: customization menu, diffed HUD updates, 2D floating health bars + lock reticle, minimap, scoreboard, and podium.

import * as THREE from 'three';
import {
  ACCENT_COLORS,
  APP_VERSION,
  ARENA_HALF_SIZE,
  ARENA_THEMES,
  BOOST_TRAILS,
  CHARACTER_STYLES,
  CORNER_CUT,
  KART_CHASSIS,
  KART_COLORS,
  KART_HATS,
  KART_SKINS,
  KART_SPOILERS,
  KART_WHEELS,
  SKIN_COLORS,
  WALL_POS,
  WEAPONS,
  WEAPON_ORDER,
  computeLevelFromXp,
  getColorById,
  getItemPrice,
  getShopItem,
  isItemUnlocked,
  normalizeBotCount,
  normalizeGameMode,
  normalizeLoadout,
  normalizeThemeId,
} from './config.js';
import { getSortedStandings, isAccountDevAuthorized } from './state.js';
import { ensureThumbnails, getItemThumbnail } from './thumbnails.js';
import { formatRaceTime } from './race.js';

const LOCK_SVG = `<svg class="lock-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10.5" rx="2.6" fill="currentColor"/><path d="M7.5 10.5V7.5a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
const NONE_SVG = `<svg class="none-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2.5"/><line x1="6.4" y1="17.6" x2="17.6" y2="6.4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
const COIN_SVG = `<svg class="coin-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffd426" stroke="#1a1a2e" stroke-width="2.4"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#c97a00" stroke-width="1.8"/><path d="M12 7.5v9M9.8 10.2c0-1.1 1-1.8 2.2-1.8s2.2.7 2.2 1.8c0 1.4-2.2 1.5-2.2 2.9 0 1 .9 1.6 2.1 1.6" fill="none" stroke="#1a1a2e" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const KEY_SVG = `<svg class="inline-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M11 12l9-9M16 7l3 3M19 4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const UNLOCK_SVG = `<svg class="inline-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

function getTrailFlameSvg(tr, uidSuffix = '') {
  if (tr?.isRainbow) {
    const gid = `rbFlame${uidSuffix}`;
    return `<svg class="trail-flame-svg" viewBox="0 0 28 28" aria-hidden="true">
      <defs>
        <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ff3855"/>
          <stop offset="28%" stop-color="#ffd426"/>
          <stop offset="56%" stop-color="#22e564"/>
          <stop offset="80%" stop-color="#00e5ff"/>
          <stop offset="100%" stop-color="#a855f7"/>
        </linearGradient>
      </defs>
      <path d="M15.2 2.5C15.2 8.2 9.4 9.5 9.4 15.2c0 1.2.4 2.2 1 3-1.4-.6-2.4-2-2.4-3.7 0-1.6.7-3 1.6-4.1C6.2 12 4.5 15 4.5 18.2 4.5 22.8 8.7 26 14 26s9.5-3.4 9.5-8.4c0-4.8-3.4-8.4-5.4-10.8-.2 2-1.1 3.3-2.3 3.9.9-2.2 1-5.4-.6-8.2z" fill="url(#${gid})" stroke="#1a1a2e" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M14 23.2c2.4 0 4.2-1.6 4.2-3.9 0-1.8-1.1-3.1-2.2-4.3-.3 1.4-1.3 2.1-2.2 2.6-.1-1-.1-2-.7-3-1.5 1.3-3.1 2.9-3.1 5 0 2.1 1.7 3.6 4 3.6z" fill="#ffffff" opacity="0.88"/>
    </svg>`;
  }
  const color = tr?.hex || '#00e5ff';
  return `<svg class="trail-flame-svg" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M15.2 2.5C15.2 8.2 9.4 9.5 9.4 15.2c0 1.2.4 2.2 1 3-1.4-.6-2.4-2-2.4-3.7 0-1.6.7-3 1.6-4.1C6.2 12 4.5 15 4.5 18.2 4.5 22.8 8.7 26 14 26s9.5-3.4 9.5-8.4c0-4.8-3.4-8.4-5.4-10.8-.2 2-1.1 3.3-2.3 3.9.9-2.2 1-5.4-.6-8.2z" fill="${color}" stroke="#1a1a2e" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M14 23.2c2.4 0 4.2-1.6 4.2-3.9 0-1.8-1.1-3.1-2.2-4.3-.3 1.4-1.3 2.1-2.2 2.6-.1-1-.1-2-.7-3-1.5 1.3-3.1 2.9-3.1 5 0 2.1 1.7 3.6 4 3.6z" fill="#ffffff" opacity="0.82"/>
  </svg>`;
}

function getPreviewVisualHtml(category, item, sizeClass = '') {
  if (!item) return '';
  if (category === 'trail') {
    return getTrailFlameSvg(item, sizeClass === 'buy-thumb' ? 'Modal' : item.id);
  }
  if (item.id === 'none' && (category === 'hat' || category === 'spoiler')) {
    return NONE_SVG;
  }
  const url = getItemThumbnail(category, item.id);
  if (url) {
    return `<img class="thumb-3d${sizeClass ? ' ' + sizeClass : ''}" src="${url}" alt="" draggable="false">`;
  }
  if (item.hex) {
    return `<span class="buy-color-preview" style="background:${item.hex}"></span>`;
  }
  return `<span class="thumb-placeholder" aria-hidden="true"></span>`;
}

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
    this.podiumCoinsPill = document.getElementById('podium-coins-pill');
    this.podiumCoinsBreakdown = document.getElementById('podium-coins-breakdown');

    // Garage coins, settings, shop buy modal & hidden dev menu elements
    this.garageCoinsVal = document.getElementById('garage-coins-val');
    this.btnSettings = document.getElementById('btn-settings');
    this.buyModal = document.getElementById('buy-modal');
    this.buyModalTitle = document.getElementById('buy-modal-title');
    this.buyModalTier = document.getElementById('buy-modal-tier');
    this.buyModalItem = document.getElementById('buy-modal-item');
    this.buyModalDesc = document.getElementById('buy-modal-desc');
    this.buyModalPrice = document.getElementById('buy-modal-price');
    this.buyModalWallet = document.getElementById('buy-modal-wallet');
    this.buyModalError = document.getElementById('buy-modal-error');
    this.btnBuyConfirm = document.getElementById('btn-buy-confirm');
    this.btnBuyCancel = document.getElementById('btn-buy-cancel');
    this.pendingPurchase = null;

    this.settingsModal = document.getElementById('settings-modal');
    this.inputSfxVol = document.getElementById('input-sfx-vol');
    this.sfxVolVal = document.getElementById('sfx-vol-val');
    this.inputMusicVol = document.getElementById('input-music-vol');
    this.musicVolVal = document.getElementById('music-vol-val');
    this.btnMusicToggle = document.getElementById('btn-music-toggle');
    this.lastNonZeroMusicVol = 0.75;
    this.graphicsQualityGroup = document.getElementById('graphics-quality-group');
    this.touchSizeGroup = document.getElementById('touch-size-group');
    this.btnOpenDevQuick = document.getElementById('btn-open-dev-quick');
    this.settingsVersionBtn = document.getElementById('settings-version');
    this.versionTapCount = 0;
    this.versionLastTap = 0;

    this.devAuthModal = document.getElementById('dev-auth-modal');
    this.inputDevPass = document.getElementById('input-dev-pass');
    this.devAuthError = document.getElementById('dev-auth-error');
    this.devMenuModal = document.getElementById('dev-menu-modal');
    this.devMenuStatus = document.getElementById('dev-menu-status');
    this.btnDevBindAccount = document.getElementById('btn-dev-bind-account');

    // Garage tabs & panels
    this.garageTabBtns = document.querySelectorAll('.garage-tab');
    this.gpanelPlay = document.getElementById('gpanel-play');
    this.gpanelChar = document.getElementById('gpanel-char');
    this.gpanelKart = document.getElementById('gpanel-kart');

    // Menu inputs & customization grids
    this.nicknameInput = document.getElementById('input-nickname');
    this.charStyleGrid = document.getElementById('char-style-grid');
    this.skinColorGrid = document.getElementById('skin-color-grid');
    this.suitColorGrid = document.getElementById('suit-color-grid');
    this.hatGrid = document.getElementById('hat-grid');
    this.kartSkinGrid = document.getElementById('kart-skin-grid');
    this.chassisGrid = document.getElementById('chassis-grid');
    this.colorGrid = document.getElementById('color-grid');
    this.accentColorGrid = document.getElementById('accent-color-grid');
    this.wheelsGrid = document.getElementById('wheels-grid');
    this.spoilerGrid = document.getElementById('spoiler-grid');
    this.trailGrid = document.getElementById('trail-grid');
    this.themeGrid = document.getElementById('theme-grid');
    this.botCountBtns = document.getElementById('bot-count-group');
    this.btnPlay = document.getElementById('btn-play');

    // HUD elements
    this.hudTimer = document.getElementById('hud-timer');
    this.hudSandboxBar = document.getElementById('hud-sandbox-bar');
    this.btnSandboxGarage = document.getElementById('btn-sandbox-garage');
    this.hudLapPill = document.getElementById('hud-lap-pill');
    this.hudKdStrip = document.getElementById('hud-kd-strip');
    this.raceWrongWay = document.getElementById('race-wrong-way');
    this.hudRank = document.getElementById('hud-rank');
    this.lastLapStr = '';
    this.activeRace = null;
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
    this.boostLineAlpha = 0;

    this._buildMenuControls();
    this._bindButtons();
    this.resize();
    this.syncMuteButtons(state.playerConfig.muted);
    this.syncFullscreenButtons(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    if (this.touchItemIcon) this.touchItemIcon.innerHTML = EMPTY_ITEM_SVG;
  }

  _buildSwatchGrid(container, category, items, getSelectedId, onEquip) {
    if (!container) return;
    container.innerHTML = '';
    const cfg = this.state.playerConfig;
    const activeId = getSelectedId();
    for (const item of items) {
      const unlocked = isItemUnlocked(cfg, category, item.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.val = item.id;
      btn.dataset.cat = category;
      btn.className = 'swatch-btn' + (item.id === activeId ? ' active' : '') + (unlocked ? '' : ' locked');
      btn.style.background = item.hex;
      btn.title = unlocked ? item.label : `${item.label} — ${item.price} Coins (Locked)`;
      btn.setAttribute('aria-label', btn.title);
      btn.innerHTML = unlocked ? '' : `<span class="swatch-lock" aria-hidden="true">${LOCK_SVG}</span>`;
      btn.addEventListener('click', () => {
        if (!isItemUnlocked(this.state.playerConfig, category, item.id)) {
          this.openBuyModal(category, item, onEquip);
          return;
        }
        onEquip(item.id);
        this.syncCustomizationUI();
      });
      container.appendChild(btn);
    }
  }

  _renderChipInner(category, item, unlocked, extraClass = '') {
    const isWide = extraClass.includes('chip-wide') || Boolean(item.tier);
    const previewHtml = getPreviewVisualHtml(category, item);
    const tierBadge = item.tier ? `<span class="legendary-tag">${item.tier}</span>` : '';
    const lockBadge = unlocked ? '' : `<span class="lock-price-tag">${LOCK_SVG}<span>${item.price.toLocaleString()}</span></span>`;
    const labelText = item.shortLabel || item.label;
    if (isWide) {
      const badges = `${tierBadge}${lockBadge}`;
      return `<span class="chip-icon">${previewHtml}</span><span class="chip-meta"><span class="chip-label">${labelText}</span>${badges ? `<span class="chip-badges">${badges}</span>` : ''}</span>`;
    }
    return `<span class="chip-icon">${previewHtml}</span><span class="chip-label">${labelText}</span>${lockBadge}`;
  }

  _buildChipGrid(container, category, items, getSelectedId, onEquip, extraClass = '') {
    if (!container) return;
    container.innerHTML = '';
    const cfg = this.state.playerConfig;
    const activeId = getSelectedId();
    for (const item of items) {
      const unlocked = isItemUnlocked(cfg, category, item.id);
      const isLeg = Boolean(item.tier);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.val = item.id;
      btn.dataset.cat = category;
      btn.className =
        `chip-btn chip-${item.id}` +
        `${extraClass ? ' ' + extraClass : ''}` +
        `${isLeg ? ' legendary chip-wide' : ''}` +
        `${item.id === activeId ? ' active' : ''}` +
        `${unlocked ? '' : ' locked'}`;
      btn.title = unlocked ? item.label : `${item.label} — ${item.price.toLocaleString()} Coins (Locked)`;
      btn.innerHTML = this._renderChipInner(category, item, unlocked, extraClass);
      btn.addEventListener('click', () => {
        if (!isItemUnlocked(this.state.playerConfig, category, item.id)) {
          this.openBuyModal(category, item, onEquip);
          return;
        }
        onEquip(item.id);
        this.syncCustomizationUI();
      });
      container.appendChild(btn);
    }
  }

  _renderSkinCardInner(skin, unlocked) {
    const previewHtml = getPreviewVisualHtml('kartSkin', skin, 'skin-thumb');
    const tierHtml = skin.tier ? `<span class="legendary-tag">${skin.tier}</span>` : '';
    const lockHtml = unlocked ? '' : `<span class="lock-price-tag">${LOCK_SVG}<span>${skin.price.toLocaleString()}</span></span>`;
    return `<span class="skin-thumb-wrap">${previewHtml}</span><span class="skin-card-meta"><span class="skin-card-title">${skin.shortLabel || skin.label}</span><span class="skin-card-badges">${tierHtml}${lockHtml}</span></span>`;
  }

  _buildKartSkinGrid(onEquip) {
    if (!this.kartSkinGrid) return;
    this.kartSkinGrid.innerHTML = '';
    const cfg = this.state.playerConfig;
    const activeId = cfg.kart.skin || 'none';
    for (const skin of KART_SKINS) {
      const unlocked = isItemUnlocked(cfg, 'kartSkin', skin.id);
      const isLeg = Boolean(skin.tier);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.val = skin.id;
      btn.dataset.cat = 'kartSkin';
      btn.className =
        `skin-card skin-${skin.id}` +
        (isLeg ? ' legendary' : '') +
        (skin.id === activeId ? ' active' : '') +
        (unlocked ? '' : ' locked');
      btn.innerHTML = this._renderSkinCardInner(skin, unlocked);
      btn.title = unlocked ? skin.label : `${skin.label} — ${skin.price.toLocaleString()} Coins (Locked)`;
      btn.addEventListener('click', () => {
        if (!isItemUnlocked(this.state.playerConfig, 'kartSkin', skin.id)) {
          this.openBuyModal('kartSkin', skin, onEquip);
          return;
        }
        onEquip(skin.id);
        this.syncCustomizationUI();
      });
      this.kartSkinGrid.appendChild(btn);
    }
  }

  openBuyModal(category, item, onEquipAfterBuy) {
    if (!this.buyModal) return;
    if (category === 'charStyle' || category === 'hat') ensureThumbnails('char');
    else if (category === 'kartSkin' || category === 'chassis' || category === 'wheels' || category === 'spoiler') ensureThumbnails('kart');

    const price = getItemPrice(category, item.id);
    const coins = Math.max(0, Math.floor(Number(this.state.playerConfig.coins) || 0));
    const canAfford = coins >= price;
    this.pendingPurchase = { category, item, price, onEquipAfterBuy };

    if (this.buyModalTitle) {
      this.buyModalTitle.textContent = item.tier
        ? (category === 'charStyle' ? 'UNLOCK LEGENDARY CHARACTER' : 'UNLOCK SPECIAL SKIN')
        : 'UNLOCK ITEM';
    }
    if (this.buyModalTier) {
      this.buyModalTier.textContent = item.tier ? `${item.tier} EDITION` : '';
      this.buyModalTier.classList.toggle('hidden', !item.tier);
    }
    if (this.buyModalItem) {
      const previewHtml = getPreviewVisualHtml(category, item, 'buy-thumb');
      this.buyModalItem.innerHTML = `<span class="buy-modal-preview">${previewHtml}</span><span>${this._esc(item.label)}</span>`;
    }
    if (this.buyModalDesc) {
      this.buyModalDesc.textContent = item.desc || '';
      this.buyModalDesc.classList.toggle('hidden', !item.desc);
    }
    if (this.buyModalPrice) this.buyModalPrice.textContent = price.toLocaleString();
    if (this.buyModalWallet) this.buyModalWallet.textContent = `Balance: ${coins.toLocaleString()}`;
    if (this.buyModalError) {
      if (!canAfford) {
        this.buyModalError.textContent = `Need ${(price - coins).toLocaleString()} more Blitz Coins! Play matches to earn coins.`;
        this.buyModalError.classList.remove('hidden');
      } else {
        this.buyModalError.classList.add('hidden');
      }
    }
    if (this.btnBuyConfirm) {
      this.btnBuyConfirm.disabled = !canAfford;
      this.btnBuyConfirm.textContent = canAfford ? `UNLOCK (${price.toLocaleString()})` : 'NOT ENOUGH COINS';
    }
    this.buyModal.classList.remove('hidden');
  }

  closeBuyModal() {
    this.pendingPurchase = null;
    this.buyModal?.classList.add('hidden');
  }

  updateCoinsUI() {
    const coins = Math.max(0, Math.floor(Number(this.state.playerConfig.coins) || 0));
    if (this.garageCoinsVal) {
      this.garageCoinsVal.textContent = coins.toLocaleString();
    }
  }

  setGarageTab(tabId) {
    const active = tabId === 'char' || tabId === 'kart' ? tabId : 'play';
    if (active === 'char' || active === 'kart') {
      ensureThumbnails(active);
      this.syncCustomizationUI();
    }
    this.garageTabBtns.forEach((btn) => {
      const on = btn.dataset.gtab === active;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    this.gpanelPlay?.classList.toggle('hidden', active !== 'play');
    this.gpanelChar?.classList.toggle('hidden', active !== 'char');
    this.gpanelKart?.classList.toggle('hidden', active !== 'kart');
  }

  syncCustomizationUI() {
    const cfg = this.state.playerConfig;
    const l = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
    cfg.character = l.character;
    cfg.kart = l.kart;
    cfg.colorId = l.kart.primaryColor;
    cfg.hatId = l.character.hat;

    this.updateCoinsUI();

    const syncSwatches = (container, category, selectedVal) => {
      if (!container) return;
      for (const el of container.children) {
        const id = el.dataset.val;
        const unlocked = isItemUnlocked(cfg, category, id);
        const item = getShopItem(category, id);
        el.classList.toggle('active', id === selectedVal);
        el.classList.toggle('locked', !unlocked);
        el.title = unlocked ? (item?.label || id) : `${item?.label || id} — ${item?.price || 0} Coins (Locked)`;
        el.innerHTML = unlocked ? '' : `<span class="swatch-lock" aria-hidden="true">${LOCK_SVG}</span>`;
      }
    };

    const syncChips = (container, category, selectedVal, extraClass = '') => {
      if (!container) return;
      for (const el of container.children) {
        const id = el.dataset.val;
        const unlocked = isItemUnlocked(cfg, category, id);
        const item = getShopItem(category, id);
        el.classList.toggle('active', id === selectedVal);
        el.classList.toggle('locked', !unlocked);
        if (item) {
          el.title = unlocked ? item.label : `${item.label} — ${item.price.toLocaleString()} Coins (Locked)`;
          el.innerHTML = this._renderChipInner(category, item, unlocked, extraClass);
        }
      }
    };

    syncChips(this.charStyleGrid, 'charStyle', l.character.style);
    syncSwatches(this.skinColorGrid, 'skinColor', l.character.skinColor);
    syncSwatches(this.suitColorGrid, 'suitColor', l.character.suitColor);
    syncChips(this.hatGrid, 'hat', l.character.hat);

    // Sync Special / Legendary Kart Skin cards
    if (this.kartSkinGrid) {
      for (const el of this.kartSkinGrid.children) {
        const id = el.dataset.val;
        const skin = getShopItem('kartSkin', id);
        const unlocked = isItemUnlocked(cfg, 'kartSkin', id);
        el.classList.toggle('active', id === l.kart.skin);
        el.classList.toggle('locked', !unlocked);
        if (skin) {
          el.title = unlocked ? skin.label : `${skin.label} — ${skin.price.toLocaleString()} Coins (Locked)`;
          el.innerHTML = this._renderSkinCardInner(skin, unlocked);
        }
      }
    }

    syncChips(this.chassisGrid, 'chassis', l.kart.chassis, 'chip-wide');
    syncSwatches(this.colorGrid, 'primaryColor', l.kart.primaryColor);
    syncSwatches(this.accentColorGrid, 'accentColor', l.kart.accentColor);
    syncChips(this.wheelsGrid, 'wheels', l.kart.wheels);
    syncChips(this.spoilerGrid, 'spoiler', l.kart.spoiler);

    if (this.trailGrid) {
      for (const el of this.trailGrid.children) {
        const id = el.dataset.val;
        const tr = getShopItem('trail', id);
        const unlocked = isItemUnlocked(cfg, 'trail', id);
        el.classList.toggle('active', id === l.kart.trail);
        el.classList.toggle('locked', !unlocked);
        if (tr) {
          el.title = unlocked ? tr.label : `${tr.label} — ${tr.price} Coins (Locked)`;
          const lockBadge = unlocked ? '' : `<span class="lock-price-tag">${LOCK_SVG}<span>${tr.price}</span></span>`;
          el.innerHTML = `<span class="trail-icon">${getTrailFlameSvg(tr, tr.id)}</span><span>${tr.shortLabel || tr.label}</span>${lockBadge}`;
        }
      }
    }
  }

  _buildMenuControls() {
    const cfg = this.state.playerConfig;
    const initLoadout = normalizeLoadout(cfg, cfg.colorId, cfg.hatId);
    cfg.character = initLoadout.character;
    cfg.kart = initLoadout.kart;
    cfg.colorId = initLoadout.kart.primaryColor;
    cfg.hatId = initLoadout.character.hat;

    this.nicknameInput.value = cfg.nickname;
    this.nicknameInput.addEventListener('input', () => {
      cfg.nickname = this.nicknameInput.value.toUpperCase().slice(0, 12);
      this.callbacks.onConfigChange?.(cfg);
    });

    // Garage top-level tabs: Play / Character / Kart
    this.garageTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setGarageTab(btn.dataset.gtab);
        this.callbacks.onUiTabClick?.();
      });
    });

    // CHARACTER TAB controls
    this._buildChipGrid(this.charStyleGrid, 'charStyle', CHARACTER_STYLES, () => cfg.character.style, (id) => {
      cfg.character.style = id;
      this.callbacks.onConfigChange?.(cfg, 'character');
    });
    this._buildSwatchGrid(this.skinColorGrid, 'skinColor', SKIN_COLORS, () => cfg.character.skinColor, (id) => {
      cfg.character.skinColor = id;
      this.callbacks.onConfigChange?.(cfg, 'character');
    });
    this._buildSwatchGrid(this.suitColorGrid, 'suitColor', KART_COLORS, () => cfg.character.suitColor, (id) => {
      cfg.character.suitColor = id;
      this.callbacks.onConfigChange?.(cfg, 'character');
    });
    this._buildChipGrid(this.hatGrid, 'hat', KART_HATS, () => cfg.character.hat, (id) => {
      cfg.character.hat = id;
      cfg.hatId = id;
      this.callbacks.onConfigChange?.(cfg, 'character');
    });

    // KART TAB controls (Special Edition Skin + Chassis + Paints + Wheels + Spoiler + Trail)
    this._buildKartSkinGrid((id) => {
      cfg.kart.skin = id;
      this.callbacks.onConfigChange?.(cfg, id !== 'none' ? 'trail' : 'kart');
    });
    this._buildChipGrid(this.chassisGrid, 'chassis', KART_CHASSIS, () => cfg.kart.chassis, (id) => {
      cfg.kart.chassis = id;
      this.callbacks.onConfigChange?.(cfg, 'kart');
    }, 'chip-wide');
    this._buildSwatchGrid(this.colorGrid, 'primaryColor', KART_COLORS, () => cfg.kart.primaryColor, (id) => {
      cfg.kart.primaryColor = id;
      cfg.kart.skin = 'none';
      cfg.colorId = id;
      this.callbacks.onConfigChange?.(cfg, 'kart');
    });
    this._buildSwatchGrid(this.accentColorGrid, 'accentColor', ACCENT_COLORS, () => cfg.kart.accentColor, (id) => {
      cfg.kart.accentColor = id;
      this.callbacks.onConfigChange?.(cfg, 'kart');
    });
    this._buildChipGrid(this.wheelsGrid, 'wheels', KART_WHEELS, () => cfg.kart.wheels, (id) => {
      cfg.kart.wheels = id;
      this.callbacks.onConfigChange?.(cfg, 'kart');
    });
    this._buildChipGrid(this.spoilerGrid, 'spoiler', KART_SPOILERS, () => cfg.kart.spoiler, (id) => {
      cfg.kart.spoiler = id;
      this.callbacks.onConfigChange?.(cfg, 'kart');
    });

    // Boost Trail pill picker (crisp SVG flames)
    if (this.trailGrid) {
      this.trailGrid.innerHTML = '';
      for (const tr of BOOST_TRAILS) {
        const unlocked = isItemUnlocked(cfg, 'trail', tr.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.val = tr.id;
        btn.dataset.cat = 'trail';
        btn.className = 'trail-btn' + (tr.id === cfg.kart.trail ? ' active' : '') + (unlocked ? '' : ' locked');
        btn.title = unlocked ? tr.label : `${tr.label} — ${tr.price} Coins (Locked)`;
        const lockBadge = unlocked ? '' : `<span class="lock-price-tag">${LOCK_SVG}<span>${tr.price}</span></span>`;
        btn.innerHTML = `<span class="trail-icon">${getTrailFlameSvg(tr, tr.id)}</span><span>${tr.shortLabel || tr.label}</span>${lockBadge}`;
        btn.addEventListener('click', () => {
          const onEquip = (id) => {
            cfg.kart.trail = id;
            this.callbacks.onConfigChange?.(cfg, 'trail');
          };
          if (!isItemUnlocked(this.state.playerConfig, 'trail', tr.id)) {
            this.openBuyModal('trail', tr, onEquip);
            return;
          }
          onEquip(tr.id);
          this.syncCustomizationUI();
        });
        this.trailGrid.appendChild(btn);
      }
    }

    // Idle pre-warm 3D thumbnails in the background so switching to Character / Kart is instant
    const warmThumbs = () => {
      if (ensureThumbnails('all')) {
        this.syncCustomizationUI();
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(warmThumbs, { timeout: 650 });
    } else {
      setTimeout(warmThumbs, 280);
    }

    // Settings controls initialization
    if (this.settingsVersionBtn) {
      this.settingsVersionBtn.textContent = APP_VERSION;
    }
    this.syncSettingsUI();
    this.updateCoinsUI();

    // Arena theme cards (Sunny Stadium, Neon Rooftop, Outer Space)
    const themeKeys = ['sunny', 'neon', 'space'];
    this.themeGrid.innerHTML = '';
    for (const key of themeKeys) {
      const theme = ARENA_THEMES[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.theme = key;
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

    // Bot count selector (2, 4, 6 — default 4)
    cfg.botCount = normalizeBotCount(cfg.botCount);
    if (this.botCountBtns) {
      for (const btn of this.botCountBtns.querySelectorAll('button')) {
        const val = Number(btn.dataset.bots);
        btn.classList.toggle('active', val === cfg.botCount);
        btn.addEventListener('click', () => {
          cfg.botCount = normalizeBotCount(val);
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

    // Lobby host theme buttons (Sunny Stadium, Neon Rooftop, Outer Space)
    if (this.lobbyThemeGrid) {
      this.lobbyThemeGrid.innerHTML = '';
      for (const key of themeKeys) {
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

    // Game Mode selector (FFA vs CTF vs Racing)
    cfg.gameMode = normalizeGameMode(cfg.gameMode);
    if (this.gamemodeGrid) {
      for (const btn of this.gamemodeGrid.querySelectorAll('button')) {
        const gm = btn.dataset.gamemode;
        btn.classList.toggle('active', gm === cfg.gameMode);
        btn.addEventListener('click', () => {
          cfg.gameMode = normalizeGameMode(gm);
          for (const b of this.gamemodeGrid.querySelectorAll('button')) b.classList.remove('active');
          btn.classList.add('active');
          this.callbacks.onGameModeChange?.(cfg.gameMode);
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
      btn.addEventListener('click', () => {
        btn.blur?.();
        this.callbacks.onMuteToggle?.();
      });
    });
    document.querySelectorAll('[data-action="fullscreen"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur?.();
        this.callbacks.onFullscreenToggle?.();
      });
    });
    document.getElementById('btn-pause')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      this.callbacks.onPauseToggle?.();
    });
    document.getElementById('btn-resume')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      this.callbacks.onResume?.();
    });
    document.getElementById('btn-menu-return')?.addEventListener('click', () => this.callbacks.onReturnToMenu?.());
    document.getElementById('btn-play-again')?.addEventListener('click', () => this.callbacks.onPlayAgain?.());
    document.getElementById('btn-podium-garage')?.addEventListener('click', () => this.callbacks.onReturnToMenu?.());
    document.getElementById('btn-dismiss-rotate')?.addEventListener('click', () => {
      this.rotateOverlay.classList.add('dismissed');
    });

    // Unlock Item Shop Modal buttons
    this.btnBuyCancel?.addEventListener('click', () => this.closeBuyModal());
    this.btnBuyConfirm?.addEventListener('click', () => {
      if (!this.pendingPurchase) return;
      const { category, item, price, onEquipAfterBuy } = this.pendingPurchase;
      const ok = this.callbacks.onPurchaseItem?.(category, item.id, price);
      if (ok) {
        onEquipAfterBuy?.(item.id);
        this.closeBuyModal();
        this.syncCustomizationUI();
      }
    });

    // Settings Modal
    this.btnSettings?.addEventListener('click', () => {
      this.syncSettingsUI();
      this.settingsModal?.classList.remove('hidden');
      this.callbacks.onUiTabClick?.();
    });
    document.getElementById('btn-settings-close')?.addEventListener('click', () => {
      this.settingsModal?.classList.add('hidden');
    });
    this.inputSfxVol?.addEventListener('input', () => {
      const pct = Math.max(0, Math.min(100, Number(this.inputSfxVol.value) || 0));
      if (this.sfxVolVal) this.sfxVolVal.textContent = `${pct}%`;
      this.state.playerConfig.settings.sfxVolume = pct / 100;
      this.callbacks.onSettingsChange?.(this.state.playerConfig.settings);
    });
    this.inputMusicVol?.addEventListener('input', () => {
      const pct = Math.max(0, Math.min(100, Number(this.inputMusicVol.value) || 0));
      const v = pct / 100;
      if (v > 0.01) this.lastNonZeroMusicVol = v;
      this.state.playerConfig.settings.musicVolume = v;
      this.syncSettingsUI();
      this.callbacks.onSettingsChange?.(this.state.playerConfig.settings);
    });
    this.btnMusicToggle?.addEventListener('click', () => {
      const cur = Number(this.state.playerConfig.settings?.musicVolume ?? 0.75);
      if (cur > 0.01) {
        this.lastNonZeroMusicVol = cur;
        this.state.playerConfig.settings.musicVolume = 0;
      } else {
        this.state.playerConfig.settings.musicVolume = this.lastNonZeroMusicVol > 0.05 ? this.lastNonZeroMusicVol : 0.75;
      }
      this.syncSettingsUI();
      this.callbacks.onSettingsChange?.(this.state.playerConfig.settings);
      this.callbacks.onUiTabClick?.();
    });
    this.graphicsQualityGroup?.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.playerConfig.settings.graphicsQuality = btn.dataset.quality;
        this.syncSettingsUI();
        this.callbacks.onSettingsChange?.(this.state.playerConfig.settings);
        this.callbacks.onUiTabClick?.();
      });
    });
    this.touchSizeGroup?.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.playerConfig.settings.touchSize = btn.dataset.tsize;
        this.syncSettingsUI();
        this.callbacks.onSettingsChange?.(this.state.playerConfig.settings);
        this.callbacks.onUiTabClick?.();
      });
    });

    // Hidden 7-tap version trigger for Developer Menu
    this.settingsVersionBtn?.addEventListener('click', () => {
      const now = performance.now();
      if (now - this.versionLastTap > 4000) this.versionTapCount = 0;
      this.versionLastTap = now;
      this.versionTapCount += 1;
      if (this.versionTapCount >= 7) {
        this.versionTapCount = 0;
        this.callbacks.onDevTrigger?.();
      }
    });

    // Discreet DEV button (shown automatically when signed-in Google account is Dev-bound)
    this.btnOpenDevQuick?.addEventListener('click', () => {
      this.settingsModal?.classList.add('hidden');
      this.openDevMenu();
    });

    // Developer Access Passcode Modal
    const submitPass = async () => {
      const pass = this.inputDevPass?.value || '';
      const ok = await this.callbacks.onDevPasscodeSubmit?.(pass);
      if (ok) {
        if (this.inputDevPass) this.inputDevPass.value = '';
        this.devAuthError?.classList.add('hidden');
        this.devAuthModal?.classList.add('hidden');
        this.openDevMenu();
      } else if (this.devAuthError) {
        this.devAuthError.textContent = 'Incorrect passcode.';
        this.devAuthError.classList.remove('hidden');
      }
    };
    document.getElementById('btn-dev-auth-submit')?.addEventListener('click', submitPass);
    this.inputDevPass?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitPass();
    });
    document.getElementById('btn-dev-auth-cancel')?.addEventListener('click', () => {
      if (this.inputDevPass) this.inputDevPass.value = '';
      this.devAuthError?.classList.add('hidden');
      this.devAuthModal?.classList.add('hidden');
    });

    // Developer Menu actions
    document.getElementById('btn-dev-close')?.addEventListener('click', () => {
      this.devMenuModal?.classList.add('hidden');
    });
    document.getElementById('btn-dev-neon-sandbox')?.addEventListener('click', () => {
      this.callbacks.onDevLaunchSandbox?.();
    });
    this.btnSandboxGarage?.addEventListener('click', () => {
      this.callbacks.onReturnToMenu?.();
    });
    document.getElementById('btn-dev-unlock-all')?.addEventListener('click', () => {
      const msg = this.callbacks.onDevUnlockAll?.();
      this.setDevStatus(msg || 'All customizations unlocked!');
    });
    document.getElementById('btn-dev-add-coins')?.addEventListener('click', () => {
      const msg = this.callbacks.onDevAddCoins?.(10000);
      this.setDevStatus(msg || '+10,000 Coins added!');
    });
    document.getElementById('btn-dev-reset-coins')?.addEventListener('click', () => {
      const msg = this.callbacks.onDevResetCoins?.();
      this.setDevStatus(msg || 'Coins reset to 0.');
    });
    document.getElementById('btn-dev-lock-all')?.addEventListener('click', () => {
      const msg = this.callbacks.onDevLockAll?.();
      this.setDevStatus(msg || 'Shop reset to starter items.');
    });
    this.btnDevBindAccount?.addEventListener('click', () => {
      const res = this.callbacks.onDevToggleBindAccount?.();
      if (res) this.setDevStatus(res.message, !res.ok);
      this.syncSettingsUI();
    });
  }

  syncSettingsUI() {
    const s = this.state.playerConfig.settings || { sfxVolume: 1, musicVolume: 0.75, graphicsQuality: 'high', touchSize: 'normal' };
    const pct = Math.round((s.sfxVolume ?? 1) * 100);
    if (this.inputSfxVol) this.inputSfxVol.value = String(pct);
    if (this.sfxVolVal) this.sfxVolVal.textContent = `${pct}%`;
    const mVol = Number.isFinite(Number(s.musicVolume)) ? Math.max(0, Math.min(1, Number(s.musicVolume))) : 0.75;
    if (mVol > 0.01) this.lastNonZeroMusicVol = mVol;
    const mPct = Math.round(mVol * 100);
    if (this.inputMusicVol) this.inputMusicVol.value = String(mPct);
    if (this.musicVolVal) this.musicVolVal.textContent = `${mPct}%`;
    if (this.btnMusicToggle) {
      const on = mPct > 0;
      this.btnMusicToggle.textContent = on ? 'ON' : 'OFF';
      this.btnMusicToggle.classList.toggle('on', on);
      this.btnMusicToggle.classList.toggle('off', !on);
      this.btnMusicToggle.setAttribute('aria-pressed', String(on));
    }
    this.graphicsQualityGroup?.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === (s.graphicsQuality || 'high'));
    });
    this.touchSizeGroup?.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.tsize === (s.touchSize || 'normal'));
    });
    const isBound = isAccountDevAuthorized(this.state.auth, this.state.playerConfig);
    this.btnOpenDevQuick?.classList.toggle('hidden', !isBound);
    if (this.btnDevBindAccount) {
      this.btnDevBindAccount.innerHTML = isBound
        ? `${UNLOCK_SVG}<span>UNBIND DEV ACCESS FROM ACCOUNT</span>`
        : `${KEY_SVG}<span>BIND DEV ACCESS TO MY ACCOUNT</span>`;
    }
  }

  openDevAuthModal() {
    this.settingsModal?.classList.add('hidden');
    if (this.inputDevPass) this.inputDevPass.value = '';
    this.devAuthError?.classList.add('hidden');
    this.devAuthModal?.classList.remove('hidden');
    setTimeout(() => this.inputDevPass?.focus(), 40);
  }

  openDevMenu() {
    this.settingsModal?.classList.add('hidden');
    this.devAuthModal?.classList.add('hidden');
    this.devMenuStatus?.classList.add('hidden');
    this.syncSettingsUI();
    this.devMenuModal?.classList.remove('hidden');
  }

  closeAllPopups() {
    this.closeBuyModal();
    this.settingsModal?.classList.add('hidden');
    this.devAuthModal?.classList.add('hidden');
    this.devMenuModal?.classList.add('hidden');
  }

  setDevStatus(msg, isError = false) {
    if (!this.devMenuStatus) return;
    this.devMenuStatus.textContent = msg;
    this.devMenuStatus.classList.toggle('error', isError);
    this.devMenuStatus.classList.remove('hidden');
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
    this.updateCoinsUI();
    this.syncSettingsUI();
  }

  updateLobbyUI(meta, players, isHost) {
    if (this.lobbyRoomCode) this.lobbyRoomCode.textContent = meta?.code || this.state.mp.roomCode || '----';
    const list = Object.values(players || {}).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    if (this.lobbyPlayerCount) this.lobbyPlayerCount.textContent = String(list.length);

    if (this.lobbyPlayersList) {
      ensureThumbnails('char');
      this.lobbyPlayersList.innerHTML = list
        .map((pl) => {
          const col = getColorById(pl.colorId);
          const hatUrl = pl.hatId && pl.hatId !== 'none' ? getItemThumbnail('hat', pl.hatId) : null;
          const hatHtml = hatUrl ? `<img class="lobby-hat-thumb" src="${hatUrl}" alt="" draggable="false">` : '';
          const hostPill = pl.id === meta?.hostId ? '<span class="lobby-host-pill">HOST</span>' : '';
          return `<div class="lobby-player-row">
            <span class="name-dot" style="background:${col.hex}"></span>
            <span class="lobby-player-name">${hatHtml}${this._esc(pl.name || 'PLAYER')}</span>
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
      const th = normalizeThemeId(meta.theme);
      for (const b of this.lobbyThemeGrid.querySelectorAll('button')) {
        b.classList.toggle('active', b.dataset.theme === th);
      }
    }
    if (this.lobbyGamemodeGrid && meta) {
      const gm = normalizeGameMode(meta.gameMode);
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
      const gmActive = normalizeGameMode(this.state.playerConfig.gameMode);
      if (this.gamemodeGrid) {
        for (const btn of this.gamemodeGrid.querySelectorAll('button')) {
          btn.classList.toggle('active', btn.dataset.gamemode === gmActive);
        }
      }
      const thActive = normalizeThemeId(this.state.playerConfig.theme);
      if (this.themeGrid) {
        for (const btn of this.themeGrid.querySelectorAll('button')) {
          btn.classList.toggle('active', btn.dataset.theme === thActive);
        }
      }
      this.updateAccountUI();
    } else if (phase === 'paused') {
      const table = this.scoreboardBody?.closest('table');
      if (this.state.devSandbox) {
        this.scoreboardTitle.textContent = 'DEV SANDBOX — PAUSED';
        table?.classList.add('hidden');
      } else {
        this.scoreboardTitle.textContent = this.state.gameMode === 'race' ? 'PAUSED — RACE STANDINGS' : 'PAUSED — SCOREBOARD';
        table?.classList.remove('hidden');
        this.renderScoreboardTable(this.scoreboardBody);
      }
      this.scoreboardActions.classList.remove('hidden');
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
      } else if (this.state.gameMode === 'race' && this.activeRace) {
        const sorted = this.activeRace.getStandings(this.state.karts);
        const pRank = sorted.findIndex((k) => k.isPlayer) + 1;
        this.podiumRankBadge.textContent = `${formatOrdinal(pRank)} PLACE!`;
        this.podiumRankBadge.className = 'podium-rank ' + (pRank === 1 ? 'gold' : pRank === 2 ? 'silver' : pRank === 3 ? 'bronze' : '');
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
      if (this.podiumCoinsPill && this.podiumCoinsBreakdown) {
        if (rw && typeof rw.coinsGained === 'number') {
          this.podiumCoinsPill.innerHTML = `${COIN_SVG}<span>+${rw.coinsGained.toLocaleString()} COINS</span>`;
          this.podiumCoinsPill.classList.remove('hidden');
          const b = rw.coinBreakdown || {};
          const parts = [`Match +${b.baseCoins || 0}`];
          if (b.koCoins > 0) parts.push(`${b.kills} KO +${b.koCoins}`);
          if (b.captureCoins > 0) parts.push(`${b.captures} Cap +${b.captureCoins}`);
          if (b.placementCoins > 0) parts.push(`Rank +${b.placementCoins}`);
          parts.push(`Total: ${(rw.totalCoins || 0).toLocaleString()}`);
          this.podiumCoinsBreakdown.textContent = parts.join(' · ');
          this.podiumCoinsBreakdown.classList.remove('hidden');
        } else {
          this.podiumCoinsPill.classList.add('hidden');
          this.podiumCoinsBreakdown.classList.add('hidden');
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
    if (this.state.phase !== 'playing' || this.state.devSandbox) return;
    if (show) {
      this.scoreboardBody?.closest('table')?.classList.remove('hidden');
      this.scoreboardTitle.textContent = 'LIVE SCOREBOARD';
      this.scoreboardActions.classList.add('hidden');
      this.renderScoreboardTable(this.scoreboardBody);
      this.scoreboardOverlay.classList.remove('hidden');
    } else {
      this.scoreboardOverlay.classList.add('hidden');
    }
  }

  renderScoreboardTable(tbody) {
    const isRace = this.state.gameMode === 'race' && this.activeRace;
    const table = tbody.closest('table');
    const thead = table?.querySelector('thead tr');
    if (thead) {
      thead.innerHTML = isRace
        ? `<th>#</th><th class="col-name">RACER</th><th>LAP</th><th>KO</th><th>STATUS</th><th>TIME</th>`
        : `<th>#</th><th class="col-name">DRIVER</th><th>KO</th><th>D</th><th>BEST</th><th>SCORE</th>`;
    }

    const sorted = isRace ? this.activeRace.getStandings(this.state.karts) : getSortedStandings(this.state.karts);
    tbody.innerHTML = sorted
      .map((k, idx) => {
        const cls = k.isPlayer ? ' class="row-player"' : '';
        if (isRace) {
          const r = this.activeRace.getRacer(k.id);
          const finished = Boolean(r?.finished || k.raceFinished);
          const fTime = r?.finishTime ?? k.raceFinishTime;
          const lapText = `${Math.min(this.activeRace.totalLaps, r?.lap || k.raceLap || 1)}/${this.activeRace.totalLaps}`;
          return `<tr${cls}>
            <td class="col-rank">${idx + 1}</td>
            <td class="col-name"><span class="name-dot" style="background:${k.colorHex}"></span>${this._esc(k.name)} <span class="lvl-badge">LV.${k.level || 1}</span></td>
            <td>${lapText}</td>
            <td>${k.kills}</td>
            <td>${finished ? 'FINISHED' : 'RACING'}</td>
            <td class="col-score">${finished && fTime != null ? formatRaceTime(fTime) : '—'}</td>
          </tr>`;
        }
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

  updateHUD(arena, camera, weapons, dt, ctf = null, race = null) {
    const s = this.state;
    const p = s.playerKart;
    if (!p) return;

    this.activeRace = race && race.active ? race : null;
    const isSandbox = Boolean(s.devSandbox);
    const isRace = Boolean(!isSandbox && this.activeRace);
    const isCtf = Boolean(!isSandbox && !isRace && ctf && ctf.active);

    // Dev Sandbox free-roam HUD toggle (shows DEV SANDBOX badge + Garage button, hides timer/rank/K-D/items)
    this.hudSandboxBar?.classList.toggle('hidden', !isSandbox);
    this.hudTimer?.classList.toggle('hidden', isSandbox);
    this.weaponSlot?.classList.toggle('hidden', isSandbox);
    this.killFeedEl?.classList.toggle('hidden', isSandbox);

    // Timer (Race counts UP 0:00.0; FFA/CTF counts DOWN 3:00; CTF OT shows OT)
    if (!isSandbox) {
      const timerStr = isRace
        ? formatRaceTime(race.elapsed)
        : isCtf && ctf.overtime
          ? `OT ${Math.ceil(ctf.overtimeLeft)}`
          : formatClock(s.matchTime);
      if (timerStr !== this.lastTimerStr) {
        this.lastTimerStr = timerStr;
        this.hudTimer.textContent = timerStr;
        this.hudTimer.classList.toggle('urgent', !isRace && ((isCtf && ctf.overtime) || (s.matchTime <= 30 && s.matchTime > 0)));
      }
    }

    // Mode-specific top HUD (FFA Rank vs CTF Team Scores vs Racing Position + Lap Pill vs Dev Sandbox)
    this.hudRank.classList.toggle('hidden', isCtf || isSandbox);
    this.hudLapPill?.classList.toggle('hidden', !isRace);
    this.hudKdStrip?.classList.toggle('hidden', isRace || isSandbox);
    this.ctfScoreRed?.classList.toggle('hidden', !isCtf);
    this.ctfScoreBlue?.classList.toggle('hidden', !isCtf);

    const sorted = isRace ? race.getStandings(s.karts) : getSortedStandings(s.karts);
    if (isRace) {
      const rank = sorted.findIndex((k) => k.isPlayer) + 1;
      const rankStr = `${formatOrdinal(rank)} / ${s.karts.length}`;
      if (rankStr !== this.lastRankStr) {
        this.lastRankStr = rankStr;
        this.hudRank.textContent = rankStr;
      }
      const racer = race.getRacer(p.id);
      const lapNum = Math.min(race.totalLaps, racer?.lap || p.raceLap || 1);
      const lapStr = `LAP ${lapNum} / ${race.totalLaps}`;
      if (lapStr !== this.lastLapStr) {
        this.lastLapStr = lapStr;
        if (this.hudLapPill) {
          this.hudLapPill.textContent = lapStr;
          this.hudLapPill.classList.toggle('final-lap', lapNum >= race.totalLaps);
        }
      }
      this.raceWrongWay?.classList.toggle('hidden', !Boolean(racer?.wrongWay && s.phase === 'playing'));
    } else if (isCtf) {
      this.raceWrongWay?.classList.add('hidden');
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
      this.raceWrongWay?.classList.add('hidden');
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

    // 2D Overlay Canvas (boost radial speed lines, floating health bars, lock reticle, CTF flag indicators)
    this._renderOverlayCanvas(camera, weapons, sorted[0], ctf, dt);

    // Minimap
    this._renderMinimap(arena, weapons, ctf);
  }

  _renderOverlayCanvas(camera, weapons, leaderKart, ctf = null, dt = 0.016) {
    const ctx = this.overlayCtx;
    const w = this.overlayW;
    const h = this.overlayH;
    ctx.clearRect(0, 0, w, h);

    const p = this.state.playerKart;
    const isBoosting = Boolean(p && p.alive && (p.boostTimer > 0 || p.nitroTimer > 0));
    const targetAlpha = isBoosting ? 1 : 0;
    this.boostLineAlpha += (targetAlpha - this.boostLineAlpha) * Math.min(1, dt * (isBoosting ? 10 : 7));

    // Crisp cartoon radial speed lines around viewport perimeter during Boost / Nitro
    if (this.boostLineAlpha > 0.02) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const outerR = Math.hypot(cx, cy) * 1.06;
      const innerBase = Math.min(w, h) * 0.36;
      const now = performance.now() * 0.018;
      const flameHex = p.getBoostFlameColor ? p.getBoostFlameColor() : 0x38f9ff;
      const ar = (flameHex >> 16) & 255;
      const ag = (flameHex >> 8) & 255;
      const ab = flameHex & 255;
      const accent = `${ar}, ${ag}, ${ab}`;

      ctx.save();
      ctx.globalAlpha = this.boostLineAlpha * 0.58;
      const count = 26;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.sin(i * 1.9) * 0.05;
        const pulse = (Math.sin(now + i * 2.3) + 1) * 0.5;
        const r0 = innerBase + pulse * (outerR * 0.24);
        const r1 = outerR;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const spread = (0.012 + (i % 3) * 0.005);

        ctx.fillStyle = i % 3 === 0 ? `rgba(${accent}, 0.85)` : 'rgba(255, 255, 255, 0.78)';
        ctx.beginPath();
        ctx.moveTo(cx + cos * r0, cy + sin * r0);
        ctx.lineTo(cx + Math.cos(ang - spread) * r1, cy + Math.sin(ang - spread) * r1);
        ctx.lineTo(cx + Math.cos(ang + spread) * r1, cy + Math.sin(ang + spread) * r1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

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
  computeMinimapPose(kart, arena = null) {
    const size = this.minimapCanvas ? this.minimapCanvas.width : 108;
    const halfBound = arena?.layoutMode === 'race' ? 108 : ARENA_HALF_SIZE;
    const toM = (val) => ((val + halfBound) / (halfBound * 2)) * size;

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
    const isRace = arena.layoutMode === 'race';
    ctx.clearRect(0, 0, size, size);

    // Arena / space background
    ctx.fillStyle = t.minimapBg;
    ctx.fillRect(0, 0, size, size);

    const halfBound = isRace ? 108 : ARENA_HALF_SIZE;
    const toM = (val) => ((val + halfBound) / (halfBound * 2)) * size;
    const scale = size / (halfBound * 2);

    if (isRace) {
      // Closed-loop Grand Prix circuit ribbon outline
      const samples = arena.raceTrack.data.samples;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const sx = toM(samples[i].x);
        const sy = toM(samples[i].z);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.strokeStyle = t.minimapWall;
      ctx.lineWidth = 11.5;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.strokeStyle = t.minimapDeck;
      ctx.lineWidth = 8.5;
      ctx.stroke();

      // Start/Finish line marker on minimap
      const sf = arena.raceTrack.data.checkpoints[0];
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(toM(sf.x - sf.rx * 12), toM(sf.z - sf.rz * 12));
      ctx.lineTo(toM(sf.x + sf.rx * 12), toM(sf.z + sf.rz * 12));
      ctx.stroke();
      ctx.restore();
    } else if (arena.layoutMode !== 'sandbox') {
      // Ramps (drawn slightly lighter than floor so every ramp position is readable on the minimap)
      ctx.fillStyle = t.id === 'neon' || t.id === 'space' ? 'rgba(56, 249, 255, 0.22)' : 'rgba(255, 255, 255, 0.18)';
      for (const r of arena.ramps) {
        ctx.fillRect(toM(r.xMin), toM(r.zMin), (r.xMax - r.xMin) * scale, (r.zMax - r.zMin) * scale);
      }

      // Elevated decks (central plaza + 4 corner bridges)
      ctx.fillStyle = t.minimapDeck;
      for (const d of arena.decks) {
        ctx.fillRect(toM(d.xMin), toM(d.zMin), (d.xMax - d.xMin) * scale, (d.zMax - d.zMin) * scale);
      }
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
      const pose = this.computeMinimapPose(p, arena);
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

    // Chamfered arena perimeter wall outline (Battle Arena only)
    if (!isRace) {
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
}
