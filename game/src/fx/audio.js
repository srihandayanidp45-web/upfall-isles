// Procedural Web Audio SFX. No audio files, no music loops.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.saw = null;
    this.sawGain = null;
    this.lastStomp = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  get ready() {
    return !!this.ctx;
  }

  _now() {
    return this.ctx.currentTime;
  }

  _noise(duration, filterType, freq, gain, q = 1) {
    if (!this.ready) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this._now());
    g.gain.exponentialRampToValueAtTime(0.0001, this._now() + duration);
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    src.stop(this._now() + duration + 0.02);
  }

  _tone(freq, duration, type, gain, endFreq = null) {
    if (!this.ready) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this._now());
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), this._now() + duration);
    g.gain.setValueAtTime(0.0001, this._now());
    g.gain.exponentialRampToValueAtTime(gain, this._now() + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, this._now() + duration);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(this._now() + duration + 0.03);
  }

  stomp() {
    if (!this.ready) return;
    const t = this._now();
    if (t - this.lastStomp < 0.09) return;
    this.lastStomp = t;
    this._tone(74, 0.34, 'sine', 0.5, 34);
    this._noise(0.2, 'lowpass', 240, 0.35, 0.7);
  }

  mine() {
    this._noise(0.16, 'bandpass', 950, 0.3, 1.6);
    this._tone(240, 0.1, 'square', 0.06, 120);
  }

  place() {
    this._tone(180, 0.12, 'square', 0.09, 96);
    this._noise(0.12, 'lowpass', 700, 0.18, 0.8);
  }

  sawCrack() {
    this._noise(0.1, 'highpass', 1800, 0.14, 0.8);
  }

  sawSet(on) {
    if (!this.ready) return;
    if (on && !this.saw) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 88;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      const g = this.ctx.createGain();
      g.gain.value = 0.0001;
      osc.connect(filter).connect(g).connect(this.master);
      osc.start();
      this.saw = { osc, filter, g };
      this.sawGain = g;
    }
    if (!this.saw) return;
    const g = this.saw.g;
    g.gain.cancelScheduledValues(this._now());
    g.gain.setTargetAtTime(on ? 0.075 : 0.0001, this._now(), on ? 0.08 : 0.16);
    this.saw.osc.frequency.setTargetAtTime(on ? 132 : 88, this._now(), 0.2);
    if (!on) {
      this.ctx.resume();
      const osc = this.saw.osc;
      const stopAt = this._now() + 0.8;
      osc.stop(stopAt + 0.02);
      osc.disconnect(stopAt);
      setTimeout(() => {
        if (this.saw && this.saw.osc === osc && !on) {
          this.saw = null;
          this.sawGain = null;
        }
      }, 900);
    }
  }

  thruster() {
    this._noise(0.55, 'lowpass', 1100, 0.32, 0.6);
    this._tone(120, 0.5, 'sawtooth', 0.07, 62);
  }

  chime() {
    if (!this.ready) return;
    const notes = [784, 988, 1319];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const start = this._now() + i * 0.07;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.13, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.1);
      osc.connect(g).connect(this.master);
      osc.start(start);
      osc.stop(start + 1.2);
    });
  }

  relic() {
    if (!this.ready) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      const start = this._now() + i * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.16, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.5);
      osc.connect(g).connect(this.master);
      osc.start(start);
      osc.stop(start + 1.6);
    });
  }

  victory() {
    if (!this.ready) return;
    const notes = [392, 523, 659, 784, 1047];
    notes.forEach((f, i) => {
      const start = this._now() + i * 0.13;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.09, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.3);
      osc.connect(g).connect(this.master);
      osc.start(start);
      osc.stop(start + 1.4);
    });
  }
}
