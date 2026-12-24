// Google Account Sign-In & Firestore cloud save (with seamless offline Guest fallback).

import { computeLevelFromXp } from './config.js';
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
      this.user = user || null;
      if (user) {
        state.auth.mode = 'google';
        state.auth.uid = user.uid;
        state.auth.email = user.email || '';
        state.auth.displayName = user.displayName || '';
        state.auth.photoURL = user.photoURL || '';
        state.auth.syncing = true;
        onChange?.(state.auth, null);

        const cloudProfile = await this._loadOrCreateProfile(user);
        state.auth.syncing = false;
        onChange?.(state.auth, cloudProfile);
      } else {
        state.auth.mode = 'guest';
        state.auth.uid = null;
        state.auth.email = null;
        state.auth.displayName = null;
        state.auth.photoURL = null;
        state.auth.syncing = false;
        onChange?.(state.auth, null);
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
        const d = snap.data();
        const xp = Math.max(Number(d.xp) || 0, Number(this.state.playerConfig.xp) || 0);
        const { level } = computeLevelFromXp(xp);
        return {
          nickname: (String(d.nickname || user.displayName || this.state.playerConfig.nickname).toUpperCase().trim().slice(0, 12)) || 'PLAYER',
          colorId: d.colorId || this.state.playerConfig.colorId,
          hatId: d.hatId || this.state.playerConfig.hatId,
          totalKOs: Math.max(Number(d.totalKOs) || 0, Number(this.state.playerConfig.totalKOs) || 0),
          totalMatches: Math.max(Number(d.totalMatches) || 0, Number(this.state.playerConfig.totalMatches) || 0),
          wins: Math.max(Number(d.wins) || 0, Number(this.state.playerConfig.wins) || 0),
          xp,
          level,
        };
      }
      // First Google sign-in — seed cloud profile from current guest garage settings
      const cfg = this.state.playerConfig;
      const suggestedName =
        cfg.nickname && cfg.nickname !== 'PLAYER'
          ? cfg.nickname
          : ((String(user.displayName || 'PLAYER').split(' ')[0].toUpperCase().slice(0, 12)) || 'PLAYER');
      const seeded = {
        nickname: suggestedName,
        colorId: cfg.colorId,
        hatId: cfg.hatId,
        totalKOs: Number(cfg.totalKOs) || 0,
        totalMatches: Number(cfg.totalMatches) || 0,
        wins: Number(cfg.wins) || 0,
        xp: Number(cfg.xp) || 0,
        level: computeLevelFromXp(cfg.xp).level,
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
      await fsMod.setDoc(
        fsMod.doc(firestore, 'users', this.user.uid),
        {
          nickname: (String(playerConfig.nickname || 'PLAYER').trim().slice(0, 12)) || 'PLAYER',
          colorId: playerConfig.colorId || 'crimson',
          hatId: playerConfig.hatId || 'crown',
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
