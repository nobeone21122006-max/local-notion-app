// src/utils/ambientAudio.ts
export type AmbientSoundType = 'off' | 'rain' | 'brown' | 'cafe' | 'white';

export const AMBIENT_SOUNDS: Array<{ id: AmbientSoundType; label: string }> = [
  { id: 'off', label: 'Tắt' },
  { id: 'rain', label: 'Tiếng mưa' },
  { id: 'brown', label: 'Brown noise' },
  { id: 'cafe', label: 'Quán cà phê' },
  { id: 'white', label: 'White noise' },
];

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeFilter: BiquadFilterNode | null = null;
  private secondaryFilter: BiquadFilterNode | null = null;
  private currentType: AmbientSoundType = 'off';
  private volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: AmbientSoundType): AudioBuffer {
    const durationSec = 4;
    const sampleRate = ctx.sampleRate;
    const frameCount = sampleRate * durationSec;
    const buffer = ctx.createBuffer(2, frameCount, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (type === 'white') {
        for (let i = 0; i < frameCount; i++) {
          data[i] = (Math.random() * 2 - 1) * 0.28;
        }
      } else if (type === 'brown') {
        let lastOut = 0;
        for (let i = 0; i < frameCount; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 2.6;
        }
      } else {
        // Pink noise (Paul Kellet's filter) cho tiếng mưa & quán cà phê
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < frameCount; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
          b6 = white * 0.115926;
          // Tạo chút nhấp nhô nhẹ như hạt mưa hoặc tiếng rì rầm
          const mod =
            type === 'rain'
              ? 0.88 + 0.12 * Math.sin((i / sampleRate) * 2.4 + ch)
              : 0.85 + 0.15 * Math.sin((i / sampleRate) * 0.9 + ch * 1.7);
          data[i] = pink * mod;
        }
      }
    }
    return buffer;
  }

  public stop(): void {
    try {
      this.activeSource?.stop();
    } catch {
      // ignore
    }
    this.activeSource?.disconnect();
    this.activeFilter?.disconnect();
    this.secondaryFilter?.disconnect();
    this.activeSource = null;
    this.activeFilter = null;
    this.secondaryFilter = null;
    this.currentType = 'off';
  }

  public setSound(type: AmbientSoundType): void {
    if (type === this.currentType && (type === 'off' || this.activeSource)) {
      return;
    }
    this.stop();
    this.currentType = type;
    if (type === 'off') return;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const source = ctx.createBufferSource();
    source.buffer = this.createNoiseBuffer(ctx, type);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    if (type === 'rain') {
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      const hi = ctx.createBiquadFilter();
      hi.type = 'highpass';
      hi.frequency.value = 260;
      source.connect(filter);
      filter.connect(hi);
      hi.connect(this.masterGain);
      this.secondaryFilter = hi;
    } else if (type === 'cafe') {
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.7;
      source.connect(filter);
      filter.connect(this.masterGain);
    } else if (type === 'brown') {
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      source.connect(filter);
      filter.connect(this.masterGain);
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 3200;
      source.connect(filter);
      filter.connect(this.masterGain);
    }

    this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
    this.masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    this.masterGain.gain.linearRampToValueAtTime(this.volume, ctx.currentTime + 0.35);

    source.start();
    this.activeSource = source;
    this.activeFilter = filter;
  }

  public setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.volume = clamped;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.08);
    }
  }

  public playChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 êm dịu
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.8);
    });
  }
}

export const ambientAudio = new AmbientAudioEngine();
