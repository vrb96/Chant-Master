import type { ParsedPart } from './musicxmlParser';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class ChoirAudioEngine {
  private ctx: AudioContext | null = null;
  private partGains = new Map<string, GainNode>();
  private parts: ParsedPart[] = [];
  private baseBpm = 100;
  private speedMultiplier = 1.0;

  private isPlaying = false;
  private currentBeat = 0;
  private lastTickTime = 0;
  private scheduledUntilBeat = 0;
  private schedulerId: number | null = null;
  private activeOscillators = new Set<OscillatorNode>();

  public totalBeats = 0;
  public onBeatUpdate?: (beat: number) => void;
  public onEnded?: () => void;

  public load(parts: ParsedPart[], tempoBpm: number, totalBeats: number) {
    this.stop();
    this.parts = parts;
    this.baseBpm = tempoBpm;
    this.totalBeats = totalBeats;
    this.currentBeat = 0;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    // Crear un GainNode independiente por cada cuerda
    for (const part of this.parts) {
      if (!this.partGains.has(part.id)) {
        const gain = this.ctx.createGain();
        gain.gain.value = 0.8;
        gain.connect(this.ctx.destination);
        this.partGains.set(part.id, gain);
      }
    }
    return this.ctx;
  }

  public setPartVolume(partId: string, volume: number) {
    const ctx = this.ensureContext();
    const gain = this.partGains.get(partId);
    if (gain) {
      gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime, 0.03);
    }
  }

  public setSpeed(multiplier: number) {
    this.speedMultiplier = Math.max(0.5, Math.min(1.25, multiplier));
  }

  public seek(beat: number) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.pause();
    this.currentBeat = Math.max(0, Math.min(this.totalBeats, beat));
    this.onBeatUpdate?.(this.currentBeat);
    if (wasPlaying) this.play();
  }

  public getCurrentBeat(): number {
    if (!this.isPlaying || !this.ctx) return this.currentBeat;
    const elapsedSec = this.ctx.currentTime - this.lastTickTime;
    const beatsPerSec = (this.baseBpm * this.speedMultiplier) / 60;
    return Math.min(this.totalBeats, this.currentBeat + elapsedSec * beatsPerSec);
  }

  /** Diapasón: toca una nota de referencia suave de 1.2 segundos */
  public playReferencePitch(midi: number) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.value = midiToFreq(midi);

    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.35, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    osc.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 1.25);
  }

  public play() {
    if (this.isPlaying || this.parts.length === 0) return;
    const ctx = this.ensureContext();

    if (this.currentBeat >= this.totalBeats - 0.1) {
      this.currentBeat = 0;
    }

    this.isPlaying = true;
    this.lastTickTime = ctx.currentTime;
    this.scheduledUntilBeat = this.currentBeat;

    this.scheduleWindow();
    this.schedulerId = window.setInterval(() => this.tick(), 40);
  }

  private tick() {
    if (!this.isPlaying || !this.ctx) return;

    const now = this.ctx.currentTime;
    const elapsedSec = now - this.lastTickTime;
    const beatsPerSec = (this.baseBpm * this.speedMultiplier) / 60;

    this.currentBeat += elapsedSec * beatsPerSec;
    this.lastTickTime = now;

    this.onBeatUpdate?.(this.currentBeat);

    if (this.currentBeat >= this.totalBeats) {
      this.pause();
      this.currentBeat = 0;
      this.onBeatUpdate?.(0);
      this.onEnded?.();
      return;
    }

    this.scheduleWindow();
  }

  private scheduleWindow() {
    if (!this.ctx) return;
    const beatsPerSec = (this.baseBpm * this.speedMultiplier) / 60;
    const lookaheadBeats = 0.25 * beatsPerSec; // 250ms de anticipación
    const windowEnd = this.currentBeat + lookaheadBeats;

    for (const part of this.parts) {
      const partGain = this.partGains.get(part.id);
      if (!partGain) continue;

      for (const note of part.notes) {
        if (note.startBeat >= this.scheduledUntilBeat && note.startBeat < windowEnd) {
          const offsetBeats = note.startBeat - this.currentBeat;
          const startTime = this.ctx.currentTime + Math.max(0, offsetBeats / beatsPerSec);
          const durationSec = Math.max(0.08, (note.durationBeats / beatsPerSec) * 0.95);
          this.triggerVocalTone(note.midi, startTime, durationSec, partGain);
        }
      }
    }

    this.scheduledUntilBeat = Math.max(this.scheduledUntilBeat, windowEnd);
  }

  private triggerVocalTone(midi: number, startTime: number, durationSec: number, dest: GainNode) {
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Timbre cálido tipo órgano/coro suave (no pitido agudo)
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, startTime);
    filter.Q.value = 1.5;

    const attack = Math.min(0.05, durationSec * 0.25);
    const release = Math.min(0.08, durationSec * 0.3);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.22, startTime + attack);
    env.gain.setValueAtTime(0.22, Math.max(startTime + attack, startTime + durationSec - release));
    env.gain.linearRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);

    this.activeOscillators.add(osc);
    osc.onended = () => {
      this.activeOscillators.delete(osc);
      osc.disconnect();
      filter.disconnect();
      env.disconnect();
    };

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  public pause() {
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.activeOscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // ya detenido
      }
    });
    this.activeOscillators.clear();
  }

  public stop() {
    this.pause();
    this.currentBeat = 0;
  }

  /** Liberar memoria de audio al salir de la obra */
  public dispose() {
    this.stop();
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
    this.partGains.clear();
  }
}