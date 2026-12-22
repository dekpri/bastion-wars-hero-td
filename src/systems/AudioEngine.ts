/**
 * Procedural Web Audio API synthesizer (zero external audio files).
 * Unlocked on first user interaction; includes subtle dark-fantasy ambient bed
 * and synthesized SFX for towers, heroes, skills, coins, horns, and rift alarms.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientStarted = false;
  private muted = false;
  private lastCueTime = new Map<string, number>();

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.36;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.ambientStarted && this.ctx && this.masterGain) {
      this.startAmbientBed();
    }
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.masterGain) return;
    this.ambientStarted = true;

    // Warm dark-fantasy low fifth drone (D2 + A2) through gentle lowpass
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;

    const droneGain = this.ctx.createGain();
    droneGain.gain.value = 0.09;
    filter.connect(droneGain);
    droneGain.connect(this.masterGain);

    for (const freq of [73.42, 110.0]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
  }

  public playCue(cue: string): void {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    // Rate-limit overlapping high-frequency cues for clean mix headroom
    const now = this.ctx.currentTime;
    const prev = this.lastCueTime.get(cue) ?? -1;
    const minGap = cue === 'ballista' || cue === 'sword_slash' || cue === 'ember_cast' ? 0.09 : 0.05;
    if (now - prev < minGap) return;
    this.lastCueTime.set(cue, now);

    switch (cue) {
      case 'ballista':
        this.tone(520, 220, 0.08, 'triangle', 0.14);
        break;
      case 'mortar_fire':
        this.tone(150, 58, 0.18, 'sine', 0.24);
        break;
      case 'mortar_hit':
        this.noiseBurst(0.24, 340, 0.26);
        this.tone(105, 38, 0.26, 'sine', 0.26);
        break;
      case 'frost':
        this.tone(1180, 1740, 0.16, 'sine', 0.12);
        this.tone(1560, 2120, 0.14, 'triangle', 0.07);
        break;
      case 'sword_slash':
        this.noiseBurst(0.11, 1800, 0.18);
        this.tone(360, 140, 0.09, 'sawtooth', 0.12);
        break;
      case 'ember_cast':
        this.tone(440, 880, 0.14, 'sawtooth', 0.13);
        break;
      case 'dash':
        this.noiseBurst(0.14, 2400, 0.18);
        this.tone(320, 740, 0.14, 'sine', 0.15);
        break;
      case 'skill_heavy':
        this.noiseBurst(0.22, 650, 0.24);
        this.tone(190, 62, 0.28, 'sawtooth', 0.22);
        break;
      case 'skill_buff':
        this.tone(440, 660, 0.22, 'triangle', 0.18);
        this.tone(660, 880, 0.28, 'sine', 0.16, 0.07);
        break;
      case 'ultimate':
        this.noiseBurst(0.45, 520, 0.3);
        this.tone(140, 44, 0.55, 'sawtooth', 0.28);
        this.tone(523, 261, 0.45, 'triangle', 0.18, 0.06);
        break;
      case 'build':
        this.tone(240, 360, 0.12, 'triangle', 0.2);
        this.tone(360, 480, 0.14, 'sine', 0.18, 0.07);
        break;
      case 'upgrade':
        this.tone(392, 523, 0.12, 'triangle', 0.18);
        this.tone(523, 784, 0.22, 'sine', 0.2, 0.09);
        break;
      case 'coin':
      case 'wave_clear':
        this.tone(988, 1318, 0.1, 'sine', 0.18);
        this.tone(1318, 1568, 0.16, 'sine', 0.16, 0.07);
        break;
      case 'send_dispatch':
        this.tone(330, 587, 0.18, 'triangle', 0.16);
        break;
      case 'rift_alarm':
        this.tone(420, 310, 0.22, 'sawtooth', 0.2);
        this.tone(420, 310, 0.22, 'sawtooth', 0.2, 0.24);
        break;
      case 'core_hit':
        this.tone(130, 52, 0.35, 'sawtooth', 0.3);
        this.noiseBurst(0.25, 420, 0.26);
        break;
      case 'wave_horn':
      case 'horn':
        this.tone(220, 224, 0.48, 'sawtooth', 0.16);
        this.tone(330, 334, 0.52, 'triangle', 0.14, 0.05);
        break;
      case 'boss_horn':
        this.tone(110, 104, 0.85, 'sawtooth', 0.25);
        this.tone(165, 155, 0.85, 'sawtooth', 0.18, 0.06);
        break;
      case 'lane_eliminated':
        this.tone(293, 146, 0.55, 'sawtooth', 0.22);
        break;
      case 'hero_death':
        this.tone(260, 82, 0.5, 'sawtooth', 0.24);
        break;
      case 'respawn':
        this.tone(330, 660, 0.3, 'sine', 0.2);
        break;
      default:
        break;
    }
  }

  private tone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noiseBurst(duration: number, cutoffHz: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }
}
