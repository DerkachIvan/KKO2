class AudioEngine {
  constructor() {
    this.ctx = null;
    this.humOsc = null;
    this.humGain = null;
    this.humActive = false;
    this.beatOsc = null;
    this.beating = false;
    this.staticNode = null;
    this.staticGain = null;
  }

  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isHumActive() {
    return Boolean(this.humActive);
  }

  toggleHum(hasPower = true, frequency = 50.0, zeroPhase = false) {
    const c = this.init();
    if (!c) return false;

    if (this.humActive) {
      this.stopHum();
      return false;
    }

    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = zeroPhase ? 50.0 : frequency;
    gain.gain.value = (hasPower || zeroPhase) ? 0.018 : 0.002;
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();

    this.humOsc = osc;
    this.humGain = gain;
    this.humActive = true;
    return true;
  }

  updateHum(hasPower, frequency = 50.0, zeroPhase = false) {
    if (!this.humActive || !this.humOsc || !this.humGain || !this.ctx) return;
    const targetFreq = zeroPhase ? 50.0 : frequency;
    const targetVol = (hasPower || zeroPhase) ? 0.018 : 0.001;
    this.humOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.15);
    this.humGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.15);
  }

  stopHum() {
    if (this.humOsc) {
      try { this.humOsc.stop(); } catch {}
      this.humOsc.disconnect();
      this.humOsc = null;
    }
    if (this.humGain) {
      this.humGain.disconnect();
      this.humGain = null;
    }
    this.humActive = false;
  }

  relayClick() {
    const c = this.init();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1200, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(360, c.currentTime + 0.035);
    g.gain.setValueAtTime(0.032, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.05);
    o.connect(g);
    g.connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.055);
  }

  tone(freq = 660, duration = 0.14, type = 'sine', vol = 0.045) {
    const c = this.init();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
    o.connect(g);
    g.connect(c.destination);
    o.start();
    o.stop(c.currentTime + duration + 0.01);
  }

  playStaticBurst(duration = 0.25, vol = 0.03) {
    const c = this.init();
    if (!c) return;
    const length = Math.floor(c.sampleRate * duration);
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.6;
    }
    const source = c.createBufferSource();
    source.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    source.start();
  }

  playSignalSample(signal) {
    const c = this.init();
    if (!c) return;
    const base = signal.audioFreq || 440;
    const pattern = signal.audioPattern || [1, 1.25, 0.9, 1];
    pattern.forEach((mult, idx) => {
      setTimeout(() => {
        this.tone(base * mult, 0.22, signal.anomaly ? 'triangle' : 'sine', 0.04);
      }, idx * 240);
    });
  }

  toggleBeat(errorVal = 0) {
    const c = this.init();
    if (!c) return false;
    if (this.beating) {
      this.stopBeat();
      return false;
    }
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = 50 + Math.min(8, errorVal * 0.16);
    g.gain.value = 0.035;
    osc.connect(g);
    g.connect(c.destination);
    osc.start();
    this.beatOsc = osc;
    this.beating = true;
    return true;
  }

  updateBeat(errorVal) {
    if (this.beating && this.beatOsc && this.ctx) {
      this.beatOsc.frequency.setTargetAtTime(50 + Math.min(8, errorVal * 0.16), this.ctx.currentTime, 0.08);
    }
  }

  stopBeat() {
    if (this.beatOsc) {
      try { this.beatOsc.stop(); } catch {}
      this.beatOsc.disconnect();
      this.beatOsc = null;
    }
    this.beating = false;
  }

  anomalyPulse() {
    this.tone(55, 0.85, 'sawtooth', 0.03);
    setTimeout(() => this.tone(110.5, 0.65, 'sine', 0.025), 180);
  }
}

export const audio = new AudioEngine();
