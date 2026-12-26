// Procedural Web Audio API synthesizer — zero external sound files required.

export class SoundEngine {
  constructor(initialMuted = false, initialVolume = 1.0) {
    this.muted = Boolean(initialMuted);
    this.volume = Math.max(0, Math.min(1, Number.isFinite(initialVolume) ? initialVolume : 1.0));
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    // Continuous engine + drift nodes
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.screechSource = null;
    this.screechFilter = null;
    this.screechGain = null;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42 * this.volume;
      this.masterGain.connect(this.compressor);

      // Reusable 1.5s white noise buffer
      const length = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Engine hum (two detuned oscillators through lowpass filter)
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 280;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 60;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 120;

      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.45;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(osc2Gain);
      osc2Gain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Drift tire screech (bandpass filtered looping noise)
      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1500;
      this.screechFilter.Q.value = 3.2;

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;

      this.screechSource = this.ctx.createBufferSource();
      this.screechSource.buffer = this.noiseBuffer;
      this.screechSource.loop = true;
      this.screechSource.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      this.screechSource.start();

      this.unlocked = true;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42 * this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42 * this.volume, this.ctx.currentTime, 0.03);
    }
  }

  updateEngine(speedRatio, isBoosting, isDrifting, driftTier, isPlaying) {
    if (!this.unlocked || !this.ctx || !this.engineGain) return;
    const now = this.ctx.currentTime;

    if (!isPlaying || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    const baseFreq = 58 + clamped * 112 + (isBoosting ? 42 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(260 + clamped * 520 + (isBoosting ? 350 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.055 + Math.min(1, clamped) * 0.065 + (isBoosting ? 0.03 : 0), now, 0.06);

    const screechTarget = isDrifting && clamped > 0.25 ? (0.045 + driftTier * 0.018) : 0;
    const screechFreq = 1380 + driftTier * 360 + Math.min(1, clamped) * 240;
    this.screechFilter.frequency.setTargetAtTime(screechFreq, now, 0.06);
    this.screechGain.gain.setTargetAtTime(screechTarget, now, 0.04);
  }

  _tone(freqStart, freqEnd, duration, type = 'triangle', vol = 0.25, delay = 0) {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noiseBurst(duration, freq = 800, q = 1.0, vol = 0.28, delay = 0) {
    if (!this.unlocked || this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.2), now + duration);
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, duration + 0.03);
  }

  playUiClick() {
    this._tone(620, 880, 0.06, 'sine', 0.16);
  }

  playRouletteTick(step = 0) {
    const notes = [523, 587, 659, 784, 880, 1046];
    const f = notes[step % notes.length];
    this._tone(f, f * 1.04, 0.055, 'triangle', 0.15);
  }

  playItemAcquired() {
    this._tone(587, 587, 0.09, 'square', 0.12, 0);
    this._tone(784, 784, 0.09, 'square', 0.12, 0.075);
    this._tone(1046, 1174, 0.22, 'triangle', 0.22, 0.15);
  }

  playBoxShatter() {
    this._tone(480, 1150, 0.14, 'triangle', 0.18);
    this._noiseBurst(0.12, 2600, 1.5, 0.18);
  }

  playRocketFire() {
    this._tone(280, 85, 0.28, 'sawtooth', 0.16);
    this._noiseBurst(0.32, 1800, 0.8, 0.25);
  }

  playSpreadFire() {
    this._tone(240, 68, 0.2, 'sawtooth', 0.22);
    this._noiseBurst(0.16, 1400, 1.1, 0.26);
  }

  playMinigunShot() {
    this._tone(520 + Math.random() * 80, 150, 0.055, 'square', 0.09);
    this._noiseBurst(0.045, 2200, 1.0, 0.1);
  }

  playMineDrop() {
    this._tone(360, 160, 0.12, 'triangle', 0.2);
    this._tone(820, 820, 0.06, 'sine', 0.1, 0.09);
  }

  playShieldOn() {
    this._tone(330, 660, 0.24, 'sine', 0.2, 0);
    this._tone(495, 990, 0.28, 'triangle', 0.18, 0.06);
  }

  playBoost() {
    this._tone(180, 620, 0.28, 'sawtooth', 0.14);
    this._noiseBurst(0.35, 1600, 0.9, 0.2);
  }

  playHit(isConfirm = false) {
    if (isConfirm) {
      this._tone(980, 1380, 0.075, 'triangle', 0.18);
    } else {
      this._tone(210, 95, 0.14, 'sawtooth', 0.2);
      this._noiseBurst(0.09, 900, 1.2, 0.16);
    }
  }

  playExplosion(distRatio = 1) {
    const vol = Math.max(0.08, Math.min(1, distRatio));
    this._tone(130, 32, 0.48, 'sawtooth', 0.28 * vol);
    this._noiseBurst(0.55, 1200, 0.7, 0.48 * vol);
  }

  playBump() {
    this._tone(160, 72, 0.09, 'triangle', 0.15);
  }

  playHonk() {
    // Playful arcade twin-tone kart horn ("beep-beep!")
    this._tone(466, 466, 0.08, 'sawtooth', 0.11, 0);
    this._tone(587, 587, 0.08, 'triangle', 0.1, 0);
    this._tone(466, 466, 0.13, 'sawtooth', 0.12, 0.105);
    this._tone(587, 587, 0.13, 'triangle', 0.11, 0.105);
  }

  playCountdown(isGo = false) {
    if (isGo) {
      this._tone(523, 523, 0.12, 'square', 0.14, 0);
      this._tone(1046, 1046, 0.36, 'triangle', 0.24, 0.04);
    } else {
      this._tone(440, 420, 0.14, 'triangle', 0.2);
    }
  }

  playMatchEnd() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this._tone(n, n, idx === 3 ? 0.45 : 0.14, 'triangle', 0.2, idx * 0.11);
    });
  }

  playUnlock() {
    // Celebratory sparkling coin / legendary unlock chime!
    const notes = [587, 740, 880, 1175, 1480];
    notes.forEach((n, idx) => {
      this._tone(n, n * 1.01, idx === 4 ? 0.38 : 0.11, 'triangle', 0.22, idx * 0.065);
    });
  }
}
