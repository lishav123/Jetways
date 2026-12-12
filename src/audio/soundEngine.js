export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.unlocked = false;
    this.masterGain = null;
    this.engineFilter = null;
    this.turbineOsc = null;
    this.noiseGain = null;
    this._noiseBuffer = null;
    this._lastLockTime = 0;
    this._lastWarnTime = 0;
  }

  unlock() {
    if (!this.ctx) this._init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.unlocked = true;
    this._applyMuteState();
  }

  toggleMute() {
    if (!this.ctx) this._init();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.unlocked = true;
    this.muted = !this.muted;
    this._applyMuteState();
    return !this.muted;
  }

  isActive() {
    return this.unlocked && !this.muted;
  }

  _applyMuteState() {
    if (!this.masterGain || !this.ctx) return;
    const target = !this.muted && this.unlocked ? 0.32 : 0.0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(this.ctx.destination);

    // Reusable 2-second white noise buffer
    const len = this.ctx.sampleRate * 2;
    this._noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous jet engine noise + turbine whine
    const engSrc = this.ctx.createBufferSource();
    engSrc.buffer = this._noiseBuffer;
    engSrc.loop = true;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 380;
    this.engineFilter.Q.value = 1.2;

    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0.25;

    engSrc.connect(this.engineFilter);
    this.engineFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.masterGain);
    engSrc.start();

    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'triangle';
    this.turbineOsc.frequency.value = 135;

    const oscGain = this.ctx.createGain();
    oscGain.gain.value = 0.04;
    this.turbineOsc.connect(oscGain);
    oscGain.connect(this.masterGain);
    this.turbineOsc.start();
  }

  updateEngine(throttle, speedRatio) {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const cutoff = 240 + throttle * 980 + speedRatio * 520;
    const pitch = 105 + throttle * 160 + speedRatio * 85;
    const vol = 0.16 + throttle * 0.28;

    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.turbineOsc.frequency.setTargetAtTime(pitch, now, 0.06);
    this.noiseGain.gain.setTargetAtTime(vol, now, 0.06);
  }

  playMissileLaunch() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Metallic wing pylon rail release clack
    const clack = this.ctx.createOscillator();
    clack.type = 'triangle';
    clack.frequency.setValueAtTime(620, now);
    clack.frequency.exponentialRampToValueAtTime(140, now + 0.06);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.45, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    clack.connect(cGain);
    cGain.connect(this.masterGain);
    clack.start(now);
    clack.stop(now + 0.08);

    // 2. Rocket motor ignition crack + roaring solid-fuel thrust sweep (delayed ~90ms for rail drop)
    const igniteTime = now + 0.08;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, igniteTime);
    filter.frequency.exponentialRampToValueAtTime(2200, igniteTime + 0.12);
    filter.frequency.exponentialRampToValueAtTime(360, igniteTime + 0.95);
    filter.Q.value = 0.95;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, igniteTime);
    gain.gain.linearRampToValueAtTime(0.88, igniteTime + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, igniteTime + 1.05);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(igniteTime);
    src.stop(igniteTime + 1.1);

    // 3. Deep sub-bass motor punch
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(145, igniteTime);
    sub.frequency.exponentialRampToValueAtTime(52, igniteTime + 0.35);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.38, igniteTime);
    oGain.gain.exponentialRampToValueAtTime(0.001, igniteTime + 0.38);
    sub.connect(oGain);
    oGain.connect(this.masterGain);
    sub.start(igniteTime);
    sub.stop(igniteTime + 0.4);
  }

  playHitConfirm(killed = false) {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(killed ? 980 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(killed ? 1480 : 960, now + 0.11);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playCannonShot() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.06);
  }

  playLockChirp(isFullLock = false) {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const cooldown = isFullLock ? 0.16 : 0.42;
    if (now - this._lastLockTime < cooldown) return;
    this._lastLockTime = now;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFullLock ? 1320 : 840, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isFullLock ? 0.09 : 0.06));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playWarningAlarm() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this._lastWarnTime < 0.45) return;
    this._lastWarnTime = now;

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.setValueAtTime(560, now + 0.09);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playHitImpact() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playExplosion(distance = 100) {
    if (!this.isActive() || !this.ctx) return;
    const atten = Math.max(0.08, Math.min(1, 350 / Math.max(80, distance)));
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.85);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.85 * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.95);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.6);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.75 * atten, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    sub.connect(sGain);
    sGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.65);
  }

  playMatchCue(kind = 'start') {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = kind === 'victory' ? [523, 659, 784, 1046] : kind === 'defeat' ? [392, 349, 293] : [440, 554, 659];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      const t0 = now + idx * 0.09;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  playUiClick() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.04);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playAfterburnerBoom() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playDamageAlarm() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playPerfectShotFanfare() {
    if (!this.isActive() || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      const t = now + i * 0.06;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }
}
