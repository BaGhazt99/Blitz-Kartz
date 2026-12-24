// Unified multi-touch virtual thumbstick + arcade action buttons + desktop keyboard input.

export class InputManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.keys = new Set();

    // Touch state
    this.isTouchDevice =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches;
    this.forceTouchUI = false;

    this.joyPointerId = null;
    this.joyOriginX = 0;
    this.joyOriginY = 0;
    this.joyRadius = 52;
    this.joySteer = 0;
    this.joyThrottle = 0;
    this.joyActive = false;

    this.touchFire = false;
    this.touchDrift = false;
    this.touchBoost = false;

    this.prevDrift = false;
    this.prevFire = false;
    this.prevBoost = false;

    this.touchLayer = document.getElementById('touch-controls');
    this.joyZone = document.getElementById('joystick-zone');
    this.joyBase = document.getElementById('joystick-base');
    this.joyKnob = document.getElementById('joystick-knob');
    this.btnFire = document.getElementById('btn-fire');
    this.btnDrift = document.getElementById('btn-drift');
    this.btnBoost = document.getElementById('btn-boost');

    this._bindKeyboard();
    this._bindTouch();
    this._preventMobileGestures();
    this.updateTouchVisibility();
  }

  setForceTouchUI(enabled) {
    this.forceTouchUI = Boolean(enabled);
    this.updateTouchVisibility();
  }

  updateTouchVisibility(isPlaying = false) {
    if (!this.touchLayer) return;
    const show = isPlaying && (this.isTouchDevice || this.forceTouchUI);
    this.touchLayer.classList.toggle('hidden', !show);
  }

  _preventMobileGestures() {
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('contextmenu', (e) => {
      if (e.target.closest('#touch-controls') || e.target.tagName === 'CANVAS') {
        e.preventDefault();
      }
    });
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      // Allow typing normally in nickname input
      if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }

      this.keys.add(e.code);
      this.callbacks.onFirstInteraction?.();

      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.callbacks.onPauseToggle?.();
      } else if (e.code === 'KeyM') {
        this.callbacks.onMuteToggle?.();
      } else if (e.code === 'Tab') {
        this.callbacks.onScoreboardHold?.(true);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Tab') {
        this.callbacks.onScoreboardHold?.(false);
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchFire = false;
      this.touchDrift = false;
      this.touchBoost = false;
      this._resetJoystick();
      this.callbacks.onScoreboardHold?.(false);
    });
  }

  _resetJoystick() {
    this.joyPointerId = null;
    this.joyActive = false;
    this.joySteer = 0;
    this.joyThrottle = 0;
    if (this.joyBase) {
      this.joyBase.classList.remove('active');
      this.joyBase.style.left = '';
      this.joyBase.style.top = '';
    }
    if (this.joyKnob) {
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    }
  }

  _bindTouch() {
    if (this.joyZone) {
      this.joyZone.addEventListener('pointerdown', (e) => {
        if (this.joyPointerId !== null) return;
        e.preventDefault();
        this.callbacks.onFirstInteraction?.();
        this.joyZone.setPointerCapture?.(e.pointerId);
        this.joyPointerId = e.pointerId;
        this.joyActive = true;

        const rect = this.joyZone.getBoundingClientRect();
        this.joyOriginX = e.clientX;
        this.joyOriginY = e.clientY;
        this.joyBase.style.left = `${Math.max(58, Math.min(rect.width - 58, e.clientX - rect.left))}px`;
        this.joyBase.style.top = `${Math.max(58, Math.min(rect.height - 58, e.clientY - rect.top))}px`;
        this.joyBase.classList.add('active');
        this._updateJoyFromEvent(e);
      });

      this.joyZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        e.preventDefault();
        this._updateJoyFromEvent(e);
      });

      const endJoy = (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        this._resetJoystick();
      };
      this.joyZone.addEventListener('pointerup', endJoy);
      this.joyZone.addEventListener('pointercancel', endJoy);
      this.joyZone.addEventListener('lostpointercapture', endJoy);
    }

    const wireBtn = (btn, setter) => {
      if (!btn) return;
      let pid = null;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.callbacks.onFirstInteraction?.();
        btn.setPointerCapture?.(e.pointerId);
        pid = e.pointerId;
        setter(true);
        btn.classList.add('pressed');
      });
      const release = (e) => {
        if (pid !== null && e.pointerId !== pid) return;
        pid = null;
        setter(false);
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    };

    wireBtn(this.btnFire, (v) => { this.touchFire = v; });
    wireBtn(this.btnDrift, (v) => { this.touchDrift = v; });
    wireBtn(this.btnBoost, (v) => { this.touchBoost = v; });
  }

  _updateJoyFromEvent(e) {
    const dx = e.clientX - this.joyOriginX;
    const dy = e.clientY - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const maxR = this.joyRadius;
    const clampedDist = Math.min(maxR, dist);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;

    const px = nx * clampedDist;
    const py = ny * clampedDist;
    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate(calc(-50% + ${px.toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px))`;
    }

    // Steering: left (-dx) => positive heading turn in our +Z-forward right-handed coord frame
    const rawSteer = -px / maxR;
    this.joySteer = Math.abs(rawSteer) < 0.08 ? 0 : Math.max(-1, Math.min(1, rawSteer * 1.15));

    // Ergonomic arcade throttle: any forward/sideways thumb tilt drives forward, pulling down brakes/reverses!
    if (py > 20) {
      this.joyThrottle = -Math.min(1, (py - 16) / (maxR - 14));
    } else if (dist > 6) {
      this.joyThrottle = Math.max(0.55, Math.min(1, clampedDist / (maxR * 0.5)));
    } else {
      this.joyThrottle = 0;
    }
  }

  sample() {
    let throttle = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;

    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

    if (this.joyActive) {
      if (Math.abs(this.joyThrottle) > Math.abs(throttle)) throttle = this.joyThrottle;
      if (Math.abs(this.joySteer) > Math.abs(steer)) steer = this.joySteer;
    }

    const drift =
      this.touchDrift ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');
    const driftJustPressed = drift && !this.prevDrift;
    this.prevDrift = drift;

    const fire =
      this.touchFire ||
      this.keys.has('Space') ||
      this.keys.has('KeyE') ||
      this.keys.has('KeyJ');
    const fireJustPressed = fire && !this.prevFire;
    this.prevFire = fire;

    const boost =
      this.touchBoost ||
      this.keys.has('KeyF') ||
      this.keys.has('KeyK') ||
      this.keys.has('KeyX');
    const boostJustPressed = boost && !this.prevBoost;
    this.prevBoost = boost;

    return { throttle, steer, drift, driftJustPressed, fire, fireJustPressed, boost, boostJustPressed };
  }
}
