export type Sfx =
  | 'select'
  | 'deselect'
  | 'move'
  | 'capture'
  | 'lost'
  | 'check'
  | 'spawn'
  | 'bell'
  | 'roar'
  | 'dawn'
  | 'over'
  | 'invalid'
  | 'promote'
  | 'ward'
  | 'tick'
  | 'stir'
  | 'heart'
  | 'boon'
  | 'swift'
  | 'slam';

/** Everything you hear is synthesised; there are no audio files. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private eerie: GainNode | null = null;
  private whisperAt = 0;
  muted = false;
  private tension = 0;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      const ctx = this.ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 5;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(comp).connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.startAmbience();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  setPaused(p: boolean): void {
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setTension(v: number): void {
    if (!this.ctx || !this.droneFilter || !this.eerie) return;
    this.tension = v;
    const t = this.ctx.currentTime;
    this.droneFilter.frequency.setTargetAtTime(150 + 520 * v, t, 0.4);
    this.eerie.gain.setTargetAtTime(0.014 * v, t, 0.6);
  }

  /** Occasional distant whispers. */
  update(now: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (now > this.whisperAt) {
      this.whisperAt = now + 6 + Math.random() * 12;
      for (let i = 0; i < 3; i++) {
        this.hiss(0.5 + Math.random() * 0.5, 'bandpass', 900 + Math.random() * 1800, 700 + Math.random() * 1200, 0.02 + 0.02 * this.tension, 6, i * 0.22);
      }
    }
  }

  private startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 150;
    const dg = ctx.createGain();
    dg.gain.value = 0.11;
    this.droneFilter.connect(dg).connect(this.master);
    for (const f of [55, 55.7, 27.6]) {
      const o = ctx.createOscillator();
      o.type = f < 30 ? 'sine' : 'sawtooth';
      o.frequency.value = f;
      o.connect(this.droneFilter);
      o.start();
    }
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 300;
    bp.Q.value = 0.6;
    const wg = ctx.createGain();
    wg.gain.value = 0.035;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(wg.gain);
    wind.connect(bp).connect(wg).connect(this.master);
    wind.start();
    lfo.start();

    this.eerie = ctx.createGain();
    this.eerie.gain.value = 0;
    this.eerie.connect(this.master);
    for (const f of [1244.5, 1249.2]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(this.eerie);
      o.start();
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0, attack = 0.008): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private hiss(dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, q = 1, delay = 0, attack = 0.008): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  play(name: Sfx, power = 1): void {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'select':
        this.tone('sine', 620, 880, 0.07, 0.07);
        break;
      case 'deselect':
        this.tone('sine', 520, 340, 0.07, 0.05);
        break;
      case 'move':
        this.tone('triangle', 170, 80, 0.09, 0.3);
        this.hiss(0.03, 'highpass', 2500, 2500, 0.07);
        break;
      case 'capture':
        this.tone('sine', 125, 38, 0.32, Math.min(1, 0.75 * power));
        this.hiss(0.17, 'bandpass', 1100, 480, 0.5, 0.8);
        this.hiss(0.32, 'lowpass', 2200, 170, 0.3);
        this.tone('square', 523, 470, 0.12, 0.035);
        break;
      case 'lost':
        for (const f of [220, 233, 311, 466]) this.tone('sawtooth', f, f * 0.55, 0.9, 0.065);
        this.hiss(0.9, 'bandpass', 1500, 300, 0.24, 2);
        this.tone('sine', 72, 30, 0.6, 0.6);
        break;
      case 'check':
        this.tone('sawtooth', 196, 196, 0.42, 0.085);
        this.tone('sawtooth', 207.6, 207.6, 0.42, 0.085);
        this.tone('sawtooth', 277.2, 277.2, 0.42, 0.06);
        break;
      case 'spawn':
        this.hiss(0.55, 'bandpass', 2200, 160, 0.14, 1.2);
        this.tone('sine', 70, 45, 0.5, 0.2);
        break;
      case 'bell': {
        const base = 174.6;
        const parts: Array<[number, number, number]> = [
          [1, 0.2, 3.2],
          [2.0, 0.12, 2.6],
          [2.4, 0.08, 2.2],
          [3.0, 0.07, 1.8],
          [4.2, 0.05, 1.4],
          [5.4, 0.035, 1.1],
          [6.8, 0.025, 0.8],
        ];
        for (const [r, g, d] of parts) this.tone('sine', base * r, base * r * 0.995, d, g, 0, 0.004);
        this.hiss(0.06, 'highpass', 3000, 3000, 0.06);
        break;
      }
      case 'roar':
        this.hiss(1.7, 'lowpass', 1000, 70, 0.9, 0.7, 0, 0.05);
        this.tone('sawtooth', 58, 34, 1.6, 0.4, 0, 0.05);
        this.tone('square', 87, 50, 1.4, 0.12, 0, 0.05);
        break;
      case 'dawn':
        for (const f of [196, 293.7, 392, 587.3, 784]) this.tone('sawtooth', f, f, 2.8, 0.035, 0, 0.5);
        this.tone('sine', 392, 392, 2.4, 0.08, 0.15, 0.3);
        this.tone('sine', 587.3, 587.3, 2.4, 0.06, 0.3, 0.3);
        break;
      case 'over':
        this.tone('sine', 55, 27, 3.2, 0.7, 0, 0.02);
        for (const f of [110, 116.5, 164.8]) this.tone('sawtooth', f, f * 0.5, 2.6, 0.07, 0, 0.05);
        this.hiss(2.6, 'lowpass', 900, 60, 0.4, 0.7, 0, 0.05);
        break;
      case 'invalid':
        this.tone('square', 95, 80, 0.09, 0.07);
        break;
      case 'promote':
        [392, 523.3, 659.3, 784].forEach((f, i) => this.tone('sine', f, f, 0.3, 0.09, i * 0.07));
        this.hiss(0.5, 'highpass', 2000, 6000, 0.05);
        break;
      case 'ward':
        this.tone('sine', 1320, 1760, 0.5, 0.12);
        this.hiss(0.4, 'highpass', 3000, 6000, 0.1);
        break;
      case 'tick':
        this.tone('square', 1100, 900, 0.025, 0.03);
        break;
      case 'stir':
        this.hiss(0.8, 'bandpass', 300, 900, 0.25, 1, 0, 0.2);
        this.tone('sine', 50, 80, 0.8, 0.3, 0, 0.2);
        break;
      case 'heart':
        this.tone('sine', 62, 38, 0.14, 0.7);
        this.tone('sine', 55, 34, 0.14, 0.45, 0.17);
        break;
      case 'boon':
        this.tone('sine', 523.3, 523.3, 0.5, 0.09);
        this.tone('sine', 784, 784, 0.6, 0.08, 0.09);
        break;
      case 'swift':
        this.tone('sine', 880, 1320, 0.09, 0.07);
        this.tone('sine', 1320, 1760, 0.12, 0.06, 0.06);
        break;
      case 'slam':
        this.tone('sine', 90, 30, 0.4, 0.9);
        this.hiss(0.2, 'lowpass', 600, 100, 0.5);
        break;
    }
  }
}
