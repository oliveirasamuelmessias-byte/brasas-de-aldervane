'use strict';
/* Efeitos sonoros sintetizados na hora (Web Audio), sem arquivos de áudio. */
const Sfx = {
  ctx: null, master: null, muted: false, last: {},
  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.45;
      this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },
  // Só pode ser chamado a partir de um clique ou toque
  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => { });
  },
  tone(type, f0, f1, dur, vol, delay) {
    const c = this.ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, ftype, f0, f1, delay) {
    const c = this.ctx, t = c.currentTime + (delay || 0);
    const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = ftype; f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t);
  },
  play(name) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.last[name] && now - this.last[name] < 0.045) return;
    this.last[name] = now;
    const fn = this.defs[name];
    if (fn) try { fn.call(this); } catch (e) { }
  },
  defs: {
    swing() { this.noise(0.11, 0.22, 'highpass', 2200, 700); },
    swing2() { this.noise(0.18, 0.3, 'bandpass', 1600, 400); this.tone('triangle', 220, 110, 0.14, 0.12); },
    spin() { this.noise(0.34, 0.3, 'bandpass', 500, 2400); },
    hit() { this.tone('square', 190, 70, 0.08, 0.2); this.noise(0.06, 0.2, 'lowpass', 1200, 300); },
    crit() { this.tone('square', 260, 60, 0.14, 0.26); this.noise(0.1, 0.3, 'lowpass', 2400, 300); this.tone('triangle', 990, 660, 0.12, 0.12, 0.02); },
    kill() { this.tone('triangle', 320, 55, 0.24, 0.22); },
    hurt() { this.tone('sawtooth', 230, 90, 0.2, 0.22); this.noise(0.1, 0.18, 'lowpass', 900, 200); },
    death() { this.tone('sawtooth', 200, 40, 0.9, 0.28); },
    dash() { this.noise(0.16, 0.2, 'lowpass', 500, 1800); },
    deny() { this.tone('square', 120, 100, 0.09, 0.12); },
    coin() { this.tone('sine', 1180, 1180, 0.06, 0.14); this.tone('sine', 1570, 1570, 0.12, 0.12, 0.05); },
    pick() { this.tone('triangle', 520, 780, 0.12, 0.16); },
    potion() { this.tone('sine', 330, 660, 0.3, 0.18); },
    chest() { this.tone('triangle', 196, 196, 0.1, 0.2); this.tone('triangle', 262, 262, 0.1, 0.2, 0.09); this.tone('triangle', 392, 392, 0.22, 0.2, 0.18); },
    way() { for (let i = 0; i < 4; i++) this.tone('sine', [392, 523, 659, 784][i], [392, 523, 659, 784][i], 0.5, 0.11, i * 0.09); },
    level() { for (let i = 0; i < 5; i++) this.tone('triangle', [523, 659, 784, 1047, 1319][i], [523, 659, 784, 1047, 1319][i], 0.22, 0.16, i * 0.08); },
    quest() { this.tone('triangle', 440, 440, 0.14, 0.14); this.tone('triangle', 660, 660, 0.24, 0.14, 0.12); },
    fire() { this.noise(0.22, 0.22, 'bandpass', 900, 300); this.tone('sawtooth', 300, 120, 0.2, 0.08); },
    boom() { this.noise(0.3, 0.34, 'lowpass', 900, 80); this.tone('sine', 110, 40, 0.3, 0.3); },
    slam() { this.noise(0.28, 0.34, 'lowpass', 600, 60); this.tone('sine', 90, 35, 0.32, 0.36); },
    arrow() { this.noise(0.09, 0.16, 'highpass', 3000, 1200); },
    bolt() { this.tone('sine', 880, 440, 0.12, 0.14); this.noise(0.08, 0.1, 'highpass', 2500, 5000); },
    bolt2() { this.tone('sine', 660, 220, 0.2, 0.18); this.tone('triangle', 1320, 880, 0.14, 0.1, 0.02); this.noise(0.12, 0.12, 'highpass', 2000, 5000); },
    crate() { this.noise(0.14, 0.3, 'bandpass', 700, 200); this.tone('square', 150, 70, 0.08, 0.14); },
    shard() { this.noise(0.2, 0.18, 'highpass', 1500, 4000); this.tone('sawtooth', 500, 250, 0.2, 0.07); },
    enemySwing() { this.noise(0.12, 0.2, 'bandpass', 900, 350); },
    growl() { this.tone('sawtooth', 140, 85, 0.22, 0.14); },
    roar() { this.tone('sawtooth', 95, 50, 0.6, 0.26); this.noise(0.5, 0.14, 'lowpass', 400, 120); },
    forge() { this.tone('square', 880, 860, 0.06, 0.14); this.tone('triangle', 1760, 1700, 0.3, 0.1, 0.02); },
    ui() { this.tone('sine', 620, 620, 0.05, 0.08); }
  }
};
