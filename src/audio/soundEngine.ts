/**
 * Zero-asset procedural Web Audio API sound engine for Gridatro.
 * Generates tactile block placement sounds, rising pentatonic combo synths,
 * UI feedback, and hand deal arpeggios without any external audio files.
 */

const PENTATONIC_FREQS = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
] as const;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : 0.72,
        this.ctx.currentTime
      );
      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 0.25);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.72,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private getReadyContext(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted) return null;
    if (!this.ctx || !this.masterGain) {
      this.unlock();
    }
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return { ctx: this.ctx, out: this.masterGain };
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleCount = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Crisp subtle lift sound when picking up a piece from the tray */
  public playPickup(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(510, now + 0.048);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Ultra-soft velvety mechanical click when sliding a ghost piece to a new grid cell */
  public playHoverSnap(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.022);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /**
   * Tactile, punchy "thock" layered with a warm musical pentatonic marimba harmonic
   * that rises gracefully across pieces 1 -> 2 -> 3 of a hand!
   */
  public playPlace(
    cellCount: number,
    pieceOrderInHand = 0,
    streak = 0
  ): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const weightShift = Math.min(cellCount, 9) * 5;
    const startFreq = 195 - weightShift;
    const endFreq = 64 - weightShift * 0.35;

    // Layer 1: Warm tonal body thock
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(
      Math.max(42, endFreq),
      now + 0.085
    );

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.38, now + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.1);

    // Layer 2: Musical marimba harmonic climbing across the 3 pieces of the hand
    const noteIdx = Math.min(
      PENTATONIC_FREQS.length - 1,
      Math.max(0, pieceOrderInHand + Math.min(streak, 4))
    );
    const marimbaFreq = PENTATONIC_FREQS[noteIdx];
    const marimbaOsc = ctx.createOscillator();
    const marimbaGain = ctx.createGain();
    marimbaOsc.type = 'triangle';
    marimbaOsc.frequency.setValueAtTime(marimbaFreq, now);

    marimbaGain.gain.setValueAtTime(0.001, now);
    marimbaGain.gain.linearRampToValueAtTime(0.11, now + 0.006);
    marimbaGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    marimbaOsc.connect(marimbaGain);
    marimbaGain.connect(out);
    marimbaOsc.start(now);
    marimbaOsc.stop(now + 0.14);

    // Layer 3: Crisp filtered tactile click transient
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.setValueAtTime(2.2, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.032);
    }
  }

  /** Gentle low thud when a piece snaps back to the tray */
  public playInvalid(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /**
   * Rising pentatonic synth chord burst when clearing 1 or more lines.
   * Pitch climbs with streak and multi-clear count for addictive escalation.
   */
  public playClear(linesCleared: number, streak: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const baseIndex = Math.min(
      PENTATONIC_FREQS.length - 4,
      Math.max(0, (streak - 1) + (linesCleared - 1))
    );

    const noteCount = Math.min(4, 2 + linesCleared);
    const stepOffsets = [0, 1, 2, 3];

    for (let i = 0; i < noteCount; i++) {
      const freqIdx = Math.min(
        PENTATONIC_FREQS.length - 1,
        baseIndex + stepOffsets[i]
      );
      const freq = PENTATONIC_FREQS[freqIdx];
      const start = now + i * 0.048;
      const duration = 0.24 + linesCleared * 0.045;

      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800 + linesCleared * 500, start);
      filter.frequency.exponentialRampToValueAtTime(900, start + duration);

      const peak = 0.22 / (1 + i * 0.15);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.32, start);

      osc.connect(filter);
      overtone.connect(overtoneGain);
      overtoneGain.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + duration + 0.02);
      overtone.stop(start + duration + 0.02);
    }

    // Punchy sub-bass bloom on multi-clear or high streak
    if (linesCleared >= 2 || streak >= 3) {
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, now);
      sub.frequency.exponentialRampToValueAtTime(48, now + 0.22);

      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.28, now + 0.01);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      sub.connect(subGain);
      subGain.connect(out);
      sub.start(now);
      sub.stop(now + 0.25);
    }
  }

  /** Delicate 3-note pop when dealing a fresh hand of 3 pieces */
  public playNewHand(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const notes = [329.63, 392.0, 493.88];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.1);
    });
  }

  /** Subtle warm descending cadence on game over */
  public playGameOver(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const notes = [329.63, 293.66, 246.94, 220.0];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /**
   * Balatro-style escalating score step tick.
   * Pitch rises with each sequential step in a combo/Joker chain.
   */
  public playScoreTick(
    stepIndex: number,
    style: 'chips' | 'mult' | 'xmult' | 'gold'
  ): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const semitoneFactor = Math.pow(2, Math.min(stepIndex, 14) / 12);

    if (style === 'gold') {
      this.playGoldClink(ctx, out, now, 1 + Math.min(stepIndex, 6) * 0.04);
      return;
    }

    if (style === 'xmult') {
      // Dramatic power-multiplier chime with detuned shimmer + punch
      const baseFreq = 392 * semitoneFactor;
      const freqs = [baseFreq, baseFreq * 1.5, baseFreq * 2];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.06, now + 0.18);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(3400, now);
        filter.frequency.exponentialRampToValueAtTime(1100, now + 0.22);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.12, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.26);
      });
      return;
    }

    const isMult = style === 'mult';
    const baseFreq = (isMult ? 340 : 490) * semitoneFactor;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isMult ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(
      baseFreq * (isMult ? 1.09 : 1.04),
      now + 0.09
    );

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isMult ? 0.22 : 0.18, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Satisfying impact + shimmer when Chips x Mult multiplies into the total score */
  public playScoreBank(totalScore: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const bigHit = totalScore >= 400;

    // Punchy low impact
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(bigHit ? 145 : 120, now);
    bass.frequency.exponentialRampToValueAtTime(48, now + 0.18);

    bassGain.gain.setValueAtTime(0.001, now);
    bassGain.gain.linearRampToValueAtTime(bigHit ? 0.34 : 0.22, now + 0.008);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    bass.connect(bassGain);
    bassGain.connect(out);
    bass.start(now);
    bass.stop(now + 0.22);

    // Bright confirmation chord
    const notes = bigHit ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(bigHit ? 0.13 : 0.09, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /**
   * Euphoric fireworks explosion + sub-drop + cascading chime shower for Mega / Supernova scores!
   */
  public playMegaExplosion(tier: 1 | 2 | 3): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    // 1. Deep cinematic bass drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(tier === 3 ? 165 : 135, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + (tier === 3 ? 0.45 : 0.28));

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(tier === 3 ? 0.44 : 0.32, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (tier === 3 ? 0.48 : 0.32));
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.5);

    // 2. Firework crackle air burst
    if (this.noiseBuffer && tier >= 2) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(700, now + 0.22);
      filter.Q.setValueAtTime(1.2, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(tier === 3 ? 0.22 : 0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.25);
    }

    // 3. Cascading sparkling high-end euphoria arpeggio
    const sparkleNotes =
      tier === 3
        ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0]
        : tier === 2
          ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
          : [523.25, 783.99, 1046.5];

    sparkleNotes.forEach((freq, idx) => {
      const start = now + idx * (tier === 3 ? 0.042 : 0.05);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(tier === 3 ? 0.14 : 0.11, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + (tier === 3 ? 0.42 : 0.3));

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  /** Fast pitch-climbing electronic tick as the Target Score Counter rolls upward */
  public playCounterRollTick(progress01: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const freq = 580 + Math.min(1, Math.max(0, progress01)) * 680;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Subtle signature sound accents layered onto special Joker board VFX */
  public playJokerSignature(jokerId: string): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    if (jokerId === 'twin_spark' || jokerId === 'blueprint') {
      // Crisp electric zap crackle
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.1);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (jokerId === 'echo_chamber') {
      // Double emerald sonar ping
      [0, 0.075].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 740 : 987.77, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now + offset);
        osc.stop(now + offset + 0.18);
      });
    } else if (jokerId === 'heavyweight') {
      // Deep metallic anvil impact
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.16);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (jokerId === 'glass_cannon' || jokerId === 'collector_x') {
      // Shimmering crystal chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, now);
      osc.frequency.exponentialRampToValueAtTime(2093, now + 0.14);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  }

  /** Euphoric full-board wipe ("TAHTA TEMİZ!") sweeping harp chord */
  public playAllClear(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    chord.forEach((f, idx) => {
      const start = now + idx * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  }

  /** Heavy 3x3 Bomb detonation crunch + bass boom */
  public playPowerBomb(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(155, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.34);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.4);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1500, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.25);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.34, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.28);
    }
  }

  /** Sci-fi arcade Row Laser vaporizing sweep */
  public playPowerLaser(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.26);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.Q.setValueAtTime(2.5, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Crisp ignition chime when activating Golden 1x1 or Double Mult */
  public playPowerArm(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    [587.33, 880, 1174.66].forEach((f, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Bright metallic coin clink for gold rewards and purchases */
  public playShopBuy(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    this.playGoldClink(ctx, out, now, 1);
    this.playGoldClink(ctx, out, now + 0.075, 1.25);
  }

  /** Crisp descending metallic clink when selling a Joker */
  public playShopSell(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    this.playGoldClink(ctx, out, now, 1.15);
    this.playGoldClink(ctx, out, now + 0.065, 0.9);
  }

  /** Quick card shuffle sound on shop reroll */
  public playReroll(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.045;
      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1600 + i * 350, start);
        filter.Q.setValueAtTime(1.8, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.11, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.04);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        noise.start(start);
        noise.stop(start + 0.045);
      }
    }
  }

  /** Triumphant rising major-9th arpeggio when clearing a round target */
  public playRoundWin(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  /** Deep ominous synth horn + sub impact when entering a Boss Round */
  public playBossIntro(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    // Sub impact
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.36, now + 0.02);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.48);

    // Dark minor fifth brassy synth swell
    const chord = [146.83, 174.61, 220.0]; // D3, F3, A3
    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now);
      filter.frequency.linearRampToValueAtTime(1450, now + 0.16);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.56);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.6);
    });
  }

  /** Crunchy stone shatter sound when a locked Boss stone is broken */
  public playStoneBreak(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(880, now);
      filter.frequency.exponentialRampToValueAtTime(360, now + 0.16);
      filter.Q.setValueAtTime(1.4, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.26, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.2);
    }

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    thudGain.gain.setValueAtTime(0.24, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thud.connect(thudGain);
    thudGain.connect(out);
    thud.start(now);
    thud.stop(now + 0.17);
  }

  /** Grand arcade fanfare on winning Round 9 (Final Boss Victory) */
  public playVictory(): void {
    const audio = this.getReadyContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const fanfare = [
      { f: 523.25, t: 0, d: 0.18 },
      { f: 659.25, t: 0.1, d: 0.18 },
      { f: 783.99, t: 0.2, d: 0.18 },
      { f: 1046.5, t: 0.32, d: 0.55 },
      { f: 783.99, t: 0.32, d: 0.55 },
      { f: 1318.51, t: 0.44, d: 0.6 },
    ];

    fanfare.forEach((n) => {
      const start = now + n.t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + n.d);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + n.d + 0.03);
    });
  }

  private playGoldClink(
    ctx: AudioContext,
    out: GainNode,
    startTime: number,
    pitchScale: number
  ): void {
    const freqs = [1318.5 * pitchScale, 1975.5 * pitchScale];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, startTime);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.1, startTime + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.18);

      osc.connect(gain);
      gain.connect(out);
      osc.start(startTime);
      osc.stop(startTime + 0.2);
    });
  }
}
