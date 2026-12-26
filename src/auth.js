// Google Account Sign-In & Firestore cloud save (with seamless offline Guest fallback).

import {
  DEFAULT_LOADOUT,
  STARTING_COINS,
  computeLevelFromXp,
  getStarterUnlockedKeys,
  migrateLegacyShopKey,
  normalizeLoadout,
} from './config.js';
import { ensureFirebase, isFirebaseConfigured } from './firebase.js';

export class AuthService {
  constructor() {
    this.fb = null;
    this.user = null;
    this.saveTimer = null;
    this.unsubscribe = null;
    this.onChange = null;
  }

  async init(state, onChange) {
    this.state = state;
    this.onChange = onChange;
    state.auth.configured = isFirebaseConfigured();

    if (!state.auth.configured) {
      onChange?.(state.auth, null);
      return { configured: false };
    }

    const fb = await ensureFirebase();
    if (!fb.ready) {
      state.auth.configured = false;
      onChange?.(state.auth, null);
      return { configured: false, error: fb.error };
    }
    this.fb = fb;

    this.unsubscribe = fb.authMod.onAuthStateChanged(fb.auth, async (user) => {
      const wasSignedIn = Boolean(this.user || state.auth.mode === 'google');
      this.user = user || null;
      if (user) {
        state.auth.mode = 'google';
        state.auth.uid = user.uid;
        state.auth.email = user.email || '';
        state.auth.displayName = user.displayName || '';
        state.auth.photoURL = user.photoURL || '';
        state.auth.syncing = true;
        onChange?.(state.auth, null, { event: 'signing_in' });

        const cloudProfile = await this._loadOrCreateProfile(user);
        if (this.user !== user) return; // Guard against rapid sign-out while Firestore loads
        state.auth.syncing = false;
        onChange?.(state.auth, cloudProfile, { event: 'signed_in' });
      } else {
        clearTimeout(this.saveTimer);
        state.auth.mode = 'guest';
        state.auth.uid = null;
        state.auth.email = null;
        state.auth.displayName = null;
        state.auth.photoURL = null;
        state.auth.syncing = false;
        onChange?.(state.auth, null, { event: wasSignedIn ? 'signed_out' : 'guest_init' });
      }
    });

    return { configured: true };
  }

  async _loadOrCreateProfile(user) {
    if (!this.fb?.ready || !user) return null;
    const { firestore, fsMod } = this.fb;
    const userRef = fsMod.doc(firestore, 'users', user.uid);
    try {
      const snap = await fsMod.getDoc(userRef);
      if (snap.exists()) {
        // Load strictly from Firestore without merging Guest localStorage progress
        const d = snap.data();
        const xp = Math.max(0, Number(d.xp) || 0);
        const { level } = computeLevelFromXp(xp);
        const loadout = normalizeLoadout(d, d.colorId, d.hatId);
        const unlockedSet = new Set(getStarterUnlockedKeys());
        if (Array.isArray(d.unlockedItems)) {
          for (const item of d.unlockedItems) {
            const migrated = migrateLegacyShopKey(item);
            if (migrated) unlockedSet.add(migrated);
          }
        }
        const coins = Number.isFinite(Number(d.coins))
          ? Math.max(0, Math.floor(Number(d.coins)))
          : STARTING_COINS;
        return {
          nickname: (String(d.nickname || user.displayName || 'PLAYER').toUpperCase().trim().slice(0, 12)) || 'PLAYER',
          colorId: loadout.kart.primaryColor,
          hatId: loadout.character.hat,
          character: loadout.character,
          kart: loadout.kart,
          coins,
          unlockedItems: [...unlockedSet],
          isDevAccount: Boolean(d.isDevAccount),
          totalKOs: Math.max(0, Number(d.totalKOs) || 0),
          totalMatches: Math.max(0, Number(d.totalMatches) || 0),
          wins: Math.max(0, Number(d.wins) || 0),
          xp,
          level,
        };
      }
      // First Google sign-in — seed brand-new isolated Firestore account (does not overwrite Guest save)
      const suggestedName =
        (String(user.displayName || 'PLAYER').split(' ')[0].toUpperCase().slice(0, 12)) || 'PLAYER';
      const freshLoadout = normalizeLoadout(DEFAULT_LOADOUT);
      const seeded = {
        nickname: suggestedName,
        colorId: freshLoadout.kart.primaryColor,
        hatId: freshLoadout.character.hat,
        character: freshLoadout.character,
        kart: freshLoadout.kart,
        coins: STARTING_COINS,
        unlockedItems: getStarterUnlockedKeys(),
        isDevAccount: false,
        totalKOs: 0,
        totalMatches: 0,
        wins: 0,
        xp: 0,
        level: 1,
      };
      await fsMod.setDoc(
        userRef,
        { ...seeded, updatedAt: fsMod.serverTimestamp() },
        { merge: true }
      );
      return seeded;
    } catch (err) {
      console.warn('Could not load Firestore profile:', err);
      return null;
    }
  }

  async signInWithGoogle() {
    if (!isFirebaseConfigured()) {
      return {
        ok: false,
        reason: 'not_configured',
        message: 'Paste your Firebase keys into src/firebase.js to enable Google Sign-In & Cloud Save.',
      };
    }
    const fb = this.fb || (await ensureFirebase());
    if (!fb.ready) {
      return {
        ok: false,
        reason: 'init_failed',
        message: 'Firebase could not initialize. Playing as Guest.',
      };
    }
    this.fb = fb;
    const provider = new fb.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      await fb.authMod.signInWithPopup(fb.auth, provider);
      return { ok: true };
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
        try {
          await fb.authMod.signInWithRedirect(fb.auth, provider);
          return { ok: true, redirecting: true };
        } catch (redirectErr) {
          return { ok: false, reason: 'redirect_failed', message: redirectErr?.message || 'Sign-in blocked.' };
        }
      }
      if (code === 'auth/popup-closed-by-user') {
        return { ok: false, reason: 'cancelled', message: 'Sign-in cancelled.' };
      }
      return { ok: false, reason: code || 'error', message: err?.message || 'Google Sign-In failed.' };
    }
  }

  async signOut() {
    clearTimeout(this.saveTimer);
    if (!this.fb?.ready) return;
    try {
      await this.fb.authMod.signOut(this.fb.auth);
    } catch (err) {
      console.warn('Sign-out error:', err);
    }
  }

  saveProfile(playerConfig) {
    if (!this.user || !this.fb?.ready) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveProfileNow(playerConfig);
    }, 550);
  }

  async saveProfileNow(playerConfig) {
    if (!this.user || !this.fb?.ready) return;
    clearTimeout(this.saveTimer);
    const { firestore, fsMod } = this.fb;
    try {
      const { level } = computeLevelFromXp(playerConfig.xp);
      const loadout = normalizeLoadout(playerConfig, playerConfig.colorId, playerConfig.hatId);
      await fsMod.setDoc(
        fsMod.doc(firestore, 'users', this.user.uid),
        {
          nickname: (String(playerConfig.nickname || 'PLAYER').trim().slice(0, 12)) || 'PLAYER',
          colorId: loadout.kart.primaryColor,
          hatId: loadout.character.hat,
          character: loadout.character,
          kart: loadout.kart,
          coins: Math.max(0, Math.floor(Number(playerConfig.coins) || 0)),
          unlockedItems: Array.isArray(playerConfig.unlockedItems) ? playerConfig.unlockedItems : getStarterUnlockedKeys(),
          isDevAccount: Boolean(playerConfig.isDevAccount),
          totalKOs: Number(playerConfig.totalKOs) || 0,
          totalMatches: Number(playerConfig.totalMatches) || 0,
          wins: Number(playerConfig.wins) || 0,
          xp: Number(playerConfig.xp) || 0,
          level,
          updatedAt: fsMod.serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Could not save Firestore profile:', err);
    }
  }

  destroy() {
    clearTimeout(this.saveTimer);
    this.unsubscribe?.();
  }
}
