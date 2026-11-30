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
