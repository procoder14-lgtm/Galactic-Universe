/**
 * Procedural sound effects with the Web Audio API — no audio files to download, so the
 * initial load stays tiny. All sounds are original synthesis.
 */
export type Sfx = 'dig' | 'break' | 'place' | 'step' | 'hurt' | 'eat' | 'click' | 'craft' | 'hit' | 'splash' | 'shoot' | 'quest' | 'engine' | 'boss' | 'saber' | 'slash' | 'bow' | 'throw' | 'snipe' | 'zap' | 'tame' | 'droid' | 'scatter';

export class AudioFx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  volume = 0.6;

  /** Must be called from a user gesture (iOS Safari requirement). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  suspend() { void this.ctx?.suspend(); }

  private noise(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.3, dur);
  }

  private tone(dur: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine') {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  private stepBudget = 0;
  private stepT = 0;

  /**
   * Creature and droid voices (original synthesis). Every species and droid type has its own idle call,
   * alert, attack, hurt and death sound, plus footsteps; volume falls off with distance.
   */
  creature(kind: string, ev: 'step' | 'attack' | 'hurt' | 'death' | 'idle' | 'alert', dist: number) {
    if (!this.ctx || this.volume <= 0) return;
    const v = Math.max(0, 1 - dist / 30) ** 2;
    if (v < 0.02) return;
    if (ev === 'step') {
      // Footsteps are capped so a herd doesn't become a drum roll.
      const now = this.ctx.currentTime;
      if (now - this.stepT > 1) { this.stepT = now; this.stepBudget = 8; }
      if (this.stepBudget-- <= 0) return;
    }
    const T = (d: number, a: number, b: number, g: number, type: OscillatorType = 'sine', delay = 0) => (delay ? setTimeout(() => this.tone(d, a, b, g * v, type), delay) : this.tone(d, a, b, g * v, type));
    const N = (d: number, f: number, q: number, g: number, type: BiquadFilterType = 'bandpass', delay = 0) => (delay ? setTimeout(() => this.noise(d, f, q, g * v, type), delay) : this.noise(d, f, q, g * v, type));
    const machine = ['drone', 'rollo', 'tinker', 'sentry', 'trooper', 'juggernaut', 'sentinel', 'medic', 'porter'].includes(kind);
    if (machine) {
      switch (ev) {
        case 'step':
          if (kind === 'juggernaut') { N(0.18, 110, 1, 0.35, 'lowpass'); T(0.12, 70, 50, 0.15, 'square'); }
          else if (kind === 'rollo' || kind === 'tinker') N(0.06, 900, 2, 0.05);
          else if (kind !== 'drone' && kind !== 'sentry' && kind !== 'medic') { N(0.05, 1800, 3, 0.08); T(0.05, 320, 420, 0.04, 'square'); }
          return;
        case 'idle': {
          const beeps: Record<string, number[]> = { rollo: [1400, 1900, 1600], tinker: [500, 380, 450], sentry: [900, 1200], medic: [1320, 1760], porter: [300, 340], trooper: [700, 650, 720, 600], juggernaut: [180, 140], sentinel: [880, 660], drone: [1100] };
          (beeps[kind] ?? [1000]).forEach((f, i) => T(kind === 'medic' ? 0.25 : 0.07, f, f * (kind === 'rollo' ? 1.15 : 1), kind === 'juggernaut' ? 0.12 : 0.07, kind === 'medic' ? 'sine' : 'square', i * (kind === 'trooper' ? 55 : 90)));
          if (kind === 'trooper') N(0.25, 1500, 3, 0.05);             // radio chatter
          if (kind === 'drone') N(0.4, 300, 1, 0.06, 'lowpass');       // rotor buzz
          if (kind === 'juggernaut') N(0.35, 600, 0.7, 0.08, 'highpass'); // hydraulic hiss
          return;
        }
        case 'alert':
          if (kind === 'sentinel') { T(0.2, 880, 880, 0.12, 'square'); T(0.2, 660, 660, 0.12, 'square', 220); }
          else if (kind === 'trooper' || kind === 'juggernaut') { N(0.15, 1500, 4, 0.1); T(0.1, 600, 900, 0.08, 'square', 80); }
          else T(0.08, 1200, 1800, 0.08, 'square');
          return;
        case 'attack':
          if (kind === 'trooper' || kind === 'drone') { T(0.16, 1800, 280, 0.16, 'sawtooth'); N(0.05, 2600, 1, 0.08); }
          else if (kind === 'juggernaut') { T(0.2, 900, 120, 0.2, 'sawtooth'); N(0.25, 180, 1, 0.25, 'lowpass'); }
          else if (kind === 'sentinel' || kind === 'sentry') { T(0.12, 1200, 1500, 0.12, 'square'); N(0.1, 4000, 2, 0.06); }
          else if (kind === 'medic' || kind === 'tinker') { T(0.3, 900, 1300, 0.06, 'sine'); N(0.2, 5000, 4, 0.03); }
          else { N(0.08, 800, 1, 0.15); T(0.06, 300, 200, 0.08, 'square'); }
          return;
        case 'hurt': N(0.12, 3000, 2, 0.14, 'highpass'); T(0.1, 620, 540, 0.08, 'square'); return;
        case 'death': T(0.8, 600, 50, 0.18, 'sawtooth'); N(0.5, 2500, 1, 0.12, 'highpass'); N(0.3, 200, 1, 0.15, 'lowpass', 300); return;
      }
      return;
    }
    switch (kind) {
      case 'minnow': case 'glowfin': case 'snapper':
        // Fish: soft bubbles and splashes; the predator snaps.
        if (ev === 'attack') { N(0.06, 1800, 2, 0.14); T(0.05, 500, 250, 0.08, 'square'); }
        else if (ev === 'hurt' || ev === 'death') { N(0.2, 900, 1.5, 0.1); for (let i = 0; i < 3; i++) T(0.05, 600 + i * 220, 900 + i * 260, 0.04, 'sine', i * 60); }
        else if (ev === 'idle' && Math.random() < 0.4) for (let i = 0; i < 2; i++) T(0.04, 500 + i * 300, 800 + i * 300, 0.03, 'sine', i * 90);
        return;
      case 'hopper':
        if (ev === 'idle' || ev === 'alert') T(0.06, 1700, 2300, 0.05, 'triangle');
        else if (ev === 'hurt' || ev === 'death') T(0.25, 1900, 900, 0.08, 'triangle');
        else if (ev === 'step') N(0.04, 500, 1, 0.05, 'lowpass');
        return;
      case 'shellback':
        if (ev === 'idle') { T(0.9, 90, 70, 0.1, 'sawtooth'); N(0.4, 250, 1, 0.04, 'lowpass'); }
        else if (ev === 'hurt') N(0.15, 1200, 2, 0.12);
        else if (ev === 'death') T(1.2, 110, 45, 0.12, 'sawtooth');
        else if (ev === 'step') N(0.1, 160, 1, 0.07, 'lowpass');
        return;
      case 'grazer':
        if (ev === 'idle') { T(0.7, 150, 115, 0.12, 'sawtooth'); N(0.5, 400, 1, 0.04, 'lowpass'); }
        else if (ev === 'hurt') T(0.3, 240, 150, 0.14, 'sawtooth');
        else if (ev === 'death') T(1.0, 190, 60, 0.14, 'sawtooth');
        else if (ev === 'step') N(0.06, 300, 1, 0.06, 'lowpass');
        else if (ev === 'alert') N(0.2, 700, 2, 0.08);
        return;
      case 'vulpin':
        if (ev === 'idle' || ev === 'alert') { T(0.09, 900, 1300, 0.08, 'triangle'); T(0.09, 950, 1400, 0.07, 'triangle', 140); }
        else if (ev === 'attack') { N(0.12, 700, 2, 0.12); T(0.1, 400, 300, 0.08, 'sawtooth'); }
        else if (ev === 'hurt') T(0.18, 1300, 700, 0.1, 'triangle');
        else if (ev === 'death') T(0.6, 900, 300, 0.1, 'triangle');
        else if (ev === 'step') N(0.03, 2000, 2, 0.03);
        return;
      case 'scuttler':
        if (ev === 'idle' || ev === 'alert') for (let i = 0; i < 4; i++) N(0.025, 3500, 6, 0.08, 'bandpass', i * 45);
        else if (ev === 'attack') { N(0.06, 2800, 3, 0.18); T(0.05, 1800, 900, 0.06, 'square'); }
        else if (ev === 'hurt') T(0.15, 1700, 2300, 0.1, 'square');
        else if (ev === 'death') { T(0.5, 2000, 400, 0.1, 'square'); N(0.3, 3000, 2, 0.08); }
        else if (ev === 'step') N(0.02, 4000, 4, 0.03);
        return;
      case 'stalker':
        if (ev === 'idle') N(0.8, 2400, 3, 0.07);
        else if (ev === 'alert') { T(0.5, 380, 1300, 0.12, 'sawtooth'); N(0.4, 2000, 2, 0.06); }
        else if (ev === 'attack') N(0.12, 1600, 1, 0.16);
        else if (ev === 'hurt') T(0.25, 170, 100, 0.14, 'sawtooth');
        else if (ev === 'death') { T(0.9, 600, 80, 0.12, 'sawtooth'); N(0.7, 1800, 2, 0.06); }
        else if (ev === 'step') N(0.04, 900, 2, 0.04);
        return;
      case 'brute':
      case 'warden': {
        const deep = kind === 'warden' ? 0.7 : 1;
        if (ev === 'idle') T(0.5, 95 * deep, 75 * deep, 0.14, 'sawtooth');
        else if (ev === 'alert') { T(1.0, 130 * deep, 70 * deep, 0.2, 'sawtooth'); N(0.9, 250, 0.8, 0.15, 'lowpass'); }
        else if (ev === 'attack') { N(0.3, 120, 1, 0.3, 'lowpass'); T(0.2, 80, 45, 0.18, 'square'); }
        else if (ev === 'hurt') T(0.3, 140 * deep, 90 * deep, 0.16, 'sawtooth');
        else if (ev === 'death') { T(1.4, 120 * deep, 35, 0.2, 'sawtooth'); N(1.0, 180, 0.7, 0.18, 'lowpass'); }
        else if (ev === 'step') N(0.15, 110, 1, 0.22, 'lowpass');
        return;
      }
      case 'glider':
        if (ev === 'idle' || ev === 'alert') { T(0.5, 620, 880, 0.06, 'sine'); T(0.6, 880, 600, 0.05, 'sine', 450); }
        else if (ev === 'hurt') T(0.15, 1200, 1600, 0.08, 'sine');
        else if (ev === 'death') T(0.9, 900, 200, 0.08, 'sine');
        return;
    }
  }

  play(s: Sfx) {
    if (!this.ctx || this.volume <= 0) return;
    switch (s) {
      case 'dig': return this.noise(0.08, 900 + Math.random() * 400, 1.2, 0.25);
      case 'break': this.noise(0.18, 600, 0.8, 0.45); return this.tone(0.12, 220, 90, 0.15, 'triangle');
      case 'place': return this.tone(0.09, 180, 70, 0.4, 'triangle');
      case 'step': return this.noise(0.05, 400 + Math.random() * 200, 2, 0.08, 'lowpass');
      case 'hurt': return this.tone(0.25, 320, 120, 0.3, 'sawtooth');
      case 'eat': this.noise(0.1, 1500, 3, 0.2); return void setTimeout(() => this.noise(0.1, 1300, 3, 0.2), 120);
      case 'click': return this.tone(0.04, 1200, 900, 0.12, 'square');
      case 'craft': this.tone(0.12, 660, 880, 0.15, 'triangle'); return void setTimeout(() => this.tone(0.15, 880, 1320, 0.12, 'triangle'), 90);
      case 'hit': return this.noise(0.1, 300, 1, 0.4, 'lowpass');
      case 'splash': return this.noise(0.3, 700, 0.5, 0.25);
      case 'shoot': this.tone(0.14, 1400, 220, 0.18, 'sawtooth'); return this.noise(0.06, 2500, 1, 0.12);
      case 'quest': this.tone(0.15, 523, 523, 0.15, 'triangle'); setTimeout(() => this.tone(0.15, 659, 659, 0.15, 'triangle'), 130); return void setTimeout(() => this.tone(0.3, 784, 784, 0.15, 'triangle'), 260);
      case 'engine': return this.noise(0.25, 120, 0.7, 0.18, 'lowpass');
      // Original synthesised weapon/companion sounds.
      case 'saber': this.tone(0.32, 140, 95, 0.22, 'sawtooth'); return this.tone(0.28, 280, 200, 0.1, 'square');
      case 'slash': return this.noise(0.12, 3200, 2, 0.3, 'highpass');
      case 'bow': this.tone(0.18, 320, 160, 0.2, 'triangle'); return this.noise(0.08, 1800, 2, 0.12);
      case 'throw': return this.noise(0.14, 2400, 3, 0.18);
      case 'snipe': this.tone(0.5, 2200, 90, 0.25, 'sawtooth'); return this.noise(0.35, 600, 0.6, 0.3, 'lowpass');
      case 'scatter': this.noise(0.3, 400, 0.6, 0.45, 'lowpass'); return this.tone(0.2, 600, 80, 0.2, 'sawtooth');
      case 'zap': return this.tone(0.1, 1800, 900, 0.1, 'square');
      case 'tame': this.tone(0.12, 784, 784, 0.15, 'triangle'); return void setTimeout(() => this.tone(0.2, 1047, 1175, 0.15, 'triangle'), 110);
      case 'droid': for (const [i, f] of [[0, 1200], [1, 1600], [2, 1000], [3, 1800]] as const) setTimeout(() => this.tone(0.06, f, f, 0.12, 'square'), i * 70); return;
      case 'boss':
        // Original ominous sting: low drone + descending minor-third hits.
        this.tone(2.4, 55, 41, 0.35, 'sawtooth');
        this.noise(1.2, 90, 0.6, 0.3, 'lowpass');
        for (const [i, f] of [[0, 220], [1, 185], [2, 165]] as const) setTimeout(() => this.tone(0.6, f, f * 0.98, 0.18, 'square'), 350 + i * 420);
        return;
    }
  }
}
