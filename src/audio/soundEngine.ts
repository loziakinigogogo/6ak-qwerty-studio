import type { SoundProfile } from '../types';

/**
 * Zero-dependency Web Audio synthesizer for mechanical keyboard switches.
 * No harsh error buzzers — keystrokes always feel crisp, subtle, and calming.
 */
class MechanicalSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private profile: SoundProfile = 'thocky';
  private volume = 0.65;

  setProfile(profile: SoundProfile) {
    this.profile = profile;
  }

  getProfile() {
    return this.profile;
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  getVolume() {
    return this.volume;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  private playFilteredNoise(
    ctx: AudioContext,
    freq: number,
    q: number,
    duration: number,
    gainPeak: number,
    type: BiquadFilterType = 'bandpass'
  ) {
    if (!this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainPeak), now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.01);
  }

  private playTone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    wave: OscillatorType = 'triangle'
  ) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainPeak), now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  playKey(isSoftError = false) {
    if (this.profile === 'off' || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const jitter = 0.94 + Math.random() * 0.12;
    const v = this.volume * (isSoftError ? 0.78 : 1);

    if (this.profile === 'thocky') {
      this.playTone(ctx, 185 * jitter, 92 * jitter, 0.045, 0.24 * v, 'triangle');
      this.playFilteredNoise(ctx, 1300 * jitter, 1.4, 0.028, 0.14 * v, 'lowpass');
    } else if (this.profile === 'clicky') {
      this.playFilteredNoise(ctx, 3800 * jitter, 2.2, 0.018, 0.22 * v, 'bandpass');
      this.playTone(ctx, 1200 * jitter, 420 * jitter, 0.02, 0.1 * v, 'square');
      this.playTone(ctx, 210 * jitter, 110 * jitter, 0.032, 0.11 * v, 'triangle');
    } else if (this.profile === 'tactile') {
      this.playTone(ctx, 280 * jitter, 120 * jitter, 0.038, 0.19 * v, 'triangle');
      this.playFilteredNoise(ctx, 2200 * jitter, 1.9, 0.022, 0.14 * v, 'bandpass');
    } else {
      // soft
      this.playTone(ctx, 150 * jitter, 95 * jitter, 0.035, 0.12 * v, 'sine');
      this.playFilteredNoise(ctx, 900 * jitter, 0.9, 0.022, 0.055 * v, 'lowpass');
    }
  }

  playBackspace() {
    if (this.profile === 'off' || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const v = this.volume * 0.82;
    this.playTone(ctx, 145, 82, 0.04, 0.15 * v, 'triangle');
    this.playFilteredNoise(ctx, 880, 1.1, 0.026, 0.08 * v, 'lowpass');
  }

  playWordComplete() {
    if (this.profile === 'off' || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const v = this.volume * 0.55;
    this.playTone(ctx, 520, 620, 0.055, 0.07 * v, 'sine');
  }
}

export const soundEngine = new MechanicalSoundEngine();
