import type { AudioSettings } from '../state/settingsStore';

/**
 * Procedural audio (no audio files): all sounds are synthesised with the Web Audio API
 * from filtered noise, so there are no third-party audio assets or licences involved.
 *  - ambient ocean: looping brown noise through a low-pass filter with slow swell modulation
 *  - surge rumble: intensity-driven low-frequency noise layer
 *  - storm wind: band-passed noise driven by the hurricane's gust speed
 *  - impacts / collapses: short band-passed noise bursts with exponential decay
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private fxGain: GainNode | null = null;
  private rumbleGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private settings: AudioSettings = { master: 0.7, ambient: 0.6, effects: 0.8, muted: true };
  private lastFx = 0;

  /** Must be called from a user gesture (browser autoplay policy). */
  ensureStarted(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.ambientGain = ctx.createGain();
    this.fxGain = ctx.createGain();
    this.rumbleGain = ctx.createGain();
    this.ambientGain.connect(this.master);
    this.fxGain.connect(this.master);
    this.rumbleGain.connect(this.master);
    this.noiseBuffer = this.makeBrownNoise(ctx, 4);

    // Ambient surf: brown noise → low-pass, gain modulated by a slow LFO.
    const surf = ctx.createBufferSource();
    surf.buffer = this.noiseBuffer;
    surf.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const swell = ctx.createGain();
    swell.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.35;
    lfo.connect(lfoGain).connect(swell.gain);
    surf.connect(lp).connect(swell).connect(this.ambientGain);
    surf.start();
    lfo.start();

    // Surge rumble layer.
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    rumble.loop = true;
    rumble.playbackRate.value = 0.6;
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass';
    rlp.frequency.value = 220;
    rumble.connect(rlp).connect(this.rumbleGain);
    this.rumbleGain.gain.value = 0;
    rumble.start();

    // Storm wind: band-passed noise whose pitch rises with gust strength.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    wind.playbackRate.value = 1.7;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.Q.value = 1.2;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();
    this.apply();
  }

  private makeBrownNoise(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    let seed = 1;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    return buf;
  }

  configure(s: AudioSettings): void {
    this.settings = s;
    this.apply();
  }

  private apply(): void {
    if (!this.ctx || !this.master || !this.ambientGain || !this.fxGain) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : this.settings.master, t, 0.1);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambient * 0.6, t, 0.2);
    this.fxGain.gain.setTargetAtTime(this.settings.effects, t, 0.1);
  }

  /** 0..1 flood intensity drives the rumble layer. */
  setIntensity(v: number): void {
    if (!this.ctx || !this.rumbleGain) return;
    this.rumbleGain.gain.setTargetAtTime(Math.min(1, v) * 0.9 * this.settings.effects, this.ctx.currentTime, 0.6);
  }

  /** 0..1 gust strength drives the storm wind layer. */
  setWind(v: number): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(Math.min(1, v) ** 2 * 1.6 * this.settings.ambient, t, 0.8);
    this.windFilter.frequency.setTargetAtTime(250 + 650 * Math.min(1, v), t, 0.8);
  }

  /** Short noise burst. kind: 'impact' (water slam) or 'collapse' (structural crunch). */
  burst(kind: 'impact' | 'collapse', strength = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.fxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = ctx.currentTime;
    if (now - this.lastFx < 0.12) return;
    this.lastFx = now;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = kind === 'collapse' ? 1.6 : 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = kind === 'collapse' ? 'bandpass' : 'lowpass';
    bp.frequency.value = kind === 'collapse' ? 900 : 400;
    bp.Q.value = kind === 'collapse' ? 0.8 : 0.5;
    const g = ctx.createGain();
    const dur = kind === 'collapse' ? 1.4 : 2.2;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.9 * Math.min(1.5, strength), now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp).connect(g).connect(this.fxGain);
    src.start(now, Math.random() * 2);
    src.stop(now + dur + 0.1);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audioEngine = new AudioEngine();
