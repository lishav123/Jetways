export class JetAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.masterGain = null;
    this.filter = null;
    this.turbineOsc = null;
    this.noiseGain = null;
  }

  toggle() {
    if (!this.ctx) {
      this._init();
    }
    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.22 : 0.0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(this.ctx.destination);

    // Filtered white noise for jet exhaust roar
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.loop = true;

    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 420;
    this.filter.Q.value = 1.4;

    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0.65;

    noiseSrc.connect(this.filter);
    this.filter.connect(this.noiseGain);
    this.noiseGain.connect(this.masterGain);
    noiseSrc.start();

    // Subtle turbine whine oscillator
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'triangle';
    this.turbineOsc.frequency.value = 140;

    const oscGain = this.ctx.createGain();
    oscGain.gain.value = 0.08;
    this.turbineOsc.connect(oscGain);
    oscGain.connect(this.masterGain);
    this.turbineOsc.start();
  }

  update(throttle, speedRatio) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const cutoff = 260 + throttle * 1100 + speedRatio * 550;
    const pitch = 110 + throttle * 165 + speedRatio * 90;
    const vol = 0.32 + throttle * 0.52;

    this.filter.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.turbineOsc.frequency.setTargetAtTime(pitch, now, 0.06);
    this.noiseGain.gain.setTargetAtTime(vol, now, 0.06);
  }
}
